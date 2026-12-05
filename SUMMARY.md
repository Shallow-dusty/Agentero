# Agentero #1332 — 右栏「打开本地文件…」改为应用内 Vault 文件树

- code_sha: `7c09db794c30c6b9d50b231bc344a76a4ec9d631`
- code_branch: `review/1332-sidebar-vault-tree`（基于 upstream/main `90c504b46`，2 个线性提交）
- 终审结论: **PASS**
- Issue: https://github.com/poco-ai/Agentero/issues/1332

## 改动摘要
- 右栏 launcher 的「打开本地文件…」卡片改为切换内联只读文件树，不再弹系统选择框；只列当前 Vault 中 launcher 可打开的文件（pdf/md/mdx/markdown/html/htm 及现有 image/text 规则），排除 `papers/**/translations/{translated,bilingual}.pdf`，论文 PDF / `notes.md` 显示论文标题。
- 新增 `src/components/sidebar/file-tree/vault-file-picker.tsx`，复用左栏 `FileTree` 原语（展开、选中、键盘导航、滚动），不提供新建/重命名/拖拽/右键菜单；懒加载目录展开时调用 `loadDirChildren()`。
- `file-tree-primitives.tsx`：行只有在传入拖拽回调时才 `draggable`；无 `onSelectRow` 的树单击目录即展开/折叠（左栏行为不变）。
- `sidebar-files.ts` 新增 `buildSidebarFileTree()`：按 `collectSidebarSearchFiles()` 结果裁剪树；有搜索词时只保留命中文件，并把 launcher 排序命中（含 wiki 索引）中尚未加载目录的文件补进树（父目录用 `joinVaultPath` 构造）。
- 删除已无调用方的 `pickVaultPreviewFile()`；新增空态文案 `noVaultFiles`（en / zh-CN），删除未用的 `previewableFiles`；更新 `docs/content/docs/usage/workspace.mdx`。

## 门禁结果
| 检查 | 结果 | 日志 |
|---|---|---|
| `pnpm test` | 418 文件通过 / 1 跳过；3828 用例通过 / 5 跳过 | logs/pnpm-test.log |
| `pnpm typecheck` | 通过 | logs/typecheck.log |
| `pnpm deps:check` | 通过，无依赖违规 | logs/deps-check.log |
| `biome check`（改动文件） | 通过 | logs/lint-ts.log |
| 本地临时单测（未提交） | 5/5 通过 | logs/vitest-focused.log, logs/local-only-sidebar-tree.test.ts.txt |
| `pnpm tauri dev` 真机 UI 验收（macOS） | 全部场景通过 | logs/tauri-dev.log, logs/final-ui-recording.mp4, screenshots/ |
| Windows 独立验收（Windows Server 2022，`pnpm test` + `pnpm tauri dev` 真机） | 全部场景通过：路径/浏览/搜索/打开 pdf·md·html | windows/audit.md, windows/logs/, windows/screenshots/ |

未完成：全量 `pnpm lint` 未跑通（仓库既有 `scripts/bbox-annotator` Biome 报错；本次无 Rust 改动，未跑 clippy / `cargo fmt`）。Windows 已独立验证（见 windows/audit.md；多窗口与 DPI 缩放未覆盖）。
