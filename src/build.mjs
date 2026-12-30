#!/usr/bin/env node
// 个人 TVBox / 影视仓 接口构建脚本
// 用法：node src/build.mjs
// 流程：拉 jar 并算 md5 → 收集并探测 CMS 接口 → 按白名单挑爬虫源并探测其目标站 → 生成 tvbox.json 和 report.md
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(await fs.readFile(path.join(ROOT, 'src/sources.json'), 'utf8'));
const UA = 'okhttp/3.12.13';
const log = (...a) => console.log(...a);

/* ---------- 基础工具 ---------- */

async function fetchBuffer(url, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { 'User-Agent': UA } });
    const buf = Buffer.from(await res.arrayBuffer());
    return { ok: res.ok, status: res.status, ms: Date.now() - start, buf };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - start, err: e.name === 'AbortError' ? '超时' : e.message };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, timeoutMs) {
  const r = await fetchBuffer(url, timeoutMs);
  if (!r.ok) return { ...r, json: null };
  try {
    return { ...r, json: JSON.parse(r.buf.toString('utf8')) };
  } catch {
    return { ...r, json: null, err: '返回的不是 JSON' };
  }
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }));
  return out;
}

// 公开配置里常带 // 行注释，宽松解析
function parseLoose(text) {
  try { return JSON.parse(text); } catch { /* 继续 */ }
  try { return JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')); } catch { return null; }
}

/* ---------- 不依赖外部命令的 zip 读取（只为取出 classes.dex） ---------- */

function readZipEntry(buf, entryName) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 66000; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是 zip/jar 文件');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('中央目录损坏');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === entryName) {
      const lNameLen = buf.readUInt16LE(local + 26);
      const lExtraLen = buf.readUInt16LE(local + 28);
      const start = local + 30 + lNameLen + lExtraLen;
      const raw = buf.subarray(start, start + csize);
      return method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

// jar 里 csp_XXX 对应 com.github.catvod.spider.XXX，从 dex 的字符串表里扫出来
function jarSpiderClasses(jarBuf) {
  const dex = readZipEntry(jarBuf, 'classes.dex');
  if (!dex) return null;
  const set = new Set();
  const text = dex.toString('latin1');
  for (const m of text.matchAll(/Lcom\/github\/catvod\/spider\/([A-Za-z0-9_$]+);/g)) set.add(m[1]);
  return set;
}

/* ---------- 名称整理 ---------- */

const GENERIC = new Set(['影视', '视频', '4K', 'APP', '合集', '资源', '采集', '直连', '磁力', '动漫', '短剧', '直播', '搜索', '配置', '中心', '本地', '发现', '首页', '多线', '秒播', '不卡', '无广', '高清']);

function cleanLabel(raw) {
  let s = String(raw || '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}️]/gu, '')
    .replace(/[•·┃｜|｜\-—_~～\s]+/g, ' ')
    .trim();
  const tokens = s.split(' ').filter(Boolean);
  const picked = tokens.find(t => !GENERIC.has(t)) || tokens[0] || s;
  return picked.replace(/[^\p{L}\p{N}]/gu, '') || '未命名';
}

function makeKey(group, label, used) {
  const base = `${group}_${label}`.replace(/[^\p{L}\p{N}_]/gu, '');
  let key = base;
  let n = 2;
  while (used.has(key)) key = `${base}_${n++}`;
  used.add(key);
  return key;
}

/* ---------- CMS（type 1） ---------- */

function normalizeCms(api) {
  return String(api).trim()
    .replace(/[?&]ac=list$/i, '')
    .replace(/\/+$/, '');
}

async function probeCms(api, timeoutMs) {
  const base = normalizeCms(api);
  const q = base.includes('?') ? '&' : '?';
  const list = await fetchJson(`${base}${q}ac=list`, timeoutMs);
  const classes = list.json && Array.isArray(list.json.class) ? list.json.class : null;
  if (!classes || classes.length === 0) {
    return { api: base, ok: false, ms: list.ms, err: list.err || (list.status ? `HTTP ${list.status}` : '无分类列表') };
  }
  const kw = encodeURIComponent('流浪地球');
  let search = await fetchJson(`${base}${q}ac=detail&wd=${kw}`, timeoutMs);
  if (!(search.json && Array.isArray(search.json.list) && search.json.list.length)) {
    search = await fetchJson(`${base}${q}wd=${kw}`, timeoutMs);
  }
  const hits = search.json && Array.isArray(search.json.list) ? search.json.list.length : 0;
  return { api: base, ok: true, ms: list.ms, classes: classes.length, searchHits: hits, searchOk: hits > 0, searchMs: search.ms };
}

async function buildCmsSites() {
  const seen = new Map(); // 归一化 api -> 展示名候选
  const names = new Map();
  const add = (api, name) => {
    if (typeof api !== 'string' || !/^https?:\/\//i.test(api)) return;
    const k = normalizeCms(api).toLowerCase();
    if (!seen.has(k)) { seen.set(k, api); names.set(k, new Set()); }
    if (name) names.get(k).add(name);
  };
  for (const url of cfg.cmsUpstreams) {
    const r = await fetchBuffer(url, 30000);
    if (!r.ok) { log(`  上游取不到：${url}（${r.err || 'HTTP ' + r.status}）`); continue; }
    const j = parseLoose(r.buf.toString('utf8'));
    for (const s of j?.sites || []) if (s.type === 1) add(s.api, s.name);
  }
  for (const api of cfg.cmsExtra || []) add(api, '');

  // 固定收录：不管探测结果都写进配置，探测结果只记进报告
  const pinned = new Map((cfg.cmsPinned || []).map(p => [normalizeCms(p.api).toLowerCase(), { name: p.name, api: normalizeCms(p.api) }]));
  for (const [k, p] of pinned) if (!seen.has(k)) { seen.set(k, p.api); names.set(k, new Set()); }

  const all = [...seen.entries()].map(([k, api]) => ({ k, api, name: pinned.get(k)?.name || [...names.get(k)][0] || '' }));
  const deny = new Set((cfg.cms.deny || []).map(a => normalizeCms(a).toLowerCase()));
  const denied = all.filter(c => deny.has(c.k) && !pinned.has(c.k)).map(c => ({ api: c.api, ok: false, err: '在 cms.deny 里，已排除' }));
  const candidates = all.filter(c => !deny.has(c.k) || pinned.has(c.k));
  log(`  CMS 候选 ${candidates.length} 个（另有 ${denied.length} 个在排除名单里，${pinned.size} 个固定收录），开始探测…`);
  const results = await pool(candidates, 8, c => probeCms(c.api, cfg.cms.timeoutMs));

  const rows = results.map((r, i) => ({ ...r, rawName: candidates[i].name, pinned: pinned.has(candidates[i].k) }));
  const verified = rows.filter(r => r.ok && !r.pinned)
    .sort((a, b) => (Number(b.searchOk) - Number(a.searchOk)) || (a.ms - b.ms));
  return {
    alive: [...verified.slice(0, cfg.cms.max), ...rows.filter(r => r.pinned)],
    dropped: [...rows.filter(r => !r.ok && !r.pinned), ...denied],
    overflow: verified.slice(cfg.cms.max),
  };
}

/* ---------- 爬虫源（type 3，csp_ + jar） ---------- */

const hostCache = new Map();
async function hostAlive(url, timeoutMs) {
  if (hostCache.has(url)) return hostCache.get(url);
  const r = await fetchBuffer(url, timeoutMs);
  const alive = r.status > 0 && r.status < 500;
  hostCache.set(url, alive);
  return alive;
}

const isUrl = s => typeof s === 'string' && /^https?:\/\//i.test(s.trim());

// 逐个探测 ext 里的目标站点，挂掉的剔除；一个都不剩则整个源剔除
async function pruneExt(ext, timeoutMs, stats) {
  if (typeof ext === 'string') {
    if (!isUrl(ext)) {
      // 只有"需要另外下载的相对路径"才算不可用；版本号、appName、密钥这类普通字符串原样保留
      const looksLikePath = /^\.{0,2}\/?[\w一-龥\-./]+\.(json|js|txt|jar|py)(\?|$)/i.test(ext.trim());
      return looksLikePath ? { ext, dead: true, reason: 'ext 指向相对路径文件，需要另行托管' } : { ext, dead: false };
    }
    const parts = ext.split(',').map(s => s.trim()).filter(Boolean);
    if (!parts.every(isUrl)) return { ext, dead: false };
    const flags = await Promise.all(parts.map(u => hostAlive(u, timeoutMs)));
    const alive = parts.filter((_, i) => flags[i]);
    stats.deadHosts.push(...parts.filter((_, i) => !flags[i]));
    if (!alive.length) return { ext, dead: true, reason: 'ext 里的站点全部不可达' };
    return { ext: alive.join(','), dead: false };
  }
  if (Array.isArray(ext)) {
    const out = [];
    for (const item of ext) {
      if (isUrl(item)) {
        if (await hostAlive(item.trim(), timeoutMs)) out.push(item);
        else stats.deadHosts.push(item.trim());
      } else if (item && typeof item === 'object') {
        const r = await pruneExt(item, timeoutMs, stats);
        if (!r.dead) out.push(r.ext);
      } else out.push(item);
    }
    if (!out.length && ext.length) return { ext, dead: true, reason: 'ext 里的站点全部不可达' };
    return { ext: out, dead: false };
  }
  if (ext && typeof ext === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(ext)) {
      const r = await pruneExt(v, timeoutMs, stats);
      if (r.dead) return { ext, dead: true, reason: `ext.${k} 不可用：${r.reason}` };
      out[k] = r.ext;
    }
    return { ext: out, dead: false };
  }
  return { ext, dead: false };
}

async function buildJarSites(jarClasses) {
  const entries = [];
  for (const url of cfg.jarUpstreams) {
    const r = await fetchBuffer(url, 30000);
    if (!r.ok) { log(`  上游取不到：${url}（${r.err || 'HTTP ' + r.status}）`); continue; }
    const j = parseLoose(r.buf.toString('utf8'));
    for (const s of j?.sites || []) {
      if (s.type === 3 && typeof s.api === 'string' && s.api.startsWith('csp_')) entries.push(s);
    }
  }
  const picked = [];
  const dropped = [];
  const used = new Set();
  for (const want of cfg.jarSites.pick) {
    const hit = entries.find(s => s.api === `csp_${want.cls}` && (!want.name || String(s.name).includes(want.name)));
    if (!hit) { dropped.push({ cls: want.cls, name: want.name || '', reason: '上游配置里没有这个源' }); continue; }
    if (!jarClasses.has(want.cls)) { dropped.push({ cls: want.cls, name: want.name || '', reason: 'jar 里没有这个类' }); continue; }
    const stats = { deadHosts: [] };
    let ext;
    if (hit.ext !== undefined) {
      const r = await pruneExt(hit.ext, cfg.jarSites.timeoutMs, stats);
      if (r.dead) { dropped.push({ cls: want.cls, name: want.name || '', reason: r.reason }); continue; }
      ext = r.ext;
    }
    const label = cleanLabel(hit.name);
    const site = {
      key: makeKey(want.group, label, used),
      name: `${want.group}｜${label}`,
      type: 3,
      api: `csp_${want.cls}`,
      searchable: hit.searchable ? 1 : 0,
      quickSearch: hit.quickSearch ? 1 : 0,
      filterable: hit.filterable ? 1 : 0,
      changeable: hit.changeable ? 1 : 0,
    };
    if (ext !== undefined) site.ext = ext;
    if (hit.timeout) site.timeout = hit.timeout;
    picked.push({ site, deadHosts: stats.deadHosts });
  }
  return { picked, dropped };
}

/* ---------- 主流程 ---------- */

log('1/4 下载 jar');
const keepJar = process.argv.includes('--keep-jar'); // 沿用仓库里已有的 jar，不重新下载
let jarBuf = null;
let jarUrl = '';
if (keepJar) {
  try {
    jarBuf = await fs.readFile(path.join(ROOT, cfg.jar.file));
    jarUrl = `仓库内现有 ${cfg.jar.file}`;
    log('  按 --keep-jar 沿用现有 jar');
  } catch { log(`  ${cfg.jar.file} 不存在，改为下载`); }
}
if (!jarBuf) {
  for (const url of cfg.jar.urls) {
    const r = await fetchBuffer(url, 120000);
    if (r.ok && r.buf.length > 100000) { jarBuf = r.buf; jarUrl = url; break; }
    log(`  失败：${url}（${r.err || 'HTTP ' + r.status}）`);
  }
}
if (!jarBuf) { console.error('jar 全部下载失败，终止'); process.exit(1); }
const jarMd5 = createHash('md5').update(jarBuf).digest('hex');
const jarClasses = jarSpiderClasses(jarBuf);
if (!jarClasses) { console.error('jar 里没有 classes.dex，无法确认支持哪些爬虫类，终止'); process.exit(1); }
await fs.mkdir(path.join(ROOT, path.dirname(cfg.jar.file)), { recursive: true });
await fs.writeFile(path.join(ROOT, cfg.jar.file), jarBuf);
log(`  ${jarUrl}\n  ${(jarBuf.length / 1048576).toFixed(2)} MB，md5 ${jarMd5}，爬虫类 ${jarClasses.size} 个`);

log('2/4 探测 CMS 接口');
const cms = await buildCmsSites();
log(`  可用 ${cms.alive.length} 个，剔除 ${cms.dropped.length} 个，超出上限 ${cms.overflow.length} 个`);

log('3/4 挑选并探测爬虫源');
const jarSites = await buildJarSites(jarClasses);
log(`  入选 ${jarSites.picked.length} 个，剔除 ${jarSites.dropped.length} 个`);

log('4/4 生成 tvbox.json');
const usedKeys = new Set();
const sites = [];
for (const r of cms.alive) {
  const label = cleanLabel(r.rawName) || new URL(r.api).hostname.replace(/^www\./, '').split('.')[0];
  sites.push({
    key: makeKey('采集', label, usedKeys),
    name: `采集｜${label}`,
    type: 1,
    api: r.api,
    searchable: 1,
    quickSearch: 1,
    filterable: 1,
    changeable: 1,
  });
}
for (const p of jarSites.picked) sites.push(p.site);

const out = {
  spider: `./${cfg.jar.file};md5;${jarMd5}`,
  sites,
};
if (cfg.parses?.length) out.parses = cfg.parses;
if (cfg.flags?.length) out.flags = cfg.flags;
const outText = JSON.stringify(out, null, 2) + '\n';
JSON.parse(outText); // 语法自检

// 结构校验
const problems = [];
const keys = new Set();
for (const s of sites) {
  if (keys.has(s.key)) problems.push(`key 重复：${s.key}`);
  keys.add(s.key);
  if (s.type === 3 && !jarClasses.has(s.api.slice(4))) problems.push(`${s.key} 的类 ${s.api} 不在 jar 里`);
  if (s.type === 1 && !/^https?:\/\//.test(s.api)) problems.push(`${s.key} 的 api 不是 http(s) 地址`);
}
for (const p of out.parses || []) {
  if (typeof p.url !== 'string' || typeof p.name !== 'string' || typeof p.type !== 'number') {
    problems.push(`解析接口格式不对：${JSON.stringify(p).slice(0, 60)}`);
  }
}
if (createHash('md5').update(await fs.readFile(path.join(ROOT, cfg.jar.file))).digest('hex') !== jarMd5) problems.push('jar 落盘后 md5 对不上');
if (problems.length) { console.error('校验失败：\n  ' + problems.join('\n  ')); process.exit(1); }

await fs.writeFile(path.join(ROOT, 'tvbox.json'), outText);

// 无 jar 版：只有 CMS 采集源和解析接口，盒子加载不了爬虫包时用
const cmsOnly = { sites: sites.filter(s => s.type === 1) };
if (cfg.parses?.length) cmsOnly.parses = cfg.parses;
if (cfg.flags?.length) cmsOnly.flags = cfg.flags;
await fs.writeFile(path.join(ROOT, 'tvbox-cms.json'), JSON.stringify(cmsOnly, null, 2) + '\n');

/* ---------- 报告 ---------- */

const md = [];
md.push('# 接口探测报告', '', `生成时间：${new Date().toISOString()}`, '');
md.push(`- jar：\`${cfg.jar.file}\`，md5 \`${jarMd5}\`，来自 ${jarUrl}`);
md.push(`- 站点合计 ${sites.length} 个：CMS 采集 ${cms.alive.length} 个，jar 爬虫 ${jarSites.picked.length} 个`);
md.push(`- 解析接口 ${out.parses?.length || 0} 个（来自 sources.json，服务端无法验证，需在 App 里试）`, '');
md.push('## CMS 采集接口', '', '| 名称 | 接口 | 分类数 | 搜索 | 分类响应 | 备注 |', '| --- | --- | --- | --- | --- | --- |');
for (const r of cms.alive) {
  const s = sites.find(x => x.type === 1 && x.api === r.api);
  const note = r.pinned ? (r.ok ? '固定收录' : `固定收录，探测未通过：${r.err}`) : '—';
  md.push(`| ${s.name} | ${r.api} | ${r.classes ?? '—'} | ${r.searchOk ? `有结果（${r.searchMs}ms）` : '无结果'} | ${r.ms ?? '—'}ms | ${note} |`);
}
md.push('', '## jar 爬虫源（已通过探测）', '', '| 名称 | 类 | 搜索 | 被剔除的备用站 |', '| --- | --- | --- | --- |');
for (const p of jarSites.picked) {
  md.push(`| ${p.site.name} | ${p.site.api} | ${p.site.searchable ? '是' : '否'} | ${p.deadHosts.length ? p.deadHosts.join('、') : '—'} |`);
}
md.push('', '## 剔除的源', '', '| 类 | 名称关键词 | 原因 |', '| --- | --- | --- |');
for (const d of jarSites.dropped) md.push(`| ${d.cls} | ${d.name || '—'} | ${d.reason} |`);
for (const r of cms.dropped) md.push(`| （CMS） | ${r.api} | ${r.err} |`);
if (cms.overflow.length) md.push('', `另有 ${cms.overflow.length} 个可用 CMS 接口因超出上限 ${cfg.cms.max} 未收录。`);
md.push('', '## 探测口径', '',
  '- CMS：请求 `?ac=list` 能返回分类列表才算通过；再搜「流浪地球」看有无结果。',
  '- 固定收录（`sources.json` 的 `cmsPinned`）：不管探测结果都写进配置，探测未通过时在备注里标出。',
  '- 爬虫源：类必须在 jar 里；ext 里列出的目标站点逐个请求，域名无响应或 5xx 视为不可达，全不可达则剔除该源。',
  '- 爬虫源的真实可用性只能在客户端里验证：域名可达不等于接口还在更新，播放失败时先在 App 里换源。',
  '');
await fs.writeFile(path.join(ROOT, 'report.md'), md.join('\n'));

log(`完成：${sites.length} 个站点 → tvbox.json，详见 report.md`);
