"""Diagnostic-only sample encoding and pixel comparison. No production settings changed."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

root=Path(sys.argv[1])
summary=json.loads((root/"microbench.json").read_text())
frames=summary["frames"]
width,height=summary["width"],summary["height"]
results={}
for mode in summary["cases"]:
    source=root/"samples"/mode
    raw=mode=="raw-binary"
    destination=root/(mode+".mp4")
    inputs=["-f","rawvideo","-pixel_format","rgba","-video_size",f"{width}x{height}","-framerate","30"] if raw else ["-f","image2pipe","-framerate","30","-c:v","webp"]
    args=["ffmpeg","-nostdin","-v","error","-y",*inputs,"-i","pipe:0"]
    if raw:args+=["-vf","vflip"]
    args+=["-an","-c:v","libx264","-threads","2","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",str(destination)]
    started=time.monotonic()
    pipe=subprocess.Popen(args,stdin=subprocess.PIPE)
    feeding=0
    try:
        for frame in frames:
            payload=(source/(str(frame)+(".rgba" if raw else ".webp"))).read_bytes()
            t=time.monotonic()
            pipe.stdin.write(payload)
            feeding+=time.monotonic()-t
        pipe.stdin.close()
        assert pipe.wait(timeout=120)==0
    finally:
        if pipe.poll() is None:pipe.kill();pipe.wait()
    probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-of","json",str(destination)]))
    stream=probe["streams"][0]
    assert (stream["width"],stream["height"],stream["r_frame_rate"],int(stream["nb_read_frames"]))==(width,height,"30/1",len(frames))
    result={"encodeSeconds":time.monotonic()-started,"pipeWriteSeconds":feeding,"videoSha256":hashlib.sha256(destination.read_bytes()).hexdigest(),"frames":len(frames)}
    results[mode]=result
base=root/"baseline.mp4"
for mode,result in results.items():
    for metric in ("ssim","psnr"):
        test=root/(mode+".mp4")
        out=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-i",str(base),"-i",str(test),"-lavfi",metric,"-f","null","-"],capture_output=True,text=True,check=True)
        result[metric]=next(line.strip() for line in reversed(out.stderr.splitlines()) if ("All:" if metric=="ssim" else "average:") in line)
    result["bitExactSampleMP4"]=result["videoSha256"]==results["baseline"]["videoSha256"]
(root/"sample-comparison.json").write_text(json.dumps(results,indent=2))
print(json.dumps(results,indent=2))
