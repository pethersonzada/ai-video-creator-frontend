"""Plan independent shot jobs from an Atelier storyboard without allocating a GPU."""
import argparse
import json
import math
from pathlib import Path

def shard(story, device_ids):
    if not device_ids or len(set(device_ids))!=len(device_ids):
        raise ValueError("Provide distinct GPU IDs")
    jobs=[]
    cursor=0
    for i,shot in enumerate(story["shots"]):
        seconds=shot["seconds"]
        if not math.isfinite(seconds) or not .65<=seconds<=14:
            raise ValueError(f"Invalid shot duration: {i}")
        frames=math.floor(seconds*30+.5)
        jobs.append(dict(shot=i,first=cursor,end=cursor+frames,frames=frames))
        cursor+=frames
    queues=[dict(device=device,frames=0,shots=[]) for device in device_ids]
    for job in sorted(jobs,key=lambda v:(-v["frames"],v["shot"])):
        queue=min(queues,key=lambda q:q["frames"])
        queue["shots"].append(job)
        queue["frames"]+=job["frames"]
    return dict(fps=30,totalFrames=cursor,mergeOrder=[job["shot"] for job in jobs],queues=queues)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("story",type=Path)
    parser.add_argument("devices",nargs="+")
    args=parser.parse_args()
    print(json.dumps(shard(json.loads(args.story.read_text()),args.devices),indent=2))
