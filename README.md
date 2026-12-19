# netMusic

一个计划基于 [MusicFree](https://github.com/maotoumao/MusicFree) 二次开发的 Android 音乐播放器。目标是保留现有音源插件和本地歌单，让插件能增加页面入口，并减小不同录音之间的音量落差。

## 当前进度

已导入 MusicFree v1.0.1 源码。M0 的补充验证和 M1 的插件页面、歌单导入在 `codex/m0-m1` 分支上。跨安装恢复和 QQ 歌单点播的已知问题仍保留。详见 [M0 验证记录](design/verification/m0.md) 和 [M1 验证记录](design/verification/m1.md)。

已落地的部分：

- **独立应用身份**：Android 应用 ID 为 `io.github.blockeet.netmusic`，最低 Android 16（API 36），外部链接使用 `netmusic://app/...` 与 `netmusic://install/...`，使用 netMusic 应用图标和启动图。内部保留上游 Kotlin 命名空间、`MusicFreeSpecs` 与内部占位 URI。
- **来源与许可**：关于页区分维护者与上游 MusicFree；保留上游署名、原始链接和 MusicFree 使用约定；内置离线可读的 GNU AGPL 第 3 版全文、第三方许可与当前版本对应源码入口。
- **更新渠道**：不再请求上游更新清单，也不自动下载上游发行包；手动「检查更新」打开本项目发行页。在 netMusic 自有更新清单建立前，没有自动更新提示。
- **调试签名**：不再引用或跟踪 `debug.keystore`，调试构建使用本机默认调试签名；正式签名配置仍在仓库外。

已通过的本地检查（2026-12-15）：`npx tsc --noEmit`、`npm run lint`（0 error，保留 7 条上游 warning）、`npm run depcruise`、`npx jest --ci --runInBand`（171 个测试文件、3025 条用例）、`npm run licenses:js`（打包 Android / iOS 并校验 142 个 JS 包），以及 Android 的 `:app:generateCodegenArtifactsFromSchema :app:testDebugUnitTest :app:assembleDebug`（10 个 JVM 测试文件 / 42 条用例，5 个 debug APK）。`apkanalyzer` 核对 APK 的应用 ID 为 `io.github.blockeet.netmusic`，minSdk / targetSdk 均为 36。详细记录与后续项见 [M0 验证记录](design/verification/m0.md)。

2026-12-16 在 API 36 模拟器上验证了全新安装、本地播放控制、B 站音频和歌词缓存，以及 QQ 歌单导入与去重。两份 0.2.0 插件分别安装测试。卸载重装后恢复备份会跳过本地歌曲，部分 QQ 曲目取源不稳定。实际出声、API 35 拒装、更高 API 回归、完整 `npm run licenses`、release 构建和干净检出复建仍待验证。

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

netMusic 由 blockeet 独立维护，与 MusicFree 官方发行版分开发布。客户端采用 [GNU Affero General Public License 第 3 版（AGPL-3.0-only）](LICENSE)。[来源与变更声明](NOTICE.md) 记录了基线、实际引入范围、原始 MIT 声明的适用范围、已做的修改，以及随应用和源码发布时需要保留的信息。
