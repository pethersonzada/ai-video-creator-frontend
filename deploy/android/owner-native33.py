#!/usr/bin/env python3
"""Owner-only APK33/backend update. Default is read-only provenance check.
No Vercel, Caddy, schema, secrets, or render asset changes. No password prompts.
"""
import base64, fcntl, hashlib, io, json, os, pathlib, pwd, re, shutil, signal, stat, subprocess, sys, tarfile, tempfile, time, zipfile
F="pethersonzada/ai-video-creator-frontend"
B="pethersonzada/ai-video-creator-backend"
HOST="137-131-243-114.sslip.io"
ORIGIN="https://"+HOST
FP="4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
NATIVE="52dbbb396623043cd83e44aa02ea78dfb4f1a57b"
# The consolidated candidate is not yet homologated. Refuse activation of the superseded APK33.
CONSOLIDATION_HOLD=True
BACKEND="20e5d9c1969bca3dc364d7f52b236c9af1194624"
RUNS=[
    (F,49329430251,NATIVE,"feat/android-native-ui","native-android-ui.yml",{"compile","emulator"},"native-apk33-unsigned","android","ai-video-creator-unsigned.apk"),
    (B,49329020947,BACKEND,"fix/persistent-job-recovery","backend-architecture-check.yml",{"candidate"},"persistent-job-recovery-evidence","backend","backend-candidate.tar")
]
PINNED_ARTIFACTS={
    "android":(16776772624,"1ac80e6b1127f316394eed7b353ab687575409db46789fb8a6588031a922827f"),
    "backend":(16775088475,"17dc0c0fee75b28b2bd195a9d6f4555f3532ac370000326ceaae46fe510c7ff1")
}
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

def approved_artifacts():
    found=[]
    for repo,rid,sha,branch,workflow,jobs,name,folder,filename in RUNS:
        r=api(f"repos/{repo}/actions/runs/{rid}")
        require(r["head_sha"]==sha and r["head_branch"]==branch and r["conclusion"]=="success" and r["status"]=="completed" and r["head_repository"]["full_name"]==repo and r["path"].split("@")[0]==".github/workflows/"+workflow,"CI não aprovado para "+folder)
        js=api(f"repos/{repo}/actions/runs/{rid}/jobs?per_page=100")["jobs"]
        require({j["name"] for j in js}==jobs and all(j["conclusion"]=="success" for j in js),"Jobs não aprovados")
        artifacts=api(f"repos/{repo}/actions/runs/{rid}/artifacts?per_page=100")["artifacts"]
        candidates=[a for a in artifacts if a["name"]==name and not a["expired"]]
        require(len(candidates)==1,"Artefato único não encontrado: "+name)
        a=candidates[0]
        require(re.fullmatch(r"sha256:[a-f0-9]{64}",a.get("digest","")) and 0<a["size_in_bytes"]<=128*1024*1024,"Digest/size inválido")
        require(PINNED_ARTIFACTS.get(folder)==(a["id"],a["digest"][7:]),"Artefato ainda não fixado ou divergente: "+folder)
        found.append((repo,a["id"],a["digest"][7:],sha,folder,filename))
        print("CI e artefato confirmados:",rid,a["id"],flush=True)
    return found

def download(work,artifacts):
    for repo,aid,expected,sha,folder,filename in artifacts:
        z=work/(folder+".zip")
        with z.open("xb") as out:run("gh","api",f"repos/{repo}/actions/artifacts/{aid}/zip",stdout=out)
        require(digest(z)==expected,"ZIP inválido")
        dest=work/folder;unzip(z,dest)
        require((dest/"revision.txt").read_text().strip()==sha,"Revisão interna inválida")
        entries=[l.split() for l in (dest/"SHA256SUMS").read_text().splitlines() if l.strip()]
        require(len(entries)==1 and len(entries[0])==2 and entries[0][1].lstrip("*")==filename and digest(dest/filename)==entries[0][0],"Digest interno inválido")
    scripts=work/"scripts";scripts.mkdir(mode=0o700)
    for path,expected in SCRIPTS.items():
        data=gh("-H","Accept: application/vnd.github.raw+json",f"repos/{F}/contents/{path}?ref={NATIVE}")
        require(blob(data)==expected,"Script divergente: "+path)
        (scripts/pathlib.Path(path).name).write_bytes(data)
    write_json(work/"artifacts.json",artifacts)

def private_password(path,uid):
    owners={0,uid}
    if path==pathlib.Path("/var/lib/avc-android-release/passphrase"):
        try:owners.add(pwd.getpwnam("avc-android-publish").pw_uid)
        except KeyError:pass
    try:fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC|os.O_NONBLOCK)
    except OSError:raise RuntimeError("Arquivo privado de senha ausente ou inválido") from None
    with os.fdopen(fd,"rb") as secret:
        st=os.fstat(secret.fileno())
        require(stat.S_ISREG(st.st_mode) and st.st_uid in owners and not st.st_mode&0o077 and 0<st.st_size<=4096,"Arquivo privado de senha inválido")
        value=secret.read(4097).rstrip(b"\r\n")
    require(len(value)<=4096,"Arquivo privado excede limite")
    require(value and b"\0" not in value and b"\n" not in value and b"\r" not in value,"Formato inválido de senha")
    return value

def backup_key(password,salt):
    return hashlib.scrypt(password,salt=b"AVC-APK33-BACKUP-v1\0"+salt,n=32768,r=8,p=1,maxmem=64*1024*1024,dklen=32).hex().encode()+b"\n"

def sign(work,home,password):
    key=home/".avc-android-signing/avc-owner.p12";cert=key.with_name("owner-cert.der")
    require(key.is_file() and not key.is_symlink() and cert.is_file() and digest(cert)==FP,"Chave/certificado permanente não confirmado")
    require(not key.stat().st_mode&0o077,"Keystore não é privado")
    scripts=work/"scripts";out=work/"signed"
    env=dict(os.environ,AVC_BUILD_TOOLS="/usr/bin",AVC_STORE_PASSWORD=password.decode("utf-8"))
    try:
        run("bash",scripts/"sign-candidate.sh",work/"android/ai-video-creator-unsigned.apk",key,out,env=env)
        run("python3",scripts/"make-update-manifest.py",out/"ai-video-creator.apk",key,out,"--channel","experimental","--changelog","APK 33 Mesa de Montagem: autenticação, criação e produção audiovisual.",env=env)
    finally:env.pop("AVC_STORE_PASSWORD",None)
    require(payload(out/"manifest.json")["versionCode"]==33,"Versão inválida")
    run("python3",scripts/"publish-release.py",out,"--certificate",cert)
    apk=out/"ai-video-creator.apk"
    require("Signer #1 certificate SHA-256 digest: "+FP in capture("apksigner","verify","--verbose","--print-certs",apk).decode(),"Certificado APK inválido")
    require("package: name='com.petherson.avc' versionCode='33'" in capture("aapt","dump","badging",apk).decode(),"Identidade APK inválida")
    shutil.copyfile(cert,out/"owner-cert.der")

def validate_records(records):
    expected=[(r[0],*PINNED_ARTIFACTS[r[7]],r[2],r[7],r[8]) for r in RUNS if PINNED_ARTIFACTS.get(r[7]) is not None]
    require(len(expected)==len(RUNS) and records==[list(r) for r in expected],"Artefatos não correspondem aos pins revisados")

def restore_manifest(path,old,new):
    current=path.read_bytes()
    if current==old:return
    require(current==new,"Manifesto foi alterado por outra operação; não sobrescrever")
    atomic(path,old,0o644)

def durable_link(path,target):
    require(not path.exists() or path.is_symlink(),"Caminho de serviço inesperado")
    temp=path.with_name("."+path.name+"-"+os.urandom(8).hex())
    try:
        temp.symlink_to(target)
        os.replace(temp,path)
        fd=os.open(path.parent,os.O_DIRECTORY)
        try:os.fsync(fd)
        finally:os.close(fd)
    finally:
        if temp.is_symlink():temp.unlink()

def installed_matches(current,old,manifest,backend_archive):
    marker=current/".avc-owner-release.json"
    if not marker.is_file() or marker.is_symlink():return False
    meta=json.loads(marker.read_bytes())
    if (meta.get("native"),meta.get("backend"),meta.get("apk_sha"),meta.get("manifest_sha"))!=(NATIVE,BACKEND,old["sha256"],digest(manifest)):return False
    if meta.get("artifacts")!=json.loads(json.dumps(PINNED_ARTIFACTS)):return False
    with tarfile.open(backend_archive,"r:*") as archive:
        for member in archive:
            if not member.isfile():continue
            path=current.joinpath(*safe_path(member.name).parts)
            if not path.is_file() or path.is_symlink():return False
            with archive.extractfile(member) as f:
                if hashlib.sha256(f.read()).hexdigest()!=digest(path):return False
    return True

def root_stage(source,home,password_path,uid):
    require(os.geteuid()==0,"Etapa local requer sudo")
    with tempfile.TemporaryDirectory(prefix="avc33-private-",dir="/var/tmp") as directory:
        work=pathlib.Path(directory)
        records=json.loads((source/"artifacts.json").read_text())
        validate_records(records)
        for rec,expected in zip(records,RUNS):
            repo,aid,sha256,sha,folder,filename=rec
            require((repo,sha,folder,filename)==(expected[0],expected[2],expected[7],expected[8]) and type(aid)is int and re.fullmatch(r"[a-f0-9]{64}",sha256),"Proveniência inválida")
            z=work/(folder+".zip");shutil.copyfile(source/(folder+".zip"),z)
            require(digest(z)==sha256,"ZIP alterado")
            dest=work/folder;unzip(z,dest)
            require((dest/"revision.txt").read_text().strip()==sha,"Revisão interna inválida")
            sums=(dest/"SHA256SUMS").read_text().split()
            require(len(sums)==2 and sums[1].lstrip("*")==filename and sums[0]==digest(dest/filename),"Digest interno inválido")
        scripts=work/"scripts";scripts.mkdir(mode=0o700)
        for path,expected in SCRIPTS.items():
            name=pathlib.Path(path).name
            data=(source/"scripts"/name).read_bytes();require(blob(data)==expected,"Script alterado")
            (scripts/name).write_bytes(data)
        if password_path==pathlib.Path("/var/lib/avc-android-release/passphrase"):
            require(password_path.is_file(),"Credencial dedicada ausente; use o caminho existente do arquivo privado, nunca o valor da senha")
        password=private_password(password_path,uid)
        sign(work,home,password)
        deploy(work,password)

def deploy(work,password):
    base=pathlib.Path("/opt/ai-video-creator");current=base/"current"
    envfile=pathlib.Path("/etc/ai-video-creator.env");caddy=pathlib.Path("/etc/caddy/Caddyfile")
    docroot=pathlib.Path("/srv/avc-android-updates");manifest=docroot/"experimental/manifest.json"
    signed=work/"signed";cert=signed/"owner-cert.der";apk=signed/"ai-video-creator.apk"
    require(current.is_dir() and (current/"app.py").is_file() and manifest.is_file() and not manifest.is_symlink(),"Instalação anterior ausente")
    require(envfile.stat().st_uid==0 and not envfile.stat().st_mode&0o077,"Ambiente inseguro")
    require(capture("systemctl","show","ai-video-creator","-p","User","--value").strip()==b"ai-video" and capture("systemctl","show","ai-video-creator","-p","WorkingDirectory","--value").strip()==str(current).encode() and capture("systemctl","show","ai-video-creator","-p","MemoryMax","--value").strip()==b"268435456","Serviço divergente")
    require(shutil.disk_usage(base).free>=2*1024**3 and int(psql("ai_video","SELECT pg_database_size(current_database())"))<=128*1024**2,"Recursos insuficientes")
    require(current.is_symlink(),"Esperado current simbólico da implantação APK32")
    lock=open("/run/lock/ai-video-ops.lock","a");fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    ready()
    oldmanifest=manifest.read_bytes();old=payload(manifest)
    require(old["versionCode"] in (32,33) and old["certificateSha256"]==FP and old["packageName"]=="com.petherson.avc" and old["channel"]=="experimental" and re.fullmatch(r"[a-f0-9]{64}",old["sha256"]),"Manifesto anterior não confirmado")
    oldapk=docroot/"apk"/(old["sha256"]+".apk")
    require(digest(oldapk)==old["sha256"] and curl("/android-updates/experimental/manifest.json")==oldmanifest,"APK anterior divergente")
    previous_release=work/"old";previous_release.mkdir()
    (previous_release/"manifest.json").write_bytes(oldmanifest)
    shutil.copyfile(oldapk,previous_release/"ai-video-creator.apk")
    run("python3",work/"scripts/publish-release.py",previous_release,"--certificate",cert)
    if old["versionCode"]==33:
        require(installed_matches(current,old,manifest,work/"backend/backend-candidate.tar"),"APK33 já publicado com outro conteúdo; não sobrescrever")
        require(json.loads(curl("/ready"))=={"status":"ready","release":"cinema-production-v1"},"HTTPS API não pronta")
        print("Candidato exato já ativo; nenhuma mudança.",flush=True);lock.close();return
    require(not (current/".avc-owner-release.json").exists(),"Janela APK33 interrompida; use a recuperação registrada antes de repetir")
    require(active(),"Fila ativa")
    stable=docroot/"stable/manifest.json"
    stable_hash=digest(stable) if stable.is_file() else None
    old_target=current.resolve()
    require(old_target.parent==base and old_target.is_dir() and not old_target.stat().st_mode&0o022 and old_target.stat().st_uid==0,"Diretório anterior fora do plano de controle revisado")
    oldenv=envfile.read_bytes();oldcaddy=caddy.read_bytes()
    require(re.search(rb"(?m)^AVC_DEVICE_RENDER\s*=\s*1\s*$",oldenv) is not None,"Renderizador atual não confirmado")
    key=re.findall(rb"(?m)^BYOK_MASTER_KEY\s*=\s*(.*?)\s*$",oldenv)
    require(len(key)==1 and len(base64.b64decode(key[0].strip(b"'\""),validate=True))==32,"Chave BYOK inválida")
    require(curl("/avc-render/atelier/device.html"),"Renderizador estático não disponível")
    stamp=time.strftime("%Y%m%dT%H%M%SZ",time.gmtime())+"-"+str(os.getpid())
    stage=base/("candidate-"+BACKEND+"-"+stamp);previous=base/("previous-"+stamp)
    backup=pathlib.Path("/var/backups/ai-video-creator")/("native33-"+stamp)
    scratch="avc_restore_"+str(os.getpid())
    stopped=switched=published=restoring=success=False
    try:
        untar(work/"backend/backend-candidate.tar",stage,8*1024**2)
        run("chown","-R","ai-video:ai-video",stage)
        mask=os.umask(0o022)
        try:
            run("runuser","-u","ai-video","--","python3","-m","venv",stage/".venv",cwd=stage)
            run("runuser","-u","ai-video","--",stage/".venv/bin/python","-m","pip","install","--no-cache-dir","--only-binary=:all:","-r",stage/"requirements.txt",cwd=stage)
            run("runuser","-u","ai-video","--",stage/".venv/bin/python","-m","compileall","-q",stage,cwd=stage)
        finally:os.umask(mask)
        run("chown","-R","root:root",stage);stage.chmod(0o755)
        run("runuser","-u","ai-video","--",stage/".venv/bin/python","-c","import fastapi,psycopg,jwt,cryptography,argon2,device_render,render_api",cwd=stage)
        require(active(),"Fila ativa antes da parada")
        backup.mkdir(mode=0o700,parents=True)
        # Recovery record is durable before changing the service link.
        atomic(backup/"manifest32.json",oldmanifest,0o600)
        journal={"native":NATIVE,"backend":BACKEND,"old_target":str(old_target),"new_target":str(stage),
                 "old_manifest_sha":digest(backup/"manifest32.json"),"stable_sha":stable_hash,
                 "new_manifest_sha":digest(signed/"manifest.json"),"apk_sha":digest(apk)}
        atomic(backup/"recovery.json",json.dumps(journal).encode(),0o600)
        stopped=True;run("systemctl","stop","ai-video-creator");require(active(),"Fila ativa após parada")
        dump=work/"database.dump"
        with dump.open("xb") as out:run("runuser","-u","postgres","--","pg_dump","-Fc","ai_video",stdout=out)
        for name,value in [("old.env",oldenv),("old.Caddyfile",oldcaddy),("manifest32.json",oldmanifest),("previous-path.txt",str(current.resolve()).encode())]:(work/name).write_bytes(value)
        plain=work/"backup.tar"
        with tarfile.open(plain,"w") as tar:
            for name in ("database.dump","old.env","old.Caddyfile","manifest32.json","previous-path.txt"):tar.add(work/name,arcname=name,recursive=False)
        salt=os.urandom(32);(backup/"scrypt-salt.hex").write_text(salt.hex()+"\n")
        secret=backup_key(password,salt)
        gpg=["gpg","--batch","--yes","--no-symkey-cache","--pinentry-mode","loopback","--passphrase-fd","0"]
        enc=backup/"backup.tar.gpg";dec=work/"verify.tar"
        run(*gpg,"--symmetric","--cipher-algo","AES256","-o",enc,plain,input=secret)
        run(*gpg,"--decrypt","-o",dec,enc,input=secret)
        require(digest(plain)==digest(dec),"Backup criptografado divergente")
        (backup/"SHA256SUMS").write_text(digest(enc)+"  backup.tar.gpg\n"+digest(backup/"scrypt-salt.hex")+"  scrypt-salt.hex\n")
        run("runuser","-u","postgres","--","createdb","-T","template0",scratch);restoring=True
        with tarfile.open(dec,"r:") as archive:
            restored=archive.extractfile("database.dump")
            with (work/"restored.dump").open("xb") as out:shutil.copyfileobj(restored,out)
        require(digest(work/"restored.dump")==digest(dump),"Dump recuperado divergente")
        with (work/"restored.dump").open("rb") as inp:run("runuser","-u","postgres","--","pg_restore","--exit-on-error","--single-transaction","--dbname",scratch,stdin=inp)
        counts="SELECT count(*) FROM accounts; SELECT count(*) FROM projects; SELECT count(*) FROM byok_provider_config; SELECT count(*) FROM video_jobs; SELECT count(*) FROM production_series; SELECT count(*) FROM job_events;"
        require(psql("ai_video",counts)==psql(scratch,counts),"Restauração divergente")
        run("runuser","-u","postgres","--","dropdb",scratch);restoring=False
        atomic(backup/"backup-verified",b"OK\n",0o600)
        require(psql("ai_video","SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('projects','video_jobs','byok_provider_config','byok_calls','byok_cache','byok_ratings','production_series','production_ideas','job_events') AND relrowsecurity AND relforcerowsecurity AND pg_get_userbyid(relowner)<>'ai-video'")=="9","RLS inválida")
        require(envfile.read_bytes()==oldenv and caddy.read_bytes()==oldcaddy,"Configuração mudou durante a janela")
        # Backend diff contains no migrations. Keep schema and device renderer intact.
        require(manifest.read_bytes()==oldmanifest,"Manifesto experimental mudou durante a janela")
        require((digest(stable) if stable.is_file() else None)==stable_hash,"Manifesto estável mudou durante a janela")
        marker={"native":NATIVE,"backend":BACKEND,"artifacts":PINNED_ARTIFACTS,
                "apk_sha":digest(apk),"manifest_sha":digest(signed/"manifest.json"),"backup":str(backup)}
        atomic(stage/".avc-owner-release.json",json.dumps(marker).encode(),0o600)
        durable_link(previous,old_target)
        switched=True;durable_link(current,stage)
        run("systemctl","start","ai-video-creator");ready()
        require(json.loads(curl("/ready"))=={"status":"ready","release":"cinema-production-v1"},"HTTPS API não pronta")
        require(curl("/avc-render/atelier/device.html"),"Renderizador indisponível")
        require(json.loads(curl("/api/auth/google/status")).get("enabled") is True,"Google OAuth indisponível")
        auth_status=capture("curl","-sS","--max-time","10","-o","/dev/null","-w","%{http_code}",ORIGIN+"/api/auth/status")
        require(auth_status==b"401","Autorização da API não confirmada")
        status=capture("curl","-sS","--max-time","10","-o","/dev/null","-w","%{http_code}","-X","POST","-H","Content-Type: application/json","-H","Origin: "+ORIGIN,"-d",'{"ticket":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}',ORIGIN+"/api/device-render/redeem")
        require(status==b"401","Autorização temporária não validada")
        # Only after backend readiness. Experimental manifest last; stable unchanged.
        require(manifest.read_bytes()==oldmanifest,"Manifesto experimental mudou antes da publicação")
        published=True;run("python3",work/"scripts/publish-release.py",signed,"--certificate",cert,"--publish")
        require(curl("/android-updates/experimental/manifest.json")== (signed/"manifest.json").read_bytes(),"Manifesto HTTPS divergente")
        url=payload(signed/"manifest.json")["url"]
        require(url==ORIGIN+"/android-updates/apk/"+digest(apk)+".apk","URL inválida")
        require(curl(url[len(ORIGIN):],"-H","Range: bytes=0-15")==apk.open("rb").read(16),"APK HTTPS inválido")
        require((digest(stable) if stable.is_file() else None)==stable_hash,"Manifesto estável mudou")
        atomic(backup/"completed",b"OK\n",0o600)
        success=True;print("APK33 experimental publicado:",url,flush=True)
    finally:
        if restoring:subprocess.run(["runuser","-u","postgres","--","dropdb","--if-exists",scratch])
        if not success:
            rollback_conflict=False
            if published:
                try:restore_manifest(manifest,oldmanifest,(signed/"manifest.json").read_bytes())
                except RuntimeError:rollback_conflict=True
            if stopped:subprocess.run(["systemctl","stop","ai-video-creator"])
            if switched or (current.is_symlink() and current.resolve()==stage):durable_link(current,old_target)
            if stopped:run("systemctl","start","ai-video-creator");ready()
            require(not rollback_conflict and curl("/android-updates/experimental/manifest.json")==oldmanifest,"Rollback do manifesto não confirmado; verificar conflito externo")
        else:print("Backup verificado:",backup,"; código anterior:",previous,flush=True)
        lock.close()

def signed_manifest(raw,certificate,expected_fingerprint):
    require(len(raw)<=50000 and digest(certificate)==expected_fingerprint,"Certificado/manifesto de recuperação inválido")
    envelope=json.loads(raw)
    message=base64.b64decode(envelope["payload"],validate=True)
    signature=base64.b64decode(envelope["signature"],validate=True)
    require(len(message)<=24000 and len(signature)<=1024,"Manifesto excede limite")
    with tempfile.TemporaryDirectory(prefix="avc-verify-") as td:
        t=pathlib.Path(td)
        (t/"payload").write_bytes(message);(t/"signature").write_bytes(signature)
        with (t/"public.pem").open("wb") as out:run("openssl","x509","-inform","DER","-in",certificate,"-pubkey","-noout",stdout=out)
        run("openssl","dgst","-sha256","-verify",t/"public.pem","-signature",t/"signature",t/"payload",stdout=subprocess.DEVNULL)
    meta=json.loads(message)
    require(meta["certificateSha256"]==expected_fingerprint and meta["packageName"]=="com.petherson.avc" and meta["channel"]=="experimental" and re.fullmatch(r"[a-f0-9]{64}",meta["sha256"]),"Identidade do manifesto inválida")
    return meta

def recover(backup,certificate):
    require(os.geteuid()==0 and sys.stdin.isatty(),"Recuperação exige autorização local em terminal")
    backups=pathlib.Path("/var/backups/ai-video-creator")
    backup=backup.absolute()
    require(backup.parent==backups and backup.name.startswith("native33-") and backup.is_dir() and not backup.is_symlink() and backup.stat().st_uid==0 and not backup.stat().st_mode&0o077,"Backup não pertence à janela revisada")
    journal=backup/"recovery.json";prior=backup/"manifest32.json"
    for path in (journal,prior):
        st=path.lstat()
        require(stat.S_ISREG(st.st_mode) and st.st_uid==0 and not st.st_mode&0o077,"Registro de recuperação inseguro")
    meta=json.loads(journal.read_bytes())
    require(meta["native"]==NATIVE and meta["backend"]==BACKEND and digest(prior)==meta["old_manifest_sha"],"Registro de recuperação divergente")
    base=pathlib.Path("/opt/ai-video-creator");current=base/"current"
    old_target=pathlib.Path(meta["old_target"]);new_target=pathlib.Path(meta["new_target"])
    for target in (old_target,new_target):
        require(target.parent==base and target.is_dir() and not target.is_symlink() and target.stat().st_uid==0 and not target.stat().st_mode&0o022,"Código anterior/candidato inválido")
    require(old_target!=new_target and current.is_symlink(),"Caminho do serviço inválido")
    docroot=pathlib.Path("/srv/avc-android-updates");manifest=docroot/"experimental/manifest.json";stable=docroot/"stable/manifest.json"
    oldbytes=prior.read_bytes();old=signed_manifest(oldbytes,certificate,FP)
    require(old["versionCode"]==32 and digest(docroot/"apk"/(old["sha256"]+".apk"))==old["sha256"],"APK32 imutável ausente")
    with open("/run/lock/ai-video-ops.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        initial=current.resolve();initial_manifest=manifest.read_bytes()
        require(initial in (old_target,new_target) and digest(manifest) in (meta["old_manifest_sha"],meta["new_manifest_sha"]),"Serviço/manifesto foram alterados depois; recuperação automática recusada")
        require((digest(stable) if stable.is_file() else None)==meta["stable_sha"],"Canal estável foi alterado; intervenção revisada necessária")
        require(input("Digite RECUPERAR-APK32 para restaurar somente código e manifesto, preservando banco e APKs: ")=="RECUPERAR-APK32","Recuperação não autorizada")
        if initial==old_target and initial_manifest==oldbytes:
            run("systemctl","start","ai-video-creator");ready()
            print("Código e manifesto anteriores já ativos; banco intacto.");return
        require(active(),"Fila ativa; não interromper tarefas")
        success=False
        try:
            run("systemctl","stop","ai-video-creator");require(active(),"Tarefa começou durante parada")
            durable_link(current,old_target);atomic(manifest,oldbytes,0o644)
            run("systemctl","start","ai-video-creator");ready()
            require(curl("/android-updates/experimental/manifest.json")==oldbytes,"Manifesto anterior não confirmado")
            atomic(backup/"recovered",b"OK\n",0o600);success=True
            print("Código e manifesto APK32 recuperados; banco preservado. APK33 instalado não sofre downgrade.")
        finally:
            if not success:
                subprocess.run(["systemctl","stop","ai-video-creator"])
                durable_link(current,initial);atomic(manifest,initial_manifest,0o644)
                run("systemctl","start","ai-video-creator");ready()

def self_test():
    with tempfile.TemporaryDirectory() as td:
        p=pathlib.Path(td)
        a=backup_key(b"fixture-pass",b"x"*32)
        require(a==backup_key(b"fixture-pass",b"x"*32) and a!=backup_key(b"fixture-pass",b"y"*32),"KDF")
        for n in ("../escape","/absolute","a\\b"):
            try:safe_path(n)
            except RuntimeError:pass
            else:raise AssertionError("unsafe path")
        atomic(p/"file",b"test",0o600)
        require((p/"file").read_bytes()==b"test","atomic")
        (p/"secret").write_bytes(b"fixture\n");(p/"secret").chmod(0o600)
        require(private_password(p/"secret",os.getuid())==b"fixture","Private password read")
        (p/"symlink").symlink_to(p/"secret")
        try:private_password(p/"symlink",os.getuid())
        except RuntimeError:pass
        else:raise AssertionError("symlink password")
        old=p/"old";old.mkdir();new=p/"new";new.mkdir();link=p/"current"
        durable_link(link,old);require(link.resolve()==old,"initial link")
        durable_link(link,new);require(link.resolve()==new,"atomic switch")
        durable_link(link,old);require(link.resolve()==old,"atomic rollback")
        gpg_home=p/"gpg";gpg_home.mkdir(mode=0o700)
        gpg=["gpg","--homedir",gpg_home,"--batch","--yes","--no-symkey-cache","--pinentry-mode","loopback","--passphrase-fd","0"]
        run(*gpg,"--symmetric","--cipher-algo","AES256","-o",p/"encrypted",p/"file",input=a,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        run(*gpg,"--decrypt","-o",p/"decrypted",p/"encrypted",input=a,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        require(digest(p/"file")==digest(p/"decrypted"),"Encrypted round trip")
        # Verify the rollback manifest parser with an ephemeral certificate, never the owner's key.
        run("openssl","req","-x509","-newkey","rsa:2048","-nodes","-subj","/CN=AVC fixture","-days","1","-keyout",p/"fixture.key","-out",p/"fixture.pem",stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        run("openssl","x509","-in",p/"fixture.pem","-outform","DER","-out",p/"fixture.der")
        fp=digest(p/"fixture.der")
        msg=json.dumps({"certificateSha256":fp,"packageName":"com.petherson.avc","channel":"experimental","sha256":"a"*64,"versionCode":32}).encode()
        (p/"payload").write_bytes(msg)
        run("openssl","dgst","-sha256","-sign",p/"fixture.key","-out",p/"signature",p/"payload")
        envelope=json.dumps({"payload":base64.b64encode(msg).decode(),"signature":base64.b64encode((p/"signature").read_bytes()).decode()}).encode()
        require(signed_manifest(envelope,p/"fixture.der",fp)["versionCode"]==32,"Recovery manifest signature")
        # Check rollback only replaces the manifest written by this transaction.
        atomic(p/"manifest",b"new",0o644);restore_manifest(p/"manifest",b"old",b"new")
        require((p/"manifest").read_bytes()==b"old","Manifest rollback")
        restore_manifest(p/"manifest",b"old",b"new")
        atomic(p/"manifest",b"external",0o644)
        try:restore_manifest(p/"manifest",b"old",b"new")
        except RuntimeError:pass
        else:raise AssertionError("Concurrent manifest overwrite")
        # Exact installed candidate identity (idempotence) and altered source rejection.
        fake=p/"tree";fake.mkdir();(fake/"app.py").write_text("fixture")
        tar=p/"backend.tar"
        with tarfile.open(tar,"w") as archive:archive.add(fake/"app.py",arcname="app.py")
        manifest=p/"manifest";marker={"native":NATIVE,"backend":BACKEND,"apk_sha":"a"*64,"manifest_sha":digest(manifest),"artifacts":PINNED_ARTIFACTS}
        (fake/".avc-owner-release.json").write_text(json.dumps(marker))
        require(installed_matches(fake,{"sha256":"a"*64},manifest,tar),"Repeat identity")
        (fake/"app.py").write_text("altered")
        require(not installed_matches(fake,{"sha256":"a"*64},manifest,tar),"Altered code accepted")
        try:validate_records([])
        except RuntimeError:pass
        else:raise AssertionError("Unpinned artifact accepted")
        (p/"secret").chmod(0o644)
        try:private_password(p/"secret",os.getuid())
        except RuntimeError:pass
        else:raise AssertionError("World-readable password accepted")
        z=p/"safe.zip"
        with zipfile.ZipFile(z,"w") as f:f.writestr("folder/test","OK")
        unzip(z,p/"out");require((p/"out/folder/test").read_text()=="OK","ZIP")
        print("PASS: KDF/GPG encrypted round trip, password permissions, safe path, atomic link switch/rollback, ZIP")

def main():
    os.umask(0o077)
    signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(KeyboardInterrupt()))
    if sys.argv[1:]==["--self-test"]:self_test();return
    if len(sys.argv)==3 and sys.argv[1]=="--recover":
        require(os.geteuid()==0 and os.environ.get("SUDO_USER"),"Recuperação exige sudo do proprietário")
        home=pathlib.Path(pwd.getpwnam(os.environ["SUDO_USER"]).pw_dir)
        recover(pathlib.Path(sys.argv[2]),home/".avc-android-signing/owner-cert.der");return
    if len(sys.argv)==5 and sys.argv[1]=="--root-apply":
        require(os.geteuid()==0 and os.environ.get("SUDO_USER"),"Exige sudo do proprietário")
        u=pwd.getpwnam(os.environ["SUDO_USER"])
        require(str(u.pw_uid)==sys.argv[4],"Identidade local inválida")
        root_stage(pathlib.Path(sys.argv[2]),pathlib.Path(u.pw_dir),pathlib.Path(sys.argv[3]),u.pw_uid);return
    require(os.geteuid()!=0,"Executar como proprietário não-root no Termius")
    os.environ["GH_PAGER"]="cat"
    self_test();artifacts=approved_artifacts()
    if sys.argv[1:]==["--check"] or not sys.argv[1:]:
        print("Somente verificação; nenhum serviço ou arquivo de produção alterado.");return
    require(not CONSOLIDATION_HOLD,"Nova revisão em homologação; publicação bloqueada")
    require(len(sys.argv) in (2,3) and sys.argv[1]=="--apply" and sys.stdin.isatty(),"Uso após aprovação: --apply [CAMINHO_ARQUIVO_PRIVADO_SENHA]")
    require(api("user")["login"]=="pethersonzada","Conta GitHub incorreta")
    path=pathlib.Path(sys.argv[2] if len(sys.argv)==3 else "/var/lib/avc-android-release/passphrase").expanduser().absolute()
    require(path.is_absolute(),"Caminho de senha inválido")
    require(input("Após aprovação visual explícita do candidato, digite PUBLICAR-APK33-EXPERIMENTAL: ")=="PUBLICAR-APK33-EXPERIMENTAL","Sem autorização")
    root=pathlib.Path.home()/".avc-candidates";root.mkdir(mode=0o700,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="native33-",dir=root) as temp:
        work=pathlib.Path(temp);download(work,artifacts)
        run("sudo","python3",pathlib.Path(__file__).resolve(),"--root-apply",work,path,os.getuid())

if __name__=="__main__":
    try:main()
    except (Exception,KeyboardInterrupt) as e:
        print("ABORTADO:",type(e).__name__,str(e) if isinstance(e,RuntimeError) else "consulte o erro local sem compartilhar credenciais",file=sys.stderr);sys.exit(1)
