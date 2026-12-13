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
    require(build["status"]=="completed" and build["conclusion"]=="success","Android workflow not approved")
    jobs=api("/actions/runs/"+str(approval["run_id"])+"/jobs?per_page=100",token)["jobs"]
    for job in ("apk","emulator"):require(any(j["name"]==job and j["conclusion"]=="success" for j in jobs),"Missing successful "+job)
    checks=api("/actions/workflows/452443493/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
    require(any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in checks),"Missing browser smoke test")
    native=api("/actions/workflows/452624939/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
    require(any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in native),"Missing native authentication regression")
    artifacts=api("/actions/runs/"+str(approval["run_id"])+"/artifacts?per_page=100",token)["artifacts"]
    matches=[x for x in artifacts if x["name"]=="android-private-candidate" and not x["expired"]]
    require(len(matches)==1,"Ambiguous or expired artifact")
    art=matches[0]
    require(0<art["size_in_bytes"]<=LIMIT and re.fullmatch("sha256:[0-9a-f]{64}",art.get("digest","")),"Missing artifact digest")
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
def valid_installation_token(token):
    # GitHub installation tokens are opaque; allow the current ghs_ JWT alphabet.
    # The API validates authenticity and scope. Never log or decode the credential.
    return isinstance(token,str) and re.fullmatch(r"ghs_[A-Za-z0-9_.-]{16,4092}",token) is not None

def main():
    require(os.geteuid()!=0 and pwd.getpwuid(os.geteuid()).pw_name=="avc-android-publish","Dedicated publisher required")
    raw=sys.stdin.buffer.read(8193);require(len(raw)<=8192,"Oversize request")
    req=json.loads(raw);require(set(req)=={"approval_run","token"} and type(req["approval_run"]) is int and req["approval_run"]>0,"Invalid request")
    token=req.pop("token");require(valid_installation_token(token),"Invalid token")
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
