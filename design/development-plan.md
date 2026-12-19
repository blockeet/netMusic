# netMusic 首版分阶段开发计划

> **给执行智能体**　逐项执行时使用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`。用 `- [ ]` 记录进度，已有证据再勾选。

**目标**　用户能在 Android 16 及以上设备上搜到 B 站歌曲、建歌单、导入 QQ 歌单、复用歌词，按实际录音平衡音量，通过系统或独占方式使用外接声卡。

**架构**　从 MusicFree v1.0.1 引入原生工程、插件管理、本地歌单、双槽播放器和 Media3。客户端负责页面、写库、缓存、增益与设备控制，两个单文件插件独立安装。系统输出和 USB 独占共用一个播放器。

**技术栈**　React Native 0.88.1 新架构、React 19、TypeScript、Expo CLI、Jotai、TanStack Query、MMKV、Kotlin、Media3 1.10.1。USB 独占另需 JNI 与原生等时传输，候选库在 M5 验证。

**设计依据**　[架构设计 v0.4](architecture.md) · [来源与变更声明](../NOTICE.md) · 2026-12-15

## 全局约束

- **状态**　已导入 MusicFree v1.0.1 基线，M0.1–M0.3 的代码、本地自动化检查、Android debug 构建与 APK 身份核对完成；M0.1 的干净克隆复建、M0.3 的完整 `npm run licenses` 以及 M0.4 设备回归仍待完成，随后进入 M1–M5。详见 [M0 验证记录](verification/m0.md)。
- **平台**　Android 16（API 36）起，`minSdkVersion = 36`、`targetSdkVersion = 36`、`compileSdkVersion = 37`，不设上限。保留横竖屏、平板、深色模式及简中、繁中、英文。其他原生平台保持接口可用。
- **边界**　独立下游，应用 ID 拟用 `io.github.blockeet.netmusic`。只验证 netMusic 自己的数据与备份。无 MusicFree 迁移、内置音源、账号代管、新后端服务或付费内容访问。客户端许可 `AGPL-3.0-only`。
- **复用**　装配留在 `src/app/container.ts`。核心模块通过公开接口或注入协作。先用已有组件、依赖与存储。页面扩展和音量平衡各有开关，默认关闭。声卡默认跟随系统。
- **错误处理**　外部数据须校验。能恢复时记录失败步骤和原始原因的脱敏摘要，再执行明确恢复动作。其余错误上抛，用户操作显示失败原因及可选动作。禁止空 `catch`、以空数组掩盖异常或把操作失败报成成功。
- **隐私**　首用说明 QQ 接收歌曲或歌单编号、B 站接收检索词及视频标识、LRCLIB 可能接收曲名。正式和调试日志都排除完整分享链接、分享人信息、请求头、签名 URL、插件变量、歌词正文、设备序列号和音频数据。

## 审查重点

- 拖动时地址过期，重开得到另一个 CID 或编码。M2.4 验证旧字节位置不能沿用。
- 同名独唱被替换为合唱，或请求失败显示未匹配。M2.2 与 M3.3 分开验证选歌和故障提示。
- 重匹配时旧请求晚到。M2.3 与 M3.3 同时验证宿主、插件两层任务归属。
- 指定声卡后首播、通知栏恢复或拔线。M4.2–M4.4 核对实际输出和暂停，记录可能发生的瞬时外放。
- 24 位解码已损失低位，或收到压低音量请求后样本改变。M5.2、M5.6、M5.7 分别验证解码、焦点及 USB 接收数据。

---

## 路线与交付

| 阶段 | 开始条件 | 交付结果 | 验收证据 |
| --- | --- | --- | --- |
| [M0 可复现基线](plans/2026-12-15-m0-baseline.md) | 当前设计、许可文件和上游固定提交 | 独立安装、播放、更新渠道与来源声明 | 干净构建、安装包清单、两份旧插件冒烟记录 |
| [M1 插件页面与导入](plans/2026-12-15-m1-extensions.md) | M0 通过 | 示例插件经首页预览、建单、按原序写入及重试 | 取消、重复导入、升级与卸载测试 |
| [M2 实际音轨、缓存与音量平衡](plans/2026-12-15-m2-playback.md) | M0 通过 | 用固定音源验证换址、重匹配、歌词落盘和双槽补偿 | 请求计数、缓存键、异常分类和数字波形 |
| [M3 两个插件联调](plans/2026-12-15-m3-plugins.md) | M1、M2 接口可用，外部插件工程可读写 | 搜歌、导入 QQ、匹配播放、看歌词和原视频 | 两个独立产物、离线测试与联网抽查分列 |
| [M4 系统输出选卡](plans/2026-12-15-m4-usb-output.md) | M0 后做路由，M2 后合测增益，M3 后合测真实插件 | 指定 USB 声卡并确认实际输出，失败暂停 | Android 16 真机路由、收声及断开记录 |
| [M5 USB 独占与原样输出](plans/2026-12-15-m5-usb-exclusive.md) | M0 后先做 M5.1–M5.2，合入播放链需 M2、M4 的输出接口 | 授权、独占、原采样率、样本对照、故障恢复 | 第二客户端、设备时钟、接收端逐样本对比 |
| [联合验收与发布准备](plans/2026-12-15-acceptance.md) | M0–M5 结果齐备 | 复现报告、已验证组合清单、安装包和对应源码候选 | 按同一提交重建，核对许可和应用内入口 |

```mermaid
flowchart LR
    B[M0 独立基线] --> U[M1 页面与导入]
    B --> P[M2 解析与响度]
    B --> R[M4.1–4.3 系统路由]
    B --> X[M5.1–5.2 真机预研]
    U --> I[M3 插件联调]
    P --> I
    I --> T[M4.4 系统选卡实测]
    R --> T
    X --> F[M5.3 固定 PCM 传输]
    F --> S[M5.4–5.6 独占集成]
    P --> S
    R --> S
    S --> V[M5.7 独占实测]
    I --> V
    T --> A[联合验收]
    V --> A
```

单人执行建议先完成 M0，尽早拿到 M5 的授权、占用和解码结果，再做 M1、M2、M3、M4，最后完成 M5 集成。缺设备时可以推进模拟测试并标记实测受阻。两种声卡模式都在首版范围。设备无法证明原样输出时保留未验证状态，已知损失精度的路径禁止作为原样输出使用。

## 协作接口与修改顺序

| 交接点 | 先确定的约定 | 谁验证 |
| --- | --- | --- |
| M1 ↔ M2 | M1 负责 `netMusic.ui` 和动作渲染，M2 负责 `allowSimilarFallback`、`dynamicResource`、`clearMatch` 和当前槽信息。合并同一可选对象，各部分独立校验 | M3 在坏 UI、关闭扩展、缺原视频链接时分别回归 |
| M2 → M3 | 歌单键为 `platform + id`，实际音轨按解析插件、`resourceId`、实际音质区分，加载按 `slotId` 隔离 | 插件返回固定曲目两种录音，宿主分别展示、缓存与应用增益 |
| M2 ↔ M4 → M5 | M2 维护双槽和取源失败，M4 维护会话输出选择及输出错误，M5 接入独占输出。先合并原生接口定义，再合并实现并重跑 Codegen | 通知、蓝牙、播放页操作经过原生播放条件检查。输出失败不重试音源 |
| 共用文件 | `src/app/container.ts`、`src/types/plugin.d.ts`、`src/native/specs/NativeAudioEngine.ts`、`AudioEngine.kt`、播放菜单、设置与三语文案按任务增量修改 | 后合入的一方复跑双方测试及依赖检查，避免覆盖字段或注册两次监听 |

## 工作目录与验证命令

客户端仓库在 `D:\code\netMusic\app`。除 M3 外，文件相对这个仓库。`K/` 和 `KT/` 分别代表 `android/app/src/main/java/fun/upup/musicfree/audio/` 与 `android/app/src/test/java/fun/upup/musicfree/audio/`。`{a,b}.ts` 表示两个文件。`三语` 指 `src/i18n/locales/{zh-CN,zh-TW,en-US}.json`。接口中的 `MusicItem`、`MediaSource` 等沿用基线类型，桥接时用 Codegen 支持的字段表达。

插件工程在 `D:\code\netMusic`，M3 中的 `插件/` 相对此目录，`客户端/` 相对 `app`。父目录不属于客户端仓库，不把音源脚本、抓包或私有配置打包到客户端。

**客户端全量检查**　在 M0 导入源码并准备好工具链后，在客户端根目录逐条运行。任何一条非零退出先定位原因，环境错误单独记录。

```powershell
Set-Location D:\code\netMusic\app
git submodule update --init --recursive
npm ci
npx tsc --noEmit
npm run lint
npm run depcruise
npx jest --ci --runInBand
npm run licenses
.\android\gradlew.bat -p android :app:generateCodegenArtifactsFromSchema :app:testDebugUnitTest :app:assembleDebug
git diff --check
git status --short
```

**针对性检查**　各任务中的 `Jest 路径` 和 `JUnit 类名` 按下面两条示例替换参数。涉及原生桥的改动每次重跑最后一行，检查生成物和其他平台声明，禁止手改生成代码。

```powershell
npx jest --runInBand src/core/player/sourceResolver.test.ts
.\android\gradlew.bat -p android :app:testDebugUnitTest --tests "*OutputRouteTest"
.\android\gradlew.bat -p android :app:generateCodegenArtifactsFromSchema :app:assembleDebug
```

**启动调试客户端**　运行 `adb devices` 核对测试设备。按基线贡献说明，在客户端目录的一个终端运行 `npm start` 并保持服务，在另一个终端执行 `npm run android`。检查启动包名和 JS 资源加载。测试断网重启时使用已内嵌 JS 的测试包，或只阻断插件网络并保持本地开发服务器连接，在记录中区分两种环境。

## 执行与提交

1. 先读任务所列源码、调用方、公开契约、测试及生成路径。自动化任务先写用例并运行指定命令，确认在预期断言失败，再做最小修改，原命令复跑通过。已有行为符合预期时保留回归用例并记录基线结果。构建、真机和许可任务直接对照清单留证。
2. 每张任务卡最后一项给出建议提交主题。实际开发时检查 `git diff`，仅用 `git add -- <本任务实际路径>` 暂存本次改动，运行 `git diff --cached --check` 和 `git diff --cached --stat` 后单独提交。插件工程单独交付。
3. 遵守工作区 `AGENTS.md`。优先主流程，避免为罕见中断增加持久任务或多层兜底。**凡接受体验损失，必须在实际提交正文写出触发条件、可感知影响、取舍理由**。例如「导入建单后进程退出，可能留下空歌单，用户需重新选择该歌单。保留现有分步写入，避免引入跨重启导入任务。」
4. 每阶段在[验收表](plans/2026-12-15-acceptance.md)记录提交、测试结果和未验证项。回退 netMusic 版本前导出用户数据，只清理可重建且已失效的缓存。发布准备和对外发布分开执行。
