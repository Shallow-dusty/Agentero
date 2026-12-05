import Carbon
import Foundation
let args = CommandLine.arguments
if args.count > 2 && args[1] == "register" {
  let st = TISRegisterInputSource(URL(fileURLWithPath: args[2]) as CFURL); print("register", st)
}
let want = args.last!
let list = TISCreateInputSourceList(nil, true).takeRetainedValue() as! [TISInputSource]
for s in list {
  let idp = TISGetInputSourceProperty(s, kTISPropertyInputSourceID)
  let id = Unmanaged<CFString>.fromOpaque(idp!).takeUnretainedValue() as String
  if id.contains("doubao") || id.contains("SCIM") { print(id) }
  if id == want { print("enable", TISEnableInputSource(s), "select", TISSelectInputSource(s)) }
}
