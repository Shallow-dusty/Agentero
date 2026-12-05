# 复现事件记录（Agentero 0.19.4 dev，macOS，右侧 Agent composer）

来源：临时调试 overlay（窗口级 capture 监听，记录 keydown / composition* / beforeinput / submit），截图见 screenshots/。时间单位 ms。

## Apple 简体拼音（com.apple.inputmethod.SCIM.ITABC），nihao + Enter
- keydown n/i/h/a/o: keyCode=229 isComposing=true
- compositionend data="nihao"
- keydown key=Enter keyCode=229 isComposing=false   （约 10ms 后）
- 结果：只上屏 nihao，不发送（被 keyCode 229 拦截）

## 豆包输入法 V1.1.2（com.bytedance.inputmethod.doubaoime.pinyin），nihao + Enter
- 4544.0 beforeinput deleteCompositionText
- 4553.0 beforeinput insertFromComposition data="nihao"
- 4562.0 compositionend data="nihao"
- 4571.0 keydown key=Enter keyCode=229 isComposing=false
- 结果：只上屏，不发送。连打 "nihao\n"（无间隔）同样 compositionend 后 19ms 收到 keyCode=229 的 Enter，不发送。

## 豆包，nihao + Space 选词
- 441.0 insertFromComposition data="你好" → 451.0 compositionend → 464.0 keydown key=" " keyCode=229

结论：本机两种输入法下确认键都在 compositionend 之后约 10–20ms 到达，keyCode=229，旧逻辑可挡住，未复现误发送。

## 模拟「确认 Enter 晚到且无 229」（F9：在 composer 上派发 compositionstart/compositionend，300ms 后派发 keydown Enter keyCode=13）
- 修复前（upstream main 90c504b46）：1857 compositionend → 2160 keydown Enter keyCode=13 → 2165 submit  —— 误发送（screenshots/before-fix-late-enter-sends.png）
- 修复后（838ff905c）：5377 compositionend → 5680 keydown Enter keyCode=13 → 无 submit；7805 用户真实 Enter keyCode=13 → 7806 submit（screenshots/after-fix-full-sequence.png）
- 修复后 F10 普通 Enter（无组字）：立即 submit（screenshots/after-fix-plain-enter-sends.png）
