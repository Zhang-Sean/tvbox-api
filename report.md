# 接口探测报告

生成时间：2026-12-30T13:47:29.406Z

- jar：`jar/spider.jar`，md5 `551f688cb0134219eb6bb5a56ee18d5c`，来自 仓库内现有 jar/spider.jar
- 站点合计 60 个：CMS 采集 15 个，jar 爬虫 45 个
- 解析接口 5 个（来自 sources.json，服务端无法验证，需在 App 里试）

## CMS 采集接口

| 名称 | 接口 | 分类数 | 搜索 | 分类响应 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 采集｜无尽 | https://api.wujinapi.com/api.php/provide/vod | 63 | 有结果（103ms） | 245ms | — |
| 采集｜星光4K | https://xkykmovie.com/api/maccms | 4 | 有结果（144ms） | 294ms | — |
| 采集｜量子 | https://lzzyapi.com/api.php/provide/vod | 40 | 有结果（218ms） | 369ms | — |
| 采集｜火狐采集 | https://hhzyapi.com/api.php/provide/vod | 48 | 有结果（197ms） | 373ms | — |
| 采集｜虎牙采集 | https://www.huyaapi.com/api.php/provide/vod/from/hym3u8 | 44 | 有结果（502ms） | 434ms | — |
| 采集｜非凡 | http://ffzy.tv/api.php/provide/vod | 31 | 有结果（262ms） | 462ms | — |
| 采集｜建安 | http://154.219.117.232:9981/jacloudapi.php/provide/vod | 21 | 有结果（2117ms） | 486ms | — |
| 采集｜百度 | https://api.apibdzy.com/api.php/provide/vod | 54 | 有结果（1845ms） | 513ms | — |
| 采集｜尤酷 | https://api.ukuapi88.com/api.php/provide/vod | 30 | 有结果（266ms） | 552ms | — |
| 采集｜360 | https://360zy.com/api.php/provide/vod | 51 | 有结果（391ms） | 848ms | — |
| 采集｜暴風 | https://apibfzy.com/api.php/provide/vod | 48 | 有结果（389ms） | 873ms | — |
| 采集｜魔都 | https://caiji.moduapi.cc/api.php/provide/vod | 42 | 有结果（345ms） | 879ms | — |
| 采集｜电影天堂 | https://api.dyttcj.com/api.php/provide/vod | 32 | 有结果（312ms） | 2214ms | — |
| 采集｜红牛资源 | https://www.hongniuzy2.com/api.php/provide/vod | 44 | 有结果（345ms） | 412ms | 固定收录 |
| 采集｜西瓜资源 | https://caiji.xgzyapi.com/api.php/provide/vod | — | 无结果 | 12ms | 固定收录，探测未通过：fetch failed |

## jar 爬虫源（已通过探测）

| 名称 | 类 | 搜索 | 被剔除的备用站 |
| --- | --- | --- | --- |
| 4K｜玩偶 | csp_Wogg | 是 | https://wogg.xxooo.cf、https://woggpan.xxooo.cf |
| 4K｜立播 | csp_Libvio | 是 | — |
| 4K｜指南 | csp_4KZhinan | 是 | — |
| 4K｜茉莉 | csp_HDmoli | 是 | — |
| 4K｜六维 | csp_New6v | 是 | — |
| 4K｜港湾 | csp_DianYingG | 是 | — |
| 4K｜搬运 | csp_BanYunDao | 是 | — |
| 4K｜爱盼 | csp_AiPan | 是 | — |
| 4K｜移动 | csp_Yidong4K | 是 | — |
| 4K｜即刻 | csp_Jike | 是 | — |
| 4K｜双星 | csp_ShuangXing | 是 | — |
| 4K｜卡卡 | csp_KKPan | 是 | — |
| 影视｜厂长 | csp_Czsapp | 是 | — |
| 影视｜金牌 | csp_Jpys | 否 | — |
| 影视｜爱看 | csp_Ikanbot | 是 | — |
| 影视｜看剧 | csp_KanJuAI | 否 | — |
| 影视｜懂片 | csp_DongPian | 否 | — |
| 影视｜星辰 | csp_XingChen | 否 | — |
| 影视｜旺旺 | csp_Wwys | 否 | — |
| 影视｜独播 | csp_Duboku | 否 | — |
| 影视｜瓜子 | csp_Gz360 | 否 | — |
| 影视｜1905 | csp_Web1905 | 是 | — |
| 影视｜三六零 | csp_SP360 | 否 | — |
| APP｜热播 | csp_AppRJ | 是 | — |
| APP｜一起 | csp_AppYQK | 是 | — |
| APP｜天鹅 | csp_AppTe | 是 | — |
| APP｜看么 | csp_KanJuMe | 是 | — |
| APP｜咕噜 | csp_Gulu | 是 | — |
| APP｜韩圈 | csp_Hxq | 是 | — |
| APP｜多多 | csp_YunDuo | 是 | — |
| APP｜剧圈 | csp_App99 | 否 | — |
| APP｜天堂 | csp_AppDrama | 是 | — |
| APP｜苹果 | csp_AppDrama | 是 | — |
| APP｜蓝鹰 | csp_AppQi | 是 | — |
| APP｜星梦 | csp_AppGet | 是 | — |
| 动漫｜微微 | csp_AnimeVivy | 是 | — |
| 动漫｜稀饭 | csp_AnimeXifan | 是 | — |
| 动漫｜巴士 | csp_AnimeBashi | 是 | — |
| 动漫｜吉里 | csp_AnimeGiri | 是 | — |
| 动漫｜花子 | csp_AnimeHuazi | 是 | — |
| 动漫｜漫国 | csp_AnimeGHG | 是 | — |
| 动漫｜番社 | csp_XBPQ | 否 | — |
| 磁力｜美剧迷 | csp_MeijuMi | 是 | — |
| 磁力｜迅雷吧 | csp_Xunlei8 | 是 | — |
| 发现｜新片 | csp_YGP | 否 | — |

## 剔除的源

| 类 | 名称关键词 | 原因 |
| --- | --- | --- |
| Pomo | — | ext.site 不可用：ext 里的站点全部不可达 |
| AppV7 | — | ext.host 不可用：ext 里的站点全部不可达 |
| JianPian | — | ext.site 不可用：ext 里的站点全部不可达 |
| （CMS） | https://jszyapi.com/api.php/provide/vod | 超时 |
| （CMS） | https://suonizy.com/api.php/provide/vod | fetch failed |
| （CMS） | http://c.小胡.icu/api.php/provide/vod | fetch failed |
| （CMS） | https://suoniapi.com/api.php/provide/vod | 超时 |
| （CMS） | http://ffzy1.tv/api.php/provide/vod | 超时 |
| （CMS） | https://lzizy1.com/api.php/provide/vod | 超时 |
| （CMS） | https://49zy1.com/api.php/provide/vod | fetch failed |
| （CMS） | https://www.feisuzyapi.com/api.php/provide/vod | 返回的不是 JSON |
| （CMS） | https://caiji.qhzyapi.com/api.php/provide/vod | fetch failed |
| （CMS） | https://kekezy1.com/api.php/provide/vod | fetch failed |
| （CMS） | https://app.bfzyapi.com/api.php/provide/vod | 超时 |
| （CMS） | https://mv.wogg.link/mv/vod | 返回的不是 JSON |
| （CMS） | http://tyyszy.com/api.php/provide/vod | 在 cms.deny 里，已排除 |
| （CMS） | https://api.juliang.live/api/provide/vod/ | 在 cms.deny 里，已排除 |
| （CMS） | https://api.zuidapi.com/api.php/provide/vod/ | 在 cms.deny 里，已排除 |
| （CMS） | https://taopianapi.com/cjapi/mc/vod/json.html | 在 cms.deny 里，已排除 |

## 探测口径

- CMS：请求 `?ac=list` 能返回分类列表才算通过；再搜「流浪地球」看有无结果。
- 固定收录（`sources.json` 的 `cmsPinned`）：不管探测结果都写进配置，探测未通过时在备注里标出。
- 爬虫源：类必须在 jar 里；ext 里列出的目标站点逐个请求，域名无响应或 5xx 视为不可达，全不可达则剔除该源。
- 爬虫源的真实可用性只能在客户端里验证：域名可达不等于接口还在更新，播放失败时先在 App 里换源。
