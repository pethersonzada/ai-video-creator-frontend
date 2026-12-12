"""Automatic vertical narrated video; run in Kaggle with GPU and internet."""
import asyncio, re, subprocess, textwrap, argparse, json
from pathlib import Path

def run(*args):
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y",*map(str,args)],check=True)

def split_story(text, count=6):
    words=text.split()
    if not words: raise ValueError("Roteiro vazio")
    count=min(count,len(words))
    return [" ".join(words[i*len(words)//count:(i+1)*len(words)//count]) for i in range(count)]

async def voice(text,path):
    import edge_tts
    maker=edge_tts.SubMaker()
    with open(path,"wb") as f:
        async for chunk in edge_tts.Communicate(text,"pt-BR-AntonioNeural",boundary="WordBoundary").stream():
            if chunk["type"]=="audio": f.write(chunk["data"])
            elif chunk["type"]=="WordBoundary": maker.feed(chunk)
    path.with_suffix(".srt").write_text(maker.get_srt(),encoding="utf-8")

def duration(path):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nw=1:nk=1",str(path)]))

def generate(story,style="cinematic illustrated storytelling, dramatic lighting, detailed digital art",out="/kaggle/working/video",scenes=6,seed=42):
    import torch
    from diffusers import StableDiffusionXLPipeline
    from PIL import Image
    root=Path(out).resolve(); root.mkdir(parents=True,exist_ok=True)
    parts=split_story(story,scenes)
    # Optional local translation model avoids paid API.
    from transformers import pipeline
    translator=pipeline("translation",model="Helsinki-NLP/opus-mt-ROMANCE-en",device=-1)
    pipe=StableDiffusionXLPipeline.from_pretrained("stabilityai/stable-diffusion-xl-base-1.0",torch_dtype=torch.float16,variant="fp16",use_safetensors=True)
    pipe.enable_model_cpu_offload()
    pipe.enable_vae_slicing()
    clips=[]
    for i,part in enumerate(parts):
        print(f"Scene {i+1}/{len(parts)}",flush=True)
        translated=translator(">>en<< "+part,max_length=256)[0]["translation_text"]
        prompt=f"{style}, {translated}, portrait composition, expressive visual narrative, no text"
        image=pipe(prompt=prompt,negative_prompt="text, watermark, distorted anatomy, blurry, low quality",height=1024,width=576,num_inference_steps=25,generator=torch.Generator(device="cpu").manual_seed(seed+i)).images[0]
        image.save(root/f"scene{i}.png")
        audio=root/f"scene{i}.mp3"
        asyncio.run(voice(part,audio))
        seconds=duration(audio)+0.35
        frames=int(seconds*30+0.999)
        clip=root/f"scene{i}.mp4"
        vf=f"scale=2160:3840,zoompan=z='min(zoom+0.0008,1.13)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={frames}:s=1080x1920:fps=30,subtitles=scene{i}.srt:force_style='Alignment=2,FontSize=18,Outline=2,MarginV=55'"
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",f"scene{i}.png","-i",audio.name,"-vf",vf,"-af","apad","-t",str(frames/30),"-c:v","libx264","-preset","fast","-pix_fmt","yuv420p","-c:a","aac","-ar","48000","-ac","2",clip.name],cwd=root,check=True)
        clips.append(clip)
    manifest=root/"concat.txt"
    manifest.write_text("\n".join(f"file '{p.name}'" for p in clips),encoding="utf-8")
    run("-f","concat","-safe","0","-i",manifest,"-c","copy","-movflags","+faststart",root/"final.mp4")
    print(root/"final.mp4")
    return root/"final.mp4"

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--story",required=True)
    p.add_argument("--style",default="cinematic illustrated storytelling, dramatic lighting, detailed digital art")
    p.add_argument("--out",default="/kaggle/working/video")
    p.add_argument("--scenes",type=int,choices=range(1,13),default=6)
    a=p.parse_args()
    generate(a.story,a.style,a.out,a.scenes)
