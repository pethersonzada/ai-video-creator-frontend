#!/usr/bin/env python3
"""Recover exactly the existing candidate 27 artifacts, never relabel a release."""
import hashlib, json, os, pathlib, re, subprocess, tempfile, zipfile
REPO="pethersonzada/ai-video-creator-frontend"
RUN=49161051144
COMMIT="70836efa0c75c03eb2aafeb9a0b0ef8fd417a492"
ARTIFACTS=(
    (16695594492,"android-private-candidate","d4ad076fc651062ac41a4315df2e2cfc793b543b7864d4662c7ac31b38511b19"),
    (16696471250,"android-instrumentation","d2864869e27f35bbca681ec57bf74d0f5b5cda4d10f7b45c59b5cedc2e286637"),
)
def require(ok,msg):
    if not ok:raise RuntimeError(msg)
def api(path):
    return json.loads(subprocess.check_output(["gh","api","repos/"+REPO+path],timeout=20))
def sha(path):
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def check_sums(filename,expected):
    rows=pathlib.Path(filename).read_text().splitlines()
    checked=set()
    for row in rows:
        match=re.fullmatch(r"([a-f0-9]{64}) [ *]([A-Za-z0-9_.-]+)",row)
        require(match is not None,"Malformed checksum row")
        digest,name=match.groups()
        require(name in expected and name not in checked,"Unexpected checksum member")
        require(sha(pathlib.Path(name))==digest,"Checksum mismatch: "+name)
        checked.add(name)
    require(checked==expected,"Incomplete checksums")
def main():
    r=api("/actions/runs/"+str(RUN))
    require(r["head_sha"]==COMMIT and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==".github/workflows/android-candidate.yml","Wrong source workflow")
    jobs=api("/actions/runs/"+str(RUN)+"/jobs?per_page=100")["jobs"]
    require(any(j["name"]=="apk" and j["conclusion"]=="success" for j in jobs),"Build not approved")
    provenance={"source_run":RUN,"source_commit":COMMIT,"recheck_run":os.environ["GITHUB_RUN_ID"],"recheck_commit":os.environ["GITHUB_SHA"],"artifacts":[],"publication_authorized":False}
    allowed={"SHA256SUMS","ai-video-creator-test.apk","ai-video-creator-unsigned.apk","android-package-lock.json","fixture-manifest-readable.json","fixture-manifest.json","manifest.txt","revision.txt","signing-procedure-status.txt","signing-procedure-test.txt","signing.txt","app-debug-androidTest.apk","fixture-cert.der","instrumentation-SHA256SUMS","update-n-plus-one.apk","upgrade-signing.txt","wrong-signer.apk"}
    seen=set()
    with tempfile.TemporaryDirectory() as d:
        for aid,name,digest in ARTIFACTS:
            meta=api("/actions/artifacts/"+str(aid))
            require(meta["name"]==name and not meta["expired"] and meta["workflow_run"]["id"]==RUN and meta["workflow_run"]["head_sha"]==COMMIT and meta["digest"]=="sha256:"+digest,"Artifact provenance mismatch")
            p=pathlib.Path(d)/f"{aid}.zip"
            with p.open("wb") as f:
                subprocess.run(["gh","api","repos/"+REPO+"/actions/artifacts/"+str(aid)+"/zip"],stdout=f,check=True,timeout=60)
            require(p.stat().st_size<=128*2**20 and sha(p)==digest,"Artifact ZIP digest mismatch")
            with zipfile.ZipFile(p) as z:
                for member in z.infolist():
                    n=member.filename
                    require(n in allowed and n not in seen and member.file_size<=128*2**20,"Unexpected ZIP member")
                    require(not pathlib.Path(n).exists(),"Refuse to overwrite existing file")
                    with z.open(member) as src,pathlib.Path(n).open("xb") as dst:
                        while chunk:=src.read(65536):dst.write(chunk)
                    seen.add(n)
            provenance["artifacts"].append({"id":aid,"name":name,"sha256":digest})
    require(seen==allowed,"Missing expected ZIP member")
    require(pathlib.Path("revision.txt").read_text().strip()==COMMIT,"Revision mismatch")
    check_sums("SHA256SUMS",{"ai-video-creator-test.apk","ai-video-creator-unsigned.apk"})
    check_sums("instrumentation-SHA256SUMS",{"app-debug-androidTest.apk","fixture-cert.der","update-n-plus-one.apk","wrong-signer.apk"})
    pathlib.Path("emulator-evidence").mkdir(exist_ok=True)
    pathlib.Path("emulator-evidence/recheck-provenance.json").write_text(json.dumps(provenance,indent=2)+"\n")
    print("PASS: original candidate 27 ZIPs and all APK checksums verified")
if __name__=="__main__":main()
