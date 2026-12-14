#!/usr/bin/env python3
"""Owner-only release of the three already-approved APK32 artifacts. No CI rebuild."""
import base64, fcntl, getpass, hashlib, io, json, os, pathlib, re, shutil, signal, stat, subprocess, sys, tarfile, tempfile, time, zipfile

F="pethersonzada/ai-video-creator-frontend"
B="pethersonzada/ai-video-creator-backend"
HOST="137-131-243-114.sslip.io"
ORIGIN="https://"+HOST
FP="4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
NATIVE="0a883d9ba4cddf8d89b2e40e0ab32bb930e3aa98"
ATELIER="c0ea969b32a90df953b46d7df59754aedfe5e466"
BACKEND="feee6427a339033ad5547599b2e18db43f8a1aef"
ARTIFACTS=[
 (F,49290680268,NATIVE,"feat/android-native-ui","native-android-ui.yml",{"compile","emulator"},16752604429,"native-apk32-unsigned","4a9dd6e91af2020c9a612e19352db145e9ee1fec0de35d79b0e453bd45cc7d92"),
 (F,49292286242,ATELIER,"feat/cinema-art-proof","atelier-proofs.yml",{"comparison","production-candidate","device-release"},16751869337,"device-render-release","a2af17daaef030167bb626bfc8830cd8e37c69a5bddc82c7c144c8a5bb10364e"),
 (B,49291169707,BACKEND,"fix/persistent-job-recovery","backend-architecture-check.yml",{"candidate"},16752408275,"persistent-job-recovery-evidence","18b900d4fbf6e84575ccffa621449d3b720c41837f798d69c95eaf43abe3a0f9")]
SCRIPTS={
 "web/android-source/sign-candidate.sh":"9a1dedac35069c30a9d144552fac8edffb8e62a4",
 "web/android-source/make-update-manifest.py":"6009ecb8a23b382304b69f9d8b20474e0e51b452",
 "web/android-source/SignManifest.java.tool":"b6ab6eabe89d04432b72571f46cff45d60a0ed30",
 "deploy/android/publish-release.py":"d5d74e5aa3cb0cee66c537421253fdfac1d5ef22"}
def require(ok,msg):
    if not ok: raise RuntimeError(msg)
def run(*args,**kw):
    return subprocess.run([str(a) for a in args],check=True,**kw)
def capture(*args,**kw):
    return run(*args,stdout=subprocess.PIPE,**kw).stdout
def gh(*args):
    return capture("gh","api",*args)
def api(path):
    return json.loads(gh(path))
def write_json(path,data):
    path.write_text(json.dumps(data,separators=(",",":")))
def digest(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(65536),b""): h.update(block)
    return h.hexdigest()
def blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
def payload(path):
    return json.loads(base64.b64decode(json.loads(path.read_bytes())["payload"],validate=True))
def safe_path(name):
    p=pathlib.PurePosixPath(name)
    require(not p.is_absolute() and ".." not in p.parts and "\\" not in name,"Caminho inseguro no artefato")
    return p
def unzip(src,dest):
    dest.mkdir(mode=0o700)
    total=0
    with zipfile.ZipFile(src) as archive:
        require(len(archive.infolist())<=1500,"ZIP excede limite de entradas")
        for item in archive.infolist():
            p=safe_path(item.filename)
            if not p.parts: continue
            mode=item.external_attr>>16
            require(stat.S_IFMT(mode) in (0,stat.S_IFREG,stat.S_IFDIR),"ZIP contém entrada especial")
            total+=item.file_size
            require(total<=256*1024*1024,"ZIP excede limite")
            out=dest.joinpath(*p.parts)
            if item.is_dir(): out.mkdir(parents=True,exist_ok=True)
            else:
                out.parent.mkdir(parents=True,exist_ok=True)
                with archive.open(item) as a,out.open("xb") as b: shutil.copyfileobj(a,b)
def untar(src,dest,limit):
    dest.mkdir(mode=0o755)
    dest.chmod(0o755) # umask 077 must not block the Caddy user
    size=count=0
    with tarfile.open(src,"r:*") as archive:
        for item in archive:
            p=safe_path(item.name)
            require(item.isdir() or item.isfile(),"TAR contém entrada especial")
            if not p.parts:
                require(item.isdir(),"Raiz inválida")
                continue
            count+=1;size+=item.size
            require(count<=1500 and size<=limit,"TAR excede limite")
            out=dest.joinpath(*p.parts)
            if item.isdir(): out.mkdir(parents=True,exist_ok=True);out.chmod(0o755)
            else:
                out.parent.mkdir(parents=True,exist_ok=True)
                with archive.extractfile(item) as a,out.open("xb") as b: shutil.copyfileobj(a,b)
                out.chmod(0o644)
    for p in dest.rglob("*"):
        if p.is_dir(): p.chmod(0o755)
def verify_runs():
    for repo,rid,sha,branch,workflow,jobs,aid,name,hash_ in ARTIFACTS:
        r=api(f"repos/{repo}/actions/runs/{rid}")
        require(r["head_sha"]==sha and r["head_branch"]==branch and r["conclusion"]=="success" and r["status"]=="completed" and r["head_repository"]["full_name"]==repo and r["path"].split("@")[0]==".github/workflows/"+workflow,"Proveniência de execução inválida")
        js=api(f"repos/{repo}/actions/runs/{rid}/jobs?per_page=100")["jobs"]
        require({j["name"] for j in js}==jobs and all(j["conclusion"]=="success" for j in js),"Jobs não aprovados")
        a=api(f"repos/{repo}/actions/artifacts/{aid}")
        require(a["name"]==name and not a["expired"] and a["digest"]=="sha256:"+hash_ and a["workflow_run"]["id"]==rid and a["workflow_run"]["head_sha"]==sha and 0<a["size_in_bytes"]<=128*1024*1024,"Artefato incorreto ou expirado")
        print(f"OK: {rid} / {aid}",flush=True)
def download(work):
    for (repo,rid,sha,branch,workflow,jobs,aid,name,hash_),folder in zip(ARTIFACTS,("android","device","backend")):
        z=work/(folder+".zip")
        with z.open("wb") as out: run("gh","api",f"repos/{repo}/actions/artifacts/{aid}/zip",stdout=out)
        require(digest(z)==hash_,"SHA-256 externo incorreto: "+folder)
        unzip(z,work/folder)
        require((work/folder/"revision.txt").read_text().strip()==sha,"Revisão interna incorreta")
    for folder,file in [("android","ai-video-creator-unsigned.apk"),("device","device-render.tar.gz"),("backend","backend-candidate.tar")]:
        d=work/folder
        entries=[line.split() for line in (d/"SHA256SUMS").read_text().splitlines() if line.strip()]
        require(len(entries)==1 and len(entries[0])==2 and entries[0][1].lstrip("*")==file and digest(d/file)==entries[0][0],"SHA-256 interno incorreto: "+folder)
    scripts=work/"scripts";scripts.mkdir(mode=0o700)
    for path,expected in SCRIPTS.items():
        data=gh("-H","Accept: application/vnd.github.raw+json",f"repos/{F}/contents/{path}?ref={NATIVE}")
        require(blob(data)==expected,"Script de assinatura divergente: "+path)
        (scripts/pathlib.Path(path).name).write_bytes(data)
def configure_env(repo,name,branch,uid,work):
    # No self-review prevention: the single owner is also the approving reviewer.
    base=f"repos/{repo}/environments/{name}"
    p=work/"env.json"
    write_json(p,{"wait_timer":0,"prevent_self_review":False,"reviewers":[{"type":"User","id":uid}],"can_admins_bypass":False,"deployment_branch_policy":{"protected_branches":False,"custom_branch_policies":True}})
    gh("--method","PUT",base,"--input",str(p))
    policies=api(base+"/deployment-branch-policies?per_page=100")["branch_policies"]
    # Add the required exact branch before removing any broader policy.
    if not any(x["name"]==branch and x.get("type","branch")=="branch" for x in policies):
        write_json(p,{"name":branch,"type":"branch"})
        gh("--method","POST",base+"/deployment-branch-policies","--input",str(p))
    for x in api(base+"/deployment-branch-policies?per_page=100")["branch_policies"]:
        if x["name"]!=branch or x.get("type","branch")!="branch":
            gh("--method","DELETE",base+"/deployment-branch-policies/"+str(x["id"]))
    e=api(base)
    rules=[x for x in e["protection_rules"] if x["type"]=="required_reviewers"]
    policies=api(base+"/deployment-branch-policies?per_page=100")["branch_policies"]
    require(e.get("can_admins_bypass") is False and e["deployment_branch_policy"]=={"protected_branches":False,"custom_branch_policies":True} and len(rules)==1 and any(x["type"]=="User" and x["reviewer"]["id"]==uid for x in rules[0]["reviewers"]) and len(policies)==1 and policies[0]["name"]==branch and policies[0].get("type","branch")=="branch","Proteção não confirmada: "+name)
    print("Ambiente protegido: "+name,flush=True)
def admin(work):
    u=api("user");require(u["login"]=="pethersonzada","Conta GitHub incorreta")
    configs=[(F,"android-publication","feat/cinema-engine-v2","android-publish-approved.yml"),(B,"oracle-operations","main","oracle-ops.yml")]
    # Keep both workflows disabled, regardless of later failure.
    for repo,env,branch,workflow in configs:
        require(api("repos/"+repo)["visibility"]=="public","Visibilidade inesperada")
        gh("--method","PUT",f"repos/{repo}/actions/workflows/{workflow}/disable")
        require(api(f"repos/{repo}/actions/workflows/{workflow}")["state"]=="disabled_manually","Workflow privilegiado não bloqueado")
    for repo,env,branch,workflow in configs:
        gh("--method","PUT",f"repos/{repo}/actions/permissions/workflow","-f","default_workflow_permissions=read","-F","can_approve_pull_request_reviews=false")
        p=api(f"repos/{repo}/actions/permissions/workflow")
        require(p["default_workflow_permissions"]=="read" and not p["can_approve_pull_request_reviews"],"Permissões excessivas")
        configure_env(repo,env,branch,u["id"],work)
    # Values are write-only on GitHub. Do not exfiltrate them through a workflow.
    # The owner may supply a protected local recovery file; originals are retained
    # until the owner explicitly confirms each value and a recoverable local copy.
    for repo,env,branch,workflow in configs:
        names=[x["name"] for x in api(f"repos/{repo}/actions/secrets?per_page=100")["secrets"]]
        for name in names:
            require(re.fullmatch(r"[A-Z0-9_]+",name),"Nome de secret inválido")
            print(f"{repo}: {name} -> {env}")
            src=input("Arquivo privado de recuperação deste secret (Enter preserva original e adia migração): ").strip()
            if not src:
                print("PENDENTE: secret original preservado.")
                continue
            path=pathlib.Path(src).expanduser()
            s=path.stat()
            require(path.is_file() and not path.is_symlink() and not s.st_mode&0o077 and 0<s.st_size<=65536,"Arquivo de recuperação deve ser privado, regular e não vazio")
            with path.open("rb") as f: run("gh","secret","set",name,"-R",repo,"--env",env,stdin=f)
            env_names={x["name"] for x in api(f"repos/{repo}/environments/{env}/secrets?per_page=100")["secrets"]}
            require(name in env_names,"Secret não confirmado no ambiente")
            if input("Confirma valor original correto e backup recuperável? Digite MOVER para remover apenas a cópia do repositório: ")=="MOVER":
                gh("--method","DELETE",f"repos/{repo}/actions/secrets/{name}")
                require(name not in {x["name"] for x in api(f"repos/{repo}/actions/secrets?per_page=100")["secrets"]},"Secret não migrado")
                print("Migrado: "+name)
            else: print("Cópias preservadas; workflow permanece bloqueado.")
def sign(work):
    key=pathlib.Path.home()/".avc-android-signing/avc-owner.p12"
    cert=key.with_name("owner-cert.der")
    require(key.is_file() and cert.is_file() and digest(cert)==FP,"Certificado permanente não confirmado")
    scripts=work/"scripts";out=work/"signed"
    env=dict(os.environ,AVC_BUILD_TOOLS="/usr/bin")
    env["AVC_STORE_PASSWORD"]=getpass.getpass("Senha da chave Android permanente (não será exibida): ")
    require(bool(env["AVC_STORE_PASSWORD"]),"Senha vazia")
    try:
        run("bash",scripts/"sign-candidate.sh",work/"android/ai-video-creator-unsigned.apk",key,out,env=env)
        run("python3",scripts/"make-update-manifest.py",out/"ai-video-creator.apk",key,out,"--channel","experimental","--changelog","APK 32 Kotlin: produção audiovisual no aparelho; homologação física controlada.",env=env)
    finally: env.pop("AVC_STORE_PASSWORD",None)
    require(payload(out/"manifest.json")["versionCode"]==32,"Versão incorreta")
    run("python3",scripts/"publish-release.py",out,"--certificate",cert)
    shutil.copyfile(cert,out/"owner-cert.der")
    print("APK32 assinado com certificado permanente. Ainda não publicado.",flush=True)
def caddy_config(text,static):
    require(re.search(r"(?m)^137-131-243-114\.sslip\.io\s*\{",text),"Site Caddy inesperado")
    require("/avc-render/" not in text,"Rota de renderização já existe; não sobrescrever")
    matches=list(re.finditer(r"(?m)^([ \t]+)handle\s*\{[ \t]*\n[ \t]+respond 404[ \t]*\n[ \t]+\}",text))
    require(len(matches)==1,"Fallback Caddy ambíguo")
    m=matches[0];ind=m[1]
    lines=[
      "handle_path /avc-render/* {",
      "    root * "+str(static),
      "    header {",
      '        Content-Security-Policy "default-src \'none\'; script-src \'self\' \'wasm-unsafe-eval\' blob:; style-src \'self\' \'unsafe-inline\'; connect-src \'self\' https://huggingface.co https://*.huggingface.co https://*.hf.co; worker-src \'self\' blob:; media-src blob:; img-src \'self\' data: blob:; base-uri \'none\'; object-src \'none\'; frame-ancestors \'none\'; form-action \'none\'"',
      '        Referrer-Policy "no-referrer"',
      '        X-Content-Type-Options "nosniff"',
      '        Cache-Control "no-store"',
      "    }","    file_server","}"]
    return text[:m.start()]+"\n".join(ind+x for x in lines)+"\n"+text[m.start():]
def atomic(path,data,mode):
    fd,name=tempfile.mkstemp(dir=path.parent,prefix=".avc-")
    try:
        with os.fdopen(fd,"wb") as f: f.write(data);f.flush();os.fsync(f.fileno())
        os.chmod(name,mode);os.replace(name,path)
        fd=os.open(path.parent,os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
    finally:
        if os.path.exists(name): os.unlink(name)
def psql(db,sql):
    return capture("runuser","-u","postgres","--","psql","-XAt","-v","ON_ERROR_STOP=1","-d",db,"-c",sql).decode().strip()
def active():
    return psql("ai_video","SELECT count(*) FROM video_jobs WHERE status IN ('queued','running','cancel_requested')")=="0"
def curl(path,*args):
    return capture("curl","-fsS","--max-time","20",*args,ORIGIN+path)
def ready():
    for _ in range(30):
        try:
            if json.loads(capture("curl","-fsS","--max-time","3","http://127.0.0.1:8091/ready"))=={"status":"ready","release":"cinema-production-v1"}: return
        except (subprocess.SubprocessError,ValueError): pass
        time.sleep(1)
    raise RuntimeError("API não ficou pronta")
def install(work):
    require(os.geteuid()==0,"A implantação exige sudo local")
    # Recheck approved ZIPs and source script hashes, independent of the user stage.
    for item,folder in zip(ARTIFACTS,("android","device","backend")):
        require(digest(work/(folder+".zip"))==item[-1],"ZIP alterado")
    for path,h in SCRIPTS.items(): require(blob((work/"scripts"/pathlib.Path(path).name).read_bytes())==h,"Script alterado")
    for folder,file in [("backend","backend-candidate.tar"),("device","device-render.tar.gz")]:
        with zipfile.ZipFile(work/(folder+".zip")) as z:
            with z.open(file) as a:
                h=hashlib.sha256()
                for block in iter(lambda:a.read(65536),b""):h.update(block)
            require(h.hexdigest()==digest(work/folder/file),"Conteúdo extraído alterado")
    base=pathlib.Path("/opt/ai-video-creator");current=base/"current"
    envfile=pathlib.Path("/etc/ai-video-creator.env");caddy=pathlib.Path("/etc/caddy/Caddyfile")
    docroot=pathlib.Path("/srv/avc-android-updates");manifest=docroot/"experimental/manifest.json"
    cert=work/"signed/owner-cert.der";signed=work/"signed"
    require(digest(cert)==FP,"Certificado incorreto")
    run("python3",work/"scripts/publish-release.py",signed,"--certificate",cert)
    require(payload(signed/"manifest.json")["versionCode"]==32,"Versão incorreta")
    apk=signed/"ai-video-creator.apk"
    signing=capture("apksigner","verify","--verbose","--print-certs",apk).decode()
    require("Signer #1 certificate SHA-256 digest: "+FP in signing,"Assinatura APK não confirmada")
    require("package: name='com.petherson.avc' versionCode='32'" in capture("aapt","dump","badging",apk).decode(),"Identidade APK incorreta")
    require(current.is_dir() and (current/"app.py").is_file() and manifest.is_file() and not manifest.is_symlink(),"Instalação anterior não encontrada")
    old=payload(manifest)
    require(old["versionCode"]==31 and old["packageName"]=="com.petherson.avc" and old["certificateSha256"]==FP and re.fullmatch(r"[a-f0-9]{64}",old["sha256"]),"Manifesto APK31 divergente")
    oldapk=docroot/"apk"/(old["sha256"]+".apk")
    require(digest(oldapk)==old["sha256"] and curl("/android-updates/experimental/manifest.json")==manifest.read_bytes(),"APK31/manifesto anterior não confirmado")
    require(capture("systemctl","show","ai-video-creator","-p","User","--value").strip()==b"ai-video" and capture("systemctl","show","ai-video-creator","-p","WorkingDirectory","--value").strip()==str(current).encode() and capture("systemctl","show","ai-video-creator","-p","MemoryMax","--value").strip()==b"268435456","Serviço difere da infraestrutura revisada")
    require(envfile.stat().st_uid==0 and not envfile.stat().st_mode&0o077,"Arquivo de ambiente inseguro")
    require(shutil.disk_usage(base).free>=2*1024**3 and int(psql("ai_video","SELECT pg_database_size(current_database())"))<=128*1024**2,"Recursos insuficientes para backup/restauração")
    lock=open("/run/lock/ai-video-ops.lock","a");fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    stamp=time.strftime("%Y%m%dT%H%M%SZ",time.gmtime())+"-"+str(os.getpid())
    stage=base/("candidate-"+BACKEND+"-"+stamp);previous=base/("previous-"+stamp)
    static=pathlib.Path("/srv/avc-device-render-"+stamp)
    backup=pathlib.Path("/var/backups/ai-video-creator")/("native32-"+stamp)
    scratch="avc_restore_"+str(os.getpid())
    oldenv=envfile.read_bytes();oldcaddy=caddy.read_bytes();oldmanifest=manifest.read_bytes()
    data=oldenv.decode()
    require(not re.search(r"(?m)^\s*AVC_RENDER_ROOT\s*=\s*\S+",data),"Render remoto configurado; abortando")
    key=re.findall(r"(?m)^BYOK_MASTER_KEY\s*=\s*(.*?)\s*$",data)
    require(len(key)==1 and len(base64.b64decode(key[0].strip("'\""),validate=True))==32,"Chave BYOK original inválida")
    pattern=r"(?m)^[ \t]*AVC_DEVICE_RENDER[ \t]*=.*$"
    require(len(re.findall(pattern,data))<=1,"Configuração duplicada")
    newenv=(re.sub(pattern,"AVC_DEVICE_RENDER=1",data) if re.search(pattern,data) else data.rstrip("\n")+"\nAVC_DEVICE_RENDER=1\n").encode()
    newcaddy=caddy_config(oldcaddy.decode(),static).encode()
    require(active(),"Fila ativa; feche o estúdio antes da janela")
    require(input("Digite ATIVAR-APK32 para autorizar backup, implantação e atualização EXCLUSIVAMENTE experimental: ")=="ATIVAR-APK32","Operação não autorizada")
    passphrase=getpass.getpass("Senha nova do backup criptografado (guarde fora da VM): ")
    require(len(passphrase)>=16 and passphrase==getpass.getpass("Repita a senha do backup: "),"Senha de backup inválida")
    backup.mkdir(mode=0o700,parents=True)
    stopped=switched=envchanged=caddychanged=published=restoring=success=False
    try:
        untar(work/"backend/backend-candidate.tar",stage,8*1024**2)
        untar(work/"device/device-render.tar.gz",static,160*1024**2)
        require((static/"atelier/device.html").is_file(),"Renderizador estático ausente")
        # Keep existing API running while preparing binary-only dependencies.
        run("chown","-R","ai-video:ai-video",stage)
        oldmask=os.umask(0o022)
        try:
            run("runuser","-u","ai-video","--","python3","-m","venv",stage/".venv",cwd=stage)
            run("runuser","-u","ai-video","--",stage/".venv/bin/python","-m","pip","install","--no-cache-dir","--only-binary=:all:","-r",stage/"requirements.txt",cwd=stage)
            run("runuser","-u","ai-video","--",stage/".venv/bin/python","-m","compileall","-q",stage,cwd=stage)
        finally:os.umask(oldmask)
        run("chown","-R","root:root",stage);stage.chmod(0o755)
        run("runuser","-u","ai-video","--",stage/".venv/bin/python","-c","import fastapi,psycopg,jwt,cryptography,argon2,device_render,render_api",cwd=stage)
        with tempfile.TemporaryDirectory(prefix="avc32-",dir="/var/tmp") as td:
            t=pathlib.Path(td);(t/"Caddyfile").write_bytes(newcaddy)
            run("caddy","validate","--config",t/"Caddyfile","--adapter","caddyfile")
            require(active(),"Uma tarefa começou; abortando")
            stopped=True;run("systemctl","stop","ai-video-creator")
            require(active(),"Fila não vazia após parada")
            dump=t/"database.dump"
            with dump.open("wb") as out: run("runuser","-u","postgres","--","pg_dump","-Fc","ai_video",stdout=out)
            for name,value in [("old.env",oldenv),("old.Caddyfile",oldcaddy),("manifest31.json",oldmanifest),("previous-path.txt",str(current.resolve()).encode())]: (t/name).write_bytes(value)
            names=["database.dump","old.env","old.Caddyfile","manifest31.json","previous-path.txt"]
            plaintext=t/"backup.tar"
            with tarfile.open(plaintext,"w") as a:
                for name in names:a.add(t/name,arcname=name,recursive=False)
            enc=backup/"backup.tar.gpg"
            gpg=["gpg","--batch","--yes","--pinentry-mode","loopback","--passphrase-fd","0"]
            secret=(passphrase+"\n").encode()
            run(*gpg,"--symmetric","--cipher-algo","AES256","-o",enc,plaintext,input=secret)
            dec=t/"verify.tar"
            run(*gpg,"--decrypt","-o",dec,enc,input=secret)
            require(digest(plaintext)==digest(dec),"Backup criptografado não confere")
            (backup/"SHA256SUMS").write_text(digest(enc)+"  backup.tar.gpg\n")
            passphrase="";secret=b""
            # Restore the dump verified byte-for-byte, in a scratch database.
            run("runuser","-u","postgres","--","createdb","-T","template0",scratch);restoring=True
            with dump.open("rb") as src: run("runuser","-u","postgres","--","pg_restore","--exit-on-error","--single-transaction","--dbname",scratch,stdin=src)
            count_sql="SELECT count(*) FROM accounts; SELECT count(*) FROM projects; SELECT count(*) FROM byok_provider_config; SELECT count(*) FROM video_jobs;"
            require(psql("ai_video",count_sql)==psql(scratch,count_sql),"Restauração não confere")
            run("runuser","-u","postgres","--","dropdb",scratch);restoring=False
            print("Backup criptografado e restauração conferidos: "+str(backup),flush=True)
            for sql in ["005_production.sql","006_google_oidc.sql","007_account_identity.sql","008_task_recovery.sql"]:
                with (stage/sql).open("rb") as f:run("runuser","-u","postgres","--","psql","-X","-v","ON_ERROR_STOP=1","-d","ai_video",stdin=f)
            psql("ai_video",'GRANT SELECT,INSERT,UPDATE,DELETE ON external_identities,oauth_transactions,oauth_enrollments,production_series,production_ideas TO "ai-video"; GRANT SELECT,INSERT ON job_events TO "ai-video"; GRANT USAGE,SELECT ON SEQUENCE job_events_id_seq TO "ai-video";')
            require(psql("ai_video","SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('projects','video_jobs','byok_provider_config','byok_calls','byok_cache','byok_ratings','production_series','production_ideas','job_events') AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)<>'ai-video'")=="9","RLS inválida")
            envchanged=True;atomic(envfile,newenv,0o600)
            os.rename(current,previous);switched=True;current.symlink_to(stage)
            caddychanged=True;atomic(caddy,newcaddy,0o644);run("systemctl","reload","caddy")
            run("systemctl","start","ai-video-creator");ready()
            require(json.loads(curl("/ready"))=={"status":"ready","release":"cinema-production-v1"},"HTTPS API incorreto")
            require(curl("/avc-render/atelier/device.html")== (static/"atelier/device.html").read_bytes(),"HTTPS renderizador incorreto")
            status=capture("curl","-sS","--max-time","10","-o","/dev/null","-w","%{http_code}","-X","POST","-H","Content-Type: application/json","-H","Origin: "+ORIGIN,"-d",'{"ticket":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',ORIGIN+"/api/device-render/redeem")
            require(status==b"401","Autorização temporária não validada")
            # APK31 remains immutable. Only experimental manifest changes.
            (backup/"manifest31.json").write_bytes(oldmanifest)
            published=True
            run("python3",work/"scripts/publish-release.py",signed,"--certificate",cert,"--publish")
            require(curl("/android-updates/experimental/manifest.json")== (signed/"manifest.json").read_bytes(),"Manifesto HTTPS incorreto")
            url=payload(signed/"manifest.json")["url"]
            require(url==ORIGIN+"/android-updates/apk/"+digest(apk)+".apk","URL APK incorreta")
            require(curl(url[len(ORIGIN):],"-H","Range: bytes=0-15")==apk.open("rb").read(16),"APK HTTPS incorreto")
            success=True
            print("APK32 EXPERIMENTAL PUBLICADO: "+url,flush=True)
    finally:
        if restoring: subprocess.run(["runuser","-u","postgres","--","dropdb","--if-exists",scratch])
        if not success:
            print("Falha: restaurando estado anterior; migrações aditivas ficam preservadas.",flush=True)
            if published: atomic(manifest,oldmanifest,0o644)
            if stopped: subprocess.run(["systemctl","stop","ai-video-creator"])
            if switched or previous.exists() or previous.is_symlink():
                if current.is_symlink() and current.resolve()==stage:current.unlink()
                if not current.exists() and not current.is_symlink():os.rename(previous,current)
            if envchanged:atomic(envfile,oldenv,0o600)
            if caddychanged:atomic(caddy,oldcaddy,0o644);subprocess.run(["systemctl","reload","caddy"])
            if stopped:
                run("systemctl","start","ai-video-creator");ready()
                require(curl("/android-updates/experimental/manifest.json")==oldmanifest,"Rollback do manifesto não confirmado")
        else:
            print("Revisão anterior preservada: "+str(previous))
            print("Backup: "+str(backup))
            print("Canal estável e APK31 não alterados. Teste físico obrigatório.")
        lock.close()
def self_test():
    with tempfile.TemporaryDirectory() as td:
        d=pathlib.Path(td);z=d/"safe.zip"
        with zipfile.ZipFile(z,"w") as a:a.writestr("folder/test","OK")
        unzip(z,d/"out");require((d/"out/folder/test").read_text()=="OK","ZIP test")
        for name in ("../escape","/absolute","dir\\evil"):
            try:safe_path(name)
            except RuntimeError:pass
            else:raise AssertionError("path traversal")
        t=d/"safe.tar"
        with tarfile.open(t,"w") as a:
            item=tarfile.TarInfo("folder/test");item.size=2;a.addfile(item,io.BytesIO(b"OK"))
        untar(t,d/"tarout",1024);require((d/"tarout/folder/test").read_text()=="OK" and stat.S_IMODE((d/"tarout").stat().st_mode)==0o755 and stat.S_IMODE((d/"tarout/folder").stat().st_mode)==0o755,"TAR permissions test")
        bad=d/"bad.tar"
        with tarfile.open(bad,"w") as a:
            item=tarfile.TarInfo("bad");item.type=tarfile.SYMTYPE;item.linkname="/etc/passwd";a.addfile(item)
        try:untar(bad,d/"badout",1024)
        except RuntimeError:pass
        else:raise AssertionError("symlink")
        original="137-131-243-114.sslip.io {\n    handle {\n        respond 404\n    }\n}\n"
        cfg=caddy_config(original,"/srv/test")
        require("handle_path /avc-render/*" in cfg and cfg.count("respond 404")==1,"Caddy test")
        try:caddy_config(cfg,"/srv/test")
        except RuntimeError:pass
        else:raise AssertionError("duplicate route")
        atomic(d/"atomic",b"one",0o600);atomic(d/"atomic",b"two",0o644)
        require((d/"atomic").read_bytes()==b"two" and stat.S_IMODE((d/"atomic").stat().st_mode)==0o644,"Atomic file")
    print("PASS: safe archives, traversal/symlink rejection, Caddy insertion, atomic replacement")
def main():
    os.umask(0o077)
    signal.signal(signal.SIGTERM,lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    if sys.argv[1:]==["--self-test"]:self_test();return
    if len(sys.argv)==3 and sys.argv[1]=="--apply":
        install(pathlib.Path(sys.argv[2]).resolve());return
    require(os.geteuid()!=0 and sys.stdin.isatty(),"Execute como ubuntu pelo Termius, em terminal interativo")
    for cmd in ("gh","sudo","python3","java","keytool","apksigner","aapt","zipalign","gpg","curl"):
        require(shutil.which(cmd), "Ferramenta ausente: "+cmd)
    os.environ["GH_PAGER"]="cat"
    self_test();verify_runs()
    root=pathlib.Path.home()/".avc-candidates";root.mkdir(mode=0o700,exist_ok=True)
    work=pathlib.Path(tempfile.mkdtemp(prefix="native32-",dir=root))
    print("Diretório privado: "+str(work),flush=True)
    download(work);admin(work);sign(work)
    run("sudo","python3",pathlib.Path(__file__).resolve(),"--apply",work)
if __name__=="__main__":
    try:main()
    except (Exception,KeyboardInterrupt) as e:
        print("ABORTADO: "+str(e),file=sys.stderr);sys.exit(1)
