# MusicFree v1.0.1 源码引入记录

| 项目 | 记录 |
| --- | --- |
| 引入日期 | 2026-12-15 |
| 上游 | [maotoumao/MusicFree v1.0.1](https://github.com/maotoumao/MusicFree/tree/7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2) |
| 核对方式 | 上游工作副本执行 `git rev-parse 'v1.0.1^{commit}'`，结果为 `7c3c0bf1cc0ac0011a60a90574ecf3a61d202aa2` |
| 完整基准清单 | [MusicFree-v1.0.1-files.txt](./MusicFree-v1.0.1-files.txt)，共 1291 个跟踪条目 |
| 子模块 | `cpp/taglib-engine/third_party/taglib` 按上游记录保留为 `160000` gitlink，指向 `1b94b93762636ebe5733180c3e825be4621e4c7f` |
| 维护者 | netMusic 的修改由 blockeet 独立维护；上游原作者与贡献者的版权、许可和无担保声明继续保留 |

## 保留的 netMusic 文件

以下文件在导入前已存在，导入时未用上游同名文件覆盖：`README.md`、`LICENSE`、`LICENSES/MIT.txt`、`NOTICE.md`、`design/`（含设计文档与各阶段计划）。根目录原有的工作区 `AGENTS.md` 也不以引入上游版本替换。

## 改名与另存

| 上游路径 | netMusic 路径 | 原因 |
| --- | --- | --- |
| `readme.md` | `design/upstream/MusicFree-v1.0.1.md` | Windows 下与 netMusic 的 `README.md` 大小写冲突，且本项目说明已改写 |
| `readme-en.md` | `design/upstream/MusicFree-v1.0.1-readme-en.md` | 与上游说明配套保存，根目录只保留 netMusic 说明 |
| `AGENTS.md` | `design/upstream/MusicFree-v1.0.1-AGENTS.md` | 保存上游开发约定原文，不覆盖 netMusic 的规则来源 |

## 未引入的上游文件

| 上游路径 | 处理 | 原因 |
| --- | --- | --- |
| `android/app/debug.keystore` | 排除，并移除 `.gitignore` 的 `!debug.keystore` 例外 | 不把上游调试签名材料纳入 netMusic；M0.2 改为本机默认调试配置 |
| `.github/workflows/{android-native-cache,build-android,publish-release,purge-update-manifest,release-new-version,stale,sync-r2}.yml` | 排除 | 分别面向上游缓存、构建上传、发行页、R2 同步、更新清单回写和仓库写操作，暂不启用 |
| `.github/actions/`、`.github/agents/`、`.github/hooks/`、`.github/prompts/`、`.github/copilot-instructions.md`、`.github/ISSUE_TEMPLATE/` | 排除 | 上游自动化与协作配置，不对应 netMusic 的仓库目标 |
| `.agents/`、`skills-lock.json`、`CLAUDE.md` | 排除 | AI 工具配置，不参与构建和运行 |
| `.imgs/`、`.vscode/` | 排除 | 上游说明图片和编辑器配置，不参与构建和运行 |
| `cpp/taglib-engine/third_party/taglib/` 内容 | 仅保留 gitlink，内容由 `git submodule update --init --recursive` 获取 | 遵循上游子模块约定，避免把子模块文件混入主仓库 |

`.github/workflows/ci.yml`、`.husky/`、`.lintstagedrc.js`、`.bundle/` 保留用于共享检查和本地钩子；发行相关脚本暂不接入工作流。上游 `release/version.json` 随源码保留，M0.3 将停用上游更新渠道。

## netMusic 在基线之上已做的修改

- 新增本引入记录、基准清单及另存的上游原文。
- 更新 `NOTICE.md`，记录实际引入日期、提交和目录范围。
- 移除 `.gitignore` 中允许跟踪 `debug.keystore` 的例外，未复制该文件。
- M0.2：应用 ID、名称、应用图标与启动图、外部 scheme、Android 最低版本和调试签名改为 netMusic 独立身份；内部命名空间、Codegen 名称和内部占位 URI 保留。
- M0.3：移除上游更新清单请求和自动下载入口，手动检查更新改为打开本项目发行页；重写关于页的来源分区，新增离线 AGPL 全文与第三方许可数据生成，保留上游署名、链接和使用约定。
- 后续改动按任务分别提交并在此追加摘要。
