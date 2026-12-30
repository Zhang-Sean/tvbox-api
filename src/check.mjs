#!/usr/bin/env node
// 接口健康检测：把每个 CMS 源从分类一路跑到视频分片，量首帧时间、下载速度、视频码率和带宽余量
// 用法：node src/check.mjs [配置地址或本地路径]   默认读本地 tvbox.json
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv[2] || path.join(ROOT, 'tvbox.json');
const UA = 'okhttp/3.12.13';
const KEYWORDS = ['流浪地球', '庆余年', '斗罗大陆'];
const TIMEOUT = 15000;
const SEGMENTS_TO_TEST = 3;
const SEGMENT_CAP = 4 * 1024 * 1024; // 单个分片最多下 4 MB

async function get(url, { asText = false, maxBytes = 0, headers = {} } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT);
  const start = Date.now();
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': UA, ...headers } });
    const ttfb = Date.now() - start;
    if (asText) {
      const text = await res.text();
      return { ok: res.ok, status: res.status, ttfb, total: Date.now() - start, text };
    }
    if (!maxBytes) return { ok: res.ok, status: res.status, ttfb, total: ttfb, bytes: 0 };
    const reader = res.body.getReader();
    let bytes = 0;
    let firstByte = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!firstByte) firstByte = Date.now() - start;
      bytes += value.length;
      if (bytes >= maxBytes) { await reader.cancel(); break; }
    }
    return { ok: res.ok, status: res.status, ttfb, firstByte, total: Date.now() - start, bytes };
  } catch (e) {
    return { ok: false, status: 0, ttfb: Date.now() - start, total: Date.now() - start, err: e.name === 'AbortError' ? '超时' : e.message };
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(url) {
  const r = await get(url, { asText: true });
  if (!r.ok) return { ...r, json: null };
  try { return { ...r, json: JSON.parse(r.text) }; } catch { return { ...r, json: null, err: '不是 JSON' }; }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  }));
  return out;
}

const join = (base, rel) => { try { return new URL(rel, base).href; } catch { return rel; } };

const isM3u8 = u => /\.m3u8(\?|$)/i.test(u);

// 一部影片常有多条播放线路，优先挑有直链 m3u8 的那条；同时记下第一条线路是不是直链
function pickPlay(vod) {
  const froms = String(vod?.vod_play_from || '').split('$$$');
  const lines = String(vod?.vod_play_url || '').split('$$$').map((src, i) => ({
    name: froms[i] || '',
    eps: src.split('#')
      .map(e => { const p = e.split('$'); return (p.length > 1 ? p[p.length - 1] : p[0]).trim(); })
      .filter(u => /^https?:\/\//i.test(u)),
  })).filter(l => l.eps.length);
  if (!lines.length) return null;
  const firstLineDirect = lines[0].eps.some(isM3u8);
  for (const [i, line] of lines.entries()) {
    const u = line.eps.find(isM3u8);
    if (u) return { url: u, line: i + 1, total: lines.length, lineName: line.name, firstLineDirect };
  }
  return { url: lines[0].eps[0], line: 1, total: lines.length, lineName: lines[0].name, firstLineDirect: false };
}

// 串行测速：下 3 个分片，速度只算数据传输时间（去掉建连），并估算视频码率
async function measureStream(url, referer) {
  const headers = referer ? { Referer: referer } : {};
  let r = await get(url, { asText: true, headers });
  if (!r.ok || !r.text.startsWith('#EXTM3U')) {
    return { ok: false, status: r.status, note: r.err || `m3u8 拉取失败（HTTP ${r.status}）` };
  }
  let playlistUrl = url;
  let text = r.text;
  let playlistMs = r.ttfb;
  if (/#EXT-X-STREAM-INF/.test(text)) {
    const m = text.match(/#EXT-X-STREAM-INF[^\n]*\n([^\n#]+)/);
    if (!m) return { ok: false, note: 'master playlist 里没有可用清晰度' };
    playlistUrl = join(url, m[1].trim());
    r = await get(playlistUrl, { asText: true, headers });
    if (!r.ok || !r.text.startsWith('#EXTM3U')) return { ok: false, note: '清晰度子列表拉取失败' };
    text = r.text;
    playlistMs += r.ttfb;
  }
  const segments = [...text.matchAll(/#EXTINF:([\d.]+)[^\n]*\n([^\n#]+)/g)]
    .map(m => ({ dur: Number(m[1]), url: join(playlistUrl, m[2].trim()) }));
  if (!segments.length) return { ok: false, note: '列表里没有分片' };

  let bytes = 0;
  let transferMs = 0;
  let firstByte = 0;
  let bitrateKbps = null;
  for (const [i, seg] of segments.slice(0, SEGMENTS_TO_TEST).entries()) {
    const s = await get(seg.url, { maxBytes: SEGMENT_CAP, headers });
    if (!s.ok || !s.bytes) return { ok: false, note: `分片下载失败（${s.err || 'HTTP ' + s.status}）` };
    if (i === 0) {
      firstByte = s.firstByte || s.ttfb;
      if (s.bytes < SEGMENT_CAP && seg.dur > 0) bitrateKbps = Math.round(s.bytes * 8 / 1000 / seg.dur);
    }
    bytes += s.bytes;
    transferMs += Math.max(1, s.total - (s.firstByte || s.ttfb));
  }
  const speedKbps = Math.round(bytes * 8 / 1000 / (transferMs / 1000));
  const headroom = bitrateKbps ? +(speedKbps / bitrateKbps).toFixed(1) : null;
  return {
    ok: true,
    firstFrameMs: playlistMs + firstByte,
    speedKbps,
    bitrateKbps,
    headroom,
    segments: segments.length,
    segDur: segments[0].dur,
    bytes,
  };
}

// 播放地址是分享页时，看页面里有没有 m3u8（客户端嗅探能不能拿到）
async function sniffPage(url) {
  const r = await get(url, { asText: true });
  if (!r.ok) return { ok: false, note: `分享页打不开（${r.err || 'HTTP ' + r.status}）` };
  const text = r.text.replace(/\\\//g, '/');
  const m = text.match(/https?:\/\/[^"'\s<>]+?\.m3u8[^"'\s<>]*/i);
  if (!m) return { ok: false, note: '分享页里没有 m3u8（需要解析接口）' };
  return { ok: true, m3u8: m[0], pageMs: r.ttfb };
}

async function checkCms(site) {
  const base = site.api.replace(/\/+$/, '');
  const q = base.includes('?') ? '&' : '?';
  const out = { name: site.name, api: site.api, classes: 0, listMs: 0, searchHits: [], playUrl: '', kind: '', stream: null, err: '' };

  const list = await getJson(`${base}${q}ac=list`);
  out.classes = list.json && Array.isArray(list.json.class) ? list.json.class.length : 0;
  out.listMs = list.ttfb;
  if (!out.classes) { out.err = list.err || `分类列表异常（HTTP ${list.status}）`; return out; }

  let vod = null;
  for (const kw of KEYWORDS) {
    let r = await getJson(`${base}${q}ac=detail&wd=${encodeURIComponent(kw)}`);
    if (!(r.json && Array.isArray(r.json.list) && r.json.list.length)) {
      r = await getJson(`${base}${q}wd=${encodeURIComponent(kw)}`);
    }
    const hits = r.json && Array.isArray(r.json.list) ? r.json.list.length : 0;
    out.searchHits.push(hits);
    if (!vod && hits) vod = r.json.list.find(v => pickPlay(v)?.url) || r.json.list[0];
  }
  if (!vod) { out.err = '三个关键词都搜不到结果'; return out; }
  const play = pickPlay(vod);
  if (!play) { out.err = '搜索有结果，但详情里没有播放地址'; return out; }
  out.playUrl = play.url;
  out.line = `${play.line}/${play.total}`;
  out.firstLineDirect = play.firstLineDirect;
  out.kind = isM3u8(play.url) ? '直链' : '分享页';
  return out;
}

async function checkJarSite(site) {
  const hosts = [];
  const walk = v => {
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) hosts.push(v.split(',')[0].trim());
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(site.ext);
  const out = { name: site.name, api: site.api, hosts: hosts.length, alive: 0, ms: [] };
  for (const h of hosts.slice(0, 3)) {
    const r = await get(h, { asText: true });
    if (r.status > 0 && r.status < 500) { out.alive++; out.ms.push(r.ttfb); }
  }
  return out;
}

function verdict(r) {
  if (!r.stream?.ok) return r.err || r.stream?.note || '不可播';
  const h = r.stream.headroom;
  const base = h === null ? '可播（码率未知）' : h >= 2 ? '流畅' : h >= 1.2 ? '可看' : '偏卡';
  // 第一条线路不是直链时，App 里要手动切线路才能播
  if (r.kind === '直链' && r.firstLineDirect === false) return `${base}（首线路非直链，需切到第 ${r.line.split('/')[0]} 条）`;
  return base;
}

/* ---------- 运行 ---------- */

let cfg;
if (/^https?:\/\//i.test(arg)) {
  const r = await get(arg, { asText: true });
  if (!r.ok) { console.error(`配置地址拉取失败：HTTP ${r.status} ${r.err || ''}`); process.exit(1); }
  cfg = JSON.parse(r.text);
  console.log(`配置来源：${arg}（${r.ttfb}ms）`);
} else {
  cfg = JSON.parse(await fs.readFile(arg, 'utf8'));
  console.log(`配置来源：本地 ${arg}`);
}
const cms = cfg.sites.filter(s => s.type === 1);
const jar = cfg.sites.filter(s => s.type === 3);
console.log(`CMS 源 ${cms.length} 个，jar 爬虫源 ${jar.length} 个。先并发查接口，再逐个串行测速…\n`);

const cmsResults = await pool(cms, 4, checkCms);
for (const r of cmsResults) {
  if (!r.playUrl) continue;
  if (r.kind === '直链') {
    r.stream = await measureStream(r.playUrl);
    if (!r.stream.ok) {
      // 有些 CDN 要求 Referer，补测一次好判断是不是配置问题
      const retry = await measureStream(r.playUrl, new URL(r.playUrl).origin + '/');
      if (retry.ok) { r.stream = retry; r.err = '需带 Referer 才能拉取'; }
    }
  } else {
    const sniff = await sniffPage(r.playUrl);
    if (sniff.ok) {
      r.stream = await measureStream(sniff.m3u8, r.playUrl);
      r.sniffed = true;
    } else {
      r.err = sniff.note;
    }
  }
  if (!r.stream?.ok) r.err = r.err || r.stream?.note;
}
const jarResults = await pool(jar, 6, checkJarSite);

const md = [];
md.push('# 接口健康检测', '', `配置：${arg}`, `时间：${new Date().toISOString()}`, '');
md.push('## CMS 采集源', '', '| 源 | 分类 | 分类响应 | 搜索命中 | 播放地址 | 首帧 | 下载速度 | 视频码率 | 余量 | 结论 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of cmsResults) {
  const s = r.stream;
  const addr = !r.kind ? '—' : r.sniffed ? '分享页（可嗅探）' : r.kind === '直链' ? `直链（第${r.line}条线路）` : `分享页（${r.line}）`;
  md.push(`| ${r.name} | ${r.classes || '—'} | ${r.listMs || '—'}ms | ${r.searchHits.join('/') || '—'} | ${addr} | ${s?.ok ? s.firstFrameMs + 'ms' : '—'} | ${s?.ok ? Math.round(s.speedKbps / 8) + ' KB/s' : '—'} | ${s?.ok && s.bitrateKbps ? s.bitrateKbps + ' kbps' : '—'} | ${s?.ok && s.headroom !== null ? s.headroom + '×' : '—'} | ${verdict(r)} |`);
}
const playable = cmsResults.filter(r => r.stream?.ok);
const avg = k => Math.round(playable.reduce((a, r) => a + r.stream[k], 0) / (playable.length || 1));
md.push('', `可播 ${playable.length}/${cms.length} 个；平均首帧 ${avg('firstFrameMs')}ms，平均下载 ${Math.round(avg('speedKbps') / 8)} KB/s。`,
  '余量 = 下载速度 ÷ 视频码率，≥2 流畅，1.2–2 可看，<1.2 偏卡。测速为串行、每源下 3 个分片，只反映本机网络。', '');
md.push('## jar 爬虫源（只能测目标站点可达性）', '', '| 源 | 类 | 目标站 | 可达 | 响应 |', '| --- | --- | --- | --- | --- |');
for (const r of jarResults) md.push(`| ${r.name} | ${r.api} | ${r.hosts} | ${r.alive}/${Math.min(r.hosts, 3)} | ${r.ms.length ? Math.round(r.ms.reduce((a, b) => a + b, 0) / r.ms.length) + 'ms' : '—'} |`);
md.push('', '说明：jar 爬虫源的解析逻辑在 dex 里，只能在安卓客户端运行，此处无法验证能否播放。', '');

const report = md.join('\n');
await fs.writeFile(path.join(ROOT, 'check-report.md'), report);
console.log(report);
