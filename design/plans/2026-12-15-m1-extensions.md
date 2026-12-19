# M1 插件页面与歌单导入开发计划

> **给执行智能体**　按任务使用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`，用 `- [ ]` 记录进度。

**目标**　用一个只返回固定数据的插件完成首页入口、预览和导入，停用页面后仍能使用原生搜索和播放器。

**架构**　插件只声明数据，宿主校验、注册、渲染和写库。每次激活的请求绑定平台、源码哈希和代次。

**技术栈**　TypeScript、CommonJS、Jotai、现有导航与歌单服务、Jest。

**设计依据**　[架构 v0.4](../architecture.md) §2、§3、§6.2、§7 · [总计划与命令](../development-plan.md) · [验收记录](./2026-12-15-acceptance.md)

## 全局约束

- Android 16+，最低和目标 API 36，编译 API 37。沿用 MusicFree v1.0.1 的依赖边界，netMusic 独立发行。
- M0 通过后开始。沿用现有 JS 运行时，不增加第二套加载器、任意回调或第三方 React Native 组件。
- 遵守[总计划](../development-plan.md)的错误、隐私与提交约定。文中路径按总计划展开，新增接口是拟定实现。

M1.1–M1.5 的代码、自动化测试和 API 36 导入主流程已完成，剩余设备用例见 [M1 验证记录](../verification/m1.md)。

## 审查重点

- 坏声明和安装失败影响不同。M1.1–M1.2 保护可用音源与原入口。
- 同名页面、反复启用或卸载期间回包。M1.2 按激活代次隔离。
- 调试输出包含分享人或插件参数。M1.3 检查成功与失败两条路径。
- 新建默认倒序和已有歌单排序。M1.4 对照显示和实际播放次序。
- 建单后加歌失败、重复确认。M1.5 验证同一页面只建一个歌单。

---

## 文件与交付接口

`src/core/plugin/` 只处理安装及元数据。`src/widgets/extension/` 新增宿主组件和动作校验。`src/pages/extension/` 负责路由与导入交互。示例按[设计 §3.2](../architecture.md)放在 `src/core/plugin/__fixtures__/extension.ts`，测试构造 CommonJS 源码，禁止装入发行包。

### M1.1 识别 UI v1 和普通插件

**文件**　改 `src/types/plugin.d.ts`、`src/core/plugin/{types,meta,capabilities,sandbox,index}.ts`。新增 `src/core/plugin/{uiManifest,uiManifest.test}.ts`。

**接口**　`PluginDefinition.netMusic?.ui` → `parseUiManifest(raw: unknown, methods: ReadonlySet<PluginMethodName>): UiParseResult`。结果区分 `absent`、`valid` 和 `invalid`，后两者分别携带清洗后的声明或可展示原因。有效结果随源码哈希写入 `PluginMetaRecord`。

- [ ] 写 `acceptsImportPage`、`keepsSourceOnInvalidUi`。同一份示例分别缺省 UI、设版本 2、重复 ID、引用不存在的页面、缺 `importPlaylist`，断言只有合法版本注册入口，原取源方法始终存在。先跑 `Jest src/core/plugin/uiManifest.test.ts`。
- [x] 校验 `version: 1`、`requires`、`entries` 和 `pages`。首版只认 `home.shortcuts`、`player.actions`、`settings.sections`。页内接受文字、搜索、媒体列表、UP 主列表和 `playlistImport`。按协议固定层级，超长文本、过多条目、函数或未知类型明确报错。以设计示例能通过、宿主校验可复用为准。长度与数量限值集中在解析器，沿用已有字段上限，分别测上限及上限加一。
- [x] 在 `uiManifest.ts` 定义 `UiManifestV1`。`UiEntry` 包含 `slot/id/title/action`，`UiPage` 包含 `id/title/sections`。入口动作首轮约定 `openPage`、`openPublicUrl`、`openVariables`。导入区块用 `{type: 'playlistImport', method: 'importPlaylist'}`，缺少方法或越权引用页面就拒绝该 UI。
- [x] 安装时读取静态声明。将可选版本能力提供给 `env.capabilities`，禁止依赖变量或网络拼装入口。`netMusic` 的其他字段独立保留给 M2。
- [x] 复跑解析器及 `npx jest --runInBand src/core/plugin`，0.2.0 插件无 UI 也能照常加载。提交 `feat: validate optional plugin UI declarations on install`。

### M1.2 注册、开关、更新与撤销

**文件**　新增 `src/core/plugin/{uiRegistry,uiRegistry.test}.ts`。改 `src/core/plugin/{index,plugin,store,hooks}.ts`、`src/core/config/types.ts`、`src/app/container.ts`、`src/pages/settings/components/PluginSection.tsx`、`src/pages/pluginManager/components/PluginRow.tsx`。

**接口**　`Activation = {platform: string, hash: string, generation: number}`。注册表提供 `entriesFor(slot: UiSlot): readonly UiEntry[]`、`getPage(platform: string, pageId: string): UiPage | undefined`、`isCurrent(token: Activation): boolean`。页和入口均保留所属激活信息。

- [ ] 写 `doesNotCompileOnColdStart`、`dropsStaleActivation`、`swapsOnlyInstalledVersions`。两个插件同名同页 ID，反复启停后订阅数回到基线，未点击入口时编译和网络调用均为 0。先跑 `Jest src/core/plugin/uiRegistry.test.ts`。
- [x] 全局开关默认关，允许单独启停插件页面。按平台和入口或页 ID 分组，按用户插件顺序和声明顺序展示。冷启动仅读已校验的元数据。
- [ ] 安装失败保留旧版及其页面。安装成功才切换代次，新 UI 无效时提示并撤下旧页面，保留新版音源。禁用、升级、卸载撤销监听并取消可取消请求。重新启用相同哈希也要新代次。
- [x] 复跑注册表和 `Jest src/core/plugin/index.test.ts`，断言迟到响应无权更新预览或发起写入。提交 `feat: scope extension registrations to plugin activations`，说明新版声明错误时退出旧页的影响。

### M1.3 宿主页面和受限动作

**文件**　改 `src/app/navigation/{RootNavigator.tsx,routes.ts}`、`src/pages/home/components/HomeEntries.tsx`、`src/pages/musicDetail/{hooks/useNowPlayingSongTools.ts,components/NowPlayingToolsMenu.tsx}`、`src/widgets/overlays/{PluginVariablesPanel,PluginDetailsPanel}.tsx`、`src/core/plugin/methods.ts` 和三语。新增 `src/pages/extension/index.tsx`、`src/widgets/extension/{ExtensionSection.tsx,actions.ts,actions.test.ts}`、`src/core/plugin/methods.test.ts`。

**接口**　唯一新路由 `ExtensionPage: {platform: string, pageId: string}`。`dispatchUiAction(token: Activation, action: UiAction): Promise<void>` 从注册表取所属插件和方法。`openPage` 只查本平台，原视频动作等 M2.1 提供当前槽链接。

- [x] 写 `rejectsForeignAction`、`hidesMissingPublicUrl`、`neverLogsRawArgs`。在链接、异常、请求头、变量和歌词中放不同测试标记，捕获开发模式与正式错误输出。运行 `npx jest --runInBand actions.test methods.test`，确认原 `finalArgs` 输出可被检测。
- [x] 复用宿主主题、列表和无障碍标签。入口与原生区分组，插件文案按纯文本展示并标明来源。设置只编辑所属插件已有变量。禁止索取凭据、文件句柄或覆盖宿主确认框。安装前说明同一 JS 运行时的信任风险。渲染异常由局部错误边界记录并提供返回。
- [x] 点击时复查激活、方法声明和权限。只允许对应操作调用 `search`、`getArtistWorks` 和 `importPlaylist`，接口超时可重试或返回。外链只认有效 HTTPS，先显示域名并等待确认。原视频限当前曲目或实际音源，缺值就隐藏，切歌后旧点击作废。
- [x] 删除原始参数打印，诊断只留插件、操作、阶段和脱敏原因。复跑上述测试，确认没有泄露标记且失败仍可定位。提交 `feat: render extension pages with host-controlled actions`。

### M1.4 构建只读预览

**文件**　新增 `src/pages/extension/{PlaylistImportSection.tsx,playlistImport.ts,playlistImport.test.ts}`。复用 `src/core/plugin/{methods,normalizer}.ts`、`src/core/playlist/{index,types}.ts`、`src/widgets/overlays/AddToPlaylistPanel.tsx`。

**接口**　`importPlaylist(urlLike: string): Promise<MusicItem[] | null>` → `previewImport(items: readonly MusicItem[], existing: readonly MusicItem[]): ImportPreview`。预览包含顺序保留的曲目及 `received`、`existing`、`expectedAdded`。

- [x] 写 `previewsReturnedTracksOnly`、`cancelDoesNotWrite`。来源 A、A、无效项、B、C，示例插件返回 A、B、C，目标已有 B，断言 `[received, existing, expectedAdded] = [3,1,2]`，取消后建单、加歌调用数为 0。运行 `Jest src/pages/extension/playlistImport.test.ts`。
- [x] 按 `platform + id` 对照目标，切换目标重新计算，另平台同 ID 不计重复。仅统计插件返回并通过宿主校验的曲目。无效链接、读取失败、成功空数组分别提示，旧插件 `null` 不能伪造成功。
- [ ] 预览期间断言查 B 站次数为 0。复跑测试并检查翻页过滤后顺序。提交 `feat: preview playlist imports without writing to the library`，正文注明无法统计来源端已过滤条目。

### M1.5 一次确认与失败重试

**文件**　续改 M1.4 的三个文件，调用 `src/core/playlist/index.ts`，用 `src/core/playlist/{index,musicCollection}.test.ts` 验证排序。

**接口**　`commitImport(state: ImportState, token: Activation): Promise<AddMusicResult>`。`ImportState` 只在当前页保存预览、目标选择、已建歌单 ID、当前步骤与写入状态。沿用 `AddMusicResult = {added, duplicates, invalid}`。

- [x] 加 `preservesSourceOrder`、`reusesCreatedIdAfterFailure`、`usesActualAddedCount`。先跑上一任务的测试，模拟排序失败、批量添加失败、双击和预览后目标新增 A。
- [x] 提交期间禁用重复确认。新建调用 `createLocalPlaylist({title})`，取得 ID 立即存入当前页，再 `setLocalPlaylistMusicSortMode(id, PlaylistMusicSortMode.Manual)`，最后 `addMusicToLocalPlaylist(id, items)`。已有目标只调用最后一步。每次新写入前复核激活状态。
- [x] 建单失败可重建。已建单后明确提示已创建和失败步骤，重试复用原 ID，从该步骤继续。保留已写数据，不自动删单。完成后显示实际 `added`。
- [ ] 复跑 `npx jest --runInBand src/pages/extension src/core/playlist`。新建显示并顺播 A、B、C，已有 B 新增两首、排序不变，再导入新增 0。预览后已多出 A 则新增 1。两次确认只建一单。
- [x] 提交 `feat: preserve import order and retry the unfinished write`，说明进程退出可能留下空单，重新导入需选择已建单，以及保留已有排序的影响。

## 退出条件

在三语、横竖屏、平板和深色模式完成首页到导入的主流程。打开页面时卸载插件，确认退回宿主页且迟到结果不写库。关闭全局扩展后原生入口、播放器、已保存歌单和偏好均保留。记录到 `design/verification/m1.md`。真实原视频和 QQ 网络联调留给 M3。

[← M0](./2026-12-15-m0-baseline.md) · [总览](../development-plan.md) · [M2 →](./2026-12-15-m2-playback.md)
