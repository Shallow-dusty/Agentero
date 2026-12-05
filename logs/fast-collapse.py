"""Send native macOS input with sub-150 ms spacing; not a page script."""
import ctypes as c
import subprocess
import sys
import time

class Point(c.Structure):
    _fields_ = [("x", c.c_double), ("y", c.c_double)]

class Size(c.Structure):
    _fields_ = [("w", c.c_double), ("h", c.c_double)]

class Rect(c.Structure):
    _fields_ = [("origin", Point), ("size", Size)]

cg = c.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
cf = c.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
def signature(lib, name, args, ret):
    f = getattr(lib, name)
    f.argtypes, f.restype = args, ret
    return f

PTR, U32, U64 = c.c_void_p, c.c_uint32, c.c_uint64
post = signature(cg, "CGEventPost", [U32, PTR], None)
flags = signature(cg, "CGEventSetFlags", [PTR, U64], None)
key = signature(cg, "CGEventCreateKeyboardEvent", [PTR, c.c_ushort, c.c_bool], PTR)
mouse = signature(cg, "CGEventCreateMouseEvent", [PTR, U32, Point, U32], PTR)
bounds = signature(cg, "CGDisplayBounds", [U32], Rect)
main = signature(cg, "CGMainDisplayID", [], U32)
free = signature(cf, "CFRelease", [PTR], None)
subprocess.run(["pbcopy"], input=b"zzquickcollapse", check=True)
rect = bounds(main())
x, y, lag = map(float, sys.argv[1:])
p = Point(rect.origin.x + x * rect.size.w / 1024, rect.origin.y + y * rect.size.h / 768)
t = time.monotonic()
def send(ev):
    post(0, ev)
    free(ev)
for down in (True, False):
    e = key(None, 9, down)
    flags(e, 1 << 20)
    send(e)
print(f"Command+V posted {1000*(time.monotonic()-t):.2f} ms after start", flush=True)
time.sleep(lag/1000)
send(mouse(None, 1, p, 0))
send(mouse(None, 2, p, 0))
print(f"Folder click posted {1000*(time.monotonic()-t):.2f} ms after start", flush=True)
