#!/usr/bin/env python3
"""Foreword 37 app-only publication on existing Oracle, not on owner's PC.
No backend deploy, DB mutation, infrastructure or executor activation.
Default is read-only check; explicit local owner approval required for --publish.
"""
import argparse, hashlib, importlib.util, json, os, pathlib, pwd, re, shutil, subprocess, sys, tempfile, fcntl, getpass, stat, urllib.request, urllib.error
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
spec=importlib.util.spec_from_file_location("owner_native33",HERE/"owner-native33.py")
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)
REPO=o.F
SHA="9f6f5594ae4e18daeed04da4287c66940348b340"
RUN=50714563651
WORKFLOW=".github/workflows/apk36-motion.yml"
ARTIFACT="native-foreword37-unsigned"
ARTIFACT_ID=17401891850
ZIP_SHA="ca14a65a379ef1e2664fc5806ffc9452c3e2ee7b79e516ca81a10429c0cbbe03"
APPROVED_APK_SHA="d719d5e00550ee98a8c8fc445f081faaafa5609d3ba36c70e058f5bfc5fb1184"
PREPARED_ROOT=pathlib.Path("/var/lib/foreword-prepared")
ORIGIN=o.ORIGIN
FP=o.FP
require=o.require
def verify_artifact():
    r=o.api(f"repos/{REPO}/actions/runs/{RUN}")
    require(r["head_sha"]==SHA and r["head_branch"]=="release/foreword-37" and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==WORKFLOW and r["status"]=="completed" and r["conclusion"]=="success","Build Foreword 37 não aprovado")
    jobs=o.api(f"repos/{REPO}/actions/runs/{RUN}/jobs?per_page=100")["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]=="compile" and jobs[0]["conclusion"]=="success","Job release não aprovado")
    artifacts=o.api(f"repos/{REPO}/actions/runs/{RUN}/artifacts?per_page=100")["artifacts"]
    selected=[a for a in artifacts if a["name"]==ARTIFACT and not a["expired"]]
    require(len(selected)==1,"Artefato ausente ou ambíguo")
    a=selected[0]
    require(a["id"]==ARTIFACT_ID and a.get("digest")=="sha256:"+ZIP_SHA and 0<a["size_in_bytes"]<=128*1024*1024,"Artefato aprovado divergente")
    return a
def verify_emulator():
    run=50715283004
    r=o.api(f"repos/{REPO}/actions/runs/{run}")
    require(r["head_sha"]=="119f4366c3bee10c06c3b39107c74a3a1cbeaca7" and r["head_branch"]=="release/foreword-37" and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==".github/workflows/apk37-motion-upgrade.yml" and r["status"]=="completed" and r["conclusion"]=="success","Emulador APK36 -> Foreword 37 ainda não aprovado")
    jobs=o.api(f"repos/{REPO}/actions/runs/{run}/jobs?per_page=100")["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]=="emulator" and jobs[0]["conclusion"]=="success","Gate de atualização em emulador não aprovado")
def file_digest(path):return o.digest(path)
def get(path,*args):return o.curl(path,*args)
def verify_old(docroot,cert):
    m=docroot/"experimental/manifest.json"
    require(m.is_file() and not m.is_symlink(),"Manifesto atual ausente")
    raw=m.read_bytes()
    meta=o.signed_manifest(raw,cert,FP)
    require(meta["versionCode"] in (34,36) and meta["channel"]=="experimental" and meta["packageName"]=="com.petherson.avc","Publicação exige experimental 34 ou 36")
    old=docroot/"apk"/(meta["sha256"]+".apk")
    require(old.is_file() and not old.is_symlink() and file_digest(old)==meta["sha256"],"APK anterior imutável não confirmado")
    require("Signer #1 certificate SHA-256 digest: "+FP in o.capture("apksigner","verify","--verbose","--print-certs",old).decode(),"Assinatura APK anterior divergente")
    require("package: name='com.petherson.avc' versionCode='"+str(meta["versionCode"])+"'" in o.capture("aapt","dump","badging",old).decode(),"Identidade APK anterior divergente")
    require(get("/android-updates/experimental/manifest.json")==raw,"Manifesto HTTPS divergente")
    return m,raw
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def authenticated_preflight():
    # Temporary session only, no password/token in argv, logs or files.
    opener=urllib.request.build_opener(NoRedirect())
    def request(path,body=None,token=None):
        headers={"Accept":"application/json"}
        if token:headers["Authorization"]="Bearer "+token
        if body is not None:headers["Content-Type"]="application/json"
        req=urllib.request.Request(ORIGIN+path,data=None if body is None else json.dumps(body).encode(),headers=headers)
        try:
            with opener.open(req,timeout=20) as response:
                raw=response.read(16*1024*1024+1)
                require(len(raw)<=16*1024*1024,"Resposta excede limite")
                return json.loads(raw)
        except (urllib.error.URLError,ValueError) as exc:
            raise RuntimeError("API autenticada: falha em "+path.split("?")[0]+" ("+type(exc).__name__+")") from None
    username=input("Usuário/e-mail da conta existente no aplicativo: ").strip()
    # The reviewed session issuer retains the four most recent sessions
    # before issuing a token. Fail closed to avoid evicting any active session.
    # Query only the matching account's count; no identity, password or token output.
    import base64
    value=base64.b64encode(username.lower().encode()).decode()
    sql=("SELECT count(*) FROM account_sessions s JOIN accounts a ON a.id=s.account_id "
         "WHERE s.expires_at>now() AND (lower(a.username)=convert_from(decode('"+value+"','base64'),'UTF8') "
         "OR lower(a.email)=convert_from(decode('"+value+"','base64'),'UTF8'));")
    count=o.capture("runuser","-u","postgres","--","psql","-XAt","-v","ON_ERROR_STOP=1","-d","ai_video",input=sql.encode()).decode().strip()
    require(count.isdecimal() and int(count)<=4,"Limite de sessões ativas: não criar outra sessão; preservar acesso existente")
    password=getpass.getpass("Senha existente da conta Foreword (não é a senha do certificado): ")
    try: login=request("/api/auth/login",{"username":username,"password":password})
    finally: password=""
    token=login.get("token")
    require(isinstance(token,str) and 20<=len(token)<=143,"Sessão não confirmada")
    try:
        account=request("/api/auth/status",token=token)
        require(isinstance(account.get("accountId"),str) and account.get("username")==login.get("username"),"Identidade de conta divergente")
        projects=request("/api/projects",token=token)
        require(isinstance(projects,list) and all(type(x.get("id")) is int and isinstance(x.get("title"),str) for x in projects),"Contrato biblioteca incompatível")
        if projects:
            detail=request("/api/projects/"+str(projects[0]["id"]),token=token)
            require(detail.get("id")==projects[0]["id"] and isinstance(detail.get("title"),str) and isinstance(detail.get("storyboard"),dict),"Contrato projeto incompatível")
        jobs=request("/api/jobs",token=token)
        require(isinstance(jobs,list) and all(all(isinstance(x.get(k),str) for k in ("id","provider","status")) for x in jobs),"Contrato tarefas incompatível")
        caps=request("/api/production/capabilities",token=token)
        require(caps.get("contract")=="cinema-production-v1" and type(caps.get("maxParts")) is int and isinstance(caps.get("targets"),list) and caps.get("budgetUsd")==0 and caps.get("projectLibrary") is True,"Contrato produção incompatível")
        recovery=caps.get("taskRecovery")
        require(isinstance(recovery,dict) and recovery.get("idempotencyLookup") is True and all(type(recovery.get(k)) is bool for k in ("render","voice")),"Contrato recuperação incompatível")
        events=request("/api/jobs/events?after=0",token=token)
        require(isinstance(events.get("events"),list) and type(events.get("nextCursor")) is int,"Contrato eventos incompatível")
        print("PASS: conta, biblioteca, tarefas, produção e eventos; render remoto="+str(recovery["render"]).lower())
    finally:
        require(request("/api/auth/logout",{},token).get("ok") is True,"Encerramento da sessão temporária não confirmado")
        token=""
    return True

def private_path(path, directory=False):
    st=path.lstat()
    require((stat.S_ISDIR(st.st_mode) if directory else stat.S_ISREG(st.st_mode))
            and st.st_uid==os.geteuid() and not st.st_mode&0o077,
            "Caminho de preparação inseguro")
    if not directory:
        require(st.st_nlink==1,"Arquivo de preparação com hardlink")

def fsync_directory(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:os.fsync(fd)
    finally:os.close(fd)

def stage_root(root):
    try:root.mkdir(mode=0o700)
    except FileExistsError:pass
    private_path(root,True)
    fsync_directory(root.parent)
    return root

def release_record(out,old,stable_hash):
    return {"apk_sha":APPROVED_APK_SHA,"manifest_sha":file_digest(out/"manifest.json"),
            "old_sha":hashlib.sha256(old).hexdigest(),"stable_sha":stable_hash,
            "run":RUN,"artifact":ARTIFACT_ID,"commit":SHA}

def persist_candidate(root,out,old,stable_hash):
    target=root/APPROVED_APK_SHA
    require(not os.path.lexists(target),"Candidato preparado já existe; não sobrescrever")
    require(file_digest(out/"ai-video-creator.apk")==APPROVED_APK_SHA,"SHA256 homologado divergente")
    with tempfile.TemporaryDirectory(prefix=".prepare-",dir=root) as temp:
        staged=pathlib.Path(temp)/"release"
        staged.mkdir(mode=0o700)
        for name in ("ai-video-creator.apk","manifest.json"):
            with (out/name).open("rb") as src,(staged/name).open("xb") as dst:
                shutil.copyfileobj(src,dst,65536)
                os.fchmod(dst.fileno(),0o400)
                dst.flush();os.fsync(dst.fileno())
        require(file_digest(staged/"ai-video-creator.apk")==APPROVED_APK_SHA,"Cópia do APK divergente")
        record=release_record(staged,old,stable_hash)
        o.atomic(staged/"prepared.json",json.dumps(record,sort_keys=True).encode(),0o400)
        fsync_directory(staged)
        require(not os.path.lexists(target),"Candidato preparado já existe; não sobrescrever")
        os.rename(staged,target)
        fsync_directory(root)
    return target

def load_candidate(root,old,stable_hash):
    target=root/APPROVED_APK_SHA
    private_path(target,True)
    for name in ("ai-video-creator.apk","manifest.json","prepared.json"):
        private_path(target/name)
    require(file_digest(target/"ai-video-creator.apk")==APPROVED_APK_SHA,"SHA256 homologado divergente")
    require(json.loads((target/"prepared.json").read_bytes())==release_record(target,old,stable_hash),
            "Registro preparado, manifesto anterior ou stable divergente")
    return target

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser()
    mode=p.add_mutually_exclusive_group()
    mode.add_argument("--prepare",action="store_true",help="Verifica API autenticada, assina e preserva candidato, sem publicar")
    mode.add_argument("--publish",action="store_true",help="Publica somente candidato preservado após confirmação explícita")
    a=p.parse_args()
    if a.prepare or a.publish:
        require(os.geteuid()==0 and bool(os.environ.get("SUDO_USER")) and sys.stdin.isatty(),"Etapa exige terminal administrativo autorizado na Oracle")
        owner=pwd.getpwnam(os.environ["SUDO_USER"])
        # Reuse the existing non-root administrator's GitHub login, not root's.
        # Do not export or print the authentication token.
        def owner_gh(*args):
            return o.capture("runuser","-u",owner.pw_name,"--","env","-u","GH_TOKEN","-u","GITHUB_TOKEN","-u","GH_CONFIG_DIR","HOME="+owner.pw_dir,"gh","api",*args)
        o.gh=owner_gh
        require(o.api("user")["login"]=="pethersonzada","Conta GitHub incorreta")
    art=verify_artifact()
    verify_emulator()
    require(json.loads(get("/ready"))=={"status":"ready","release":"cinema-production-v1"},"Contrato atual da API não confirmado")
    require(json.loads(get("/api/auth/capabilities")).get("emailRegistration") is True,"Autenticação não confirmada")
    print("Build aprovado:",RUN,"artefato",art["id"],art["digest"])
    if not (a.prepare or a.publish):
        print("Somente consulta. Nenhuma publicação; use --prepare para API autenticada e assinatura privada.");return
    require(os.geteuid()==0 and bool(os.environ.get("SUDO_USER")) and sys.stdin.isatty(),"Publicação exige terminal administrativo autorizado na Oracle")
    require(o.api("user")["login"]=="pethersonzada","Conta GitHub incorreta")
    if a.prepare:authenticated_preflight()
    u=pwd.getpwnam(os.environ["SUDO_USER"])
    # Existing private signing files only. Never generate or replace a key.
    home=pathlib.Path(u.pw_dir)
    signer=pathlib.Path("/var/lib/avc-android-release")
    candidates=[home/".avc-android-signing"/"avc-owner.p12",signer/"avc-owner.p12"]
    valid=[k for k in candidates if k.is_file() and not k.is_symlink() and not k.stat().st_mode&0o077 and k.with_name("owner-cert.der").is_file() and file_digest(k.with_name("owner-cert.der"))==FP]
    require(bool(valid),"Chave permanente existente não confirmada; não criar outra")
    key=valid[0];cert=key.with_name("owner-cert.der")
    docroot=pathlib.Path("/srv/avc-android-updates")
    stable=docroot/"stable/manifest.json"
    with open("/run/lock/ai-video-ops.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        manifest,old=verify_old(docroot,cert)
        stable_hash=file_digest(stable) if stable.is_file() else None
        root=stage_root(PREPARED_ROOT)
        with tempfile.TemporaryDirectory(prefix="avc37-apponly-",dir="/var/tmp") as d:
            work=pathlib.Path(d)
            scripts=work/"scripts";scripts.mkdir()
            for path,expected in o.SCRIPTS.items():
                data=o.gh("-H","Accept: application/vnd.github.raw+json",f"repos/{REPO}/contents/{path}?ref={SHA}")
                require(o.blob(data)==expected,"Script de assinatura divergente")
                (scripts/pathlib.Path(path).name).write_bytes(data)
            if a.prepare:
                require(not os.path.lexists(root/APPROVED_APK_SHA),"Já preparado; não assinar novamente")
                password=o.private_password(signer/"passphrase",u.pw_uid)
                zip_=work/"candidate.zip"
                with zip_.open("xb") as f:f.write(o.gh(f"repos/{REPO}/actions/artifacts/{art['id']}/zip"))
                require(file_digest(zip_)==art["digest"][7:],"ZIP divergente")
                src=work/"src";o.unzip(zip_,src)
                apk=src/"ai-video-creator-unsigned.apk"
                require((src/"revision.txt").read_text().strip()==SHA and (src/"SHA256SUMS").read_text().split()==[file_digest(apk),apk.name],"Artefato interno divergente")
                badging=o.capture("aapt","dump","badging",apk).decode()
                require("package: name='com.petherson.avc' versionCode='37'" in badging and "versionName='0.1.5-native'" in badging,"Identidade ou versão APK inválida")
                env=dict(os.environ,AVC_BUILD_TOOLS="/usr/bin",AVC_STORE_PASSWORD=password.decode("utf-8"))
                out=work/"signed"
                try:
                    o.run("bash",scripts/"sign-candidate.sh",apk,key,out,env=env)
                    o.run("python3",scripts/"make-update-manifest.py",out/"ai-video-creator.apk",key,out,"--channel","experimental","--changelog","Foreword 37: marca Foreword, identidade Motion, launcher Foreword, ícones adaptativos e recuperação local de produção após falhas remotas.",env=env)
                finally:env.pop("AVC_STORE_PASSWORD",None)
            else:
                out=load_candidate(root,old,stable_hash)
            require("Signer #1 certificate SHA-256 digest: "+FP in o.capture("apksigner","verify","--verbose","--print-certs",out/"ai-video-creator.apk").decode(),"Assinatura permanente inválida")
            o.run("python3",scripts/"publish-release.py",out,"--certificate",cert)
            new=(out/"manifest.json").read_bytes()
            meta=o.signed_manifest(new,cert,FP)
            require(meta["versionCode"]==37 and meta["versionName"]=="0.1.5-native" and meta["channel"]=="experimental","Manifesto candidato inválido")
            require(meta["sha256"]==APPROVED_APK_SHA and file_digest(out/"ai-video-creator.apk")==APPROVED_APK_SHA,"SHA256 homologado divergente")
            print("PASS: assinatura permanente do Foreword 37 e manifesto conferidas; SHA256="+meta["sha256"])
            if a.prepare:
                persist_candidate(root,out,old,stable_hash)
                print("Preparação concluída. Candidato preservado; nenhuma publicação.")
                return
            require(input("Digite PUBLICAR-FOREWORD37-EXPERIMENTAL para liberar a atualização: ")=="PUBLICAR-FOREWORD37-EXPERIMENTAL","Sem autorização")
            backup=pathlib.Path("/var/backups/ai-video-creator/foreword37-app-only")
            backup.mkdir(mode=0o700,parents=True,exist_ok=False)
            o.atomic(backup/"manifest34.json",old,0o600)
            o.atomic(backup/"manifest37.json",new,0o600)
            o.atomic(backup/"recovery.json",json.dumps({"old_sha":hashlib.sha256(old).hexdigest(),"new_sha":hashlib.sha256(new).hexdigest(),"stable_sha":stable_hash,"apk_sha":meta["sha256"],"run":RUN,"artifact":art["id"],"commit":SHA}).encode(),0o600)
            require(manifest.read_bytes()==old and (file_digest(stable) if stable.is_file() else None)==stable_hash,"Manifesto ou stable alterado durante preparação")
            require(load_candidate(root,old,stable_hash)==out,"Candidato preparado divergente")
            try:
                o.run("python3",scripts/"publish-release.py",out,"--certificate",cert,"--publish")
                require(get("/android-updates/experimental/manifest.json")==new,"Manifesto HTTPS divergente")
                require(get(meta["url"][len(ORIGIN):],"-H","Range: bytes=0-15")== (out/"ai-video-creator.apk").open("rb").read(16),"APK HTTPS divergente")
                # Verify the entire public object, not just the Range probe.
                opener=urllib.request.build_opener(NoRedirect())
                with opener.open(meta["url"],timeout=60) as response:
                    digest=hashlib.sha256(); remaining=meta["size"]; total=0
                    while True:
                        data=response.read(65536)
                        if not data:break
                        total+=len(data);require(total<=remaining,"APK HTTPS excede tamanho")
                        digest.update(data)
                require(total==remaining and digest.hexdigest()==meta["sha256"],"SHA256 APK HTTPS divergente")
                require((file_digest(stable) if stable.is_file() else None)==stable_hash,"Canal estável mudou")
            except BaseException:
                o.restore_manifest(manifest,old,new)
                require(get("/android-updates/experimental/manifest.json")==old,"Recuperação do manifesto não confirmada")
                raise
            o.atomic(backup/"completed",b"OK\n",0o600)
            print("Foreword 37 experimental publicado. APK anterior e stable preservados. Atualize no aparelho, sem desinstalar.")
if __name__=="__main__":
    try:main()
    except Exception as e:print("ABORTADO:",str(e) if isinstance(e,RuntimeError) else type(e).__name__,file=sys.stderr);sys.exit(1)
