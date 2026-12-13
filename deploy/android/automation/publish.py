#!/usr/bin/env python3
"""Fixed, root-owned release gate; no executable code is accepted from SSH."""
import base64, fcntl, hashlib, json, os, pathlib, pwd, re, shutil, signal, stat, subprocess, sys, syslog, tempfile, urllib.request, urllib.parse, zipfile
ROOT=pathlib.Path("/usr/local/lib/avc-android-release")
STATE=pathlib.Path("/var/lib/avc-android-release")
REPO="pethersonzada/ai-video-creator-frontend"
BRANCH="feat/cinema-engine-v2"
OWNER="pethersonzada"
ORIGIN="https://137-131-243-114.sslip.io"
FP="4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
API="https://api.github.com/repos/"+REPO
LIMIT=128*1024*1024
def require(ok,msg):
    if not ok:raise RuntimeError(msg)
def digest(f,limit=LIMIT):
    h=hashlib.sha256();n=0
    for c in iter(lambda:f.read(65536),b""):
        n+=len(c);require(n<=limit,"Size limit");h.update(c)
    return h.hexdigest()
def sha(p):
    with p.open("rb") as f:return digest(f)
def run(*args,**kwargs):return subprocess.run(args,check=True,**kwargs)
class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        u=urllib.parse.urlsplit(newurl)
        require(req.full_url.startswith(API+"/actions/artifacts/") and u.scheme=="https" and not u.username and not u.password,"Unsafe redirect")
        require(u.hostname and (u.hostname.endswith(".blob.core.windows.net") or u.hostname.endswith(".actions.githubusercontent.com") or u.hostname.endswith(".githubusercontent.com")),"Unexpected artifact host")
        return urllib.request.Request(newurl,headers={"User-Agent":"AVC-release-gate"})
opener=urllib.request.build_opener(Redirect())
def get(url,token=None,accept="application/vnd.github+json",headers=None):
    h={"User-Agent":"AVC-release-gate","Accept":accept,"X-GitHub-Api-Version":"2022-11-28"}
    if headers:h.update(headers)
    if token:
        require(url.startswith(API+"/"),"Token destination")
        h["Authorization"]="Bearer "+token
    return opener.open(urllib.request.Request(url,headers=h),timeout=60)
def api(path,token):
    with get(API+path,token) as r:return json.loads(r.read(4*1024*1024))
def provenance(r,commit,path):
    require(r["head_sha"]==commit and r["head_branch"]==BRANCH and r["path"].split("@")[0]==path and r["head_repository"]["full_name"]==REPO,"Wrong workflow provenance")
def atomic_write(path,data,mode=0o644):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        name=f.name;f.write(data);f.flush();os.fsync(f.fileno())
    os.chmod(name,mode);os.replace(name,path)
    fd=os.open(path.parent,os.O_DIRECTORY)
    try:os.fsync(fd)
    finally:os.close(fd)

# Only the reviewed recovery of candidate 27 is eligible for independent emulator evidence.
# Do not accept arbitrary workflow IDs, caller-supplied reports or a new source revision.
RECOVERY27={
    "source_run":49161051144,
    "source_commit":"70836efa0c75c03eb2aafeb9a0b0ef8fd417a492",
    "run":49169890840,
    "commit":"1d0be8ae8474bc37e0bac6c4ae1a91b86d539cd6",
    "branch":"ci/android-27-recheck",
    "path":".github/workflows/android-27-recheck.yml",
    "artifacts":[
        {"id":16695594492,"name":"android-private-candidate","sha256":"d4ad076fc651062ac41a4315df2e2cfc793b543b7864d4662c7ac31b38511b19"},
        {"id":16696471250,"name":"android-instrumentation","sha256":"d2864869e27f35bbca681ec57bf74d0f5b5cda4d10f7b45c59b5cedc2e286637"}
    ]
}
def bound_artifact(meta,run,commit,name):
    require(meta["name"]==name and not meta["expired"],"Wrong or expired evidence artifact")
    require(meta["workflow_run"]["id"]==run and meta["workflow_run"]["head_sha"]==commit,"Evidence artifact provenance mismatch")
    require(0<meta["size_in_bytes"]<=LIMIT and re.fullmatch(r"sha256:[0-9a-f]{64}",meta.get("digest","")),"Missing evidence digest")
def read_evidence_json(z,name):
    require(z.namelist().count(name)==1,"Missing or duplicate evidence member")
    i=z.getinfo(name)
    require(0<i.file_size<=65536 and not stat.S_ISLNK(i.external_attr>>16),"Invalid evidence member")
    return json.loads(z.read(i))
def verify_recovery27(approval,build,jobs,art,token):
    p=RECOVERY27
    require(approval["run_id"]==p["source_run"] and approval["commit"]==p["source_commit"],"Independent recovery not authorized for this candidate")
    require(build["conclusion"]=="failure","Unexpected original run result")
    failed=[j for j in jobs if j["conclusion"]!="success"]
    require(len(failed)==1 and failed[0]["name"]=="emulator" and failed[0]["conclusion"]=="failure","Original emulator failure not isolated")
    require([x["name"] for x in failed[0]["steps"] if x["conclusion"]=="failure"]==["Install Android emulator SDK"],"Unexpected original failure stage")
    require(art["id"]==p["artifacts"][0]["id"] and art["digest"]=="sha256:"+p["artifacts"][0]["sha256"],"Different candidate artifact")
    for original in p["artifacts"]:
        meta=api("/actions/artifacts/"+str(original["id"]),token)
        bound_artifact(meta,p["source_run"],p["source_commit"],original["name"])
        require(meta["id"]==original["id"] and meta["digest"]=="sha256:"+original["sha256"],"Original artifact digest mismatch")
    r=api("/actions/runs/"+str(p["run"]),token)
    require(r["id"]==p["run"] and r["head_sha"]==p["commit"] and r["head_branch"]==p["branch"] and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==p["path"],"Recovery workflow provenance mismatch")
    require(r["event"]=="push" and r["actor"]["login"]==OWNER and r["triggering_actor"]["login"]==OWNER and r["status"]=="completed" and r["conclusion"]=="success","Recovery workflow not approved")
    require(r.get("run_attempt",1)==1,"Unexpected recovery attempt")
    recovery_jobs=api("/actions/runs/"+str(p["run"])+"/jobs?per_page=100",token)["jobs"]
    required_steps={
        "Confirm owner budget approval and unchanged test source",
        "Host dependencies, resources and KVM preflight",
        "Install Android emulator SDK",
        "Verify installed Android SDK",
        "Retrieve original signed-test and unsigned APK artifacts",
        "Compile only replacement test instrumentation and verify unchanged APK payloads",
        "Execute mandatory emulator suite on candidate 27"
    }
    require(len(recovery_jobs)==1 and recovery_jobs[0]["name"]=="emulator-recheck" and recovery_jobs[0]["conclusion"]=="success","Recovery emulator not approved")
    passed={s["name"] for s in recovery_jobs[0]["steps"] if s["conclusion"]=="success"}
    require(required_steps<=passed,"Recovery mandatory step missing")
    evidence=api("/actions/runs/"+str(p["run"])+"/artifacts?per_page=100",token)["artifacts"]
    matches=[x for x in evidence if x["name"]=="android-27-recheck-evidence" and not x["expired"]]
    require(len(matches)==1,"Ambiguous or missing recovery evidence")
    e=api("/actions/artifacts/"+str(matches[0]["id"]),token)
    bound_artifact(e,p["run"],p["commit"],"android-27-recheck-evidence")
    require(e["id"]==matches[0]["id"] and e["digest"]==matches[0]["digest"],"Evidence metadata mismatch")
    with tempfile.TemporaryDirectory(prefix="recovery-evidence-",dir=STATE) as d:
        archive=pathlib.Path(d)/"evidence.zip"
        with get(API+"/actions/artifacts/"+str(e["id"])+"/zip",token) as response, archive.open("xb") as out:
            total=0
            for chunk in iter(lambda:response.read(65536),b""):
                total+=len(chunk);require(total<=LIMIT,"Evidence ZIP too large");out.write(chunk)
        require(sha(archive)==e["digest"].split(":")[1],"Recovery evidence ZIP digest mismatch")
        with zipfile.ZipFile(archive) as z:
            provenance_report=read_evidence_json(z,"recheck-provenance.json")
            report=read_evidence_json(z,"report.json")
            instrument=read_evidence_json(z,"instrumentation-rebuild.json")
    require(provenance_report["source_run"]==p["source_run"] and provenance_report["source_commit"]==p["source_commit"] and provenance_report["recheck_run"]==str(p["run"]) and provenance_report["recheck_commit"]==p["commit"] and provenance_report["artifacts"]==p["artifacts"] and provenance_report["publication_authorized"] is False,"Recovery report not bound to candidate")
    require(report["commit"]==p["source_commit"] and report["status"]=="passed" and report["api"]==35 and report["abi"]=="x86_64" and report["data_partition_mb"]==3072 and report["host"]["kvm"] is True,"Invalid emulator report")
    require(instrument["test_only"] is True and instrument["release_unsigned_sha256"]=="e7d9bb516c4b0280a1c73b0afc8dea45425bee9fbda29102376ad1cd1adb9ad8","Production APK changed")
    require(re.fullmatch(r"[a-f0-9]{64}",instrument["instrumentation_sha256"]),"Missing replacement instrumentation digest")
    original_apks={"ai-video-creator-test.apk":"96a3d8a7e9c711aac0df26f7d7f11eb7cb02bf3eb73c93565db0d1b365610e42","update-n-plus-one.apk":"3d330a5df860fe66d70e7626027a377ff37d531e26a4782e06a99faf9fc50fcb"}
    copies=instrument["copies"]
    require(len(copies)==2 and {x["name"] for x in copies}==set(original_apks),"Missing test-only copy evidence")
    for x in copies:
        require(x["original_sha256"]==original_apks[x["name"]] and x["payload_identical"] is True and re.fullmatch(r"[a-f0-9]{64}",x["test_copy_sha256"]),"Test APK payload not proven identical")
    phases={"artifact_integrity","A_infrastructure","B_application","C_update","D_audiovisual"}
    require(set(report["phases"])==phases and all(report["phases"][name]["status"]=="passed" for name in phases),"Mandatory recovery phase missing or failed")
    require(any(x["status"]=="booted" for x in report["attempts"]),"Android boot not proven")
    syslog.syslog(syslog.LOG_INFO,"Verified independent emulator recovery "+str(p["run"])+" evidence "+str(e["id"])+" "+e["digest"]+" original commit "+p["source_commit"])

def verify_approval(req,token):
    a=api("/actions/runs/"+str(req["approval_run"]),token)
    require(a["event"]=="push" and a["actor"]["login"]==OWNER and a["triggering_actor"]["login"]==OWNER and a["status"]=="in_progress","Owner approval run required")
    provenance(a,a["head_sha"],".github/workflows/android-publish-approved.yml")
    commit=api("/commits/"+a["head_sha"],token)
    require(commit["commit"]["message"]=="PUBLICAR-ANDROID" and [x["filename"] for x in commit["files"]]==["deploy/android/approval.json"],"Approval-only commit required")
    with get(API+"/contents/deploy/android/approval.json?ref="+a["head_sha"],token,"application/vnd.github.raw+json") as r:approval=json.loads(r.read(4096))
    require(set(approval)=={"run_id","commit","decision"} and approval["decision"]=="PUBLICAR-ANDROID","Missing explicit approval")
    require(type(approval["run_id"]) is int and approval["run_id"]>0 and re.fullmatch("[0-9a-f]{40}",approval["commit"]),"Invalid approval")
    build=api("/actions/runs/"+str(approval["run_id"]),token)
    provenance(build,approval["commit"],".github/workflows/android-candidate.yml")
    require(build["status"]=="completed","Android workflow not completed")
    jobs=api("/actions/runs/"+str(approval["run_id"])+"/jobs?per_page=100",token)["jobs"]
    require(any(j["name"]=="apk" and j["conclusion"]=="success" for j in jobs),"Missing successful apk")
    same_run=build["conclusion"]=="success" and any(j["name"]=="emulator" and j["conclusion"]=="success" for j in jobs)
    if not same_run:
        require(approval["run_id"]==RECOVERY27["source_run"] and approval["commit"]==RECOVERY27["source_commit"],"Android workflow not approved")
    checks=api("/actions/workflows/452443493/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
    require(any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in checks),"Missing browser smoke test")
    native=api("/actions/workflows/452624939/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
    require(any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in native),"Missing native authentication regression")
    artifacts=api("/actions/runs/"+str(approval["run_id"])+"/artifacts?per_page=100",token)["artifacts"]
    matches=[x for x in artifacts if x["name"]=="android-private-candidate" and not x["expired"]]
    require(len(matches)==1,"Ambiguous or expired artifact")
    art=matches[0]
    require(0<art["size_in_bytes"]<=LIMIT and re.fullmatch("sha256:[0-9a-f]{64}",art.get("digest","")),"Missing artifact digest")
    if not same_run:verify_recovery27(approval,build,jobs,art,token)
    return approval,art
def fetch_apk(token,approval,art,work):
    archive=work/"candidate.zip"
    with get(API+"/actions/artifacts/"+str(art["id"])+"/zip",token) as r,archive.open("wb") as f:
        n=0
        for c in iter(lambda:r.read(65536),b""):
            n+=len(c);require(n<=LIMIT,"Artifact too large");f.write(c)
    require(sha(archive)==art["digest"].split(":")[1],"Artifact digest mismatch")
    with zipfile.ZipFile(archive) as z:
        names=z.namelist()
        for name,cap in (("revision.txt",128),("SHA256SUMS",8192),("ai-video-creator-unsigned.apk",LIMIT)):
            require(names.count(name)==1,"Missing or duplicate member")
            i=z.getinfo(name);require(0<i.file_size<=cap and not stat.S_ISLNK(i.external_attr>>16),"Unsafe member")
        require(z.read("revision.txt").decode().strip()==approval["commit"],"Revision mismatch")
        m=re.findall(r"(?m)^([0-9a-f]{64}) [ *]ai-video-creator-unsigned\.apk$",z.read("SHA256SUMS").decode())
        require(len(m)==1,"Missing APK checksum")
        p=work/"unsigned.apk"
        with z.open("ai-video-creator-unsigned.apk") as src,p.open("wb") as dst:shutil.copyfileobj(src,dst,65536)
        require(sha(p)==m[0],"Unsigned APK checksum mismatch")
    archive.unlink()
    return p
def public_json(path):
    with get(ORIGIN+path) as r:return json.loads(r.read(65536))
def metadata(p):
    return json.loads(base64.b64decode(json.loads(p.read_bytes())["payload"],validate=True))
def main():
    require(os.geteuid()!=0 and pwd.getpwuid(os.geteuid()).pw_name=="avc-android-publish","Dedicated publisher required")
    raw=sys.stdin.buffer.read(8193);require(len(raw)<=8192,"Oversize request")
    req=json.loads(raw);require(set(req)=={"approval_run","token"} and type(req["approval_run"]) is int and req["approval_run"]>0,"Invalid request")
    token=req.pop("token");require(isinstance(token,str) and re.fullmatch(r"[A-Za-z0-9_]{20,512}",token),"Invalid token")
    approval,art=verify_approval(req,token)
    syslog.syslog(syslog.LOG_INFO,"Approved run "+str(approval["run_id"])+" commit "+approval["commit"])
    with pathlib.Path("/srv/.avc-android-publish.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        publish(approval,art,token)

def publish(approval,art,token):
    require(public_json("/ready")=={"status":"ready","release":"cinema-production-v1"},"Backend not ready")
    require(public_json("/api/auth/capabilities")["emailRegistration"] is True,"Registration disabled")
    cert=ROOT/"owner-cert.der";require(sha(cert)==FP,"Unexpected permanent certificate")
    published=pathlib.Path("/srv/avc-android-updates/experimental/manifest.json")
    require(published.is_file() and not published.is_symlink(),"Existing channel required")
    pending=STATE/"pending-manifest.json"
    if pending.exists():
        atomic_write(published,pending.read_bytes());pending.unlink()
        syslog.syslog(syslog.LOG_WARNING,"Recovered interrupted publication")
    before=published.read_bytes();old=metadata(published)
    # Keep a durable version high-water mark even after manifest rollback.
    versions=[int(x.stem.rsplit("-",1)[1]) for x in STATE.glob("manifest-before-*.json") if re.fullmatch(r"manifest-before-[0-9]+\.json",x.name)]
    floor=max([old["versionCode"],*versions])
    with tempfile.TemporaryDirectory(prefix="candidate-",dir=STATE) as d:
        work=pathlib.Path(d);apk=fetch_apk(token,approval,art,work);del token
        signer=work/"signer";signer.mkdir(mode=0o700)
        shutil.copyfile(apk,signer/"unsigned.apk")
        os.chmod(signer/"unsigned.apk",0o600)
        with (STATE/"passphrase").open("rb") as secret:
            run(str(ROOT/"sign-local"),str(signer),stdin=secret)
        out=work/"verified";out.mkdir(mode=0o700)
        dirfd=os.open(signer/"out",os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            for name in ("ai-video-creator.apk","manifest.json","manifest-readable.json","assetlinks.json","signing.txt"):
                fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=dirfd)
                with os.fdopen(fd,"rb") as f:
                    st=os.fstat(f.fileno());require(stat.S_ISREG(st.st_mode) and 0<st.st_size<=(LIMIT if name.endswith(".apk") else 65536),"Invalid signed output")
                    with (out/name).open("wb") as dest:shutil.copyfileobj(f,dest,65536)
        finally:os.close(dirfd)
        m=metadata(out/"manifest.json")
        require(m["channel"]=="experimental" and m["certificateSha256"]==FP and m["versionCode"]>floor,"Downgrade or wrong signer")
        run("/usr/bin/python3",str(ROOT/"publish-release.py"),str(out),"--certificate",str(cert))
        backup=STATE/("manifest-before-"+str(m["versionCode"])+".json")
        require(not backup.exists(),"Version already attempted; review locally")
        with backup.open("xb") as f:
            f.write(before);f.flush();os.fsync(f.fileno())
        os.chmod(backup,0o600)
        # Stage the immutable APK before making the update visible to clients.
        files=published.parent.parent/"apk"
        require(files.is_dir() and not files.is_symlink(),"APK directory missing")
        dest=files/(m["sha256"]+".apk")
        source=out/"ai-video-creator.apk"
        if dest.exists():
            require(dest.is_file() and not dest.is_symlink() and sha(dest)==m["sha256"],"Existing APK mismatch")
        else:
            require(sum(x.stat().st_size for x in files.glob("*.apk"))+source.stat().st_size<=512*1024*1024,"Distribution cap")
            require(shutil.disk_usage(files).free>source.stat().st_size+LIMIT,"Disk space")
            tmp=None
            try:
                with tempfile.NamedTemporaryFile(dir=files,prefix=".stage-",delete=False) as f:
                    tmp=pathlib.Path(f.name)
                    with source.open("rb") as src:shutil.copyfileobj(src,f,65536)
                    f.flush();os.fsync(f.fileno())
                require(sha(tmp)==m["sha256"],"Staged APK mismatch")
                os.chmod(tmp,0o644);os.replace(tmp,dest)
            finally:
                if tmp is not None and tmp.exists():tmp.unlink()
        with get(m["url"],headers={"Range":"bytes=0-15"}) as r:
            with source.open("rb") as f:require(r.status==206 and r.read(17)==f.read(16),"HTTP Range mismatch")
        with get(m["url"]) as r:require(digest(r)==m["sha256"],"Public APK checksum mismatch")
        atomic_write(pending,before,0o600)
        try:
            # The APK and manifest were independently verified above. Only the channel manifest changes.
            require(published.read_bytes()==before,"Concurrent manifest modification")
            atomic_write(published,(out/"manifest.json").read_bytes())
            with get(ORIGIN+"/android-updates/experimental/manifest.json") as r:require(r.read(65536)==(out/"manifest.json").read_bytes(),"Public manifest mismatch")
        except BaseException:
            atomic_write(published,before);pending.unlink();raise
        pending.unlink()
        syslog.syslog(syslog.LOG_INFO,"Published version "+str(m["versionCode"])+" SHA256 "+m["sha256"]+" commit "+approval["commit"])
        print("Published version",m["versionCode"],m["sha256"],"commit",approval["commit"],flush=True)
if __name__=="__main__":
    syslog.openlog("avc-android-release",syslog.LOG_PID,syslog.LOG_AUTHPRIV)
    def terminate(signum,frame):raise RuntimeError("Publication interrupted")
    signal.signal(signal.SIGTERM,terminate)
    try:main()
    except Exception as e:
        syslog.syslog(syslog.LOG_WARNING,"Publication refused: "+type(e).__name__)
        if isinstance(e,RuntimeError):print("Publication refused:",str(e),file=sys.stderr)
        else:print("Publication failed:",type(e).__name__,file=sys.stderr)
        sys.exit(1)
