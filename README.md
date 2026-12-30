# 个人 TVBox / 影视仓接口

一份自己维护的单仓接口：十几个 CMS 采集接口 + 四十多个 jar 爬虫源（准确数量以 `report.md` 为准，每次构建会随站点存活情况略有变化），只用 TVBox 原版就支持的字段，TVBox、影视仓、OK影视都能直接填。

## 怎么用

1. 把这个目录推到你自己的 GitHub 仓库（**必须是公开仓库**，TVBox 拉取 raw 文件时没法带登录态）。
2. 打开 App → 设置 → 配置地址，填：

   ```
   https://raw.githubusercontent.com/<你的用户名>/<仓库名>/main/tvbox.json
   ```

   国内 raw 不稳时换备用地址（jsdelivr）：

   ```
   https://cdn.jsdelivr.net/gh/<你的用户名>/<仓库名>@main/tvbox.json
   ```

3. 确定后 App 会自动重启，首页出现站点列表即成功。

想先在局域网里试，可以在本目录执行 `python -m http.server 8000`，然后填 `http://<电脑的局域网IP>:8000/tvbox.json`。

## 目录

| 路径 | 作用 |
| --- | --- |
| `tvbox.json` | 产物，App 里填的就是它 |
| `jar/spider.jar` | 全局爬虫包（`type:3` 的源靠它），由脚本从上游下载并校验 md5 |
| `src/sources.json` | 构建输入：jar 地址、上游配置、爬虫源白名单、数量上限 |
| `src/build.mjs` | 构建脚本，探测并生成 `tvbox.json` 和 `report.md` |
| `report.md` | 最近一次探测结果：哪些源通过、哪些被剔除、为什么 |
| `.github/workflows/update.yml` | 每天自动重跑构建并提交 |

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

## 自动更新

`.github/workflows/update.yml` 每天北京时间 03:00 重跑构建并提交。推上 GitHub 后到 Actions 页面确认工作流已启用（fork 的仓库默认关闭）。

## 合规提示

接口里的采集站和爬虫源都是第三方公开资源，内容版权和可用性由各自维护者负责。本仓库只做聚合与技术验证，仅供个人学习研究，请勿用于商业用途或公开分发。
