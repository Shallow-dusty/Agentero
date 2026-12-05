# 审查报告 — #1332 右栏 Vault 文件树（code_sha 7c09db794）

## 结论：PASS

## 对照 issue 要求
| 要求 | 状态 | 证据 |
|---|---|---|
| 点「打开本地文件…」展开应用内树，不弹系统框 | 满足 | final-01/02 截图、录屏 |
| 只浏览当前 Vault | 满足：数据源为 vault store 的 `tree` | 代码 `right-sidebar.tsx` |
| 点文件在当前右栏标签页打开，沿用 pdf/notes/html 目标 | 满足：仍走 `sidebarLauncherFileTarget` + `readSidebarFile` + 原打开路径 | final-04/08/10 |
| 保留文件范围、排除翻译 PDF、论文标题 | 满足：`ordinary.pdf` 可见，`translated.pdf`/`bilingual.pdf` 隐藏；arXiv 1706.03762 的 PDF 与 NOTES 显示 "Attention Is All You Need" | final-13 |
| 搜索与树互补，有搜索词时只显示命中 | 满足；树展开时下拉隐藏，命中直接在树中显示 | final-05/06/07 |
| 复用左栏树，只读 picker 模式 | 满足：复用 `FileTree*` 原语，无拖拽/右键/重命名/新建 | 右键普通文件无菜单（录屏） |
| 空态文案同步 en/zh-CN | 满足 | final-12 |
| 删除 `pickVaultPreviewFile` | 已删，无其他调用方 | `rg pickVaultPreviewFile` 无结果 |
| 窄右栏可用 | 满足（最小宽度） | final-09 |

## 过程中发现并已修复
- 首轮验收：目录未加载时搜索 `diff` 显示 "No matching files"（screenshots/baseline-04），需先展开才出现（baseline-05）。修复提交 `7c09db794`：把 launcher 排序命中合并进树。复测 final-06 通过。

## 剩余观察（不阻断）
1. 未加载目录里的命中受 `rankSidebarSearchFiles` 最多 6 条的上限约束；已加载目录内的命中不受限。
2. 卡片在打开文件期间不再禁用，改为树 `pointer-events-none` + 半透明，避免重复打开。
3. 本次只改前端；未跑 clippy / `cargo fmt`。全量 Biome 有仓库既有报错（`scripts/bbox-annotator`），与本次无关。
4. 「之前」为系统原生选择框，未截图；PR 正文若需前后对比，可用原版截一张系统对话框。
5. Windows 未验证；路径拼接已走 `joinVaultPath`。
6. 新增单测仅本地验证，未提交仓库（副本见 logs/local-only-sidebar-tree.test.ts.txt）。
