import Cocoa
let a = CommandLine.arguments
if a.count < 3 { let f = NSScreen.main!.frame; print("screen", f.width, f.height); exit(0) }
// args: x y in 1024x768 space
let f = NSScreen.main!.frame
let p = CGPoint(x: Double(a[1])! * f.width / 1024.0, y: Double(a[2])! * f.height / 768.0)
let src = CGEventSource(stateID: .hidSystemState)
func post(_ t: CGEventType) { let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!; e.setIntegerValueField(.mouseEventClickState, value: 1); e.post(tap: .cghidEventTap) }
post(.mouseMoved); usleep(80000)
post(.leftMouseDown); usleep(60000); post(.leftMouseUp)
if a.count > 3 { // then press Return after delay ms
  usleep(UInt32(a[3])! * 1000)
  let kc: CGKeyCode = a.count > 4 ? CGKeyCode(a[4])! : 36
  let d = CGEvent(keyboardEventSource: src, virtualKey: kc, keyDown: true)!; d.post(tap: .cghidEventTap)
  usleep(70000)
  let u = CGEvent(keyboardEventSource: src, virtualKey: kc, keyDown: false)!; u.post(tap: .cghidEventTap)
}
