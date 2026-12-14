#!/usr/bin/env python3
"""Fixed, root-owned release gate; no executable code is accepted from SSH."""
import base64, io, fcntl, hashlib, json, os, pathlib, pwd, re, shutil, signal, stat, subprocess, sys, syslog, tempfile, urllib.request, urllib.parse, zipfile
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

# Explicitly reviewed evidence equivalence for APK 31 only. All other candidates
# still require the original exact-revision checks. No caller-selected override.
APK31_SOURCE="c4fda278cd5c14c3771524894a22337d386ca700"
APK31_NATIVE="9d046be2505945e81c5992bdb4d609b7536c78b0"
APK31_BROWSER="aec57a910c4054af9412587e0b4e6e92e3ac9801"
APK31_TEST_PATH="web/visual-review/native-authentication.mjs"
APK31_BROWSER_PATH=".github/workflows/production-smoke.yml"
def exact_test_change(base,head,path,token):
    result=api("/compare/"+base+"..."+head,token)
    require(result["status"]=="ahead" and result["ahead_by"]==1 and result["behind_by"]==0 and result["total_commits"]==1 and result["base_commit"]["sha"]==base and result["merge_base_commit"]["sha"]==base,"Evidence not a direct descendant")
    require(len(result["commits"])==1 and result["commits"][0]["sha"]==head,"Evidence commit mismatch")
    files=result["files"]
    require(len(files)==1 and files[0]["filename"]==path and files[0]["status"]=="modified" and files[0]["additions"]==1 and files[0]["deletions"]==1,"Unexpected evidence source change")
    patch=files[0]["patch"].splitlines()
    removed=[x[1:].strip() for x in patch if x.startswith("-") and not x.startswith("---")]
    added=[x[1:].strip() for x in patch if x.startswith("+") and not x.startswith("+++")]
    if path==APK31_TEST_PATH:
        require(removed==["await integration.locator('summary').click();"] and added==["await integration.locator(':scope > summary').click();"],"Unreviewed test change")
    elif path==APK31_BROWSER_PATH:
        require(len(removed)==len(added)==1 and removed[0].startswith("paths: ") and removed[0].replace("'web/studio/auth*',","'web/studio/auth*','web/studio/screen-capture.js',")==added[0],"Unreviewed browser trigger change")
    else:raise RuntimeError("Unexpected evidence path")
def require_evidence_run(run_id,workflow_id,commit,path,job,token):
    r=api("/actions/runs/"+str(run_id),token)
    provenance(r,commit,path)
    require(r["id"]==run_id and r["workflow_id"]==workflow_id and r["event"]=="push" and r["actor"]["login"]==OWNER and r["triggering_actor"]["login"]==OWNER and r["status"]=="completed" and r["conclusion"]=="success","Evidence workflow not approved")
    require(r["run_attempt"]==1,"Unexpected evidence rerun")
    jobs=api("/actions/runs/"+str(run_id)+"/jobs?per_page=100",token)["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]==job and jobs[0]["conclusion"]=="success","Evidence job not approved")
def verify_apk31_equivalence(approval,art,token):
    require(approval["run_id"]==49187703947 and approval["commit"]==APK31_SOURCE,"Equivalence restricted to reviewed candidate 31")
    require(art["id"]==16707216901 and art["digest"]=="sha256:9d6431651d075e5e99fd0342a906f1e1e25d4d3efa3de787b5522614509f45af","Candidate 31 artifact mismatch")
    exact_test_change(APK31_SOURCE,APK31_NATIVE,APK31_TEST_PATH,token)
    exact_test_change(APK31_NATIVE,APK31_BROWSER,APK31_BROWSER_PATH,token)
    require_evidence_run(49187865280,452624939,APK31_NATIVE,".github/workflows/android-native-auth.yml","native-auth",token)
    require_evidence_run(49189745715,452443493,APK31_BROWSER,APK31_BROWSER_PATH,"smoke",token)
    a=api("/actions/artifacts/16706886582",token)
    expected="8ed9641f04a807597db045fa1c20ab8d1920059e3bed3b04340120e588809026"
    require(a["id"]==16706886582 and a["name"]=="native-auth-evidence" and not a["expired"] and a["digest"]=="sha256:"+expected and a["workflow_run"]["id"]==49187865280 and a["workflow_run"]["head_sha"]==APK31_NATIVE and 0<a["size_in_bytes"]<=65536,"Native report provenance mismatch")
    with get(API+"/actions/artifacts/16706886582/zip",token) as response:
        raw=response.read(65537)
    require(0<len(raw)<=65536 and hashlib.sha256(raw).hexdigest()==expected,"Native report digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        require(z.namelist()==["report.json"] and 0<z.getinfo("report.json").file_size<=65536,"Unexpected native report")
        report=json.loads(z.read("report.json"))
    require(report["status"]=="passed" and report["fixture"] is True and len(report["tests"])==7,"Incomplete native regression evidence")
    syslog.syslog(syslog.LOG_INFO,"Verified APK31 exact source "+APK31_SOURCE+" native evidence "+expected+" browser run 49189745715")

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
    browser_ok=any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in checks)
    native=api("/actions/workflows/452624939/runs?head_sha="+approval["commit"]+"&status=success&per_page=100",token)["workflow_runs"]
    native_ok=any(x["head_sha"]==approval["commit"] and x["head_branch"]==BRANCH and x["conclusion"]=="success" for x in native)
    artifacts=api("/actions/runs/"+str(approval["run_id"])+"/artifacts?per_page=100",token)["artifacts"]
    matches=[x for x in artifacts if x["name"]=="android-private-candidate" and not x["expired"]]
    require(len(matches)==1,"Ambiguous or expired artifact")
    art=matches[0]
    require(0<art["size_in_bytes"]<=LIMIT and re.fullmatch("sha256:[0-9a-f]{64}",art.get("digest","")),"Missing artifact digest")
    if not (browser_ok and native_ok):
        require(approval['run_id']==49187703947 and approval['commit']==APK31_SOURCE,'Missing browser or native regression')
        verify_apk31_equivalence(approval,art,token)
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
