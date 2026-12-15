#!/usr/bin/env python3
"""APK33 app-only publication on existing Oracle, not on owner's PC.
No backend deploy, DB mutation, infrastructure or executor activation.
Default is read-only check; explicit local owner approval required for --publish.
"""
import argparse, hashlib, importlib.util, json, os, pathlib, pwd, re, shutil, subprocess, sys, tempfile, fcntl
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
spec=importlib.util.spec_from_file_location("owner_native33",HERE/"owner-native33.py")
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)
REPO=o.F
SHA="454ddf70d6a2bba21e12c6a9600e6dae71e7cdb2"
RUN=49557055303
WORKFLOW=".github/workflows/apk33-independent.yml"
ARTIFACT="native-apk33-independent-unsigned"
ORIGIN=o.ORIGIN
FP=o.FP
require=o.require
def verify_artifact():
    r=o.api(f"repos/{REPO}/actions/runs/{RUN}")
    require(r["head_sha"]==SHA and r["head_branch"]=="release/apk33-independent" and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==WORKFLOW and r["status"]=="completed" and r["conclusion"]=="success","Build APK33 não aprovado")
    jobs=o.api(f"repos/{REPO}/actions/runs/{RUN}/jobs?per_page=100")["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]=="compile" and jobs[0]["conclusion"]=="success","Job release não aprovado")
    artifacts=o.api(f"repos/{REPO}/actions/runs/{RUN}/artifacts?per_page=100")["artifacts"]
    selected=[a for a in artifacts if a["name"]==ARTIFACT and not a["expired"]]
    require(len(selected)==1,"Artefato ausente ou ambíguo")
    a=selected[0]
    require(re.fullmatch("sha256:[0-9a-f]{64}",a.get("digest","")) and 0<a["size_in_bytes"]<=128*1024*1024,"Digest ZIP ausente")
    return a
def file_digest(path):return o.digest(path)
def get(path,*args):return o.curl(path,*args)
def verify_old(docroot,cert):
    m=docroot/"experimental/manifest.json"
    require(m.is_file() and not m.is_symlink(),"Manifesto atual ausente")
    raw=m.read_bytes()
    meta=o.signed_manifest(raw,cert,FP)
    require(meta["versionCode"]==32 and meta["channel"]=="experimental" and meta["packageName"]=="com.petherson.avc","Publicação exige APK32 experimental atual")
    old=docroot/"apk"/(meta["sha256"]+".apk")
    require(old.is_file() and file_digest(old)==meta["sha256"],"APK32 imutável não confirmado")
    require(get("/android-updates/experimental/manifest.json")==raw,"Manifesto HTTPS divergente")
    return m,raw
def main():
    os.umask(0o077)
    p=argparse.ArgumentParser();p.add_argument("--publish",action="store_true");a=p.parse_args()
    art=verify_artifact()
    require(json.loads(get("/ready"))=={"status":"ready","release":"cinema-production-v1"},"Contrato atual da API não confirmado")
    require(json.loads(get("/api/auth/capabilities")).get("emailRegistration") is True,"Autenticação não confirmada")
    print("Build aprovado:",RUN,"artefato",art["id"],art["digest"])
    if not a.publish:
        print("Somente consulta. Nenhuma publicação; assinatura e compatibilidade física ainda pendentes.");return
    require(os.geteuid()==0 and bool(os.environ.get("SUDO_USER")) and sys.stdin.isatty(),"Publicação exige terminal administrativo autorizado na Oracle")
    require(o.api("user")["login"]=="pethersonzada","Conta GitHub incorreta")
    require(input("Após revisar o APK33, digite PUBLICAR-APK33-EXPERIMENTAL: ")=="PUBLICAR-APK33-EXPERIMENTAL","Sem autorização")
    u=pwd.getpwnam(os.environ["SUDO_USER"])
    # Existing private signing files only. Never generate or replace a key.
    home=pathlib.Path(u.pw_dir)
    signer=pathlib.Path("/var/lib/avc-android-release")
    candidates=[home/".avc-android-signing"/"avc-owner.p12",signer/"avc-owner.p12"]
    valid=[k for k in candidates if k.is_file() and not k.is_symlink() and not k.stat().st_mode&0o077 and k.with_name("owner-cert.der").is_file() and file_digest(k.with_name("owner-cert.der"))==FP]
    require(bool(valid),"Chave permanente existente não confirmada; não criar outra")
    key=valid[0];cert=key.with_name("owner-cert.der")
    password=o.private_password(signer/"passphrase",u.pw_uid)
    docroot=pathlib.Path("/srv/avc-android-updates")
    stable=docroot/"stable/manifest.json"
    with open("/run/lock/ai-video-ops.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest,old=verify_old(docroot,cert)
        stable_hash=file_digest(stable) if stable.is_file() else None
        with tempfile.TemporaryDirectory(prefix="avc33-apponly-",dir="/var/tmp") as d:
            work=pathlib.Path(d);zip_=work/"candidate.zip"
            with zip_.open("xb") as f:o.run("gh","api",f"repos/{REPO}/actions/artifacts/{art['id']}/zip",stdout=f)
            require(file_digest(zip_)==art["digest"][7:],"ZIP divergente")
            src=work/"src";o.unzip(zip_,src)
            apk=src/"ai-video-creator-unsigned.apk"
            require((src/"revision.txt").read_text().strip()==SHA and (src/"SHA256SUMS").read_text().split()==[file_digest(apk),apk.name],"Artefato interno divergente")
            require("package: name='com.petherson.avc' versionCode='33'" in o.capture("aapt","dump","badging",apk).decode(),"Identidade APK inválida")
            scripts=work/"scripts";scripts.mkdir()
            for path,expected in o.SCRIPTS.items():
                data=o.gh("-H","Accept: application/vnd.github.raw+json",f"repos/{REPO}/contents/{path}?ref={SHA}")
                require(o.blob(data)==expected,"Script de assinatura divergente")
                (scripts/pathlib.Path(path).name).write_bytes(data)
            env=dict(os.environ,AVC_BUILD_TOOLS="/usr/bin",AVC_STORE_PASSWORD=password.decode("utf-8"))
            out=work/"signed"
            try:
                o.run("bash",scripts/"sign-candidate.sh",apk,key,out,env=env)
                o.run("python3",scripts/"make-update-manifest.py",out/"ai-video-creator.apk",key,out,"--channel","experimental","--changelog","APK33: estúdio, projetos e edição; geração remota conforme disponibilidade.",env=env)
            finally:env.pop("AVC_STORE_PASSWORD",None)
            require("Signer #1 certificate SHA-256 digest: "+FP in o.capture("apksigner","verify","--verbose","--print-certs",out/"ai-video-creator.apk").decode(),"Assinatura permanente inválida")
            o.run("python3",scripts/"publish-release.py",out,"--certificate",cert)
            new=(out/"manifest.json").read_bytes()
            meta=o.signed_manifest(new,cert,FP)
            require(meta["versionCode"]==33 and meta["channel"]=="experimental","Manifesto candidato inválido")
            backup=pathlib.Path("/var/backups/ai-video-creator/apk33-app-only")
            backup.mkdir(mode=0o700,parents=True,exist_ok=False)
            o.atomic(backup/"manifest32.json",old,0o600)
            o.atomic(backup/"manifest33.json",new,0o600)
            o.atomic(backup/"recovery.json",json.dumps({"old_sha":hashlib.sha256(old).hexdigest(),"new_sha":hashlib.sha256(new).hexdigest(),"stable_sha":stable_hash,"apk_sha":meta["sha256"],"run":RUN,"artifact":art["id"],"commit":SHA}).encode(),0o600)
            require(manifest.read_bytes()==old,"Manifesto alterado durante preparação")
            try:
                o.run("python3",scripts/"publish-release.py",out,"--certificate",cert,"--publish")
                require(get("/android-updates/experimental/manifest.json")==new,"Manifesto HTTPS divergente")
                require(get(meta["url"][len(ORIGIN):],"-H","Range: bytes=0-15")== (out/"ai-video-creator.apk").open("rb").read(16),"APK HTTPS divergente")
                require((file_digest(stable) if stable.is_file() else None)==stable_hash,"Canal estável mudou")
            except BaseException:
                o.restore_manifest(manifest,old,new)
                require(get("/android-updates/experimental/manifest.json")==old,"Recuperação do manifesto não confirmada")
                raise
            o.atomic(backup/"completed",b"OK\n",0o600)
            print("APK33 experimental publicado. APK32 e stable preservados. Atualize no aparelho, sem desinstalar.")
if __name__=="__main__":
    try:main()
    except Exception as e:print("ABORTADO:",str(e) if isinstance(e,RuntimeError) else type(e).__name__,file=sys.stderr);sys.exit(1)
