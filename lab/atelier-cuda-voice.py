from pathlib import Path
from collections import Counter
import json
import sys
import time
import subprocess
import urllib.request
import wave

import numpy as np
import onnxruntime as ort

out=Path(sys.argv[1])
base="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/"
root=out.parent
for filename in ["onnx/model.onnx","voices/pf_dora.bin","tokenizer.json"]:
    dest=root/Path(filename).name
    req=urllib.request.Request(base+filename+"?download=true",headers={"User-Agent":"atelier-private-graphics-lab"})
    with urllib.request.urlopen(req,timeout=55) as response,dest.open("wb") as f:
        while chunk:=response.read(1024*1024):f.write(chunk)
# eSpeak pt-br IPA for a short original sentence, retained to profile inference separately.
ipa="a lˈuz apɐɡˈow. dʒi ˈõdʒi vˈejʊ u avˈizʊ?"
vocab=json.loads((root/"tokenizer.json").read_text())["model"]["vocab"]
ids=np.array([[0]+[vocab[unit] for unit in ipa if unit in vocab]+[0]],np.int64)
style=np.fromfile(root/"pf_dora.bin",np.float32).reshape(-1,256)[ids.size-2:ids.size-1]
options=ort.SessionOptions()
options.enable_profiling=True
options.profile_file_prefix=str(root/"kokoro-ort")
options.intra_op_num_threads=2
started=time.perf_counter()
session=ort.InferenceSession(str(root/"model.onnx"),sess_options=options,providers=["CUDAExecutionProvider","CPUExecutionProvider"])
startup=time.perf_counter()-started
records=[]
for _ in range(4):
    started=time.perf_counter()
    pcm=session.run(None,dict(input_ids=ids,style=style,speed=np.array([1],np.float32)))[0]
    records.append(time.perf_counter()-started)
profile=json.loads(Path(session.end_profiling()).read_text())
provs=Counter(row.get("args",{}).get("provider") for row in profile if row.get("cat")=="Node")
verified=provs.get("CUDAExecutionProvider",0)>0
inventory=subprocess.check_output(["nvidia-smi","-i","0","--query-gpu=name,memory.total",
                                   "--format=csv,noheader,nounits"],text=True).strip()
out.write_text(json.dumps(dict(providers={str(k):v for k,v in provs.items()},nvidia=verified,startupSeconds=startup,
     seconds=records,duration=pcm.size/24000,deviceInventory=inventory),indent=2))
with wave.open(str(out.with_suffix(".wav")),"wb") as f:
    f.setparams((1,2,24000,pcm.size,"NONE","not compressed"))
    f.writeframes(np.int16(np.clip(pcm.reshape(-1),-1,1)*32767).tobytes())
