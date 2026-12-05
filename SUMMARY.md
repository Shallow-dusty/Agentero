# #1331 中文输入法回车误发送：macOS WKWebView 实机验收（最终 SHA）

- **code_sha**：`15f89b7c35af1c1f12cdf73458455736a051151f`（`fix/1331-ime-enter-send`，`fix(agent): guard late unmarked Enter after IME compositionend`），detached checkout，只读
- **对照基线**：`upstream/main@90c504b463d8a25eadeb52dd2e9257c43ac62227`
- **结论（macOS 部分）**：**PASS**，下文“未覆盖边界”中的项目除外
- **范围**：只覆盖 macOS WKWebView。Windows WebView2 的“编辑既有消息”复验由另一个 Windows 会话负责，结果追加在本分支的独立目录中（本会话不写 Windows 文件）。
- 本项没有 UI 改动，所以没有截图和 Demo。

## 环境

| 项 | 值 |
|---|---|
| OS | macOS 26.6.2 (25G83) |
| 架构 | arm64 (Apple Silicon) |
| 运行方式 | `pnpm tauri dev`（Tauri 2 / WKWebView，Vite 7.3.7，Node v24.21.0，pnpm 11.5.3） |
| 输入法 | Apple 简体拼音 `com.apple.inputmethod.SCIM.ITABC`；豆包输入法 `com.bytedance.inputmethod.doubaoime.pinyin`（V1.1.2） |

## 执行命令与退出码

| 命令 | 退出码 |
|---|---|
| `git checkout --detach 15f89b7c35af1c1f12cdf73458455736a051151f` | 0 |
| `pnpm tauri dev`（最终 SHA，含临时探针，见下） | 0，应用正常启动；验收结束后手动结束进程 |
| `git checkout --detach 90c504b463d8a25eadeb52dd2e9257c43ac62227` 后重启 `pnpm tauri dev`（基线对照） | 0，应用正常启动；对照完成后手动结束进程 |
| 验收后 `git checkout src/main.tsx && rm src/ime-probe.ts && git checkout --detach 15f89b7c3…` 然后 `git status --short` | 0，工作树干净 |

第一次 `pnpm tauri dev` 因磁盘不足（`No space left on device (os error 28)`）失败，原因是环境问题，与代码无关。清理 `target/debug/incremental` 等缓存后重跑成功。

## 方法

- 在工作树里临时加了事件探针 `src/ime-probe.ts`，并在 `src/main.tsx` 里 import。探针在 window capture 阶段记录 `compositionstart/update/end`、`keydown`、`keyup`、`beforeinput`、`input`，字段包括 `performance.now()`、相邻间隔 `dtPrev`、距上一次 compositionend 的 `sinceCompEnd`，以及 `key/code/keyCode/isComposing`。Enter 或 Escape 之后 120ms 再记一条 `outcome`，内容是输入框文本前后对比、`defaultPrevented`、目标是否仍挂载。日志 POST 到本机 `tools/macos/logserver.py`，写成 JSONL。**探针只在本地使用，没有提交到任何代码分支，验收后已删除。**
- “鼠标点选候选词”的做法：用 `tools/macos/click.swift` 发出真实的 CGEvent 鼠标点击，点在候选栏的第 N 个候选上，间隔约 200ms 后再发 Enter（keycode 36）或 Escape（keycode 53）。
- `outcome` 只反映 DOM 状态：输入框被清空，或编辑框卸载并出现新的用户消息，就判定为“已发送/已重发”。由于环境没有配置知乎 Access Secret，Agent 收到消息后只回复“尚未配置…”，不代表后端调用成功。

## 关键结果（最终 SHA `15f89b7c3`）

`Δ` 表示该事件距 `compositionend` 的毫秒数。

| 场景 | 输入法 | 事件序列（Δ ms） | 结果 | 日志 |
|---|---|---|---|---|
| 组字中按 Enter 确认（composer） | Apple 拼音 | compositionend → keydown Enter `keyCode=229` (15) → keyup `13` (17) | 只上屏 `nihao`，未发送 ✅ | `apple-pinyin-01` |
| 确认后再按普通 Enter | Apple 拼音 | keydown `13`（Δ 10390） | 发送，输入框清空 ✅ | `apple-pinyin-02` |
| 组字中按 Enter 确认（composer） | 豆包 | compositionend → keydown Enter `229` (20) | 只上屏，未发送 ✅ | `doubao-01` |
| 确认后再按普通 Enter | 豆包 | keydown `13` | 发送，输入框清空 ✅ | `doubao-02` |
| **鼠标点选候选后约 170ms 按 Enter（composer）** | 豆包 | compositionend(`你号`) → keydown Enter **`keyCode=13`, isComposing=false (174)** → beforeinput `insertParagraph` (176) → keyup (220) | **未发送**；第一下被拦截，contenteditable 插入了换行（`你号`→`你号\n\n`）✅ | `doubao-03` |
| 上一步 keyup 之后的第二次 Enter | 豆包 | keydown `13` | 发送，输入框清空 ✅ | `doubao-03b` |
| 鼠标点选后 202–221ms 按 Escape：重命名 | 豆包 | compositionend(`你好`) → keydown Escape `27` (221) → keyup 落在 body (293) | 重命名取消，文件名不变 ✅ | `doubao-04a` |
| 鼠标点选后按 Escape：Move… 弹层新建文件夹输入框 | 豆包 | compositionend(`你号`) → keydown Escape `27` (202) → keyup (274) | 弹层关闭 ✅ | `doubao-04b` |
| 鼠标点选后按 Escape：编辑既有消息 | 豆包 | compositionend(`你好`) → keydown Escape `27` (220) → keyup 落在 body (293) | 编辑取消，`defaultPrevented=true`，编辑框卸载 ✅ | `doubao-04c` |
| 编辑既有消息：鼠标点选后约 230ms 按 Enter，再按 Enter | 豆包 | compositionend → keydown Enter `13` (230) → `insertLineBreak` → keyup (278)；第二次 Enter | 第一下不重发（插入换行），keyup 后第二次 Enter 重发 `你号` ✅ | `doubao-05` |
| 数字键选词后约 200ms 按 Escape：重命名 | Apple 拼音 | compositionend → keydown `1` `229` (16) → keyup `1` (17) → keydown Escape `27` (207) | 重命名取消 ✅ | `apple-pinyin-05` |
| 编辑既有消息：数字键选词后约 190ms 按 Enter | Apple 拼音 | compositionend → keydown `1` (15) → keyup `1` (16) → keydown Enter `13` (190) | 立即重发 `你好`，不吞键（数字键的 keyup 已解除等待）✅ | `apple-pinyin-06` |
| 组字中按 Escape | 豆包 / Apple | compositionend(data=`''`) → keydown Escape `keyCode=229` (3 / 14) | 只取消组字，弹层或输入框保持打开 ✅ | `doubao-04b0`、`apple-pinyin-03` |

## 基线对照（`90c504b46`）

| 场景 | 基线 `90c504b46` | 最终 `15f89b7c3` |
|---|---|---|
| 豆包鼠标点选候选后约 200ms 按 Enter（composer） | compositionend → keydown Enter `13` (215) → keyup (268)，`defaultPrevented=true`，输入框清空，**立即发送** | keydown Enter `13` (174)，**不发送**，keyup 后的下一次 Enter 才发送 |

日志：`baseline-90c504b-doubao-mouse-pick-then-enter` 对比 `doubao-03`、`doubao-03b`。基线只有 100ms grace 窗口加 `keyCode=229` 判断，对这种迟到、不带 IME 标记的 Enter 不设防。最终 SHA 用“compositionend 之后第一次 Enter（1s 内、keyup 之前）一律拦截”覆盖了这个时序。

## 观察（不阻塞合入）

- 两种输入法用键盘确认时，确认 Enter 都在 compositionend 之后 15–20ms 到达，并带 `keyCode=229`，基线已能挡住。#1331 描述的误发送在本机只能用“鼠标点选后迅速按 Enter”的方式复现（基线上会发送）。
- 鼠标点选后被拦截的那一下 Enter 没有 `preventDefault`，所以 composer（contenteditable）里会留下 `insertParagraph` 换行，编辑框（textarea）里会留下 `insertLineBreak`。发送或重发时末尾空白会被裁掉（`doubao-05` 重发后显示 `你号`），不影响结果。属于设计上的“吞一次”代价，如需完全无副作用可另行讨论。

## 未覆盖边界

- **Apple 简体拼音的鼠标点选**：系统候选栏不接受合成的 CGEvent 点击，候选栏保持打开，随后 Enter 按拉丁字母原样上屏（`apple-pinyin-04`、`apple-pinyin-03`）。Apple 拼音的“选词后 1s 内 Escape/Enter”改用数字键选词覆盖（`apple-pinyin-05/06`）；它的 keyup 会解除等待，所以不经过“吞一次”分支。真人鼠标点选 Apple 候选栏仍待人工确认。
- **Windows WebView2**：本会话不覆盖，由另一个 Windows 会话负责。
- 只测了 Agent composer（inline contenteditable）、编辑既有消息 textarea、文件树重命名输入框、Move… 弹层输入框。Agent 历史重命名、research table 编辑器等其他复用 `useImeGuard` 的入口没有逐一实测。
- 没有覆盖 Safari 网页版或 Linux。

## 目录

- `logs/macos/raw/*.jsonl`：探针原始事件（含修饰键与 compositionupdate）
- `logs/macos/readable/*.txt`：过滤掉修饰键和 compositionupdate 后的可读版本
- `tools/macos/`：日志服务、可读化脚本、CGEvent 点击工具、输入法切换工具源码（仅用于验收）

## Windows WebView2 部分

由 Windows 会话追加，见 [`SUMMARY-windows.md`](SUMMARY-windows.md) 和 `logs/windows/`。结论：编辑既有消息链路 **PASS**（keyup 后首次普通 Enter 9/9 立即重发；TSF 内联模式鼠标点选后 288ms 的 Enter 按设计吞一次）。
