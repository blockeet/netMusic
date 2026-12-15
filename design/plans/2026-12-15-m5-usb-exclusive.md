# M5 USB 独占与原样输出开发计划

> **给执行智能体**　按任务使用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`，用 `- [ ]` 记录进度。

**目标**　授权后独占选中播放接口，按实际解码格式发送 PCM，给出有证据的验证状态和可恢复的失败原因。

**架构**　只切换 Media3 的音频输出端。Kotlin 管理授权、焦点和模式，原生 USB 层负责接口与传输，PCM 不经过 JS。

**技术栈**　Android USB Host、Media3 AudioSink、JNI、C++、CMake、候选 libusb、JUnit。

**设计依据**　[架构 v0.4](../architecture.md) §5.3–5.5、§6.2、§7、§8 · [总计划与命令](../development-plan.md) · [验收记录](./2026-12-15-acceptance.md)

## 全局约束

- Android 16+，最低和目标 API 36，编译 API 37。沿用 MusicFree v1.0.1 的依赖边界，netMusic 独立发行。
- M5.1、M5.2 在 M0 后即可独立验证。M5.3 可在预研通过后用固定 PCM 做，M5.4 起需 M2、M4，M5.7 还需 M3。
- 遵守[总计划](../development-plan.md)的错误、隐私与提交约定。文中路径按总计划展开，新增接口是拟定实现。

## 审查重点

- 授权成功不能自动出声，接口忙必须区分于拒绝。M5.1、M5.5 由第二客户端和首次确认验证。
- 24 位 FLAC 可能在进入输出端前已损失低位。M5.2 对照同内容 WAV。
- 自然晋升和手动切换对尾帧处理相反。M5.3–M5.4 逐帧测顺序。
- 系统压低音量、静音或后台继续可能修改样本。M5.5–M5.6 核对唯一焦点管理者与暂停。
- 应用内哈希不能证明声卡收到正确数据。M5.7 要求接收端逐样本核验。

---

## 文件与交付接口

| 拟改动位置 | 职责 |
| --- | --- |
| `android/settings.gradle`、`android/app/build.gradle`、`android/app/src/main/AndroidManifest.xml` | 接入独立原生库并声明可选 USB Host 能力 |
| 新增 `android/usbaudio/{build.gradle,CMakeLists.txt,src/main/AndroidManifest.xml}` | 参考 `android/audiotags/` 的本机构建方式，隔离 USB 依赖 |
| `U/` 即 `android/usbaudio/src/main/cpp/`，`UN/` 即 `android/usbaudio/src/main/java/fun/upup/musicfree/usbaudio/` | 描述符、接口占用、时钟、传输、JNI。文件名为拟定分工 |
| `K/` 下输出端和控制器、M4 原生桥、`src/widgets/overlays/AudioOutputPanel.tsx` | 授权、独占确认、模式切换、故障展示与焦点 |

先备妥 Android 16 真机、已知支持格式的 USB 声卡、可控硬件音量、另一份能独立申请同一接口的测试客户端，以及能记录原始 USB 数据的接收端或协议分析仪。使用自制测试音和明确授权的样本。采样率指示灯可以辅助判断，不能证明有效位一致。

### M5.1 提前验证 USB 权限和唯一占用

**文件**　上表构建文件，新增 `K/UsbSession.kt`、`KT/UsbSessionTest.kt`、`UN/UsbNative.kt`、`U/{usb_jni,usb_session}.cpp`、`NOTICE.md` 和实际引入的许可材料。

**接口**　`requestExclusive(deviceKey: String)` 只响应用户动作。系统 `UsbDeviceConnection` 保持打开，JNI 拟以 `openSession(fd: Int, interfaceNumber: Int): Long` 建立原生会话，`closeSession(handle: Long)` 先结束传输再释放接口。原生持有独立的接口控制权，Kotlin 负责关闭原连接。

- [ ] 写 `denialNeverOpensDevice`、`releasesClaimBeforeConnectionClose`，先跑 `JUnit UsbSessionTest`。模拟无 Host、拒绝、占用、取消和正常释放，断言拒绝时原生打开 0 次，成功后每项资源恰好释放一次。
- [ ] 核对候选 libusb 的版本、提交、许可、Android 接入与文件描述符所有权。确认可以提供源码、构建或重新链接所需材料后再接入。记录实际选择，禁止用浮动分支。使用其他库时复核同一组要求。
- [ ] 在预研用调试界面手动选设备，先验证打开、申请和释放，正式交互由 M5.5 接入。枚举具备音频播放接口的 USB 设备，系统路由 ID 不参与匹配。用户选设备后暂停并申请权限。未授权或未确认不得传输。原生单独申请和释放目标接口，避免两层重复占用。
- [ ] 运行 `.\android\gradlew.bat -p android :usbaudio:assembleDebug :app:assembleDebug`。真机先由第二客户端占用，验证本应用失败并保持暂停。随后本应用获取，另一已授权客户端应无法申请同一接口。退出后另一端重新申请成功。
- [ ] 提交 `feat: acquire and release a user-authorized USB playback interface`。没有可验证的接口控制权时记录受阻设备，保持系统播放可用。

### M5.2 提前验证解码精度

**文件**　新增 `K/PcmFormatCheck.kt`、`KT/PcmFormatCheckTest.kt`，调试探针放在 `android/app/src/debug/java/fun/upup/musicfree/audio/DecoderProbe.kt`，结果写入 `design/verification/m5-decoder.md`。

**接口**　`checkPcm(source: PcmSpec, decoded: PcmSpec, device: PcmSpec): FormatDecision`。记录采样率、声道、编码、容器位宽和有效位深，结果为直送、可逆打包或不支持。解码测试先用固定设备能力。

- [ ] 生成双声道不同、低 8 位持续变化的 16 位与 24 位整数 WAV，再制作同一 PCM 的 FLAC。保留参考帧数、逐声道样本和校验值。加入静音、负值及正负边界。
- [ ] 写 `rejectsLossOfLowBits`、`acceptsReversiblePadding`。先跑 `JUnit PcmFormatCheckTest`，24 位降到 16 位再补零必须失败，24 位放进 32 位容器后还原必须逐样本相同。
- [ ] 在进入任何转换器之前记录 Media3 实际解码器和输出。分别对比相同输入的 WAV、FLAC 与参考值。输出为浮点时验证逐样本还原成原整数无损，不能由输出格式名称推断通过。
- [ ] 真机逐项记录首个差异、差异数和低位变化。24 位 FLAC 若已截断，先定位解码器选择或输出设置，不能靠后端补位。未解决时明确阻断该组合，其他可验证格式继续。
- [ ] 提交 `test: verify decoded PCM precision before USB transport`。此证据只覆盖解码，最终结论等 M5.7。

### M5.3 格式协商与等时传输

**文件**　新增 `U/{uac_format,packet_clock,usb_transfer}.cpp` 及对应头文件、`android/usbaudio/src/test/cpp/{CMakeLists.txt,pcm_test.cpp}`。扩展 `UN/UsbNative.kt` 和 `U/usb_jni.cpp`。

**接口**　`configure(handle, format)` 按实际可用格式配置，`write(handle, buffer, offset, size)` 返回消耗字节数，`pendingFrames(handle)` 提供待发帧数。`drain` 等待已排队数据送完，`flush` 丢弃未发送数据。异常含具体阶段与错误码。

- [ ] 写 `parsePlaybackProfiles`、`preserveFrameOrder` 和 `followEndpointFeedback`。用去标识的 UAC1/2 描述符和已知反馈序列测试整数与非整数每包帧数，已提交帧数加剩余帧数等于输入帧数。
- [ ] 在有桌面 C++ 编译器与 CMake 的环境执行下方命令，先观察精度或次序断言失败。测试只编译纯格式和时钟逻辑，不依赖 Android USB 访问。
- [ ] 解析播放端点、时钟、备用接口设置和格式。首轮覆盖设备支持的双声道整数 16/24 位与 44.1、48、96 kHz。只允许无损容器对齐，拒绝重采样、混音或降低位深。
- [ ] 用异步等时传输发送固定 PCM。按端点时钟和反馈决定每包帧数，保留余数。队列满返回 0，部分写入只消费已接收帧。取消时等待在途回调结束再释放缓冲区。错误立即通知上层。
- [ ] 复跑 CTest 和 Android 构建，真机用固定数据检查欠载、发送帧数和接收次序。提交 `feat: stream negotiated integer PCM over USB isochronous transfers`。

```powershell
cmake -S android/usbaudio/src/test/cpp -B android/usbaudio/build/host-tests
cmake --build android/usbaudio/build/host-tests --config Debug
ctest --test-dir android/usbaudio/build/host-tests -C Debug --output-on-failure
```

### M5.4 接入 Media3 和进度时钟

**文件**　新增 `K/{SwitchingAudioSink,UsbAudioSink}.kt`、`KT/UsbAudioSinkTest.kt`。改 `K/{AudioEngine,SystemAudioOutput}.kt` 和 `UN/UsbNative.kt`。

**接口**　由 `DefaultRenderersFactory.buildAudioSink` 装配切换端。系统模式委托 M4，独占模式实现 Media3 的格式检查、缓冲写入、位置、播放、暂停、清空、尾帧送完和释放契约。

- [ ] 写 `backpressurePreservesBufferPosition`、`drainsOnlyForNaturalTransition`。先跑 `JUnit UsbAudioSinkTest`。模拟写入 0、部分写入和完成，断言没有重复消费。预加载 96 kHz 时当前 44.1 kHz 时钟不变。
- [ ] 独占只接收解码 PCM，禁用压缩直通、系统卸载和默认采样转换。用 M5.2 检查精度，再由 M5.3 协商。不能保证所需格式时暂停并报告，不回落系统输出。
- [ ] 播放位置依据已送出帧计算，扣除待发帧，保留媒体起点。自然切歌先送完尾帧，必要时重设采样率。拖动和手动切歌清空旧帧并按新位置重设时钟。
- [ ] 复跑测试并以 `44.1 → 48 → 96 → 44.1 kHz` 连播，核对接收端时钟和边界，另测不支持的格式。提交 `feat: route Media3 decoded audio to the exclusive USB sink`，说明重设时钟可能短暂停顿。

### M5.5 用户确认、模式切换与音效互斥

**文件**　`src/native/{specs/NativeAudioEngine,audioEngine}.ts`、`K/{NativeAudioEngineModule,AudioEngine,UsbSession}.kt`、`src/core/player/{types,store,hooks}.ts`、`src/widgets/overlays/AudioOutputPanel.tsx`、`src/pages/settings/components/PlaybackSection.tsx`、三语。新增 `KT/ExclusiveModeTest.kt`，扩充 `src/native/audioEngine.test.ts`。

**接口**　M4 的 `OutputState` 增加 `exclusive` 模式、授权与确认状态、接口占用状态、实际格式和验证结果。`requestExclusive(deviceKey: string): Promise<void>` 与 `confirmExclusiveOutput(): Promise<void>` 分开。播放仍由用户发起。

- [ ] 写 `permissionAloneNeverPlays`、`restoresEffectsOnlyAfterExit`。先跑 `JUnit ExclusiveModeTest` 和 `Jest src/native/audioEngine.test.ts`。原静音、拒绝、取消确认、未配置完成时均不能发送音频。
- [ ] 暂停并保存进度，释放旧输出。提示「系统音量键可能无效，其他应用的提示音可能无法通过该声卡播放。请先调低声卡或耳放音量」。只有授权、用户确认、成功占用和配置都成立才显示已独占。用户必须主动播放，原静音者先主动解除静音。
- [ ] 独占期间挂起两槽补偿、EQ、倍速、跳过静音及其他改样处理，固定 1 倍速。对应设置显示「USB 独占期间暂停使用」，保留原偏好。静音动作直接暂停传输。
- [ ] 切回系统按原偏好和当前曲目重算补偿，保持暂停。复跑测试与桥构建，断言切模式不改变曲目、队列、匹配、缓存和进度。提交 `feat: require explicit confirmation and bypass effects in exclusive mode`，说明硬件调音和音效暂停的影响。

### M5.6 焦点、中断与释放

**文件**　新增 `K/ExclusiveAudioFocus.kt` 和 `KT/ExclusiveAudioFocusTest.kt`。改 `K/{AudioEngine,MusicFreeForwardingPlayer,UsbSession,UsbAudioSink}.kt`、`src/core/player/slots.test.ts`，沿用 M4.3 的 `outputFailure`。

**接口**　普通模式沿用 Media3 焦点策略。独占时拟单独使用 `AudioFocusRequest`、`setWillPauseWhenDucked(true)` 及原生监听，同时停用 Media3 的自动焦点处理。每种模式只有一个焦点管理者。

- [ ] 写 `duckPausesWithoutScalingSamples`、`detachedOutputCannotAutoResume`，先跑 `JUnit ExclusiveAudioFocusTest`。断言焦点请求失败不播放，降低音量请求只暂停，没有额外音量缩放。
- [ ] 独占时暂停「与其他应用同时播放」。焦点丢失和来电暂停，收到恢复通知不得绕过设备有效性、用户确认及静音检查。退出时释放独占焦点并恢复系统配置。
- [ ] USB 实际断开、传输失败、停止或退出时停止发包、结束在途请求、释放接口、关闭连接、注销监听。故障保留进度，报告模式、阶段、格式及错误码。不能把系统路由移除事件当作 USB 物理断开。
- [ ] 用第二应用申请 `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK`，再测来电、前后台拔出、授权拒绝、设备忙、写入失败和重连。复跑 M4.3，断言保持暂停，无自动外放、跳曲或重匹配。提交 `fix: isolate exclusive audio focus and release failed USB sessions`。

### M5.7 按组合验证原样输出

**文件**　新增 `design/verification/m5.md`。验证状态在 `K/UsbSession.kt` 和 `src/widgets/overlays/AudioOutputPanel.tsx` 体现。可复核证据产生后再维护已验证组合，禁止仅按产品名标记。

- [ ] 对实际支持的 UAC、采样率、位深与解码路径组合逐项测试。分别播放同内容 WAV 和 FLAC，从 USB 分析仪或接收端取得实际样本。记录工具、容器布局和对齐依据。
- [ ] 只移除传输封装和容器填充位。对齐测试音起点后比较帧数、左右顺序和每个有效样本。任一丢帧、重复、截位、声道交换或数值差异均判失败。重复验证进入独占前已启用音效、静音、切速及恢复系统的路径。
- [ ] 分别播放 B 站和 QQ 匹配的 AAC，核对解码采样率与 USB 输出，标明有损来源。检查锁屏暂停、继续、切歌和进度。不得给有损源添加无损标识。
- [ ] 与通过记录的设备、格式和解码路径一致才显示「Bit-perfect 已验证」。协商成功但证据不足显示「USB 独占」及「未验证」。已知样本变化或采样率不符判失败。提交 `test: record receiver-side USB sample comparisons by format`。

## 退出条件

提供接口互斥、原采样率、接收端样本和中断恢复四类证据，复核新增依赖许可。无法建立或维持独占时保持暂停，用户可重试或明确改选系统输出。真机、第二客户端和捕获证据缺失的项目不得勾选通过。

[← M4](./2026-12-15-m4-usb-output.md) · [总览](../development-plan.md) · [联合验收 →](./2026-12-15-acceptance.md)
