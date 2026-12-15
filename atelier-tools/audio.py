"""Voice and scene audio for any validated Atelier JSON project."""
import argparse
import gc
import importlib.util
import json
import math
import sys
import tempfile
import resource
import subprocess
import time
import wave
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from scipy import signal
from audio_errors import AudioFailure,boundary,guarded_main

RATE=48000
FPS=30
DIR=Path(__file__).parent
SPEAKERS={"narrator":"pm_santa","lia":"pf_dora","ina":"pf_dora","teo":"pm_alex","nico":"pm_alex"}
TESTS={
    "documentario":("Durante o eclipse, a luz do Sol atravessa a atmosfera terrestre. É a atmosfera que dá à Lua aquele tom de cobre.",.96),
    "suspense":("Por um instante, a trilha ficou em silêncio. Depois, alguém chamou pelo nome dela, do lado de dentro.",.92),
    "curiosidade":("O que uma gaveta de letras tem a ver com a sua estante? A resposta está no tamanho de uma letra.",1.02),
    "dialogo":("Nico, você ainda está com a chave? Então, por que eu encontrei outra igual aqui?",.99),
}

def session(file,*_args,intra_threads=2,**_kwargs):
    options=ort.SessionOptions()
    options.intra_op_num_threads=intra_threads
    options.inter_op_num_threads=1
    return ort.InferenceSession(file if isinstance(file,bytes) else str(file),sess_options=options,providers=["CPUExecutionProvider"])

def phonemes(text):
    data=subprocess.check_output(["node",str(DIR/"phonemes.cjs"),text])
    return json.loads(data)

class Voices:
    def __init__(self,assets):
        self.assets=assets
        self.kokoro=None
        self.piper=None
        self.supertonic=None
        self.intra_threads=2

    def reset_after_invalid_audio(self):
        self.kokoro=None;self.piper=None;self.supertonic=None
        self.intra_threads=1
        gc.collect()

    def infer(self,text,pace,voice):
        if voice=="Faber 2026":
            folder=self.assets/"faber-retrained"
            if not self.piper:self.piper=session(folder/"pt_BR-faber-medium.onnx")
            ids=np.array([phonemes(text)["phoneme_ids"]],np.int64)
            wav=self.piper.run(None,dict(input=ids,input_lengths=np.array([ids.size],np.int64),
                    scales=np.array([.5,1/pace,.333],np.float32)))[0].flatten()
            return wav,22050,[]
        if voice=="Supertonic M1":
            root=self.assets/"supertonic"
            if self.supertonic is None:
                spec=importlib.util.spec_from_file_location("helper",root/"examples.py")
                helper=importlib.util.module_from_spec(spec)
                spec.loader.exec_module(helper)
                helper.load_onnx=session
                model=helper.load_text_to_speech(str(root/"onnx"))
                style=helper.load_voice_style([str(root/"voice_styles/M1.json")])
                self.supertonic=(model,style)
            m,style=self.supertonic
            np.random.seed(482)
            wav,sec=m(text,"pt",style,8,pace)
            return wav.flatten()[:round(float(sec[0])*m.sample_rate)],m.sample_rate,[]
        root=self.assets/"kokoro"
        if self.kokoro is None:
            with boundary("voice_setup"):
                self.load_kokoro(root)
        with boundary("voice_phonemes"):
            phones=phonemes(text)["phonemes"]
        with boundary("voice_tokens"):
            tokens=["$",*(unit for unit in phones if unit in self.vocab and unit!="$"),"$"]
            vector=np.fromfile(root/"voices"/(voice+".bin"),dtype=np.float32).reshape(-1,256)[len(tokens)-2:len(tokens)-1]
            if len(tokens)<3 or vector.shape!=(1,256) or not np.isfinite(vector).all():raise AudioFailure("voice_tokens")
            ids=np.array([[self.vocab[token] for token in tokens]],np.int64)
        with boundary("voice_inference"):
            wav,durations=self.kokoro.run(None,dict(input_ids=ids,style=vector,speed=np.array([pace],np.float32)))
        finite_pcm(wav,"voice_infer")
        with boundary("voice_alignment"):
            dur=np.asarray(durations)
            if dur.ndim!=1 or len(dur)!=len(tokens) or not np.isfinite(dur).all() or np.any(dur<0) or not np.all(dur==np.floor(dur)) or int(dur.sum())*600!=wav.size:
                raise AudioFailure("voice_alignment","ValueError")
            mouth=[]
            for token,steps in zip(tokens,dur.astype(int)):
                openness=.0 if token in "$pbm .,!?:ˈˌ" else .75 if token in "aɐɛɑɔæ" else .46 if token in "ouʊeiɪ" else .23
                mouth.extend([openness]*steps)
        return wav.flatten(),24000,mouth

    def load_kokoro(self,root):
            # Keep alignment output and FP32 weights unchanged. Exit the graph
            # preparation process before ORT loads the aligned model from disk.
            with tempfile.TemporaryDirectory(prefix="avc-aligned-") as tmp:
                model=Path(tmp)/"aligned.onnx"
                subprocess.run([sys.executable,str(DIR/"prepare-aligned-fp32.py"),str(root/"onnx/model.onnx"),str(model)],check=True)
                self.kokoro=session(model,intra_threads=self.intra_threads)
            self.vocab=json.loads((root/"tokenizer.json").read_text())["model"]["vocab"]

class InvalidAudio(AudioFailure):
    """Internal fixed stage; never substitute silence for bad speech."""
    def __init__(self,stage):
        self.stage=stage
        super().__init__(stage)

def finite_pcm(data,stage):
    array=np.asarray(data)
    if not array.size or not np.isfinite(array).all():
        raise InvalidAudio(stage)
    return array

def speech_clip(voices,text,pace,voice,shot_index):
    for attempt in (1,2,3):
        try:
            with boundary("voice_inference"):
                wav,hz,visemes=voices.infer(text,pace,voice)
            finite_pcm(wav,"voice_infer")
            with boundary("voice_resample"):
                pcm=resample(wav,hz)
            finite_pcm(pcm,"voice_resample")
            with boundary("voice_normalize"):
                shaped,level=loudnorm(pcm,lufs=-19,peak=.64)
            if level is None or np.max(np.abs(shaped))>.64001:
                raise InvalidAudio("voice_normalize")
            finite_pcm(shaped,"voice_normalize")
            return shaped,visemes
        except AudioFailure as exc:
            exc.shot=shot_index;exc.attempt=attempt
            # Retry identical narration only for numeric/inference/alignment errors.
            if attempt==3 or exc.code in ("voice_setup","voice_phonemes","voice_tokens"):raise
            exc.emit(retry=True)
            with boundary("voice_setup"):
                voices.reset_after_invalid_audio()

def resample(data,rate):
    scale=math.gcd(rate,RATE)
    return signal.resample_poly(data,RATE//scale,rate//scale).astype(np.float32)

def write_wave(file,samples):
    samples=finite_pcm(samples,"wave_write")
    if np.max(np.abs(samples))>1:raise InvalidAudio("wave_peak")
    channels=1 if samples.ndim==1 else samples.shape[1]
    with wave.open(str(file),"wb") as out:
        out.setparams((channels,2,RATE,len(samples),"NONE","not compressed"))
        out.writeframes((samples.clip(-1,1)*32767).astype("<i2").tobytes())

def loudnorm(pcm,lufs=-19,peak=.79):
    pcm=finite_pcm(pcm,"normalize_input")
    shelf=[1.53512485958697,-2.69169618940638,1.19839281085285,-1.69065929318241,.73248077421585]
    high=[1,-2,1,-1.99004745483398,.99007225036621]
    weighted=signal.sosfilt([shelf[:3]+[1]+shelf[3:],high[:3]+[1]+high[3:]],pcm,axis=0)
    finite_pcm(weighted,"normalize_filter")
    energy=weighted**2
    finite_pcm(energy,"normalize_energy")
    if energy.ndim==2:energy=energy.sum(axis=1)
    blocks=np.array([energy[i:i+19200].mean() for i in range(0,len(energy)-19200,4800)])
    valid=blocks[blocks>10**((-70+.691)/10)]
    if valid.size==0:return pcm,None
    valid=valid[valid>valid.mean()*.10]
    now=-.691+10*np.log10(valid.mean())
    gain=min(10**((lufs-now)/20),peak/max(.0001,np.abs(pcm).max()))
    if not math.isfinite(gain) or gain<=0:raise InvalidAudio("normalize_gain")
    shaped=finite_pcm(pcm*gain,"normalize_output")
    if np.max(np.abs(shaped))>peak+1e-5:raise InvalidAudio("normalize_peak")
    return shaped,float(now+20*np.log10(gain))

def foley(pcm,at,kind,pan,rng):
    duration={"step":.15,"click":.24,"gust":.81}[kind]
    n=min(len(pcm)-at,int(RATE*duration))
    if n<=0:return
    t=np.arange(n)/RATE
    seed=rng.normal(0,.5,n)
    color=signal.lfilter([.098],[1,-.902],seed)
    hz={"step":74,"click":188,"gust":110}[kind]
    envelope=np.minimum(t*(32 if kind=="gust" else 140),1)*np.exp(-6*t/duration)
    sound=(color*.61+np.sin(2*np.pi*(hz*t-17*t*t))*.23)*envelope*({"step":.13,"click":.21,"gust":.07}[kind])
    pcm[at:at+n,0]+=sound*math.sqrt((1-pan)/2)
    pcm[at:at+n,1]+=sound*math.sqrt((1+pan)/2)

def ambience(shot,start,master,rng):
    size=round(shot["seconds"]*RATE)
    t=np.arange(size)/RATE
    stage=shot["stage"]
    noise=signal.lfilter([.009],[1,-.991],rng.normal(0,.58,size))
    root={"woods":51.9,"press":65.4,"orbit":59.9,"observatory":55}[stage]
    edge=np.minimum(1,np.minimum(t*3,(t[-1]-t)*4))
    drone=(.009*np.sin(2*np.pi*root*t)+.004*np.sin(2*np.pi*root*1.502*t))*(.22+np.minimum(.78,t*.13))
    hush=.23 if not shot["caption"] else .68
    spread=noise*np.sin(t*2.2)*.042
    base=(noise*.11+drone)*edge*hush
    master[start:start+size,0]+=base+spread*edge
    master[start:start+size,1]+=base-spread*edge
    for actor in shot.get("cast",[]):
        direction=np.clip(actor["at"][0]*.36,-.64,.64)
        if actor["act"]=="walk" and "to" in actor:
            dist=math.dist(actor["at"],actor["to"])
            for point in np.arange(.31,dist,.34):
                u=point/dist
                for _ in range(6):
                    u=np.clip(u-(3*u*u-2*u**3-point/dist)/max(.01,6*u*(1-u)),.02,.97)
                foley(master,start+int(size*u),"step",direction,rng)
        if actor["act"]=="take":foley(master,start+int(size*.57),"click",direction,rng)

def clock(seconds):
    ms=round(seconds*1000)
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"

def film(voices,source,out):
    data=json.loads(source.read_text())
    audio=[]
    for shot_index,shot in enumerate(data["shots"]):
        caption=shot.get("caption","")
        k=shot.get("speaker","narrator")
        pace=.98 if k=="narrator" else .96
        if "trilha" in source.stem:pace-=.035
        clips=[]
        phones=[]
        for sentence in [caption] if caption else []:
            shaped,visemes=speech_clip(voices,shot.get("spoken") or sentence,shot.get("pace") or pace,shot.get("voiceId") or SPEAKERS.get(k,"pm_santa"),shot_index)
            clips.append(shaped)
            phones.extend(visemes)
        if not clips:
            audio.append((np.zeros(1,np.float32),[]))
        else:
            pcm=np.concatenate(clips)
            mouth=[phones[min(len(phones)-1,int(n*40/30))] for n in range((len(pcm)*FPS+RATE-1)//RATE)] if phones else []
            audio.append((pcm,mouth))
            shot["seconds"]=max(shot["seconds"],math.ceil((len(pcm)/RATE+.63)*FPS)/FPS)
    lengths=[math.floor(s["seconds"]*FPS+.5) for s in data["shots"]]
    for s,frames in zip(data["shots"],lengths):s["seconds"]=frames/FPS
    master=np.zeros((sum(lengths)*RATE//FPS,2),np.float32)
    stamps=[]
    subtitles=[]
    pos=0
    rng=np.random.default_rng(31415)
    for (pcm,mouth),shot,frames in zip(audio,data["shots"],lengths):
        with boundary("master_mix"):
            ambience(shot,pos,master,rng)
        if shot["caption"]:
            first=pos+int(RATE*.18)
            last=first+len(pcm)
            pan=.035 if shot.get("speaker") in ("nico","teo") else -.033
            gain=1-.48*np.minimum(1,np.abs(signal.lfilter([.015],[1,-.985],np.abs(pcm)))*14)
            master[first:last,:]*=gain[:,None]
            master[first:last,0]+=pcm*.80*(1-pan)
            master[first:last,1]+=pcm*.80*(1+pan)
            stamps.append(dict(first=first/RATE,last=last/RATE,mouth=mouth))
            speaker=shot.get("speaker","narrator")
            title="" if speaker=="narrator" else speaker.capitalize()+" — "
            subtitles.append(f"{len(subtitles)+1}\n{clock(first/RATE)} --> {clock(last/RATE)}\n{title}{shot['caption']}\n")
        pos+=(frames*RATE)//FPS
    finite_pcm(master,"master_mix")
    with boundary("master_normalize"):
        pcm,lufs=loudnorm(master,lufs=-16,peak=.76)
    if lufs is None or np.max(np.abs(pcm))>.76001:raise InvalidAudio("master_normalize")
    out.mkdir(parents=True,exist_ok=True)
    name=out/source.stem
    name.with_suffix(".json").write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
    name.with_suffix(".voice.json").write_text(json.dumps(stamps,separators=(",",":")))
    name.with_suffix(".srt").write_text("\n".join(subtitles))
    with boundary("wave_write"):
        write_wave(name.with_suffix(".wav"),pcm)
    print(source.stem,round(len(pcm)/RATE,3),lufs,flush=True)

def compare(voices,out):
    out.mkdir(parents=True,exist_ok=True)
    result=[]
    for kind,(text,pace) in TESTS.items():
        for id,voice in [("kokoro-dora","pf_dora"),("piper-faber-2026","Faber 2026"),("supertonic-m1","Supertonic M1")]:
            start=time.perf_counter()
            pcm,hz,_=voices.infer(text,pace,voice)
            elapsed=time.perf_counter()-start
            normalized,level=loudnorm(resample(pcm,hz),lufs=-23,peak=.79)
            file=f"{kind}-{id}.wav"
            write_wave(out/file,normalized)
            result.append(dict(file=file,text=text,pace=pace,inferSeconds=elapsed,seconds=len(pcm)/hz,lufs=level,batchRssMiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024))
            print(file,round(elapsed,2),flush=True)
    (out/"vozes-normalizadas.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--assets",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--comparison",action="store_true")
    parser.add_argument("projects",type=Path,nargs="*")
    args=parser.parse_args()
    def main():
        voices=Voices(args.assets)
        if args.comparison:compare(voices,args.out)
        for project in args.projects:film(voices,project,args.out)
    guarded_main(main,"voice_output")
