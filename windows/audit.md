# Agentero #1332 — Windows 独立验收

- code_sha: `7c09db794c30c6b9d50b231bc344a76a4ec9d631`（`review/1332-sidebar-vault-tree`，未修改）
- 环境: Windows Server 2022，Node 24.22.2，pnpm 11.5.3，Rust/Cargo 1.100.1，`pnpm tauri dev`（debug）
- 测试 Vault: `C:\Users\Administrator\Documents\Vault 测试 1332`（路径含空格与中文）
- 结论: **PASS**（Windows 右栏 Vault 文件树：路径、浏览、搜索、打开 pdf/md/html 均通过）

## 门禁
| 检查 | 结果 | 日志 |
|---|---|---|
| `pnpm install --frozen-lockfile` | 通过 | — |
| 本地临时单测（未提交，含 4 个 Windows 路径用例） | 2 文件 / 7 用例通过 | logs/vitest-local-only-windows.log, logs/local-only-sidebar-tree-windows.test.ts.txt |
| `pnpm typecheck` | 通过 | logs/typecheck.log |
| `pnpm deps:check` | 通过 | logs/deps-check.log |
| `biome check`（改动文件） | 通过 | logs/lint-ts.log |
| `pnpm test` | 420 文件通过 / 1 跳过；3835 用例通过 / 5 跳过 | logs/pnpm-test.log |
| `pnpm tauri dev` | 首次因 Rust 冷编译超过 180s 等待 1420 端口超时；预先 stage 资源后第二次启动成功，日志无 ERROR/panic | logs/tauri-dev-run1-timeout.log, logs/prestage.log, logs/tauri-dev.log |

Windows 临时单测覆盖：`C:\...\My Vault 研究` 反斜杠路径、盘符大小写不敏感、Vault 外路径返回 null、`\?\` 扩展前缀、反斜杠路径建树、未加载目录的搜索命中、`joinVaultPath` 分隔符、md/html/pdf 的 launcher target。

## 真机 UI 场景
| # | 场景 | 结果 | 截图 |
|---|---|---|---|
| 1 | 新建右栏标签 → launcher 显示「Open local file…」 | 通过 | screenshots/win-01-launcher.png |
| 2 | 点击后内联展开只读文件树，不弹系统选择框；`empty dir/`、只含不支持文件的 `misc/` 不显示 | 通过 | screenshots/win-02-tree-root.png |
| 3 | 逐级展开 `Notes 中文/子目录 深层/第三层/deep note.md`（懒加载、中文+空格） | 通过 | screenshots/win-03-tree-deep-unicode.png |
| 4 | `papers/manual-paper/translations/` 只显示 `ordinary.pdf`，`translated.pdf` / `bilingual.pdf` 被排除；悬停路径为 `/` 分隔的 Vault 相对路径 | 通过 | screenshots/win-04-tree-papers-translations-hidden.png |
| 5 | 点击 `读书 笔记.md` → 右栏打开 Markdown 编辑器，内容正确 | 通过 | screenshots/win-05-markdown-unicode-path.png |
| 6 | 搜索 `diff`（`docs/2024 reports` 未展开过）→ 命中 `diffusion survey.pdf` 并补出父目录 | 通过 | screenshots/win-06-search-unloaded-dir.png |
| 7 | 点击命中的 PDF → 右栏 PDF 渲染 | 通过 | screenshots/win-07-pdf-opened.png |
| 8 | 搜索 `report page` → `web pages/report page.html` | 通过 | screenshots/win-08-search-html.png |
| 9 | 点击 HTML → 右栏渲染「HTML preview 网页」 | 通过 | screenshots/win-09-html-opened.png |
| 10 | 中文搜索 `笔记` → `Notes 中文/读书 笔记.md` | 通过 | screenshots/win-10-search-unicode.png |
| 11 | 大写扩展名 `web pages/UPPER.HTM` 在树中显示 | 通过 | screenshots/win-11-tree-uppercase-htm.png |

## 备注
- 观察（非阻断）：模糊搜索短词（如 `htm`、`UPPER`）会按字符子序列命中大量 `.agents/skills/**` 的 md 文件，与 launcher 既有模糊匹配一致，不是本改动引入。
- 未覆盖：Windows 多窗口、125% DPI 缩放、远程 Vault；未录屏（截图为证据）。
- 临时单测仅本地运行，已从检出中删除，未提交到代码分支。
