# #1331 macOS 中文输入法组字时按回车误发送

- code_branch: `review/1331-ime-enter-send`（基于 poco-ai/Agentero main `90c504b46`）
- code_sha: `838ff905cccad8675bfe144831a236f13c39736e`
- 结论: **PASS**（加固型修复；真实误发送未在本机复现，见下）

## 改动
- `src/hooks/use-ime-guard.ts`：组字状态改用 ref 同步判断；`compositionend` 后第一次被检查的按键（在任何 keyup 之前、1s 内）一律视为输入法确认键，不触发提交；新增 `compositionProps.onKeyUp` 清除该状态。原 100ms 宽限窗口和 keyCode 229 判断保留。
- `src/lib/core/ime.ts`：新增常量 `IME_CONFIRM_KEY_MAX_WAIT_MS = 1000`。
- `src/components/agent/composer/composer-inline-input.tsx`：contenteditable 绑定 `onKeyUp`。
- 3 个文件，+40 / -15；无 Rust / IPC / bindings 改动。

## 复现
- 本机（macOS，Apple Silicon）实测 Apple 简体拼音和豆包输入法 V1.1.2：确认 Enter 均在 compositionend 后约 10–20ms 到达且 keyCode=229，旧逻辑已拦截，未复现。
- 旧逻辑唯一会漏判的时序：确认 Enter 晚于 100ms 且不带 229 / isComposing。用模拟事件在真实桌面应用中验证：修复前会发送，修复后不发送，后续真实 Enter 正常发送。详见 `logs/repro-events.md`。
- 已给 Aphelios 准备事件记录页（`logs/ime-enter-log.html.txt`，改名 .html 用 Safari 打开），可在出问题的机器上采集真实时序做最终确认。

## 门禁
| 检查 | 结果 |
|---|---|
| `pnpm test` | PASS（418 files / 3832 tests；含既有 `test/file-tree-inputs.test.ts` IME 用例） |
| 本地临时单测 `tmp-ime-guard.test.ts`（未提交） | 修复后 9/9 PASS；修复前 5 项失败（`logs/unit-ime-guard-before-fix.log`） |
| `pnpm run lint:ts`（biome） | PASS（0 error，28 条既有 warning） |
| `pnpm typecheck` | PASS |
| `pnpm deps:check` | PASS |
| `pnpm run lint:rs`（clippy） | 未完成：本机磁盘不足，libduckdb-sys 构建写入失败；本次无 Rust 改动 |
| 桌面实测（右侧 Agent composer，`pnpm tauri dev`） | PASS：真实豆包/简拼确认不发送；二次 Enter 发送；模拟晚到 Enter 不发送 |
