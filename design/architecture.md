# netMusic 客户端架构与插件扩展设计

**设计稿 0.4 · 2026-12-15 · Android 16 及以上（API 36+）**

**netMusic 是基于 MusicFree 的独立下游项目。** 首版沿用其播放器、媒体库和 CommonJS 音源插件机制。netMusic 独立管理应用身份、用户数据、插件接口和发布版本。首次安装从空媒体库和默认设置开始，不要求从 MusicFree 迁移数据或兼容其备份格式。

插件可以声明页面入口。播放页由宿主提供「音频输出」，支持跟随系统、指定外接 USB 声卡或 DAC，以及 USB 独占播放。普通播放可按实际音轨调整响度，独占播放按原采样率输出并停用音效。关闭页面扩展不影响搜歌、播放或选择声卡。

首版优先保证搜对歌、按预期顺序导入、通过选定设备播放正确的录音。能用现有接口和页面状态解决的问题就沿用现有机制。低频中断若可由用户重新选择或重试恢复，说明影响和恢复办法，不为此增加后台任务。具体取舍见[评审记录](#评审取舍与提交说明)。

本稿用于确定实现边界。文中上游路径均相对于 [MusicFree v1.0.1 源码树](https://github.com/maotoumao/MusicFree/tree/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2)，新增路径与接口均为设计。实际引入记录见[来源与变更声明](../NOTICE.md)。

[使用场景](#1-首版怎样使用) · [架构取舍](#2-代码基线与架构取舍) · [页面扩展](#3-插件如何扩展页面) · [音轨与缓存](#4-歌单里的歌曲与实际播放的音轨) · [音量平衡](#5-音量平衡与音频输出) · [独立声卡](#53-独立声卡播放) · [升级与回退](#6-代码引入升级与回退) · [验收](#7-实施顺序与验收) · [评审取舍](#评审取舍与提交说明) · [开源与发布](#8-开源与发布检查)

## 1. 首版怎样使用

| 用户任务 | 入口与结果 | 遇到问题时 |
| --- | --- | --- |
| 用歌名找 B 站音频 | 搜索 → 单曲。先搜音乐区，首屏无合适结果或遇到临时网络故障时搜全站，翻页保持同一范围。切至「歌手」可找 UP 主并浏览投稿 | 记录临时故障。鉴权失败、限流或平台拒绝访问时立即提示。空间备用搜索仅显示投稿人 MID 一致的结果 |
| 建立自己的歌单 | 歌曲菜单 → 添加到歌单。可新建、排序、移除。BV 链接可以导入全部分 P，也可以用 `?p=2` 导入单曲 | 不向平台账号写入收藏。重复导入按媒体标识去重 |
| 导入 QQ 音乐公开歌单 | 首页 → 导入 QQ 歌单 → 粘贴公开链接 → 选择目标并预览 → 确认。显示收到、目标已有、预计新增和最终新增的曲目数。新歌单保留来源顺序，已有歌单保留用户排序 | 取消预览不写库。点播才查找 B 站音轨，版本不符时提示未匹配，保留曲目供重试。导入失败时明确告知已完成的步骤 |
| 听歌、看歌词 | 播放页保留封面与歌词。匹配过的歌词优先读本地。实际音源提供有效链接时可「查看原视频」 | 地址失效时换线路或重新解析。歌词请求失败单独提示，不阻断播放。缓存片段不承诺整首离线 |
| 减小切歌音量差 | 侧边栏 → 设置 → 播放 → 音量平衡。播放工具菜单显示当前录音的响度和实际补偿值 | 未取得可靠数据时显示「本曲无响度数据」，保持用户原音量 |
| 使用外接声卡 | 播放页 → 音频输出 → 系统输出 → 选择 USB 声卡或 DAC。可随时改回「跟随系统」 | 未确认路由时显示「等待确认」。系统未采用所选设备时暂停并提示实际输出 |
| 使用原采样率和 Bit-perfect 播放 | 音频输出 → USB 独占 → 选设备并授权 → 调低硬件音量并确认 → 播放。显示当前输出格式与校验状态 | 授权被拒、设备占用、格式不支持或拔出时保持暂停，由用户选择重试或切回系统输出 |

**范围限制。** Android 客户端最低支持 [Android 16（API 36）](https://developer.android.com/tools/releases/platforms)。首版验证手机竖屏和横屏，并保留上游平板布局。其他原生平台保持接口兼容，不宣称已适配。客户端不内置具体平台音源、不代管账号、不提供付费内容访问。B 站和 QQ 插件继续独立安装。跨平台匹配依赖标题、歌手和时长等信息，仍可能误判。播放页应能辨认实际来源。

## 2. 代码基线与架构取舍

选定 [v1.0.1](https://github.com/maotoumao/MusicFree/releases/tag/v1.0.1)（`7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2`）。已有插件在该版验证过安装、歌单、播放和部分缓存路径。调研时的 master 为 `831d6eda`，包含后续播放器与布局改动。首次导入固定到标签，后续单独评估[两者差异](https://github.com/maotoumao/MusicFree/compare/v1.0.1...831d6eda5ae2d03b801589717373ebf2211e7218)，避免把基线变化和新功能故障混在一起。

| 子系统 | 沿用的上游实现 | netMusic 的决定与理由 |
| --- | --- | --- |
| 工程与依赖 | React Native 0.88.1 新架构、React 19、TypeScript、Expo CLI、手工维护的原生工程 | 保留现有构建方式和依赖边界。首版不引入 Cordis 运行时，避免为少量扩展点额外维护第二套加载器 |
| Android 版本 | [上游 Gradle 配置](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/build.gradle#L2-L7) 将最低 API 设为 24，目标 API 为 36，编译 API 为 37 | netMusic 将 `minSdkVersion` 提升至 36，保留 `targetSdkVersion = 36` 和 `compileSdkVersion = 37`，不设系统版本上限。新增功能直接使用 API 36 已提供的接口 |
| 服务装配 | [`src/app/container.ts`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/app/container.ts)、`app/bootstrap` | 继续在组合根构造服务。扩展注册表只依赖插件状态和能力描述，音量策略经构造注入播放器，禁止核心模块相互运行时深层导入 |
| 数据和界面 | Jotai、TanStack Query、MMKV、主题、三语文案、已有横竖屏布局 | 界面只订阅所需数据。插件提供结构和内容，宿主复用媒体行、列表、弹窗及无障碍标签 |
| 媒体与歌单 | [`core/playlist`](https://github.com/maotoumao/MusicFree/tree/v1.0.1/src/core/playlist)、`core/mediaMeta`、历史、本地扫描、备份恢复 | 用 `platform + id` 标识曲目。导入复用建单、排序和增量添加接口。存储和备份格式由 netMusic 独立维护 |
| 插件运行 | [`core/plugin`](https://github.com/maotoumao/MusicFree/tree/v1.0.1/src/core/plugin) 的安装、哈希、版本检查和懒加载 | 在元数据中缓存可选页面声明。未声明 UI 的插件可独立提供音源，新增能力失效只撤销相关入口 |
| 播放与恢复 | [`core/player`](https://github.com/maotoumao/MusicFree/tree/v1.0.1/src/core/player) 队列、当前曲与下一曲双槽、按需解析，Android Media3、通知和蓝牙控制 | JS 继续持有队列。音源解析保留响度，普通播放按 `slotId` 应用增益。插件不能直接写系统音量 |
| 声卡与音频输出 | [`AudioEngine.kt`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/app/src/main/java/fun/upup/musicfree/audio/AudioEngine.kt#L326-L380) 的 ExoPlayer、媒体会话、音频焦点和耳机拔出处理 | 单个播放器共用解码、队列、缓存和通知。系统输出使用 AudioTrack，USB 独占使用独立的 Media3 音频输出端。选设备和申请 USB 权限归宿主所有 |
| 歌词与缓存 | [歌词文件仓库](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/lyric/fileStore.ts)、[地址缓存](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceCache.ts)、Android 播放缓存 | 沿用过期和容量规则。重新匹配时一并撤销旧地址与未完成的解析请求，按实际音轨区分音频片段和响度 |
| 应用身份与更新 | [关于页](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/pages/about/index.tsx)、第三方声明和错误日志框架 | 新名称、图标、应用 ID、深链、签名、反馈与更新渠道。保留 MusicFree 署名和二次开发说明，禁用指向上游发行包的自动更新 |

### 运行时关系

```mermaid
flowchart TB
    P["独立安装的 CommonJS 插件"] --> M["PluginManager · 安装、元数据、懒加载"]
    M -->|可选 UI 声明| R["扩展注册表"]
    R -->|可见入口和页面结构| U["首页、播放页、设置、扩展页"]
    U -->|用户触发| D["宿主动作分发与校验"]
    D -->|按所属插件调用| M
    D -->|确认后写入| L["本地歌单"]
    D -->|选曲| Q["播放器队列与双槽"]
    Q --> S["SourceResolver 与 SourceCache"]
    S -->|请求实际音源| M
    S -->|地址、请求头、可选响度| A["当前加载的音频源"]
    E["音量平衡设置"] --> G["宿主计算增益"]
    A --> G
    A --> N["Android Media3 播放与解码"]
    O["宿主选择输出设备和模式"] --> N
    N -->|系统输出| T["AudioTrack · 系统默认或指定声卡"]
    G -->|按 slotId 绑定| T
    N -->|独占时直送 PCM| X["USB Audio · 原采样率"]
```

图中箭头表示数据或动作流。**UI 插槽**是页面预留位置，**播放槽**是当前曲和下一曲的加载记录，两者没有共享标识。关闭页面、切换主题或禁用 UI 扩展都不能重建播放队列。输出设备属于整个播放会话，预加载下一曲不能改变当前声卡、采样率或增益。

### 错误如何传递

以下规则适用于 netMusic 新增或修改的路径。沿用上游的错误日志服务，不为此重写无关模块。

- **区分无结果和失败。** 请求成功后没有歌曲、没有合适录音或确实无词，才显示相应空态。遇到超时、访问受限、响应格式错误或写入失败，当前层无法处理时立即向上抛出。用户发起的操作在界面上说明失败步骤和可执行的下一步。
- **在能处理错误的地方捕获。** 允许切换备用地址、保留导入预览、退回原生界面等明确恢复动作。捕获后保留原始原因并向调用方报告，或在恢复前记录诊断信息。禁止空 `catch`，禁止用空列表、`null` 或成功提示掩盖异常。正常取消、已被替换的请求结果无需报错。
- **记录必要上下文。** 记录所属插件、操作、失败阶段和脱敏后的错误原因。缓存写盘失败但内存可用时可以继续播放，并记录写盘失败。调试输出也遵循第 6 节的隐私约束，避免原样打印插件参数或异常中的请求内容。

## 3. 插件如何扩展页面

采用 [Cordis 论文](https://arxiv.org/abs/2608.25512) 中的依赖声明与副作用清理原则，参考 [DeepSeek Harness 的 Slots](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/slots.zh.md) 由页面定义扩展位置。MusicFree 已有插件管理、懒编译和固定路由。首版只新增**声明、注册表、渲染器**三部分。

### 3.1 页面与操作

| 拟开放位置 | 可以增加什么 | 宿主负责什么 |
| --- | --- | --- |
| `home.shortcuts` | 「B 站音乐」「导入 QQ 歌单」等快捷入口 | 保留原生入口顺序，扩展项放在独立区域，首屏不因展示入口而请求网络 |
| `player.actions` | 查看当前音源的原视频、打开该插件的详情页 | 只展示与当前曲目或实际音源相关的动作。「查看原视频」须有当前播放槽的有效 `publicUrl`，点击时再次核对。缺少信息时隐藏该动作 |
| `settings.sections` | 插件自己的偏好和说明 | 只编辑该插件已有的用户变量。全局播放设置、来源声明、权限与卸载入口由宿主独占 |
| `pages` | 命名的独立页面，支持文字、搜索框、媒体列表、UP 主列表及歌单导入预览 | 在 [RootNavigator](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/app/navigation/RootNavigator.tsx) 仅增一个 `ExtensionPage` 路由，统一处理返回、错误、空态和横屏 |

用户在插件管理中可单独关闭某个插件的页面扩展，保留音源方法。首页换肤、替换整个播放页、第三方 React Native 组件以及运行任意插件回调的 `apply(ctx)` 推迟评估。先验证常用任务是否可通过宿主组件完成。

### 3.2 最小协议

以下 JSON 是 QQ 插件在现有 `module.exports` 上增加的页面声明示例。原有 `platform`、`importPlaylist`、`getMediaSource` 和 `getLyric` 继续保留。平台名不改。第 4 节的取源选项单独读取和校验，不依赖此声明。

```json
{
  "netMusic": {
    "ui": {
      "version": 1,
      "requires": ["importPlaylist"],
      "entries": [
        {
          "slot": "home.shortcuts",
          "id": "qq-import",
          "title": "导入 QQ 歌单",
          "action": { "type": "openPage", "page": "import" }
        }
      ],
      "pages": [
        {
          "id": "import",
          "title": "导入 QQ 歌单",
          "sections": [
            { "type": "playlistImport", "method": "importPlaylist" }
          ]
        }
      ]
    }
  }
}
```

1. **安装。** 在 [插件安装流程](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/plugin/index.ts) 读取静态声明，校验版本、类型、长度、嵌套深度、重复 ID、页面引用与所需方法。仅保存清洗后的数据和对应源码哈希。未声明 UI 时按普通音源插件处理。宿主在 `env.capabilities` 增加可选能力标识，声明本身不依赖用户变量或网络。
2. **启用。** 注册表按 `(platform, entryId)` 和 `(platform, pageId)` 隔离名称。入口按用户插件顺序、声明顺序排列。来自不同插件的同名页可以共存。缺少依赖或声明无效时停用该插件的 UI，解释原因，保留通过原校验的音源功能。
3. **打开。** 路由只携带所属平台与页 ID。宿主解析声明，用原生组件渲染。用户提交链接后，分发器检查插件仍启用、方法已声明、操作获授权，再经 [`PluginMethods`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/plugin/methods.ts) 调用所属插件。无须在启动时重新执行所有插件源码。
4. **提交。** 宿主预览导入结果，确认后按第 3.4 节写入本地歌单。提交期间禁用重复确认。
5. **更新或撤销。** 新包安装失败时报告原因，保留旧版本及其页面。安装成功才切换版本，UI 声明单独校验。每次激活分配新代次，页面请求绑定平台、源码哈希和代次。禁用、卸载或切换版本时撤销旧订阅和入口，取消能取消的请求，丢弃旧代次结果。失效页面返回原生页面，已写入的歌单保留。具体行为见第 6.2 节。

### 3.3 可信边界

新增 `src/core/plugin/uiRegistry.ts` 管理纯数据，`src/widgets` 提供统一渲染与动作入口，`src/pages/extension` 只装配页面。使用现有主题令牌与本地化资源。插件提供的文案按纯文本处理，按钮标出来源。第三方 UI 不能遮盖系统确认框、伪装成宿主设置、索取凭据或直接获取文件句柄。打开外部链接前由宿主验证 HTTPS 目标并显示域名。

每个扩展区域有独立错误边界。遇到未知组件、渲染异常或接口超时时说明原因并记录日志，可退回原生界面，设置中保留「关闭全部页面扩展」入口。**现有 [CommonJS 执行环境](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/plugin/sandbox.ts) 会在同一 JS 运行时执行插件源码。** 限制声明能降低界面风险，无法隔离恶意代码或中断同步死循环。安装前提示来源风险，页面扩展按用户选择启用。强隔离执行环境另行设计。

### 3.4 QQ 歌单预览与提交

**统计以插件返回的曲目为准。** 沿用 `importPlaylist`。QQ 插件返回前已过滤无效项并按 ID 去重，[宿主](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/plugin/normalizer.ts#L458-L464)也会过滤无效 ID。预览按 `platform + id` 与目标歌单比较，省略无法统计的来源端过滤数。链接无效时提示检查链接，读取失败时报告原因。成功返回空数组时显示「没有可导入的曲目」。

例如来源为 A、A、无效项、B、C，插件返回 A、B、C，目标已有 B。预览显示「收到 3 首，目标已有 1 首，预计新增 2 首」。确认后按实际写入结果显示新增数，即使目标在预览后发生变化也不沿用预估值。

| 目标 | 确认后的操作 | 失败后如何继续 |
| --- | --- | --- |
| 新歌单 | 调用 [`createLocalPlaylist`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/playlist/index.ts#L318-L346) 取得空歌单 ID，在当前页面保留该 ID。用 `setLocalPlaylistMusicSortMode` 设为 `Manual`，再按来源顺序一次性调用 `addMusicToLocalPlaylist` | 建单失败可重试建单。建单后排序或加歌失败，提示「歌单已创建」和失败步骤，在当前页复用该 ID，从失败步骤重试 |
| 已有歌单 | 直接调用 [`addMusicToLocalPlaylist`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/playlist/index.ts#L514-L529) 批量添加，沿用目标的去重和排序规则，不覆盖原曲目 | 报告错误并保留预览，可重新选择目标或重试添加 |

[默认排序](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/config/types.ts#L194)为 `addedAtDesc`，会[反转同批歌曲](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/playlist/musicCollection.ts#L250-L265)。手动排序只用于本次新建的导入歌单。确认写入前离开页面不建单。写入中断后不自动删单，也不跨重启保存导入进度。

## 4. 歌单里的歌曲与实际播放的音轨

同一首 QQ 歌曲的原视频下架后，重新匹配可能找到另一位 UP 主上传的同一录音。歌单中的名称、收藏和原曲歌词保持稳定，音频片段、响度和原视频链接随实际音轨更新。若只找到现场版等冲突版本，保留原曲并提示未匹配。为此区分三种身份。

| 身份 | 示例 | 用途和有效期 |
| --- | --- | --- |
| 歌单曲目 | `QQ 歌单·哔哩哔哩 + qq-<mid>` | 沿用 `platform + id`，用于收藏、去重、历史、原曲歌词及手动关联。切换音源不改身份 |
| 解析到的音轨 | `bilibili + BV号 + CID + 实际音质` | 由实际解析结果确定。相同 BV 的不同分 P 独立。地址过期可重取，签名 URL 不充当长期标识 |
| 本次加载 | `slotId` | 由播放器分配，连播同一首也重新分配。只用于当前曲、预加载和回调归属，不持久化 |

### 4.1 两个现有插件的适配

- **哔哩哔哩·听歌** 保留第 1 P 使用 BV 号、其他分 P 使用 `BV号-CID` 的现有 ID。新增页面可复用 `search` 和 `getArtistWorks`。普通搜索保留标题排序，UP 主与原唱分开看待。播放时取得实际 CID 后再取响度。
- **QQ 歌单·哔哩哔哩** 解析分享链接只向 QQ 发送歌单编号，导入时不逐首搜索 B 站。点播时按歌名、歌手、时长和版本筛选，音乐区不匹配再查全站。对同名异曲、独唱与合唱、现场与录音室版冲突，保留未匹配状态。仍可单独安装，无须同时安装 B 站插件。
- **后续平台** 新增独立的公开歌单解析器，将原平台曲目转换为相同的匹配输入。匹配策略与 B 站取流逻辑在插件工程中共享，构建为独立文件。客户端不识别平台私有接口。

**QQ 曲目匹配失败后不自动播放相似歌曲。** 上游开启自动换源后，[解析器](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceResolver.ts#L372-L383)可能通过其他插件接受[歌名相同但歌手不同的候选](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/utils/media.ts#L225-L239)。新版 QQ 插件在定义中声明 `netMusic.allowSimilarFallback: false`。宿主从曲目所属插件的元数据读取此项，关闭该曲目的跨插件相似歌搜索，保留同一录音的音质和线路回退。该约束独立于 UI 开关，不增加匹配模式选择页。缺省时沿用上游设置。

拟在 `getMediaSource` 的返回值增加可选的 `netMusic.resourceId`，由插件提供能区分实际录音的稳定 ID，宿主再附加实际解析插件的平台和命中音质。B 站插件可用 BV 与 CID 组合，QQ 插件原样保留匹配到的资源身份。允许原视频跳转时另附经校验的公开视频链接，禁止把临时音频 URL 当作分享链接。

以下示例用第 5 节第 2 P 的测量值演示拟议字段。宿主保留原来的 `url`、`headers`、`quality` 和 `maxAge`。响度是可选的，即使没有 UI 声明也能使用。

```json
{
  "netMusic": {
    "resourceId": "bilibili/BV1e2kZzLEYB/44276583563",
    "publicUrl": "https://www.bilibili.com/video/BV1e2kZzLEYB/?p=2"
  },
  "loudness": { "lufs": -8.7, "truePeakDb": 1.9 }
}
```

### 4.2 四类缓存分别管理

| 数据 | 沿用规则 | 改动及失效行为 |
| --- | --- | --- |
| QQ 与 B 站的匹配 | 插件按 QQ 曲目 ID 短时复用匹配，避免切音质反复检索 | 用户重新匹配或原视频确认下架时撤销映射。单条播放地址过期、403 或临时网络故障先按原录音换地址，不据此认定视频下架 |
| 播放地址 | `SourceCache` 按曲目和请求音质复用。B 站插件根据 `deadline` 提前 120 秒失效，最多复用 1 小时 | 在同一缓存项内保存实际音轨身份和响度。保留 `maxAge: 0`、敏感请求头及近似结果的限制。缺少响度时可照常播放 |
| 音频字节 | Android 现有渐进式播放缓存，沿用容量控制 | 将解析键与字节键分开。原生解析占位 URI 后，按实际音轨身份设置字节键。标记为近似结果、或跨平台绑定不确定时走 `cacheByKey: false`。禁止将两个录音拼接到同一缓存桶 |
| 歌词文件 | 按曲目身份读文件，命中后不请求网络。插件歌词上限为 5,000 条或 64 MiB，手工编辑单独保留 | QQ 优先用原曲编号取词，B 站按标题、版本及时长匹配。明确无词的结果按上游规则保留 24 小时。超时、网络或写盘错误需报告或记录，不写无词标记。允许用户校正偏移或重新关联 |

固定音源未提供资源 ID 时沿用精确音源的缓存方式。可能切换录音的插件在定义中声明 `netMusic.dynamicResource: true`，缺 ID 时禁用该次字节缓存。插件在内部更换录音且未告知宿主时，宿主无法可靠区分版本。歌词命中与音频能否断网播放分别验收。

B 站插件从 DASH 响应选出单条 AAC 音轨，交给宿主的是独立文件 URL，通常走渐进式播放。直接返回 HLS 或 DASH 清单的其他插件仍沿用上游的内存缓冲策略。地址解析与字节缓存是两个步骤，已有片段不能保证在地址过期后断网启动。

### 4.3 地址失效与重新匹配

**地址失效时保留录音。** 插件检查主地址和同档备用地址，必要时刷新一次。线路请求异常时记录失败原因。宿主只对可恢复的播放错误清除失效地址并重建当前槽一次。沿用 [SourceResolver](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceResolver.ts) 的单次插件取源上限 10 秒和解析总预算 20 秒。响度复用同一次取流响应。

**明确失败原因。** 新版 QQ 插件检索成功但没有合适录音时返回 `null`，界面提示「未匹配」。检索失败、取流超时或所有线路失败时保留错误原因，界面提示「取源失败」并允许重试。改动 [解析重试](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceResolver.ts#L456-L475) 和 [缓存调用](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceCache.ts#L241-L255) 时，保留最后一次错误向上报告，不能在捕获后统一返回空结果。

**重新匹配时让旧结果失效。** [上游 `invalidate`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceCache.ts#L217-L261) 只删除已缓存的地址。如果 A 尚未返回，新请求仍会复用 A，换了 `slotId` 也可能拿到旧录音。首版在现有缓存上处理这个问题。

1. 用户在歌曲菜单点「重新匹配」时，宿主通过 `PluginMethods` 调用新版 QQ 插件的可选方法 `clearMatch(item)`，移除该曲目的匹配记录和未完成的搜索任务。插件确认视频下架时也清除该记录。未提供此方法的插件不显示该入口。
2. 对该曲目的所有音质，宿主清除 `SourceCache` 中的旧地址、关联的响度和视频链接，同时从 `inflight` 中移除旧任务。新解析按正常流程建槽。切换或升级解析插件时同样清除受影响的旧解析结果。
3. 复用现有任务表判断请求是否仍有效。只有当前登记的任务能写回结果、更新流类型或在结束时移除自身。旧任务完成时直接丢弃结果。播放回调继续校验 `slotId`，音频字节继续按实际音轨分桶。无需新增持久化的解析版本表。

清除匹配或地址失败时报告失败原因，不显示「已重新匹配」。只有新解析成功并确认资源身份后，才展示其原视频链接和响度。

## 5. 音量平衡与音频输出

**系统输出下提供可关闭的过响衰减。** 默认关闭，打开后目标为 −14 LUFS，真峰值参考上限为 −1 dBTP。首版不会放大偏轻曲目。宿主管理独立于均衡器的音量平衡开关。第 5.1、5.2 节适用于系统输出，包括手动选择的 USB 声卡。USB 独占期间暂停补偿并保留用户设置。

### 5.1 取值与实测依据

参考 [MusicFree 讨论中的提案 #748](https://github.com/maotoumao/MusicFree/issues/748)。netMusic 在基线的 [`MediaSource`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/types/music.d.ts) 上扩展可选 `loudness` 字段。字段含义与版本由 netMusic 自行维护。

| 字段 | 来源与单位 | 选择规则 |
| --- | --- | --- |
| `lufs` | B 站 `measured_i`，综合响度 LUFS | 优先使用有效绝对响度 |
| `truePeakDb` | B 站 `measured_tp`，真峰值 dBTP | 计算峰值余量，正值有效 |
| `gainDb`、`referenceLufs` | 部分来源提供的相对增益与参考响度 | 仅在无绝对响度且两项语义明确时配对使用 |
| `peak` | 线性样本峰值 | 可用 `20 × log10(peak)` 估算样本峰值，不能保证真峰值安全 |

2026-12-15 用现有 B 站插件的签名方式，对同一 BV、CID 和 DASH 参数分别请求 `/x/player/wbi/playurl`。4 组对照均在加入 `voice_balance=1` 后才返回 `data.volume`。下表最后一列是按拟议策略计算的值，尚未在手机上测量输出。

| BV / 分 P | CID | 综合响度（LUFS） | 真峰值（dBTP） | 拟应用增益（dB） |
| --- | ---: | ---: | ---: | ---: |
| BV15f421z7CT | 1617869735 | −13.9 | −0.1 | −0.9 |
| BV1to4y1L78R | 1114504329 | −10.0 | +1.3 | −4.0 |
| BV1e2kZzLEYB / P1 | 44276582763 | −9.1 | +1.7 | −4.9 |
| BV1e2kZzLEYB / P2 | 44276583563 | −8.7 | +1.9 | −5.3 |

样本仅证明这些请求获得了元数据。不同视频可能缺值，平台接口也可能变更。QQ 歌单实际播放 B 站录音时只采用该录音的测量值。禁止把 QQ 原曲的增益直接用于匹配结果。

### 5.2 算法与播放时序

插件只提供测量值，目标响度和上限由用户设置与宿主策略决定。丢弃非有限数、空值和来源已知的占位值。没有可靠响度或成对的相对增益时，关闭本次补偿。以下为首版计算规则。

```text
有绝对响度时    desiredDb = targetLufs - lufs
只有相对值时    desiredDb = gainDb + targetLufs - referenceLufs
有可用峰值时    headroomDb = -1 - peakDb
缺失峰值时      headroomDb = 0
首版补偿        appliedDb = min(0, desiredDb, headroomDb)
播放音量        output = clamp(baseVolume × 10^(appliedDb / 20), 0, 1)
```

例如第一条音轨只需降低 0.1 dB 就能达到目标响度，但真峰值距离参考上限还差 0.9 dB，最终降低 0.9 dB。关闭时恢复独立保存的 `baseVolume`。始终从原始音量计算，避免多次切换或重试造成累计衰减。静音保持静音。

1. 在 `src/core/plugin/normalizer.ts` 校验可选字段，在 `sourceResolver.ts` 的 `buildAudioSource` 与解析缓存中显式保留，避免当前仅复制地址和请求头的逻辑丢弃数据。缓存原始测量值，修改目标响度无需刷新音源。
2. 在 `core/audioEffect` 增加独立于 EQ 的配置与纯计算函数。在 `core/player/slots.ts` 解析回调中按 `slotId` 绑定测量值和补偿，并通过 [NativeAudioEngine](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/native/specs/NativeAudioEngine.ts) 与 Android 桥传递。每次加载初值为 0 dB。
3. [Android 播放引擎](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/app/src/main/java/fun/upup/musicfree/audio/AudioEngine.kt) 保存两个槽各自的系数。预加载只写下一槽，当前音量不动。手动切歌、自然晋升、重试和恢复都校验当前槽再应用。迟到的旧请求直接丢弃。切换开关同时重算两槽，对正在播放的曲目平滑调整。音频焦点避让继续由播放器处理。
4. 对连续切歌按第 7 节的波形判据验收。主线程过渡通知可能落后于音频输出，首版允许短暂过渡，不承诺首个采样点已完成补偿。若超出判据，暂停发布连续播放的音量平衡功能，保留原有连续播放，再根据实测决定是否需要改动原生音频处理链。

**后续增强。** 现有 `setVolume` 将数值限制在 0 到 1。对偏轻曲目增加正增益需要原生 PCM 处理和经验证的限幅器。建议先在测试版验证最高 +6 dB、峰值余量、EQ 叠加、蓝牙及不经过 PCM 的输出路径，再决定是否启用。缺少峰值或处理链不可用时继续采用纯衰减。首版的静态峰值估算无法代替实时限幅器。

### 5.3 独立声卡播放

播放页和「设置 → 播放」共用宿主的「音频输出」面板。B 站音源、QQ 匹配音源和本地文件使用同一输出设置，默认跟随系统。选定的外接声卡仅对当前连接和播放会话有效，应用重启不自动申请独占。

| 模式 | 输出路径 | 音量与音效 | 界面显示 |
| --- | --- | --- | --- |
| 系统输出 · 跟随系统 | Android 决定扬声器、耳机、蓝牙或 USB 设备 | 沿用播放器音量、音量平衡、倍速和可用的 EQ | 播放时显示能确认的实际输出设备 |
| 系统输出 · 指定 USB 声卡 | 对当前播放器请求优先使用所选 USB 设备 | 同上，系统可能混音或重采样 | 分列「已选择」和「实际输出」，不根据源文件格式推断 DAC 采样率 |
| USB 独占 | 应用独占选中设备的音频播放接口，按解码后的原采样率直送 PCM | 固定 1 倍速，用声卡或耳放调音量，停用会改变样本的处理 | 显示设备、采样率、有效位深和声道数，按第 7 节证据标注 Bit-perfect |

**普通模式。** 沿用基线的 [Media3 1.10.1](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/app/build.gradle#L177-L182)。原生层用 [AudioManager](https://developer.android.com/reference/android/media/AudioManager) 查询 `GET_DEVICES_OUTPUTS`，通过 [AudioDeviceCallback](https://developer.android.com/reference/android/media/AudioDeviceCallback) 刷新插拔状态。列出系统识别的 USB 音频输出，过滤纯输入接口。用户选定后调用 [`ExoPlayer.setPreferredAudioDevice`](https://developer.android.com/reference/androidx/media3/exoplayer/ExoPlayer#setPreferredAudioDevice%28android.media.AudioDeviceInfo%29)，传入 `null` 恢复跟随系统。普通模式不申请 USB 设备控制权。

Android 的首选设备可能与实际路由不同。在 [`DefaultAudioSink.Builder`](https://developer.android.com/reference/androidx/media3/exoplayer/audio/DefaultAudioSink.Builder) 中包装系统输出提供器，从其创建的 [AudioTrackAudioOutput](https://developer.android.com/reference/androidx/media3/exoplayer/audio/AudioTrackAudioOutput) 获取当前 AudioTrack。监听路由变化，音轨释放时注销监听。播放时调用 Android 16 提供的 [`AudioRouting.getRoutedDevices()`](https://developer.android.com/reference/android/media/AudioRouting) 读取实际输出设备列表。暂停或列表为空时显示「等待确认」。指定 USB 声卡后，若实际输出包含其他设备，暂停并提示用户重新选择。跟随系统时接受系统路由。

**独占与原样输出分别验证。** 独占指应用已取得 USB 音频播放接口的控制权。原采样率指输出频率与解码得到的 PCM 一致。Bit-perfect 还要求各声道有效样本逐样本一致。即使系统版本符合要求，[首选混音器属性](https://source.android.com/docs/core/audio/preferred-mixer-attr)中的 Bit-perfect 能力仍取决于设备。设置混音器属性不能证明应用独占了 USB 接口，因此独占模式采用 USB Host 直连。

### 5.4 USB 独占的播放链

1. **选择和授权。** 按 [Android USB Host](https://developer.android.com/develop/connectivity/usb/host) 枚举支持音频播放的 USB 设备。系统路由 ID 和 USB 设备标识分别使用。用户主动选定后才请求该设备的访问权限。进入独占前暂停并提示「系统音量键可能无效，其他应用的提示音可能无法通过该声卡播放。请先调低声卡或耳放音量」。授权完成不自动出声。若用户已静音，保持暂停直至用户主动解除静音。[Android 的 USB 播放说明](https://developer.android.com/media/platform/improve-audio-playback)列出了直接访问设备对其他音频的影响。
2. **建立连接。** 用 [UsbDeviceConnection](https://developer.android.com/reference/android/hardware/usb/UsbDeviceConnection) 打开获准设备，经 JNI 将文件描述符交给原生 USB 层。拟采用 [libusb 的 Android 接入方式](https://github.com/libusb/libusb/blob/master/android/README)，由原生 USB 层独自申请和释放音频播放接口，连接保持到传输结束。成功取得接口并配置设备后才显示「独占」。USB Host 为可选能力，不支持的手机仍可使用系统输出。
3. **选择音频输出端。** 在 [`DefaultRenderersFactory.buildAudioSink`](https://developer.android.com/reference/androidx/media3/exoplayer/DefaultRenderersFactory) 接入可切换的 [`AudioSink`](https://github.com/androidx/media/blob/1.10.1/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/audio/AudioSink.java)。系统模式委托给 `DefaultAudioSink`，独占模式只接收解码后的 PCM，禁用压缩码流直通和系统音频卸载，绕过[默认采样格式转换](https://github.com/androidx/media/blob/1.10.1/libraries/exoplayer/src/main/java/androidx/media3/exoplayer/audio/DefaultAudioSink.java#L685-L699)。沿用 Media3 解码器与媒体会话，音频数据不经过 JS。
4. **协商格式。** 首轮以标准 USB Audio Class 1.0 / 2.0 双声道整数 PCM 为目标，覆盖 16、24 位和 44.1、48、96 kHz 的设备支持组合。逐曲核对原始音轨、解码输出和设备支持的格式。允许按 USB 容器对齐有效位，例如 24 位放入 32 位容器。禁止重采样、截位、混音、音量缩放、均衡、变速和跳过静音。无损源若在解码时已降低精度，不允许以原样输出继续播放。有损 AAC 只能验证解码后的 PCM，仍按有损音源展示。
5. **传输和进度。** 原生层负责 USB 音频描述符、时钟和播放端点配置，使用 [libusb 异步等时传输](https://libusb.sourceforge.io/api-1.0/group__libusb__asyncio.html)。对异步端点，根据[声卡时钟反馈](https://source.android.com/docs/core/audio/usb)调整每包发送的帧数，保持样本值和顺序。队列满时通知 Media3 稍后继续写，播放进度扣除待发送帧。自然切歌先送完上一曲，再按需要重设采样率。手动切歌或拖动时丢弃旧位置尚未发出的帧。

### 5.5 切换、暂停与失败处理

- **状态归属。** 在 `NativeAudioEngine.ts`、`NativeAudioEngineModule.kt` 和 `AudioEngine.kt` 增加设备列表、输出选择与状态通知。界面接收可用设备、用户选择、实际输出、格式、验证状态和故障原因。插件不得控制声卡或取得 USB 句柄。
- **模式切换。** 保留曲目、进度和队列，暂停并释放原输出后再配置新输出。独占时挂起两槽的增益、EQ 和倍速设置，静音操作直接暂停传输。退出后按用户原设置与当前曲目的响度重新计算，保持暂停，用户主动继续播放。设备切换不改变曲目标识、字节缓存或匹配结果。
- **音频焦点。** 普通模式沿用现有焦点策略。独占时暂停「与其他应用同时播放」，按 [Android 音频焦点规则](https://developer.android.com/media/optimize/audio-focus)处理来电和焦点变化。需要降低音量时改为暂停，避免修改样本。普通模式监听系统设备移除，独占模式以 USB 实际断开为准。
- **失败处理。** 拒绝授权、设备忙、格式不支持、断开或传输失败时，原生层停止发送音频、释放独占资源，保留进度并报告具体原因。用户可重试或选择系统输出。保持暂停，前台、后台和通知栏均不自动切换到手机外放。输出错误单独传给播放器，跳过[失效音源重试和自动跳曲](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/slots.ts#L766-L794)。记录模式、格式、失败步骤和错误码，省略设备序列号及音频内容。停止播放、退出独占或释放引擎时关闭连接并注销监听。

## 6. 代码引入、升级与回退

### 6.1 独立发行

- **仓库边界。** 客户端源代码放在 [blockeet/netMusic](https://github.com/blockeet/netMusic) 根目录。现有两个单文件插件保留在独立开发目录，客户端测试使用固定的模拟响应和单独安装的插件。保留项目的 `design/` 目录，上游 [`.gitignore`](https://github.com/maotoumao/MusicFree/blob/v1.0.1/.gitignore) 会忽略根目录 `docs/`。
- **引入顺序。** 先提交无功能改动的选定基线和来源清单，再独立提交应用身份、插件扩展和音量平衡。保留上游提交标识、文件版权头与子模块指针。Windows 下先处理上游 `readme.md` 与本项目 `README.md` 的同名冲突，保留两方说明和本项目入口。审查上游工作流，避免继承自动发布、上传及更新服务配置。
- **最低系统版本。** 引入基线后，在 `android/build.gradle` 统一设置 `minSdkVersion = 36`。[应用模块](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/app/build.gradle#L99-L112)和[音频标签模块](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/audiotags/build.gradle#L10-L13)继续读取根工程配置。由 [Android 安装器](https://developer.android.com/guide/topics/manifest/uses-sdk-element)执行版本限制，应用内不另设低版本兼容流程。
- **安装身份。** Android 应用 ID 拟用 `io.github.blockeet.netmusic`，使用独立签名、应用图标及 `netmusic` 深链。首轮保持上游 Kotlin 命名空间，逐项核对 Manifest、Provider、通知、小组件和文件路径对旧包名的引用。应用 ID 与插件的 `platform` 各自独立。
- **数据与更新。** 歌单、设置、插件安装记录、歌词和缓存使用 netMusic 自己的存储空间。备份恢复和版本升级只覆盖本项目的数据。用户可在 netMusic 中单独安装音源插件、导入 QQ 音乐公开歌单或扫描本地音乐。上游代码变更按需评估引入，客户端只使用本项目的发行渠道。
- **隐私。** 不自动安装或分发第三方音源。首次使用相关插件时说明 QQ 会收到歌单或歌曲编号，B 站会收到搜索词及视频标识，LRCLIB 可能收到曲名。诊断日志和调试输出均不得包含完整分享链接、分享人参数、请求头、签名地址、插件变量和歌词正文。无需新增账号或后端服务。

### 6.2 插件、播放能力与故障恢复

| 组合或事件 | 期望行为 |
| --- | --- |
| netMusic + 现有 B 站、QQ 两个 0.2.0 插件 | 独立安装后可通过插件管理页使用。未声明 UI 时不增加页面入口，未声明响度时补偿为 0 dB |
| netMusic + 声明扩展能力的插件 | 分别识别 UI 版本、匹配约束和音源元数据。UI 验证失败不影响取源、匹配约束和响度 |
| 关闭全部扩展或禁用某个插件的页面 | 撤销相关注册，返回原生页面。保留音源方法、本地歌单、偏好和已保存歌词 |
| 新包安装失败 | 提示失败并保留旧版插件、入口和页面。旧版未被替换，无需重新启用 |
| 新包安装成功，只有 UI 声明无效 | 提示声明错误并撤销旧入口，旧页面退出。保留新版已通过校验的音源功能 |
| 更新音源、切换解析插件或重新匹配 | 受影响的旧地址、测量值和在途请求一并失效。新加载使用新的播放槽，未确认资源身份前不复用旧录音字节 |
| 系统输出关闭音量平衡或缺少补偿能力 | 清除两槽的补偿并恢复基础音量。播放队列、系统音量和 EQ 配置不变 |
| 独占期间打开音量平衡、EQ 或倍速设置 | 显示「USB 独占期间暂停使用」。保存的偏好不变，切回系统输出后恢复 |
| 指定声卡断开或独占无法建立 | 暂停并显示具体原因，允许重试或改选系统输出。原音源和歌单不受影响 |

UI 扩展与音量平衡各有独立开关，默认关闭。新增字段均可缺省，持久化数据按 netMusic 的版本校验。无法识别的扩展声明应说明原因并停用对应入口。只清理失效的可重建缓存。回退 netMusic 版本前先导出用户数据。

## 7. 实施顺序与验收

| 阶段 | 主要改动位置 | 交付判据 |
| --- | --- | --- |
| M0 · 可复现基线 | 原生工程、构建、`appUpdate`、`officialLinks`、关于页 | 从干净检出构建，确认安装包最低 API 为 36，在 Android 16 上全新安装并启动 netMusic。应用身份、数据目录和更新渠道独立。原生播放和单独安装的两个插件可用，关于页明确来源与维护者 |
| M1 · 插件页面 | `types/plugin.d.ts`、`core/plugin`、`app/navigation`、`widgets`、`pages` | 用示例插件完成首页入口 → 独立页 → 预览 → 导入。验证新建顺序、已有歌单排序、失败重试和插件升级。缺少实际音源链接时隐藏原视频动作 |
| M2 · 实际音轨与响度 | `types/music.d.ts`、`types/plugin.d.ts`、`core/plugin`、`core/player`、`core/audioEffect`、`native/specs`、Android `audio/` | 用测试插件验证版本冲突、重新匹配和缓存失效，再测切歌前后的实际增益。关掉开关后音量恢复基线 |
| M3 · 两个插件联调 | 外部 B 站插件、QQ 歌单适配器及宿主集成测试 | 完成搜歌、自建歌单、QQ 导入、断网读歌词、视频定位和响度补偿 |
| M4 · 指定外接声卡 | 播放页、`PlaybackSection`、`native/audioEngine`、Android `audio/` | 真机上选择系统默认或 USB 声卡，确认音频实际到达目标设备。拔出暂停，普通模式可使用音量平衡 |
| M5 · USB 独占与原样输出 | Media3 `AudioSink`、USB Host、JNI、原生 USB 音频模块与构建配置 | 通过独占申请与释放、按原采样率切换、数字样本对比和失败暂停测试。按第 8 节复核新增依赖和许可 |

M0 完成后，M1 的页面与导入、M2 的解析与响度、M4 的设备选择可并行。M3 联调 M1 的原视频动作与 M2 的实际音轨。M5 的 USB 授权、接口占用和固定 PCM 输出可在 M0 后先用真机验证，再结合 M2、M4 验证模式切换与音效互斥。两种外接声卡播放方式均属首版范围。

### 要覆盖的回归用例

| 测试 | 操作与可核对结果 |
| --- | --- |
| 系统版本 | Android 16（API 36）运行首版回归用例，在更高版本上复查安装、启动、播放和声卡选择。API 35 只验证系统拒绝安装 |
| 独立安装与插件 | 全新安装后使用默认设置，无预装音源或用户歌单。分别安装现有两份 0.2.0 插件。验证标题优先、无相关结果转全站、UP 主同名过滤、BV 与指定分 P 播放、收藏、缓存和重启恢复 |
| QQ 预览与顺序 | 用第 3.4 节样本，取消预览不写库。新建歌单显示并顺序播放 A、B、C。已有 B 的目标新增 A、C，保留原排序。再次导入新增 0 首。另测分页过滤。公开歌单 `3806261013` 仅作联网抽查，记录当次数量 |
| QQ 写入失败 | 模拟建单成功后加歌失败，立即提示歌单已建和失败原因。当前页重试只向同一 ID 加歌，连续点击确认只建一个歌单。预览后目标已有曲目时以实际写入数为准 |
| 插槽生命周期 | 冷启动不因展示入口编译所有插件。重复启停后入口无重复、订阅数恢复基线。分别验收安装失败保留旧页面、更新成功但声明无效时旧页面退出。打开扩展页时卸载，迟到的响应不能写库。横屏、平板、深色模式、三种语言均可返回 |
| 同名与版本冲突 | 新版 QQ 插件与另一音源同时启用，分别在开启和关闭自动换源时测试。仅有同名异歌手或现场版时提示未匹配，保留曲目，不自动播放冲突版本。同一录音的备用线路仍可用 |
| 重新匹配 | 挂起同一 QQ 曲目的解析 A，主动发起匹配到另一 CID 的请求 B，先返回 B 再返回 A。B 必须独立发起并生效，旧结果不得改写地址、视频链接、增益或字节桶。切换音质、重启后不得读回旧缓存。使用固定匹配结果排除平台排序变化 |
| 可恢复故障 | 模拟搜索超时后转全站、主地址过期或 403 后换线路、缓存写盘失败。恢复成功时能查到脱敏的失败原因。所有线路都失败时提示取源失败，不得报成未匹配或无限重试 |
| 歌词与断网 | 取词成功后重启，断网打开同一曲目，歌词请求计数不增加。分别验证无词、临时断网、手动编辑、清缓存及只缓存了一部分音频。临时失败可追查，恢复联网后能再次请求 |
| 增益计算 | 用第 5 节样本和构造的静音、偏轻、缺值、NaN、相对增益数据测试，算法误差不超过 0.01 dB。开关关闭或无值时音量系数为 1，静音下实际输出仍为 0 |
| 播放时序 | 按下述固定输入验证自然晋升、手动跳曲、重复同曲和开关切换。验证预加载不改变本曲增益，旧回调不串曲。拖动、来电避让、后台、耳机和蓝牙另做真机试听 |

### 系统输出的音量平衡怎样验收

[本地文件优先路径](https://github.com/maotoumao/MusicFree/blob/v1.0.1/src/core/player/sourceResolver.ts#L247-L275)直接返回文件地址，可能让全部测试曲目都走 0 dB。用测试插件返回固定音频地址和下表的测量值，确保测试曲目没有本地文件关联。普通本地文件单独作为无响度对照。

| 顺序 | 输入 | 预期补偿 |
| --- | --- | ---: |
| A | 第 5 节第 2 P 样本，−8.7 LUFS、+1.9 dBTP | −5.3 dB |
| B | 缺少响度 | 0 dB |
| C | 第 5 节第一条样本，−13.9 LUFS、−0.1 dBTP | −0.9 dB |
| D | 偏轻，−20 LUFS、−3 dBTP | 0 dB |

四段均使用相同电平、时长 3 秒的 1 kHz 测试音。固定非零基础音量，关闭 EQ 和其他音效。分别录制音量平衡关闭与开启时的数字输出，按曲目边界对齐。实际增益为 `20 × log10(开启时的均方根值 / 关闭时的均方根值)`。

**首版拟定判据**为每段中间 1 秒的增益误差不超过 0.5 dB。切换前最后 50 毫秒仍应满足上一段的预期值，切换后第 50 至 100 毫秒应满足新一段的预期值。以上均按 0.5 dB 容差验收。第 5 节公式的单元测试仍按 0.01 dB 验收。

### 独立声卡怎样验收

在 Android 16 及以上真机上验证。记录手机型号、Android 版本和 API 级别、声卡型号、USB 音频协议版本、输入与输出格式以及测量方式。设备枚举成功、采样率指示灯亮或主观试听均不足以确认 Bit-perfect。

| 场景 | 操作与通过条件 |
| --- | --- |
| 系统选卡 | 插入 USB 声卡，分别播放本地文件、B 站音源和 QQ 匹配音源。核对 `getRoutedDevices()` 返回的设备列表与声卡实际输出，暂停时不将空列表判为断开。切回跟随系统后可正常使用耳机、扬声器和蓝牙。选中设备不可用时界面不显示切换成功 |
| 独占与释放 | 验证拒绝授权、设备忙和授权成功。独占成功时用第二个已获授权的测试客户端验证同一播放接口不可再占用。退出独占后该接口可重新使用 |
| 原采样率 | 用声卡支持的已知 PCM 测试文件按 44.1 → 48 → 96 → 44.1 kHz 顺序连播。对照声卡时钟或 USB 抓取结果。下一曲预加载不能提前改变采样率。另测不支持的格式，必须暂停并提示 |
| B 站与 QQ 独占播放 | 分别播放一首 B 站 AAC 和一首 QQ 匹配到的 B 站 AAC。核对实际解码采样率与 USB 输出一致，播放页仍标识有损来源。验证锁屏暂停、继续播放和切歌 |
| Bit-perfect | 使用左右声道不同、低位有变化的 16 位和 24 位整数 WAV，另用同内容 FLAC 验证解码。通过 USB 协议分析仪或可记录原始数据的 USB 接收端取得实际输出。去除传输封装和容器填充位，对齐有效音频后逐声道比较，帧数、顺序及每个有效样本须完全一致。仅在应用写出前计算哈希不能证明设备收到相同数据 |
| 音效与音量 | 系统模式先启用响度补偿、EQ 和倍速，再进独占。独占输出仍与原始样本一致，原静音状态不自动解除。切回系统输出后恢复原配置并按当前曲目计算补偿 |
| 中断与失败 | 在播放、暂停及后台状态下拔出所选声卡，验证暂停、无自动外放和无自动跳曲。模拟传输错误、来电、重连和拖动，验证原因可查、进度可恢复、未触发音源重匹配 |

验收记录按设备、输出格式和解码路径列出数字对比结果。仅对与通过记录相符的组合标注「Bit-perfect 已验证」。未经验证的组合在格式协商成功后显示「USB 独占」和实际采样率，标明「未验证」。发现样本改变或采样率不符时判定验收失败，不能将该组合列为已支持的原样输出。

**证据边界。** 2026-12-15 复跑现有插件工程的 38 项自动化测试，全部通过。评审另用模拟数据复现了上游缓存复用失效请求、相似歌接受同名异歌手、QQ 来源过滤与新歌单默认倒序。第 5.1 节为 B 站接口观测与计算。以上客户端功能、波形阈值与真机测试均待实现和验证。尚未接入 USB 传输库或使用实体声卡验证独占、原采样率和 Bit-perfect。

### 评审取舍与提交说明

原 P1-6 已移出范围，独立发行无需验证 MusicFree 数据迁移。下表记录其余八项意见和新增的声卡取舍，实施顺序以本稿的里程碑为准。**后续提交若接受了体验损失，在对应 Git 提交正文中写明触发条件、用户影响和取舍理由。**

| 事项 | 首版决定 | 相关提交需要交代的影响与理由 |
| --- | --- | --- |
| P1-1 重匹配 | 采纳。校验现有任务的归属，清除旧匹配 | 主动重匹配后切换音质可能多一次解析。清除该曲目各档地址可以避免切回旧录音 |
| P1-2 同名换歌 | 简化。新版 QQ 插件声明关闭相似歌搜索 | 只有冲突版本时该曲暂时无法播放，用户可另行搜索。优先保证歌单中所选的歌手和版本 |
| P1-3 导入中断 | 简化。仅在当前页复用歌单 ID | 建单后若进程退出，可能留下空歌单。重新导入时需选择已建歌单。沿用现有分步写入，无需跨重启保存导入任务 |
| P1-4 来源统计 | 缩小统计范围，沿用 `importPlaylist` | 来源已过滤的重复、无效或不可见项无法单列。现有接口只返回曲目，为统计额外请求数据或增加接口收益有限 |
| P1-5 歌曲顺序 | 采纳。只调整新建的导入歌单 | 导入已有歌单时显示顺序可能与来源不同。保留用户已选排序，避免改变原歌单的使用习惯 |
| P1-7 响度验收 | 采纳。使用已知增益和数字输出对照 | 连续切歌开始时可能有短暂音量差。按波形判据验收，通过时沿用现有播放引擎，避免提前引入额外音频处理链 |
| P2-1 阶段依赖 | 明确 M3 联调 | 实际视频链接尚未取得时隐藏跳转，避免打开上一首的视频 |
| Android 版本 | 最低支持 Android 16（API 36） | Android 15 及更早版本无法安装。统一使用 API 36 的音频路由接口，减少低版本兼容分支和测试范围 |
| P2-2 更新失败 | 区分安装失败与声明无效 | 新版安装成功但声明无效时，扩展页面退出并提示原因。保留可用的新版音源，不因单个页面故障回滚整个插件 |
| 声卡选择 | 只记住本次连接 | 拔出或重启后需重新选择声卡，避免把旧连接标识套到另一台设备 |
| USB 独占 | 保持原始 PCM，不自动降级 | 独占时停用音效，系统音量键可能无效，需硬件调音。换采样率可能短暂停顿，格式不支持时需手动改选系统输出，避免悄悄重采样或外放 |

## 8. 开源与发布检查

遵循 [MusicFree 指定的许可版本](https://github.com/maotoumao/MusicFree/blob/v1.0.1/package.json#L5) 与[上游使用约定](https://github.com/maotoumao/MusicFree/blob/v1.0.1/readme.md#L39-L45)。本项目选择通过发布页同时提供安装包和对应源码。下列检查随引入代码和每次发行执行，设计阶段没有发行物。

- [ ] **来源记录。** 更新 [NOTICE.md](../NOTICE.md) 的实际引入范围、修改者、日期、基线及变更。保留上游版权、原始许可、无担保声明和第三方文件头。检查 [LICENSE](../LICENSE) 完整性以及包元数据中的 `AGPL-3.0-only`。
- [ ] **应用内声明。** 「侧边栏 → 关于 → 开源与来源」显示上游地址、本版修改记录、许可与无担保说明、完整对应源码入口和第三方声明。离线能看许可，禁用插件不能隐藏入口。参见 [AGPL 第 4、5 条](https://github.com/maotoumao/MusicFree/blob/v1.0.1/LICENSE#L183-L232)。
- [ ] **对应源码。** 将确切发布提交、锁文件、构建与安装脚本、接口定义、必要的补丁及递归子模块源码随版本归档。提供无需额外付费的下载链接与校验值。另行检查适用的用户产品安装信息要求。用干净环境验证可以自行构建和安装，私有签名密钥、令牌与个人数据不入库。参见 [AGPL 第 6 条](https://github.com/maotoumao/MusicFree/blob/v1.0.1/LICENSE#L233-L330)。
- [ ] **第三方依赖。** 不单靠自动生成的 GitHub 源码压缩包。核对 TagLib 子模块提交 `1b94b93762636ebe5733180c3e825be4621e4c7f`、嵌套 utfcpp 源码、[原生声明与重新链接要求](https://github.com/maotoumao/MusicFree/blob/v1.0.1/cpp/taglib-engine/NOTICE)。运行 `npm run licenses` 并核查实际分发的依赖、字体、图标和其他资源。
- [ ] **USB 原生依赖。** 若引入 libusb，固定版本与提交，核对随版本提供的[许可文件](https://github.com/libusb/libusb/blob/master/COPYING)、链接方式、修改记录和可重新构建的材料。将实际引入范围写进 `NOTICE.md` 和应用内第三方声明。
- [ ] **远程使用。** 若未来运行支持用户远程网络交互的修改版程序，应向所有此类用户显著提供该运行版本的对应源码获取方式。单纯由客户端调用第三方音乐 API 时，不据此推定第三方服务属于本项目。参见 [AGPL 第 13 条](https://github.com/maotoumao/MusicFree/blob/v1.0.1/LICENSE#L540-L560)。
- [ ] **安装包版本。** 用 [`apkanalyzer`](https://developer.android.com/tools/apkanalyzer) 的 `manifest min-sdk` 和 `manifest target-sdk` 检查发布 APK，首版预期值均为 36。发布页注明最低系统为 Android 16。
- [ ] **可复现验证。** 按[上游贡献说明](https://github.com/maotoumao/MusicFree/blob/v1.0.1/CONTRIBUTING.md)和 [Android 构建配置](https://github.com/maotoumao/MusicFree/blob/v1.0.1/android/build.gradle)准备 Node 22.22.1 或更高的 22.x、JDK 17、Android SDK Platform 37、Build Tools 37.0.0、NDK 27.1.12297006、CMake 3.31.6。初始化子模块，执行 `npm ci`、`npx tsc --noEmit`、`npm run lint`、`npm run depcruise`、`npx jest --ci`、Android 构建及上述回归。
