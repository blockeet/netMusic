# M4 系统输出与指定 USB 声卡开发计划

> **给执行智能体**　按任务使用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`，用 `- [ ]` 记录进度。

**目标**　用户能在播放页和设置里选择 USB 声卡，知道实际出声设备，路由不符时保持暂停。

**架构**　沿用 Media3 系统输出。Android 原生层管理连接、路由确认与播放条件，两个入口订阅同一会话状态。

**技术栈**　Android 16 AudioManager、AudioRouting、Media3 1.10.1、TurboModule、Kotlin/JUnit、Jest。

**设计依据**　[架构 v0.4](../architecture.md) §5.3、§5.5、§6.2、§7 · [总计划与命令](../development-plan.md) · [验收记录](./2026-12-15-acceptance.md)

## 全局约束

- Android 16+，最低和目标 API 36，编译 API 37。沿用 MusicFree v1.0.1 的依赖边界，netMusic 独立发行。
- M0 后先用本地测试音做 M4.1–M4.3。M2 提供增益，M3 提供真实音源，二者用于 M4.4。普通模式不请求 USB Host 授权。
- 遵守[总计划](../development-plan.md)的错误、隐私与提交约定。文中路径按总计划展开，新增接口是拟定实现。

## 审查重点

- 输入麦克风可能被误列为输出。M4.1 只列本次连接的音频输出。
- 请求首选成功不代表路由成功。M4.2 核对实际输出列表，含其他设备即暂停。
- 暂停空列表与播放中迟迟无路由需要区别处理。M4.2 分别验证。
- 通知栏、耳机按钮、重建音轨可能绕过界面检查。M4.3 在原生路径统一执行。
- 拔线时系统可能先改变路由再通知应用。M4.4 实测扬声器并记录时序。

---

## 文件与交付接口

新增 `K/OutputRoute.kt` 管理系统设备和路由判断，`K/SystemAudioOutput.kt` 包装现有输出。沿用 `K/{AudioEngine,NativeAudioEngineModule,MusicFreeForwardingPlayer}.kt`。桥接文件为 `src/native/{specs/NativeAudioEngine,audioEngine}.ts`。修改原生契约时同步核对 `ios/MusicFree/audio/NativeAudioEngine.mm`。

**会话快照**　`OutputState` 包含可用设备、所选模式、所选设备 ID、实际设备列表、状态和失败原因。M5 扩展格式和验证状态。系统设备 ID 只在当前连接识别设备，USB Host 另用自己的标识。首版拟用以下转换。

| 事件 | 跟随系统 | 指定 USB |
| --- | --- | --- |
| 选设备、音轨重建或暂停后继续 | 接受系统路由 | 先静音，播放时等实际路由 |
| 暂停或尚无实际列表 | 保留选择，显示等待确认 | 保留选择，不判定断开 |
| 正在播放且仅路由到指定设备 | 显示能确认的设备 | 确认成功，恢复按用户设置计算的音量 |
| 播放中确认超时、设备不符或有多个输出 | 接受系统决定 | 静音并暂停，展示实际列表或未确认原因 |
| 指定设备被移除 | 系统原逻辑 | 暂停，旧选择失效，用户明确操作后才重试或改选 |

### M4.1 枚举设备和同步两处入口

**文件**　`K/OutputRoute.kt`、桥接文件、`src/core/player/{types,store,hooks,index}.ts`、新增 `src/widgets/overlays/AudioOutputPanel.tsx`，接入 `src/pages/settings/components/PlaybackSection.tsx`、`src/pages/musicDetail/components/NowPlayingToolsMenu.tsx` 和三语。测试 `KT/OutputRouteTest.kt`、`src/native/audioEngine.test.ts`。

**接口**　`getOutputState(): Promise<OutputState>`、`selectSystemOutput(deviceId?: number): Promise<void>`、`onOutputState(listener: (state: OutputState) => void): Unsubscribe`。省略设备表示跟随系统。成功提交选择仅代表请求已受理。

- [ ] 写 `filtersInputsAndForgetsDetachedIds`。给一只 USB 麦克风、两只同名 DAC 和本机扬声器，指定列表只展示两只 DAC，逐个拔出后更新。先跑 `JUnit OutputRouteTest`。
- [ ] 用 `AudioManager.GET_DEVICES_OUTPUTS` 枚举，按 USB 音频输出能力过滤。`AudioDeviceCallback` 只注册一次，释放引擎时注销。启动默认跟随系统，重新插入不恢复旧选择。
- [ ] 桥提供初始快照与变更订阅。两处打开同一面板，分列「已选择」与「实际输出」，无设备时仍可跟随系统。仅宿主操作，插件无设备接口。
- [ ] 复跑 JUnit、`Jest src/native/audioEngine.test.ts` 与 Codegen 构建。两处切换即时一致，关闭页面扩展不影响选卡。提交 `feat: share the system audio device picker across playback and settings`，说明本次连接有效和重新选择的原因。

### M4.2 用实际路由确认出声

**文件**　`K/{SystemAudioOutput,OutputRoute,AudioEngine}.kt`，`KT/OutputRouteTest.kt`，新增 `KT/SystemAudioOutputTest.kt`。

**接口**　`evaluateRoute(targetId: Int?, playing: Boolean, routedIds: Set<Int>, timedOut: Boolean): RouteDecision`，结果为跟随、等待、允许或暂停。确认属于当前 AudioTrack 生命周期，旧轨回调不可解除静音。

- [ ] 写 `requiresOnlyTheTargetWhilePlaying`，用目标 7 测 `[]`、`[7]`、`[2]`、`[7,2]`。暂停时空列表不触发断开，播放时只有 `[7]` 允许出声。先跑 `JUnit OutputRouteTest`。
- [ ] 调用 `ExoPlayer.setPreferredAudioDevice(device)`，恢复跟随时传 `null`。用 `DefaultAudioSink.Builder` 包装系统输出提供器，取得 `AudioTrackAudioOutput` 对应的当前音轨，监听路由及播放状态，释放时解除绑定。
- [ ] 指定设备时在开始送出可听声音前临时静音。音轨开始播放后用 `getRoutedDevices()` 核实路由。只有当前轨确认单一目标才恢复音量。播放中一直为空则超时暂停，暂停本身不启动超时。首轮记录真机确认耗时后确定时限，并在测试用假时钟验证到期行为。
- [ ] 写 `staleTrackCannotUnmuteReplacement`。重建音轨后迟到的旧成功事件不能解除静音。复跑两个 JUnit 类，记录真机确认耗时和实际输出。提交 `feat: verify the live AudioTrack route before unmuting USB playback`。

### M4.3 统一播放入口与输出错误

**文件**　`K/{AudioEngine,MusicFreeForwardingPlayer,MusicFreeSessionCallback}.kt`、`src/core/player/{slots,types,index}.ts`、`src/app/bootstrap/index.ts`、三语。新增 `KT/OutputPlaybackGuardTest.kt`，修改 `src/core/player/slots.test.ts`。

**接口**　原生 `canStartOutput(): Boolean` 判断是否允许启动或静音探测。`outputFailure` 携带模式、失败阶段、错误码和可显示原因，独立于 M2 的 `sourceFailure`。

- [ ] 写 `remotePlayCannotBypassLostDevice` 和 `outputFailureDoesNotSkipOrResolve`。模拟设备断开后点击通知、蓝牙播放、应用内播放。断言可听输出、自动跳曲、取源重试和重新匹配均为 0。先跑 `JUnit OutputPlaybackGuardTest`、`Jest src/core/player/slots.test.ts`。
- [ ] 核对 `play()`、`setPlayWhenReady(true)`、自动晋升、恢复与音轨重建。原生先判断目标是否有效，再进入 M4.2。暂停、停止操作始终可用，播放检查不依赖 JS 页是否已挂载。
- [ ] 断开或路由不符时暂停并保留曲目、进度和队列，撤销待执行的自动继续。失效设备不自动切回扬声器。界面提示重选、重试或切回跟随系统。输出错误直接结束本次播放尝试，跳过 `slots.ts` 的换源及跳曲策略。
- [ ] 复跑全部检查。显式改选后可从原进度继续，预加载不能切设备。提交 `fix: pause disconnected outputs across local and remote controls`。

### M4.4 系统声卡联合实测

**文件**　`design/verification/m4.md`，按[联合验收](./2026-12-15-acceptance.md)逐设备填表，回归 M2.7 和 M3.5。

- [ ] 在 API 36 真机分别用本地文件、B 站和 QQ 匹配音源，先跟随系统再指定声卡。把设备名、实际列表、确认耗时与声卡接收结果一一对应。禁止根据媒体文件标称采样率展示 DAC 实际采样率。
- [ ] 在普通 USB 路径复验开关前后音量、EQ、倍速、静音恢复和 M2.8 的数字增益。切回跟随系统后检查耳机、蓝牙及扬声器可用。
- [ ] 前台播放、已暂停、后台和锁屏分别拔线，覆盖首播、拖动重建与通知恢复。记录拔线、实际路由变化、静音、暂停和扬声器收声的先后顺序。观察到误外放要标记失败并定位。仅凭异步回调不能宣称零瞬时泄漏。
- [ ] 更高 Android 版本复查设备选择。提交 `test: record actual Android USB routes and disconnect behavior`。

## 退出条件

两处入口一致，指定路由有实际声音证据，失效时不会自动切歌或持续外放。用户可显式改选跟随系统，无须重装插件。M5 沿用会话状态与播放检查，另行申请 USB 接口权限。

[← M3](./2026-12-15-m3-plugins.md) · [总览](../development-plan.md) · [M5 →](./2026-12-15-m5-usb-exclusive.md)
