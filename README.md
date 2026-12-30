# 个人 TVBox / 影视仓接口

一份自己维护的单仓接口：十几个 CMS 采集接口 + 四十多个 jar 爬虫源（准确数量以 `report.md` 为准，每次构建会随站点存活情况略有变化），只用 TVBox 原版就支持的字段，TVBox、影视仓、OK影视都能直接填。

## 怎么用

1. 打开 App → 设置 → 配置地址，填：

   ```
   https://raw.githubusercontent.com/Zhang-Sean/tvbox-api/main/tvbox.json
   ```

   国内 raw 不稳时换备用地址（jsdelivr）：

   ```
   https://cdn.jsdelivr.net/gh/Zhang-Sean/tvbox-api@main/tvbox.json
   ```

2. 确定后 App 会自动重启，首页出现站点列表即成功。

想先在局域网里试，可以在本目录执行 `python -m http.server 8000`，然后填 `http://<电脑的局域网IP>:8000/tvbox.json`。

## 目录

| 路径 | 作用 |
| --- | --- |
| `tvbox.json` | 产物，App 里填的就是它 |
| `tvbox-cms.json` | 无 jar 版：只有 CMS 采集源和解析接口，盒子加载不了爬虫包时用 |
| `jar/spider.jar` | 全局爬虫包（`type:3` 的源靠它），由脚本从上游下载并校验 md5 |
| `src/sources.json` | 构建输入：jar 地址、上游配置、爬虫源白名单、数量上限 |
| `src/build.mjs` | 构建脚本，探测并生成 `tvbox.json` 和 `report.md` |
| `src/check.mjs` | 健康检测脚本：跑通"分类 → 搜索 → 播放地址 → 分片测速"，输出 `check-report.md` |
| `report.md` | 最近一次探测结果：哪些源通过、哪些被剔除、为什么 |
| `check-report.md` | 最近一次健康检测：每个采集源能否播、首帧、下载速度、视频码率 |

## 怎么改

改 `src/sources.json`，然后 `node src/build.mjs`（需要 Node 18+，无其他依赖）。

- **加一个 CMS 采集接口**：往 `cmsExtra` 里加接口地址（如 `https://xxx.com/api.php/provide/vod`）。脚本会探测它能不能返回分类列表、搜索有没有结果，通过才收录。
- **加一个爬虫源**：往 `jarSites.pick` 里加一行 `{ "cls": "类名", "name": "上游名称里的关键词", "group": "分组" }`。类名必须是 `jar/spider.jar` 里有的（脚本会核对，没有就剔除并写进报告）。
- **改收录数量**：调 `cms.max`。
- **换 jar**：改 `jar.urls`，脚本会重新算 md5。

## 探测口径与局限

- CMS 接口：请求 `?ac=list` 能返回分类列表才算通过，再搜「流浪地球」看有无结果，按响应时间排序。这只能证明接口在响应，不能保证每部片都能播。
- 爬虫源：类必须在 jar 里；`ext` 里列出的目标站点逐个请求，域名无响应或返回 5xx 视为不可达，全不可达就剔除该源，个别挂掉的备用站会被自动删掉。**域名可达不等于接口还在更新**，爬虫源的真实可用性只能在 App 里验证，播不了就先换源。
- 爬虫包和爬虫源都来自第三方公开项目，本仓库不维护它们，失效时上游更新后重跑构建即可。

## 盒子加载不了 jar 时

4K / APP / 动漫 / 磁力 / 发现这些爬虫源要下载并加载 `jar/spider.jar`；CMS 采集源不需要。如果切换到爬虫源时提示"从缓存加载 jar 失败"，说明盒子没能加载爬虫包：

1. 先在 App 设置里清除缓存，再切一次爬虫源，让它重新下载。
2. 还是不行就用无 jar 版地址（只有采集源和解析接口，不依赖 jar）：

   ```
   https://gh-proxy.com/https://raw.githubusercontent.com/Zhang-Sean/tvbox-api/main/tvbox-cms.json
   ```

TVBox / 影视仓都支持添加多个配置地址，两个都加上，需要时切换。

## 解析接口与切线路

- 配置里有 5 个解析接口，只在播放地址不是直链时才会用到（采集站的分享页、B站/爱奇艺/腾讯/优酷/芒果正片页）。它们靠客户端 WebView 嗅探，服务端验证不了，是否可用要在 App 里试；失效时在 App 里换解析，或从 `src/sources.json` 的 `parses` 里删掉。
- 部分采集站第一条线路是分享页、第二条才是直链（量子、非凡、尤酷、电影天堂、火狐）。App 里点开播不了时，先在播放页切换线路。
- "建安"这个源全部线路都是 B站/爱奇艺/优酷/芒果/腾讯 的正片页，只能靠解析接口，解析失效就播不了。

## 在手机上发 issue 更新（手机浏览器直接可用）

打开这个链接，勾选选项，点 "Submit new issue"，1–2 分钟后 issue 里会收到回复并自动关闭：

https://github.com/Zhang-Sean/tvbox-api/issues/new?template=update.yml

| 勾选项 | 作用 |
| --- | --- |
| 更新爬虫包 jar | 勾：重新下载 jar；不勾：沿用仓库里现有的 jar |
| 跑健康检测 | 勾：顺便实测每个采集源能否播放（多约 3 分钟） |
| 不推送 | 勾：只生成报告，仓库不变；不勾：推送回仓库 |

什么都不勾就是"沿用现有 jar、不跑健康检测、推送回仓库"。只有仓库主人用这个表单发的 issue 才会触发，其他人发的不会跑。

## 在手机上手动更新

打开这个链接，点 "Run workflow"，选好选项后点运行，1–2 分钟就自动重建并推送：

https://github.com/Zhang-Sean/tvbox-api/actions/workflows/update.yml

| 选项 | 作用 |
| --- | --- |
| update_jar | 开：同时更新爬虫包 jar；关（默认）：沿用仓库里现有的 jar |
| run_check | 开：顺便跑健康检测（多花约 3 分钟），结果写进 `check-report.md` |
| push | 开（默认）：把结果推送回仓库；关：只生成报告，仓库不变 |

推送后 App 里重新加载配置地址即可（TVBox 一般要重进配置或重启 App）。GitHub 手机 App 的 Actions 页面也能触发。

## 手动更新

源失效后在本地跑 `node src/build.mjs`，确认 `report.md` 里剔除的源符合预期；想看每个源实际能不能播、流畅度如何，再跑 `node src/check.mjs`。然后提交推送：

```
git add -A && git commit -m "更新接口" && git push
```

仓库必须是公开的，TVBox 拉取 raw 文件时没法带登录态。

## 合规提示

接口里的采集站和爬虫源都是第三方公开资源，内容版权和可用性由各自维护者负责。本仓库只做聚合与技术验证，仅供个人学习研究，请勿用于商业用途或公开分发。
