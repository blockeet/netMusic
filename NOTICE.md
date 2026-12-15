# netMusic 来源与变更声明

## MusicFree

| 项目 | 记录 |
| --- | --- |
| 原始项目 | [MusicFree](https://github.com/maotoumao/MusicFree) |
| 原作者及贡献者 | 猫头猫（[maotoumao](https://github.com/maotoumao)）及 [MusicFree 贡献者](https://github.com/maotoumao/MusicFree/graphs/contributors) |
| 选定基线 | [v1.0.1](https://github.com/maotoumao/MusicFree/releases/tag/v1.0.1)，提交 [`7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2`](https://github.com/maotoumao/MusicFree/commit/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2) |
| 许可 | 上游 [package.json](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/package.json#L5) 指定 `AGPL-3.0-only`，[上游许可全文](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/LICENSE) 的逐字副本见本仓库 [LICENSE](LICENSE) |
| 衍生项目 | [blockeet/netMusic](https://github.com/blockeet/netMusic)，由 blockeet 独立维护，修改和支持由本项目负责 |

**2026-12-15 · 设计阶段。** 本次使用上游源码核对架构，并引入许可全文。尚未复制 MusicFree 的应用代码、图标、作者头像、签名或第三方依赖。拟沿用的模块和计划修改的接口见[设计文档](design/architecture.md)。设计中的页面插槽和响度扩展均为 netMusic 拟议功能。

**2026-12-15 · 首次引入源码。** 从上游标签 `v1.0.1`（提交 `7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2`）引入应用源码、锁文件、构建脚本、测试与子模块指针，作为 netMusic 客户端的基线。引入范围、排除项和改名记录见[引入记录](design/upstream/MusicFree-v1.0.1-import.md)，上游原始文件清单见[基准清单](design/upstream/MusicFree-v1.0.1-files.txt)。上游许可全文与本仓库 `LICENSE` 逐字一致；`core/` 等继续保留了上游版权头和无担保声明。netMusic 目前只做了来源记录、调试签名忽略规则和身份改造，所有对上游代码的修改均在提交说明中标注。

**2026-12-15 · M0 基线改造（代码与自动化验证）。** 应用对外身份改为 netMusic：Android 应用 ID 为 `io.github.blockeet.netmusic`，最低 Android 16，外部链接使用 `netmusic://`，并使用新的应用图标、启动图和通知图标。上游自动更新与发行工作流停用，手动检查更新只打开本项目发行页。关于页区分维护者与上游来源，内置离线可读的 AGPL 全文，并展示上游基线、本版修改、无担保声明、第三方许可与许可全文入口；上游署名、原始链接和 MusicFree 使用约定继续保留。界面不再展示上游作者的公众号二维码和个人渠道入口。Android 安装包与真机结果仍待验证，详见 `design/verification/m0.md`。

首次引入代码时，在本节追加实际引入日期、上游提交、目录范围、保留的声明以及 netMusic 的修改摘要。每次发布记录对应标签和源码包位置，保留旧记录。若实际基线发生变化，同步更新上表与设计文档。

## 许可范围

netMusic 客户端整体按 [AGPL-3.0-only](LICENSE) 提供。原仓库[初始化提交](https://github.com/blockeet/netMusic/commit/b7d581e214ba48e8b36f47d5ec4b507933a89f44)仅含 blockeet 的 MIT 许可文本，原文保留在 [LICENSES/MIT.txt](LICENSES/MIT.txt)。此前已授出的权利保持不变。该历史记录不为 MusicFree 或衍生客户端提供 MIT 许可选项。

本项目遵循上游[使用约定](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/readme.md#L39-L45)及[二次开发说明](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/src/widgets/overlays/RedistributionTermsPanel.tsx#L19-L26)，保留出处，按免费、非商业用途规划开发与分发。这是项目维护与分发方的选择。AGPL 第 4 条允许收费分发，第 10 条禁止对接收者行使许可权利附加进一步限制。本项目不在 AGPL 上另加非商业许可条款。

## 在哪里展示来源

- **仓库和源码包** 保留本文件、[README](README.md)、许可全文、原有版权与无担保声明。对修改过的作品显著标明修改者、日期和改动内容，随源码提供版本变更记录。
- **应用内** 在「侧边栏 → 关于 → 开源与来源」常驻展示下列信息。该入口由客户端提供，禁用全部插件后仍可访问。保留上游二次开发说明、第三方许可，并新增本地可读的 AGPL 全文。
- **发布页** 在安装包旁提供同一版本的完整对应源码和构建说明。源码链接固定到发布版本，避免默认分支前移导致版本错配。

以下是引入代码后的「关于」页文案草案。构建时填入实际版本、修改日期和该版本的源码链接。

> netMusic 基于猫头猫及贡献者的 [MusicFree](https://github.com/maotoumao/MusicFree) 开发，由 blockeet 独立修改与维护。原代码版权归相应权利人所有。本版本按 GNU AGPL 第 3 版发布，允许依照该许可修改和再分发，在法律允许的范围内不提供担保。可在此查看上游版本、本版修改记录、许可全文、对应源码及第三方声明。

## 随代码引入的依赖

上游的 [TagLib 声明](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/cpp/taglib-engine/NOTICE) 说明了 TagLib 采用的 LGPL-2.1 路径以及内嵌 utfcpp 的许可。引入该模块时保留原声明、各依赖许可和可重新链接所需材料。按实际产物重新生成 [JS 与 Android 依赖许可清单](https://github.com/maotoumao/MusicFree/blob/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2/scripts/licenses.mjs)，核对原生依赖与资源的独立声明。

## 设计参考

[Cordis 论文](https://arxiv.org/abs/2608.25512)、[DeepSeek Harness 的 UI 插槽文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/slots.zh.md) 和 [MusicFree 提案 #748](https://github.com/maotoumao/MusicFree/issues/748) 用于架构研究。本次没有引入 Cordis、DeepSeek Harness 的实现代码，也没有将外部音源插件、平台音视频或歌词打包进客户端。
