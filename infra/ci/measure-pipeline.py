"""Synthetic CI resource sampling; only numerical counters, no command lines or environment."""
import csv,json,os,sys,time
from pathlib import Path
assert os.environ.get("GITHUB_ACTIONS")=="true"
root=int(sys.argv[1]);stop=Path(sys.argv[2]);out=Path(sys.argv[3])
start=time.monotonic()
def n(path):
    try:return int(Path(path).read_text().strip())
    except (OSError,ValueError):return None
def memory(pid):
    try:
        status=Path(f"/proc/{pid}/status").read_text().splitlines()
        rss=int(next(x.split()[1] for x in status if x.startswith("VmRSS:")))
        ppid=int(next(x.split()[1] for x in status if x.startswith("PPid:")))
        args=Path(f"/proc/{pid}/cmdline").read_bytes().split(b"\0")
        phase="voice" if any(x.endswith(b"/audio.py") for x in args) else "aac" if any(x.endswith(b"/audio_preflight.py") for x in args) else "raster" if any(x.endswith(b"/render.mjs") for x in args) else "parent" if any(x.endswith(b"/render-production.mjs") for x in args) else "other"
        try:pss=int(next(x.split()[1] for x in Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines() if x.startswith("Pss:")))
        except (OSError,StopIteration,ValueError):pss=None
        return ppid,rss,pss,phase
    except (OSError,StopIteration,ValueError):return None
def snapshot():
    # First identify descendants using lightweight status only; then measure PSS.
    parents={}
    for p in Path("/proc").iterdir():
        if not p.name.isdecimal():continue
        try:parents[int(p.name)]=int(next(x.split()[1] for x in (p/"status").read_text().splitlines() if x.startswith("PPid:")))
        except (OSError,StopIteration,ValueError):pass
    members={root}
    while True:
        new=members|{p for p,parent in parents.items() if parent in members}
        if new==members:break
        members=new
    vals=[v for p in members if (v:=memory(p)) is not None]
    phases=[v[3] for v in vals]
    mem=dict((x.split(":")[0],int(x.split()[1])) for x in Path("/proc/meminfo").read_text().splitlines() if x.startswith(("MemTotal:","MemAvailable:")))
    return {"seconds":round(time.monotonic()-start,3),"processes":len(vals),"rss_kib":sum(v[1] for v in vals),"pss_kib":sum(v[2] or 0 for v in vals),"pss_missing":sum(v[2] is None for v in vals),"voice_processes":phases.count("voice"),"aac_processes":phases.count("aac"),"raster_processes":phases.count("raster"),"atelier_parent":phases.count("parent"),"host_used_kib":mem["MemTotal"]-mem["MemAvailable"],"host_available_kib":mem["MemAvailable"],"cgroup_current_bytes":n("/sys/fs/cgroup/memory.current"),"cgroup_peak_bytes":n("/sys/fs/cgroup/memory.peak")}
rows=[]
with (out/"pipeline-memory.csv").open("w",newline="") as f:
    while True:
        row=snapshot()
        if not rows:w=csv.DictWriter(f,fieldnames=row.keys());w.writeheader()
        w.writerow(row);f.flush();rows.append(row)
        if stop.exists():break
        time.sleep(.20)
active=[r for r in rows if r["atelier_parent"]]
voice=[r for r in rows if r["voice_processes"]]
raster=[r for r in rows if r["raster_processes"]]
summary={"samples":len(rows),"peak_rss_kib_sum":max(r["rss_kib"] for r in rows),"peak_pss_kib_sum_sampled":max(r["pss_kib"] for r in rows),"pss_missing_samples":sum(bool(r["pss_missing"]) for r in rows),"peak_voice_rss_kib_sum":max((r["rss_kib"] for r in voice),default=None),"peak_raster_rss_kib_sum":max((r["rss_kib"] for r in raster),default=None),"peak_transition_rss_kib_sum":max((r["rss_kib"] for r in active if not r["voice_processes"] and not r["raster_processes"]),default=None),"voice_seen":bool(voice),"raster_seen":bool(raster),"voice_raster_overlap_samples":sum(bool(r["voice_processes"] and r["raster_processes"]) for r in rows),"final":rows[-1],"peak_host_used_kib":max(r["host_used_kib"] for r in rows),"minimum_host_available_kib":min(r["host_available_kib"] for r in rows),"documented_oracle_vm_mib":1024,"documented_api_memory_max_mib":256,"classification":"sampled process-tree sum; not deployment memory authorization"}
(out/"pipeline-memory.json").write_text(json.dumps(summary,indent=2))
print(json.dumps(summary,indent=2))
