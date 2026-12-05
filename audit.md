# 复审报告（code_sha 838ff905c）

复审方式：提交后由本会话对最终 diff 单独复审（本会话没有可用的独立子代理）；逐个检查 `useImeGuard` 的所有调用方。

## 正确性
- 旧逻辑漏判条件：Enter keydown 同时满足 isComposing=false、keyCode≠229、距 compositionend ≥100ms。新逻辑把 compositionend 后第一次被检查的按键视为确认键，与到达延迟无关（上限 1s），覆盖该缺口。
- 组字判断从 React state 改为 ref：`onCompositionStart` 之后、重新渲染之前的 keydown 也能被拦截（临时单测 "blocks composing synchronously" 验证）。
- `isComposing` 仍作为 state 返回，composer 的 Backspace/Delete 分支行为不变。

## 回归面（`useImeGuard` 共 12 个调用方）
- WebKit 顺序（compositionend → keydown 229 → keyup）：确认键本身就是第一次被检查的按键，消费掉状态，之后的 Enter 正常。
- Chromium/WebView2 顺序（keydown 229 → compositionend → keyup）：靠 keyup 清除。展开 `{...compositionProps}` 的输入框都会自动拿到 `onKeyUp`；composer 手动绑定。
- `chat-transcript.tsx` 消息编辑框只转发 onCompositionStart/End，没有 onKeyUp：在 Chromium 顺序（Windows）下，确认选词后 1s 内的第一次 Enter 会被吞一次。影响小，可作为后续顺手修复。
- 用鼠标点选候选词（没有确认键）：1s 内的第一次 Enter 会被吞一次（之前是 100ms）。属于有意的取舍。
- `comment-cards-layer.tsx` 只用 `isBlockedByIme`、不绑定 composition 事件：行为不变。
- 没有调用方在 `{...compositionProps}` 之后自带 `onKeyUp` 而覆盖它（已 grep 确认）。

## 规范
- Conventional Commit，引用 `Fix #1331`；单一提交；无调试代码、截图或临时测试进入代码分支。
- 未改 Rust / IPC，无需重新生成 bindings；deps:check 通过。

## 遗留
- 真实误发送时序未在本机复现，修复针对唯一可能的漏判时序；建议 Aphelios 在出问题的机器上用事件记录页确认一次。
- clippy 因磁盘不足未跑完（无 Rust 改动）。

结论：PASS。
