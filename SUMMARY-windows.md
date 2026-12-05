# #1331 中文输入法回车误发送：Windows WebView2「编辑既有消息」实机验收（最终 SHA）

- **code_sha**：`15f89b7c35af1c1f12cdf73458455736a051151f`（`fix/1331-ime-enter-send`），独立 worktree detached checkout，只读；验收后 `git status --porcelain` 为空
- **对照基线**：`upstream/main@90c504b463d8a25eadeb52dd2e9257c43ac62227`（Windows 未跑基线对照，见“未覆盖边界”）
- **结论（Windows 部分）**：**PASS**。编辑既有消息时，组字确认之后、`keyup` 之后按下的第一次普通 Enter 都立即重发（9/9，含确认后 154–211ms 的快速 Enter）；TSF 内联组字下鼠标点选后 288ms 的 Enter 按设计被吞一次，`keyup` 后第二次 Enter 重发。没有出现误发送、重复发送或吞掉普通 Enter 的情况。
- 本项没有 UI 改动，没有截图和 Demo。

## 环境

| 项 | 值 |
|---|---|
| OS | Microsoft Windows Server 2022 Standard 10.0.20348（build 20348） |
| 架构 | x86_64（64-bit），无 GPU，远程桌面会话 |
| WebView2 Runtime | 158.0.4370.61 |
| 运行方式 | `pnpm tauri dev`（Tauri 2 / WebView2），Node v24.22.2，pnpm 11.5.3，rustc 1.100.1 |
| 输入法 | 微软拼音 `0804:{81D4E9C9-1D3B-41BC-9E6C-4B40BF79E35E}`（`zh-Hans-CN`，通过 `Add-WindowsCapability Language.Basic~~~zh-CN~0.0.1.0` 安装） |
| Agent | Pi（`pi-acp` + `@earendil-works/pi-coding-agent`），`ollama-cloud` / `gpt-oss:20b`，有真实回复 |

## 执行命令与退出码

| 命令 | 退出码 |
|---|---|
| `git worktree add --detach ..\Agentero-1331 15f89b7c35af1c1f12cdf73458455736a051151f` | 0 |
| `pnpm install` | 0（`logs/windows/build/pnpm-install.log`） |
| `pnpm cli:bundle && pnpm dictionary:stage && pnpm pdfium:stage && pnpm adapters:stage` | 0（`logs/windows/build/stage.log`，`STAGE_EXIT 0`） |
| `npm.cmd i -g pi-acp @earendil-works/pi-coding-agent` | 0（Git Bash 下 `npm` 解析失败，改用 `npm.cmd`） |
| `pnpm tauri dev` | 0，冷编译 20m14s 后应用正常启动（`logs/windows/build/tauri-dev.log`）；验收期间保持运行 |
| `git -C Agentero-1331 rev-parse HEAD` / `git status --porcelain` | 0，`15f89b7c…`，工作树干净 |

## 方法

- 探针 `tools/windows/probe.js` 只在 WebView2 DevTools 控制台注入，**没有改任何源码**。它在 window capture 阶段记录 `composition*`、`keydown/keyup`、`beforeinput/input`、指针和焦点事件（`key/code/keyCode/isComposing/defaultPrevented`），在 bubble 阶段再记一次 `keydown:after-react` 读 React 处理后的 `defaultPrevented`，并记录编辑框挂载/卸载（`edit-editor-open/closed`）和 IPC 调用。结束后 `copy(__imeProbe.dump())` 导出。
- 流程：已有用户消息 → UIA 点 `Edit` → 点进 textarea、`Ctrl+A` → 微软拼音输入 → 用 Enter / 空格 / 数字键 / 鼠标点选确认 → 按 Enter。判定“已重发”的依据：编辑框卸载 + `keydown:after-react defaultPrevented=true` + IPC，且 `logs/windows/agentero-host-agent-runs.log` 中 `agent_run_once` 共 10 次（初始消息 1 次 + 9 个用例各 1 次），没有重复发送。
- `tools/windows/analyze.py`、`split.py` 用于生成 readable 和分用例文件；`clickenter.ps1` 是用 `user32.dll` 发真实点击 + Enter 的辅助脚本；`chrome-control-textarea.html` 是 Chrome 对照页。

## 关键结果（最终 SHA `15f89b7c3`，编辑既有消息 textarea）

本机微软拼音在 WebView2 中出现两种模式，结果分开列：
- **IMM 兼容模式**（候选窗在屏幕左上角，非内联）：组字期间按键为 `key=Process keyCode=229`，确认时直接 `input insertText`，**不发 `compositionstart/end`**。
- **TSF 内联模式**：有完整 `compositionstart → compositionupdate → compositionend`，`input insertCompositionText`。

两种模式会在同一次运行中随机切换（见“观察”）。

| # | 模式 | 确认方式 | 事件序列（ms） | 结果 | 日志 |
|---|---|---|---|---|---|
| 01 | IMM | 组字中按 Enter（按拉丁原文上屏） | keydown Enter `Process/229` → insertText `n,i,h,a,o` → keyup `229` | 不重发 ✅；4.9s 后普通 Enter `13`：编辑框卸载，`defaultPrevented=true`，重发 ✅ | `01-…` |
| 02 | IMM | 空格选 `你好` | keydown Space `229` → insertText `你`,`好` → keyup Space (51966.2) → keydown Enter `13` (53040.8，Δkeyup 1075) | 立即重发 ✅ | `02-…` |
| 03 | IMM | 数字键 `1` 选 `世界` | keyup Digit1 `229` (63331.0) → insertText → keydown Enter `13` (63533.8，Δkeyup 203) | 立即重发 ✅ | `03-…` |
| 04 | IMM | 鼠标点选 IME 候选窗 `测试` | insertText `测`,`试` (83609.0) → keydown Enter `13` (83763.6，Δ上屏 155)，无 composition 事件 | 立即重发 ✅（见观察 2） | `04-…` |
| 05 | IMM | 组字中按 Enter（拉丁上屏） | 同 01 | 不重发 ✅；后续普通 Enter 重发 ✅ | `05-…` |
| 06 | IMM | 组字中按 Enter 上屏 `hello` | keyup Enter `229` (≈185290) → keydown Enter `13` (185499.1，距确认 Enter 211) | **keyup 后首次普通 Enter 立即重发** ✅ | `06-…` |
| 07 | IMM | 空格选 `你好` | keyup (199350.4) → keydown Enter `13` (199504.0，Δkeyup 154) | 立即重发 ✅ | `07-…` |
| 08 | IMM | 空格选 `世界` | keyup (214163.7) → keydown Enter `13` (214373.9，Δkeyup 210) | 立即重发 ✅ | `08-…` |
| 09 | **TSF 内联** | 鼠标点选候选 `测试` | compositionstart (227376.4) → … → compositionend `测试` (233618.7) → keydown Enter `13` isComposing=false (233906.2，**Δcompend 288**) `defaultPrevented=false` → `insertLineBreak` → keyup；第二次 Enter (240186.3) | 第一下**不重发**（按设计吞一次，textarea 插入换行）；keyup 后第二次 Enter `defaultPrevented=true`，重发 `测试` ✅ | `09-…` |

`#09` 与 macOS `doubao-05` 行为一致（compositionend 后 1s 内、keyup 前的第一次 Enter 被当作确认键）。`#06/#07/#08/#03` 覆盖了“确认 → keyup → 首次普通 Enter”在 150–210ms 内的快速路径：`onKeyUp` 已清掉等待标记，没有误吞。

## Chrome 对照（同一台机器、同一输入法）

在独立 Chrome 页面 `tools/windows/chrome-control-textarea.html` 中，微软拼音始终给出完整 `compositionstart → compositionupdate(n … 你好) → input isComposing=true → compositionend 你好`，说明输入法本身正常。该对照只用来解释 WebView2 中 IMM 模式的事件差异，不作为 Agentero 的验收证据。

## 观察（不阻塞合入）

1. **WebView2 下微软拼音可能退回 IMM 模式**：9 个用例中 8 个是 IMM 模式（无 composition 事件，组字按键全部 `keyCode=229`），只有 #09 和一次主输入框测试拿到 TSF 内联组字。退回原因没有查清，可能与远程桌面、UIA 自动化或 `ctfmon` 状态有关。在 IMM 模式下，确认键本身是 `229`，`isImeKeyboardEvent` 已经能挡住，#1331 的新逻辑不参与。
2. **IMM 模式下“鼠标点选后 1s 内按 Enter”会立即重发**（#04，Δ155ms）。原因是这种模式没有 `compositionend`，`awaitingConfirmKeyRef` 不会置位。这里的点选在 IME 自己的候选窗里已经上屏，Enter 不是确认键，发送符合用户意图，不算误发；但它与 macOS / TSF 内联模式“吞一次”的行为不一致。
3. #09 被吞的那一下 Enter 没有 `preventDefault`，textarea 留下 `insertLineBreak`，重发时末尾换行被裁掉，显示为 `测试`。与 macOS 报告的“吞一次”代价相同。

## 未覆盖边界

- **TSF 内联模式下的键盘确认（Enter/空格/数字键）+ 随后 Enter**：多次尝试（重启 `ctfmon`、切换窗口、重新聚焦）都没能让编辑框稳定回到内联模式，只覆盖了内联模式下的鼠标点选（#09）。
- 没有跑 `90c504b46` 基线对照（需要再冷编译一次约 20 分钟）；#1331 的基线差异见 macOS 部分。
- 只测了编辑既有消息 textarea；Windows 上的 composer、重命名、弹层 Escape 等入口未测（不在本项范围，macOS 部分已覆盖）。
- 只测了微软拼音，未测搜狗、豆包等第三方输入法；只测了 Windows Server 2022（无桌面版 Windows 10/11 实机）。
- 输入由自动化工具注入（computer tool / `user32.dll`），不是真人键盘；computer tool 每次按键后会补发一串修饰键 keyup，readable 已过滤，raw 中保留。

## 目录

- `logs/windows/raw/NN-*.jsonl`：分用例的探针原始事件；`full-round1.json`、`full-round2.json` 为两轮完整导出
- `logs/windows/readable/NN-*.txt`：过滤修饰键 keyup、鼠标/焦点、beforeinput 后的可读版本
- `logs/windows/agentero-host-agent-runs.log`：宿主日志中 `agent_run_once` / `agent_run_session` 行
- `logs/windows/build/`：`pnpm install`、staging、`pnpm tauri dev` 输出（已去掉 ANSI 和编译进度条）
- `tools/windows/`：探针、分析脚本、点击辅助脚本、Chrome 对照页（仅用于验收）
