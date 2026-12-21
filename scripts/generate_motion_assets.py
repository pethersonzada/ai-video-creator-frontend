#!/usr/bin/env python3
"""Derive all artwork from brand/motion.svg; run with Python 3 and Pillow."""
from pathlib import Path
from xml.etree import ElementTree as ET
import argparse, io, json, math, re
from PIL import Image, ImageDraw, ImageColor
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "brand/motion.svg"
ANDROID = ROOT / "apps/android/app/src/main/res"
WEB = ROOT / "web/public"
NS = {"s": "http://www.w3.org/2000/svg"}
root = ET.parse(SOURCE).getroot()
assert root.attrib["viewBox"] == "0 0 108 108"
get = lambda i: root.find(f".//*[@id='{i}']")
bg = get("background").attrib["fill"]
primary = get("primary").attrib
secondary = get("secondary").attrib
gradient = get("motion")
stops = [s.attrib["stop-color"] for s in gradient]
gx0, gy0, gx1, gy1 = (float(gradient.attrib[k]) for k in ("x1","y1","x2","y2"))
def polygon(d):
    assert re.fullmatch(r"[MLZ\d.\s-]+", d)
    nums = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", d)]
    return list(zip(nums[::2], nums[1::2]))
points = [polygon(primary["d"]), polygon(secondary["d"])]
assert all(math.hypot(x-54,y-54) <= 33 for group in points for x,y in group)
def vector(mask=False, background=False, width=108, viewport=108):
    offset = (108-viewport)/2
    group = f'<group android:translateX="{-offset:g}" android:translateY="{-offset:g}">' if offset else ""
    gradient_xml = f'<aapt:attr name="android:fillColor"><gradient android:type="linear" android:startX="{gx0:g}" android:startY="{gy0:g}" android:endX="{gx1:g}" android:endY="{gy1:g}" android:startColor="{stops[0]}" android:endColor="{stops[1]}"/></aapt:attr>'
    p = f'<path android:pathData="{primary["d"]}" android:fillColor="#FFFFFFFF"/>' if mask else f'<path android:pathData="{primary["d"]}">{gradient_xml}</path>'
    q = f'<path android:pathData="{secondary["d"]}" android:fillColor="#FFFFFFFF"/>' if mask else f'<path android:pathData="{secondary["d"]}" android:fillColor="{secondary["fill"]}" android:fillAlpha="{secondary["opacity"]}"/>'
    base = f'<path android:fillColor="{bg}" android:pathData="M0 0 H108 V108 H0 Z"/>' if background else ""
    return f'<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt" android:width="{width}dp" android:height="{width}dp" android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">{group}{base}{p}{q}{"</group>" if group else ""}</vector>\n'
def image(size, viewport=108, mask="square"):
    # Supersampled polygon rasterization; generate an opaque full bleed background first.
    aa=4; n=size*aa; scale=n/viewport; off=(108-viewport)/2
    transform=lambda p: tuple((v-off)*scale for v in p)
    im=Image.new("RGBA",(n,n),bg)
    p_mask=Image.new("L",(n,n)); ImageDraw.Draw(p_mask).polygon([transform(p) for p in points[0]],fill=255)
    sx,sy=ImageColor.getrgb(stops[0]),ImageColor.getrgb(stops[1]); dx,dy=gx1-gx0,gy1-gy0; den=dx*dx+dy*dy
    # Per-pixel linear gradient using SVG user-space coordinates.
    gr=Image.new("RGB",(n,n)); pixels=gr.load()
    bounds=p_mask.getbbox()
    for y in range(bounds[1],bounds[3]):
        for x in range(bounds[0],bounds[2]):
            t=max(0,min(1,((x/scale+off-gx0)*dx+(y/scale+off-gy0)*dy)/den))
            pixels[x,y]=tuple(round(a+(b-a)*t) for a,b in zip(sx,sy))
    im.paste(gr,(0,0),p_mask)
    s_mask=Image.new("L",(n,n));ImageDraw.Draw(s_mask).polygon([transform(p) for p in points[1]],fill=round(255*float(secondary["opacity"])))
    im.paste(secondary["fill"],(0,0,n,n),s_mask)
    if mask!="square":
        mask_img=Image.new("L",(n,n)); d=ImageDraw.Draw(mask_img)
        if mask=="circle": d.ellipse((0,0,n-1,n-1),fill=255)
        elif mask=="rounded": d.rounded_rectangle((0,0,n-1,n-1),radius=round(n*.22),fill=255)
        elif mask=="squircle":
            d.polygon([(n/2+(n/2-1)*math.copysign(abs(math.cos(t))**.5,math.cos(t)),n/2+(n/2-1)*math.copysign(abs(math.sin(t))**.5,math.sin(t))) for t in [i*math.tau/360 for i in range(360)]],fill=255)
        else: raise ValueError(mask)
        im.putalpha(mask_img)
    return im.resize((size,size),Image.Resampling.LANCZOS)
def png(im):
    buf=io.BytesIO(); im.save(buf,format="PNG",optimize=True);return buf.getvalue()
def assets():
    out={}
    def add(path, data):out[path]=data.encode() if isinstance(data,str) else data
    add(ANDROID/"drawable/avc_motion_foreground.xml",vector())
    add(ANDROID/"drawable/avc_motion_monochrome.xml",vector(mask=True))
    add(ANDROID/"drawable/avc_launcher.xml",vector(background=True,width=48,viewport=72))
    add(ANDROID/"drawable/avc_motion_background.xml",f'<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="{bg}"/></shape>\n')
    for api in [26,33]:
        xml='<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@drawable/avc_motion_background"/><foreground android:drawable="@drawable/avc_motion_foreground"/>'
        if api==33:xml+='<monochrome android:drawable="@drawable/avc_motion_monochrome"/>'
        xml+='</adaptive-icon>\n'
        for name in ["ic_launcher","ic_launcher_round"]:add(ANDROID/f"mipmap-anydpi-v{api}/{name}.xml",xml)
    for density,size in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
        for name,mask in [("ic_launcher","square"),("ic_launcher_round","circle")]:
            add(ANDROID/f"mipmap-{density}/{name}.png",png(image(size,72,mask)))
    add(ANDROID/"drawable/avc_splash.xml",f'<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@drawable/avc_motion_background"/><item android:width="108dp" android:height="108dp" android:gravity="center" android:drawable="@drawable/avc_motion_foreground"/></layer-list>\n')
    theme='<resources><style name="Theme.AVC" parent="android:style/Theme.Material.Light.NoActionBar"><item name="android:windowBackground">@drawable/avc_splash</item></style></resources>\n'
    add(ANDROID/"values/motion_theme.xml",theme)
    add(ANDROID/"values-v31/motion_theme.xml",f'<resources><style name="Theme.AVC" parent="android:style/Theme.Material.Light.NoActionBar"><item name="android:windowBackground">{bg}</item><item name="android:windowSplashScreenBackground">{bg}</item><item name="android:windowSplashScreenAnimatedIcon">@drawable/avc_motion_foreground</item></style></resources>\n')
    add(WEB/"motion.svg",SOURCE.read_bytes())
    for n in (192,512):
        add(WEB/f"icons/avc-{n}.png",png(image(n,84)))
        add(WEB/f"icons/avc-maskable-{n}.png",png(image(n,108)))
    add(WEB/"icons/apple-touch-icon.png",png(image(180,84)))
    ico=io.BytesIO();image(48,84).save(ico,format="ICO",sizes=[(16,16),(32,32),(48,48)]);add(WEB/"favicon.ico",ico.getvalue())
    add(WEB/"manifest.webmanifest",json.dumps({"id":"/studio.html","name":"AI Video Creator","short_name":"AVC","start_url":"/studio.html","scope":"/","display":"standalone","theme_color":bg,"background_color":bg,"icons":[{"src":f"/icons/avc{'-maskable' if purpose=='maskable' else ''}-{n}.png","sizes":f"{n}x{n}","type":"image/png","purpose":purpose} for purpose in ("any","maskable") for n in (192,512)]},indent=2)+"\n")
    # Real generated preview, not screenshots from an emulator.
    preview=Image.new("RGB",(840,300),"#111016");d=ImageDraw.Draw(preview)
    for i,(mask,label) in enumerate([("circle","Circular"),("rounded","Arredondado"),("square","Quadrado"),("squircle","Squircle")]):
        im=image(172,72,mask);x=24+i*205;preview.paste(im,(x,38),im);d.text((x+10,230),label,fill="white")
    add(ROOT/"brand/motion-mask-preview.png",png(preview))
    return out
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--check",action="store_true");args=p.parse_args()
    files=assets()
    for path,data in files.items():
        if args.check:
            assert path.read_bytes()==data, f"Stale asset: {path}"
        else:path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)
    print(f"{len(files)} derived assets verified" if args.check else f"{len(files)} derived assets generated")
