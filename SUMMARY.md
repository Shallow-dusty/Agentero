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

---

# Windows WebView2 实机验收（追加）

- 结论：**PASS**（Windows 范围内）；未复现代码 bug。
- checkout SHA：`c9dbcb54cc4c5d38f137c043bb16e020eec70317`（detached，代码分支只读、未修改）。
- 环境：Windows Server 2022，x64，WebView2，`pnpm tauri dev`（debug），Node 24.22.2，pnpm 11.5.3，Rust 1.100.1，浅色主题。
- 测试 Vault：`C:\Users\Administrator\Documents\Vault 测试 1332`（中文 + 空格）；其中 `case test\` 用 `fsutil file setCaseSensitiveInfo ... enable` 开启大小写敏感，建了只差大小写的 `Docs\Upper note.md` 与 `docs\lower note.md`。

## 执行命令与退出码
| 命令 | 退出码 / 结果 | 日志 |
|---|---|---|
| `pnpm typecheck` | 0 | windows/logs/typecheck.log |
| `pnpm exec vitest run test/sidebar test/vault test/workspace test/file-tree` | 0；18 文件 / 161 用例通过 | windows/logs/vitest-related.log |
| `pnpm test` | 0；418 文件通过 / 1 跳过，3828 用例通过 / 5 跳过 | windows/logs/pnpm-test.log |
| `pnpm cli:bundle && pnpm dictionary:stage && pnpm pdfium:stage && pnpm adapters:stage` | 0 | windows/logs/prestage.log |
| `pnpm tauri dev` | 首次因 C 盘满（os error 112）编译失败；删掉 `target/debug/incremental` 和 `target/release` 后重跑成功（Rust 编译 11m29s），日志无 ERROR/panic | windows/logs/tauri-dev.log |

## 场景结果
| 场景 | 结果 | 截图 |
|---|---|---|
| 右栏启动页 →「Open local file…」展开应用内只读树，不弹系统框；`empty dir`、`misc` 隐藏 | Pass | windows/screenshots/win-final-01-tree-root.png |
| 中文 + 空格路径懒加载逐级展开 `Notes 中文/子目录 深层/第三层/deep note.md` | Pass | screenshots/1332-after-windows-vault-tree.png |
| 点击 `deep note.md` 在当前右栏标签打开 | Pass | windows/screenshots/win-final-09-open-deep-unicode-path.png |
| 只差大小写的兄弟目录 `Docs` / `docs` 分别懒加载，子项不串 | Pass | windows/screenshots/win-final-02-case-distinct-dirs.png |
| `Docs/Upper note.md`、`docs/lower note.md` 按原始路径各自打开正确内容 | Pass | win-final-03-open-upper-Docs.png, win-final-05-open-lower-docs.png |
| 键盘：点击行后 Down/Right 展开并移动焦点，Enter 打开 | Pass | win-final-04-keyboard-nav.png |
| 搜索 `note` 过滤树，树模式下不显示 cmdk 结果列表 | Pass | win-final-06-search-filter-no-cmdk.png |
| 过滤态手动折叠 `.agents`，等 5 s 后仍保持折叠 | Pass | win-final-07-filter-collapse-kept.png |
| 树模式下搜索 `lower note` 后按 Enter，不会误打开任何结果 | Pass | win-final-08-enter-no-cmdk-open.png |
| 搜索 `diff` 命中未展开目录 `docs/2024 reports` 的 PDF 并在右栏打开 | Pass | win-final-10-open-pdf.png |

## Windows 未覆盖
- UNC（`\server\share`）Vault 和盘符大小写不同的 Vault 根路径没有在 UI 里实测；这两种情况只靠既有单测覆盖。
- 异步 Wiki 结果：这个 Vault 没有 Wiki 索引，UI 上看不出结果什么时候返回；只能确认折叠后 5 s 内状态不变。精确时序以 macOS 的 async-timing.log 为准。
- 窄栏、多窗口、125% DPI 没测；Windows 端没录 Demo（Demo 由 macOS 会话提供）。
