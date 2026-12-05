# Agentero #1332 final — macOS WKWebView 实机验收

- 结论：**PASS**（macOS 范围内）；测试流程中未复现代码 bug。
- checkout SHA：`c9dbcb54cc4c5d38f137c043bb16e020eec70317`（`origin/feat/1332-sidebar-vault-tree`，基于 `upstream/main@90c504b463d8a25eadeb52dd2e9257c43ac62227`）；对照基线 `90c504b46`。代码分支只读，未修改。
- 环境：macOS 26.6.2 (25G83)，arm64，Agentero 桌面端（Tauri 2 / WKWebView），浅色主题，before/after 同一窗口尺寸、同一入口（右栏启动页 →「打开本地文件…」）。
- 范围：本分支只含 macOS 部分；Windows WebView2、中文/空格路径、Drive/UNC 大小写及 `1332-after-windows-vault-tree.png` 由另一个 Windows 会话负责。

## 执行命令与退出码
| 命令 | 退出码 / 结果 |
|---|---|
| `git checkout --detach 90c504b46` → `pnpm tauri dev` | Vite 正常启动于 `localhost:1420`；采基线截图 |
| `git checkout --detach c9dbcb54c` | 0；Vite HMR 重载改动模块 |
| `git diff --name-only 90c504b46 c9dbcb54c -- src-tauri crates` | 0，输出为空（无 Rust 改动） |
| `ffprobe screenshots/1332-demo.mp4` | 0，时长 17.53 s |
| `git status --porcelain=v1 --branch`（结束时） | 只有 `## HEAD (no branch)`，工作树干净 |

说明：`pnpm tauri dev` 意外开始重编 Rust 桌面 crate，剩余磁盘降到约 0.5 GiB，因此暂停了该 rustc 进程（`kill -STOP`），改用已缓存的 `target/debug/agentero` 原生宿主连接同一个 Vite。两个 SHA 之间没有 Rust 改动，前端由 Vite 按 checkout 的 SHA 提供。全程没有出现 ENOSPC，也没有执行 `cargo clean`。

## 场景结果（详见 logs/results.md）
| 场景 | 结果 |
|---|---|
| 基线：点击「打开本地文件…」弹出系统原生选择框 | 复现（before） |
| 最终：同一入口展开应用内只读树，不弹系统框；只含不支持二进制文件的 `data/` 被隐藏 | Pass |
| 懒加载展开（首次展开 `references/2024` 才触发 `vault_tree_children`） | Pass |
| 搜索过滤（未展开目录内文件 `diffusion-survey.pdf` 可被搜到；无匹配显示 “No matching files”） | Pass |
| 同一查询下异步 Wiki 结果返回时保持手动折叠（粘贴查询后 75 ms 折叠 `notes`，早于 150 ms 防抖；结果返回后 `notes` 仍为折叠） | Pass（logs/async-timing.log，screenshots/1332-async-*.png） |
| 树模式开启时隐藏 cmdk，Enter/点击不会误打开结果；URL 仍显示 “Open web address” | Pass |
| 键盘：Up/Down 移动焦点，Right 展开/进入，Left 折叠/回到父级，Enter 打开 | Pass |
| PDF / Markdown / HTML 都在当前右栏标签页打开 | Pass |
| 论文 PDF 与 `NOTES.md` 显示论文标题；`translated.pdf` / `bilingual.pdf` 被排除，`ordinary.pdf` 保留 | Pass |
| 最小右栏宽度可用（展开 `web` 并打开 `clip.html`） | Pass |
| 空 Vault 空态 “No files to open in this vault”；再次点击卡片收起树 | Pass |

## 文件
- `screenshots/1332-before-native-dialog.png`（90c504b46）
- `screenshots/1332-after-macos-vault-tree.png`（c9dbcb54c，树浏览 + 搜索 `diff`）
- `screenshots/1332-after-narrow-rail.png`（c9dbcb54c，最小宽度）
- `screenshots/1332-demo.mp4`（17.53 s：右栏启动页 → 展开/搜索 Vault 树 → 打开文件）
- 补充截图：`1332-async-control.png`、`1332-async-collapsed.png`、`1332-pdf-preview.png`、`1332-markdown-preview.png`、`1332-html-preview.png`、`1332-paper-titles.png`、`1332-empty-vault.png`
- `logs/`：`results.md`（逐场景记录）、`tauri-dev.log`、`cached-native-host.log`、`async-timing.log`、`fast-collapse.py`（异步折叠时序脚本）

## 未覆盖边界
- Windows WebView2、中文/空格路径、Drive/UNC 大小写：不在本会话范围（由 Windows 会话负责）。
- 原生宿主使用缓存的 debug 构建，没有在本 SHA 上重编（无 Rust 改动，前端为本 SHA）。
- 只测了浅色主题；没测翻译生成流程本身，只验证了生成文件名的过滤。
