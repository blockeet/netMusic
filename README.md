# netMusic

一个计划基于 [MusicFree](https://github.com/maotoumao/MusicFree) 二次开发的 Android 音乐播放器。目标是保留现有音源插件和本地歌单，让插件能增加页面入口，并减小不同录音之间的音量落差。

**当前阶段为设计评审。** 本仓库尚未导入 MusicFree 应用源码，没有可安装的客户端。netMusic 由 blockeet 独立维护，与 MusicFree 官方发行版分开发布。

## 设计入口

阅读 [《netMusic 客户端架构与插件扩展设计》](design/architecture.md)，了解哪些模块直接沿用、哪些接口要改，以及如何用 B 站音源和 QQ 歌单验证兼容性。

[首版分阶段开发计划](design/development-plan.md) 按 M0–M5 列出 Android 16 及以上客户端的实施顺序、任务卡和验收方法，涵盖系统选卡与 USB 独占播放。

| 使用场景 | 设计决定 |
| --- | --- |
| 搜歌、建歌单、保存歌词、缓存播放 | 沿用 MusicFree 的播放器、媒体标识和本地存储 |
| 首页出现「导入 QQ 歌单」，播放页能查看 B 站原视频 | 插件声明入口和页面内容，客户端渲染并处理用户操作 |
| 同一歌单内切歌时忽大忽小 | 音源提供当前录音的响度，播放器对每次播放单独计算和应用增益 |

## 来源与许可

选定的代码基线为猫头猫（maotoumao）及 MusicFree 贡献者维护的 [MusicFree v1.0.1](https://github.com/maotoumao/MusicFree/tree/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2)。原项目地址为 [github.com/maotoumao/MusicFree](https://github.com/maotoumao/MusicFree)。

netMusic 客户端采用 [GNU Affero General Public License 第 3 版（AGPL-3.0-only）](LICENSE)。[来源与变更声明](NOTICE.md) 记录了基线、实际引入范围、原始 MIT 声明的适用范围，以及随应用和源码发布时需要保留的信息。
