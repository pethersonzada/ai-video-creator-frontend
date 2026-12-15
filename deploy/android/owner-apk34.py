#!/usr/bin/env python3
"""Owner-authorized APK34 + four-file backend update. No schema or executor changes."""
import argparse, hashlib, importlib.util, json, os, pathlib, pwd, re, shutil, subprocess, sys, tempfile, fcntl, getpass, urllib.request, urllib.error
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
spec=importlib.util.spec_from_file_location("owner_native33",HERE/"owner-native33.py")
o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o)
REPO=o.F
SHA="9b3a3085585f79fab32e6d02c1908317bba4d35a"
RUN=49606118007
WORKFLOW=".github/workflows/apk34-clear-flow.yml"
ARTIFACT="native-apk34-clear-flow-unsigned"
ARTIFACT_ID=16912725120
ZIP_SHA="b76b4a20d334189fed55836d5737415596e4ddab0f635d82f5027577dc0993e1"
ORIGIN=o.ORIGIN
FP=o.FP
require=o.require
def verify_artifact():
    r=o.api(f"repos/{REPO}/actions/runs/{RUN}")
    require(r["head_sha"]==SHA and r["head_branch"]=="design/apk34-clear-flow" and r["head_repository"]["full_name"]==REPO and r["path"].split("@")[0]==WORKFLOW and r["status"]=="completed" and r["conclusion"]=="success","Build APK34 não aprovado")
    jobs=o.api(f"repos/{REPO}/actions/runs/{RUN}/jobs?per_page=100")["jobs"]
    require(len(jobs)==1 and jobs[0]["name"]=="compile" and jobs[0]["conclusion"]=="success","Job release não aprovado")
    artifacts=o.api(f"repos/{REPO}/actions/runs/{RUN}/artifacts?per_page=100")["artifacts"]
    selected=[a for a in artifacts if a["name"]==ARTIFACT and not a["expired"]]
    require(len(selected)==1,"Artefato ausente ou ambíguo")
    a=selected[0]
    require(a["id"]==ARTIFACT_ID and a.get("digest")=="sha256:"+ZIP_SHA and 0<a["size_in_bytes"]<=128*1024*1024,"Artefato aprovado divergente")
    return a
def file_digest(path):return o.digest(path)
def get(path,*args):return o.curl(path,*args)
def verify_old(docroot,cert):
    m=docroot/"experimental/manifest.json"
    require(m.is_file() and not m.is_symlink(),"Manifesto atual ausente")
    raw=m.read_bytes()
    meta=o.signed_manifest(raw,cert,FP)
    require(meta["versionCode"]==33 and meta["channel"]=="experimental" and meta["packageName"]=="com.petherson.avc","Publicação exige APK33 experimental atual")
    old=docroot/"apk"/(meta["sha256"]+".apk")
    require(old.is_file() and file_digest(old)==meta["sha256"],"APK33 imutável não confirmado")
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
    password=getpass.getpass("Senha existente da conta AVC (não é a senha do certificado): ")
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
        require(isinstance(recovery,dict) and recovery.get("idempotencyLookup") is True and recovery.get("regenerate") is True and all(type(recovery.get(k)) is bool for k in ("render","voice")),"Contrato recuperação incompatível")
        events=request("/api/jobs/events?after=0",token=token)
        require(isinstance(events.get("events"),list) and type(events.get("nextCursor")) is int,"Contrato eventos incompatível")
        print("PASS: conta, biblioteca, tarefas, produção e eventos; render remoto="+str(recovery["render"]).lower())
    finally:
        require(request("/api/auth/logout",{},token).get("ok") is True,"Encerramento da sessão temporária não confirmado")
        token=""
    return True

BACKEND="42b009d03e712881c28dd15d56bfc225d9826324"
BACKEND_RUN=49606306038
BACKEND_ARTIFACT=16911069848
BACKEND_ZIP="4a2e44b3aea6dbd682441875603631b516113b6d095590844d33a8c357288ab8"
BACKEND_TAR="c1d6aba27728e7e340e0d4aefa67192fa5b10ffeabc90f2405758b86c7000991"
BASELINE={"ai_multi.py":"08d7cdbc735bddd15aef45c7c683ece6ebaa2c78","app.py":"532c7b10e0f0277211bcd9ead34ec7d8e449cb3b","jobs.py":"856aa84be8f1f85e57bcd7e4404d4e87fee53b22","production.py":"51ea4b48ae22c0884a7abe24baea81a502210164"}
TARGET={"ai_multi.py":"4254a1ba80a0159d206e83d6a1d70c53a50c9a44","app.py":"d036ef172d8a379e363f4170fcd68165ee58049d","jobs.py":"5aed418c1f254df8ed26f971ec7cb4c5a0fefd12","production.py":"ab487fee9f23c1cb351644ebaaf24e62c7bf75db"}
SERVICE="ai-video-creator"
def backend_files(work):
    import tarfile
    r=o.api(f"repos/{o.B}/actions/runs/{BACKEND_RUN}")
    require(r["head_sha"]==BACKEND and r["head_branch"]=="fix/apk34-production-flow" and r["status"]=="completed" and r["conclusion"]=="success","CI backend não aprovado")
    a=o.api(f"repos/{o.B}/actions/artifacts/{BACKEND_ARTIFACT}")
    require(not a["expired"] and a["digest"]=="sha256:"+BACKEND_ZIP,"Artefato backend inválido")
    z=work/"backend.zip";z.write_bytes(o.gh(f"repos/{o.B}/actions/artifacts/{BACKEND_ARTIFACT}/zip"))
    require(file_digest(z)==BACKEND_ZIP,"ZIP backend divergente")
    d=work/"backend";o.unzip(z,d)
    require((d/"revision.txt").read_text().strip()==BACKEND and file_digest(d/"backend-candidate.tar")==BACKEND_TAR,"Backend interno divergente")
    with tarfile.open(d/"backend-candidate.tar","r:") as tar:
        files={}
        for name,sha in TARGET.items():
            m=tar.getmember(name)
            require(m.isfile() and 0<m.size<=256000,"Fonte inválida")
            data=tar.extractfile(m).read()
            require(o.blob(data)==sha,"Fonte divergente: "+name)
            compile(data,name,"exec")
            files[name]=data
    return files

def current_files():
    current=pathlib.Path("/opt/ai-video-creator/current").resolve(strict=True)
    require(current.is_dir() and current.is_relative_to(pathlib.Path("/opt/ai-video-creator")),"Backend atual fora da instalação conhecida")
    require(o.capture("systemctl","is-active",SERVICE).strip()==b"active","Serviço atual indisponível")
    user=o.capture("systemctl","show","-p","User","--value",SERVICE).decode().strip()
    wd=o.capture("systemctl","show","-p","WorkingDirectory","--value",SERVICE).decode().strip()
    require(user=="ai-video" and pathlib.Path(wd).resolve()==current,"Unidade atual divergente")
    prior={}
    for name,sha in BASELINE.items():
        p=current/name
        require(p.is_file() and not p.is_symlink(),"Fonte atual inválida")
        s=p.stat();data=p.read_bytes()
        check=data
        if name=="jobs.py":
            old=b"result=CASE WHEN status='cancel_requested' THEN NULL ELSE %s END"
            new=b"result=CASE WHEN status='cancel_requested' THEN NULL::jsonb ELSE %s::jsonb END"
            if data.count(new)==1:check=data.replace(new,old)
        require(o.blob(check)==sha,"Alteração local desconhecida em "+name+"; interrompido sem sobrescrever")
        prior[name]=(data,s.st_mode&0o777,s.st_uid,s.st_gid)
    return current,prior

def queue_safe():
    sql="SELECT count(*) FROM video_jobs WHERE status='queued' OR (status IN ('running','cancel_requested') AND updated_at>now()-interval '6 minutes')"
    require(o.psql("ai_video",sql)=="0","Fila ativa: aguarde as tarefas recentes; não será interrompida")
def write_source(path,data,mode,uid,gid):
    o.atomic(path,data,mode)
    os.chown(path,uid,gid)

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser()
    mode=p.add_mutually_exclusive_group()
    mode.add_argument("--prepare",action="store_true",help="Verifica API autenticada e assina localmente, sem publicar")
    mode.add_argument("--publish",action="store_true",help="Verifica e assina; publica somente após confirmação explícita")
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
    require(json.loads(get("/ready"))=={"status":"ready","release":"cinema-production-v1"},"Contrato atual da API não confirmado")
    require(json.loads(get("/api/auth/capabilities")).get("emailRegistration") is True,"Autenticação não confirmada")
    print("Build aprovado:",RUN,"artefato",art["id"],art["digest"])
    if not (a.prepare or a.publish):
        print("Somente consulta. Nenhuma publicação; use --prepare para API autenticada e assinatura privada.");return
    require(os.geteuid()==0 and bool(os.environ.get("SUDO_USER")) and sys.stdin.isatty(),"Publicação exige terminal administrativo autorizado na Oracle")
    require(o.api("user")["login"]=="pethersonzada","Conta GitHub incorreta")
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
        with tempfile.TemporaryDirectory(prefix="avc34-joint-",dir="/var/tmp") as d:
            work=pathlib.Path(d);zip_=work/"candidate.zip"
            with zip_.open("xb") as f:f.write(o.gh(f"repos/{REPO}/actions/artifacts/{art['id']}/zip"))
            require(file_digest(zip_)==art["digest"][7:],"ZIP divergente")
            src=work/"src";o.unzip(zip_,src)
            apk=src/"ai-video-creator-unsigned.apk"
            require((src/"revision.txt").read_text().strip()==SHA and (src/"SHA256SUMS").read_text().split()==[file_digest(apk),apk.name],"Artefato interno divergente")
            require("package: name='com.petherson.avc' versionCode='34'" in o.capture("aapt","dump","badging",apk).decode(),"Identidade APK inválida")
            scripts=work/"scripts";scripts.mkdir()
            for path,expected in o.SCRIPTS.items():
                data=o.gh("-H","Accept: application/vnd.github.raw+json",f"repos/{REPO}/contents/{path}?ref={SHA}")
                require(o.blob(data)==expected,"Script de assinatura divergente")
                (scripts/pathlib.Path(path).name).write_bytes(data)
            env=dict(os.environ,AVC_BUILD_TOOLS="/usr/bin",AVC_STORE_PASSWORD=password.decode("utf-8"))
            out=work/"signed"
            try:
                o.run("bash",scripts/"sign-candidate.sh",apk,key,out,env=env)
                o.run("python3",scripts/"make-update-manifest.py",out/"ai-video-creator.apk",key,out,"--channel","experimental","--changelog","APK34: fluxo de criação, prompt ampliado, recuperação de etapas e correções de provedores.",env=env)
            finally:env.pop("AVC_STORE_PASSWORD",None)
            require("Signer #1 certificate SHA-256 digest: "+FP in o.capture("apksigner","verify","--verbose","--print-certs",out/"ai-video-creator.apk").decode(),"Assinatura permanente inválida")
            o.run("python3",scripts/"publish-release.py",out,"--certificate",cert)
            new=(out/"manifest.json").read_bytes()
            meta=o.signed_manifest(new,cert,FP)
            require(meta["versionCode"]==34 and meta["channel"]=="experimental","Manifesto candidato inválido")
            print("PASS: assinatura permanente do APK34 e manifesto conferidas; SHA256="+meta["sha256"])
            files=backend_files(work)
            current,prior=current_files()
            queue_safe()
            if a.prepare:
                print("Preparação concluída. Nenhuma publicação; candidato temporário removido ao sair.")
                return
            require(input("Digite PUBLICAR-APK34-EXPERIMENTAL para liberar a atualização: ")=="PUBLICAR-APK34-EXPERIMENTAL","Sem autorização")
            backup=pathlib.Path("/var/backups/ai-video-creator/apk34-joint")
            backup.mkdir(mode=0o700,parents=True,exist_ok=False)
            o.atomic(backup/"manifest33.json",old,0o600)
            o.atomic(backup/"manifest34.json",new,0o600)
            for name,(data,mode,uid,gid) in prior.items():o.atomic(backup/name,data,0o600)
            o.atomic(backup/"recovery.json",json.dumps({"current":str(current),"files":{n:{"mode":m,"uid":u,"gid":g,"before":o.blob(d),"after":TARGET[n]} for n,(d,m,u,g) in prior.items()},"old_sha":hashlib.sha256(old).hexdigest(),"new_sha":hashlib.sha256(new).hexdigest(),"stable_sha":stable_hash,"apk_sha":meta["sha256"],"backend":BACKEND,"android":SHA}).encode(),0o600)
            require(manifest.read_bytes()==old,"Manifesto alterado durante preparação")
            # No schema changes or database restore: preserve every row and credential.
            # Encrypt a consistent database backup using the existing private signing secret
            # before touching the service; never expose the signing secret or dump.
            dump=work/"database.dump"
            with dump.open("xb") as stream:
                o.run("runuser","-u","postgres","--","pg_dump","-Fc","-d","ai_video",stdout=stream)
            o.run("pg_restore","--list",dump,stdout=subprocess.DEVNULL)
            salt=os.urandom(16)
            o.atomic(backup/"db-salt",salt,0o600)
            derived=o.backup_key(password,salt)
            o.run("gpg","--batch","--yes","--pinentry-mode","loopback","--passphrase-fd","0","--symmetric","--cipher-algo","AES256","--output",backup/"database.dump.gpg",dump,input=derived)
            check=work/"database-check.dump"
            o.run("gpg","--batch","--pinentry-mode","loopback","--passphrase-fd","0","--output",check,"--decrypt",backup/"database.dump.gpg",input=derived)
            require(file_digest(check)==file_digest(dump),"Backup criptografado divergente")
            dump.unlink();check.unlink()
            queue_safe()
            stopped=False
            try:
                o.run("systemctl","stop",SERVICE);stopped=True
                queue_safe()
                for name,(data,mode,uid,gid) in prior.items():
                    require((current/name).read_bytes()==data,"Fonte alterada durante preparação")
                for name,data in files.items():
                    _,mode,uid,gid=prior[name]
                    write_source(current/name,data,mode,uid,gid)
                o.run("systemctl","start",SERVICE);stopped=False
                o.ready()
                require(json.loads(get("/ready"))=={"status":"ready","release":"cinema-production-v1"},"API HTTPS não pronta")
                authenticated_preflight()
                require(manifest.read_bytes()==old,"Manifesto alterado durante deploy")
                o.run("python3",scripts/"publish-release.py",out,"--certificate",cert,"--publish")
                require(get("/android-updates/experimental/manifest.json")==new,"Manifesto HTTPS divergente")
                with (out/"ai-video-creator.apk").open("rb") as f:expected=f.read(16)
                require(get(meta["url"][len(ORIGIN):],"-H","Range: bytes=0-15")==expected,"APK HTTPS divergente")
                require((file_digest(stable) if stable.is_file() else None)==stable_hash,"Canal estável mudou")
            except BaseException:
                o.restore_manifest(manifest,old,new)
                if not stopped:o.run("systemctl","stop",SERVICE)
                for name,(data,mode,uid,gid) in prior.items():write_source(current/name,data,mode,uid,gid)
                o.run("systemctl","start",SERVICE);o.ready()
                require(get("/android-updates/experimental/manifest.json")==old,"Recuperação do manifesto não confirmada")
                print("Rollback de código e manifesto confirmado. Banco não restaurado nem alterado pelo rollback.")
                raise
            o.atomic(backup/"completed",b"OK\n",0o600)
            print("APK34 experimental publicado e API autenticada. APK33 e stable preservados. Atualize no aparelho, sem desinstalar.")
if __name__=="__main__":
    try:main()
    except Exception as e:print("ABORTADO:",str(e) if isinstance(e,RuntimeError) else type(e).__name__,file=sys.stderr);sys.exit(1)
