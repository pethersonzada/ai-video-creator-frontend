#!/usr/bin/env python3
"""Portable release gate for the committed Motion assets (stdlib only)."""
import json, math, re, struct
from pathlib import Path
from xml.etree import ElementTree as ET
P=Path(__file__).resolve().parents[1]
RES=P/"apps/android/app/src/main/res"
NS="{http://schemas.android.com/apk/res/android}"
def xml(p): return ET.parse(p).getroot()
def size(p):
    with p.open("rb") as f: data=f.read(24)
    assert data[:8]==b"\x89PNG\r\n\x1a\n", p
    return struct.unpack(">II",data[16:24])
source=P/"brand/motion.svg"
s=xml(source)
assert s.attrib["viewBox"]=="0 0 108 108"
assert (P/"web/public/motion.svg").read_bytes()==source.read_bytes()
paths=[s.find(f".//*[@id='{id}']").attrib["d"] for id in ("primary","secondary")]
for data in paths:
    nums=[float(x) for x in re.findall(r"-?\d+(?:\.\d+)?",data)]
    assert all(math.hypot(x-54,y-54)<=33 for x,y in zip(nums[::2],nums[1::2]))
for name in ["avc_motion_foreground","avc_motion_monochrome"]:
    v=xml(RES/"drawable"/f"{name}.xml")
    assert v.attrib[NS+"viewportWidth"]=="108"
    assert v.attrib[NS+"viewportHeight"]=="108"
    assert [x.attrib[NS+"pathData"] for x in v.findall("path")]==paths
for api in [26,33]:
    for name in ["ic_launcher","ic_launcher_round"]:
        v=xml(RES/f"mipmap-anydpi-v{api}/{name}.xml")
        assert v.find("background").attrib[NS+"drawable"]=="@drawable/avc_motion_background"
        assert v.find("foreground").attrib[NS+"drawable"]=="@drawable/avc_motion_foreground"
        assert (v.find("monochrome") is not None)==(api>=33)
for density,n in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    for name in ["ic_launcher","ic_launcher_round"]:
        assert size(RES/f"mipmap-{density}/{name}.png")== (n,n)
manifest=json.loads((P/"web/public/manifest.webmanifest").read_text())
assert manifest["short_name"]=="AVC" and manifest["name"]=="AI Video Creator"
for item in manifest["icons"]:
    n=int(item["sizes"].split("x")[0]); assert size(P/"web/public"/item["src"].lstrip("/"))==(n,n)
print("Motion: safe geometry, vector parity, adaptive variants and raster sizes PASS")
