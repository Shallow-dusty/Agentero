param([int]$x,[int]$y,[int]$delayMs=300)
Add-Type @"
using System;using System.Runtime.InteropServices;
public static class SI{
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint d,UIntPtr e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte vk,byte sc,uint f,UIntPtr e);
}
"@
[SI]::SetCursorPos($x,$y) | Out-Null
Start-Sleep -Milliseconds 80
[SI]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [SI]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
Start-Sleep -Milliseconds $delayMs
[SI]::keybd_event(0x0D,0x1C,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [SI]::keybd_event(0x0D,0x1C,2,[UIntPtr]::Zero)
"clicked $x,$y then Enter after ${delayMs}ms"
