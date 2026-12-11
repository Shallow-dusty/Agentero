# Agentero #1368 ACP Plan 卡片 —— macOS Before/After UI 验收

关联：poco-ai/Agentero#1368（多个 ACP CLI Agent 的 Plan 卡片几乎不可见）。
本分支只含验收产物（孤儿分支，无源码）；未修改源码、未改 `review/1368-acp-plan`、未开/评论任何 PR。

## 结论

| 场景 | Before `486d2e14` | After `51261147` |
|---|---|---|
| A 进行中（`update_plan` / `TodoWrite`） | 只有一行转圈的工具名，无 Plan 卡片 | 工具行下方独立显示 Plan 卡片（2/3 steps，当前步骤转圈） |
| A settle 完成后 | 只剩折叠的「Thought process」+ 回复 + `TurnChangesCard`；Plan 不见 | Plan 卡片（3/3 steps）在折叠块外默认展开，位于回复与 `TurnChangesCard` 之上 |
| A 展开折叠块 | 折叠块里只有原始 `TodoWrite` 工具行，展开也看不到计划内容 | 工具细节（Thought / TodoWrite / Read / Edit）全部在折叠块内，Plan 卡片仍在块外，不重复 |
| B 重启应用后历史回放（`session/load`） | 两轮都没有 Plan 卡片 | 两轮各自显示一张 Plan 卡片，归属到对应助手行，与回复 / `TurnChangesCard` 共存，无重复卡片 |

After 修复在本环境下按预期生效；Before 复现了 #1368 描述的问题。

## 环境

- macOS（Apple Silicon，aarch64-apple-darwin），浅色主题（引导页选择 Light），屏幕 1600×1200 pt。
- Node v24.21.0，pnpm 11.5.3，Rust/Cargo（`dev` profile）。
- 窗口固定：位置 (20,30)，大小 1400×1000 pt；截图用 `screencapture -x -R20,30,1400,1000`，两边同一 Vault 路径、同一 Agent 面板宽度、同一提示词。

## 核对的 SHA

- Before：`486d2e14ed87fdf10e3544b34e25fbf41cc44878`（`git checkout --detach` 后 `git rev-parse HEAD` 核对）
- After：`review/1368-acp-plan` = `512611471ef0f5f8510ea9cd18fa96d608c95064`（同上核对）
- 上游基线 `crates/agentero-core/src/paths.rs:136` 的 `unused_mut` 与本次无关，未触碰。

## 构建 / 启动命令与结果

| 步骤 | 命令 | 结果 |
|---|---|---|
| 资源准备 | `pnpm cli:bundle && pnpm dictionary:stage && pnpm pdfium:stage && pnpm adapters:stage` | 成功（`logs/after-stage.log`） |
| After 桌面端 | `cargo build -p agentero` @ 51261147 | 成功；前两次因缺 sidecar、磁盘满失败，补 stage / 清理 `target` 后通过（`logs/after-cargo-build.log`） |
| Before 桌面端 | `cargo build -p agentero` @ 486d2e14 | 第一次磁盘满失败，清理后成功（`logs/before-cargo-build.log`） |
| 前端 | `pnpm dev`（Vite，`http://localhost:1420`），每次切换提交后重启 | 成功 |
| 启动应用 | `RUST_LOG=info ./target/debug/agentero`（等同 `pnpm tauri dev` 的 Host + devUrl 前端；切换提交时先退出应用、重启 Vite） | 成功（`logs/*-app*.log`） |
| After 单测 | `pnpm exec vitest run test/agent-chat-state.test.ts` | 52/52 通过 |
| After Rust 单测 | `cargo test -p agentero --lib plan` | 10/10 通过（含 `plan_snapshots_replace_the_single_plan_part`） |
| After 契约 | `cargo test -p agentero --lib export_typescript_bindings`、`app::events_contract` | 1/1、11/11 通过 |

## 测试入口：本地 ACP stub

未连接外部付费 LLM / 真实 CLI Agent。改为在真实 Agentero 桌面应用（Tauri Host + React 前端）里注册一个本地自定义 ACP Agent：

- `~/.config/agentero/agents.json`：`{"id":"acp-plan-stub","template":"custom","command":"/opt/homebrew/bin/node","args":["~/acp1368/stub/acp-plan-stub.mjs"]}`（脚本见 `logs/acp-plan-stub.mjs`）。
- stub 走标准 ACP stdio JSON-RPC：`initialize`、`session/new`、`session/prompt`、`session/list`、`session/load`（`loadSession: true`）。
- 每轮发出：`agent_thought_chunk` → `update_plan` 或 `TodoWrite` 工具调用（`rawInput` 带 plan/todos，4 次快照逐步推进状态）→ 读文件 → 真实编辑 `notes/reading-plan.md`（产生 `TurnChangesCard`）→ 回复文本。
- 第 3 次快照后 stub 在文件闸门处暂停，用于截取「进行中」画面；`touch stub-state/go` 后完成该轮。
- 两边 stub 收发的 `session/update` 数量一致（live 37 条、回放 39 条，见 `logs/*-stub-*.log`）。

## 截图说明（`screenshots/`，成对）

| 文件 | 场景 |
|---|---|
| `before-a1-live-update-plan.png` / `after-a1-live-update-plan.png` | 场景 A，第 1 轮 `update_plan` 进行中（stub 暂停在第 3 次快照） |
| `before-a2-settled-update-plan.png` / `after-a2-settled-update-plan.png` | 场景 A，第 1 轮 settle 完成：回复 + `TurnChangesCard`（reading-plan.md +12） |
| `before-a3-live-todowrite.png` / `after-a3-live-todowrite.png` | 场景 A，第 2 轮 `TodoWrite` 进行中 |
| `before-a4-settled-todowrite.png` / `after-a4-settled-todowrite.png` | 场景 A/B，第 2 轮 settle 完成，两轮回复与 `TurnChangesCard` 共存 |
| `before-a5-settled-fold-expanded.png` / `after-a5-settled-fold-expanded.png` | 展开第 2 轮「Thought process」：工具细节在折叠块内；After 的 Plan 卡片在块外且只有一张 |
| `before-b1-history-replay-top.png` / `after-b1-history-replay-top.png` | 场景 B，退出并重启应用，会话经 ACP `session/load` 回放（顶部） |
| `before-b2-history-replay-bottom.png` / `after-b2-history-replay-bottom.png` | 场景 B，回放滚到底部 |

截图只含测试 Vault（`~/acp1368/vault`）、stub 生成的样例内容，无账号或密钥信息。

## 已知差异与未覆盖边界

- 未测真实外部 CLI Agent（Codex `update_plan`、Claude Code `TodoWrite`、其他 ACP CLI 的原生 `SessionUpdate::Plan`）和真实模型输出；stub 只模拟工具派生 Plan 的事件形状。原生 `SessionUpdate::Plan` 路径未在 UI 里截图。
- mid-turn steer（回合中追加消息时 Plan 归属）未在 UI 中操作，只由 After 的单测覆盖。
- 历史回放只测了「退出应用 → 重启 → 自动恢复标签并 `session/load`」入口，未测从历史列表手动打开。
- 画面差异与修复无关的部分：After 的 a1–a5 中间区为空，Before 和两边的 b1/b2 中间区显示 Library 标签（重启恢复布局所致）；After 回放标签标题取自 stub `session/list` 的 title（首条提示词含 Agentero 注入的上下文），Before 标签标题为用户提示词。`TurnChangesCard` 的 +12 / +7 两边一致。
- `logs/before-app.log` 中的 `session/load ... ENOENT` 是重启时恢复了 After 那次已清理的旧 stub 会话所致，随后新建会话，不影响 Before 截图。
- 只在 macOS 验证；Windows / Linux 未测。
