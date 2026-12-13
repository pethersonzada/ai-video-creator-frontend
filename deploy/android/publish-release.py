#!/usr/bin/env python3
"""Publish only a verified owner-signed release to a local Caddy docroot.
Requires explicit invocation after approval. Does not alter Caddy/systemd/DB.
"""
import argparse,base64,hashlib,json,os,pathlib,re,shutil,subprocess,tempfile,fcntl
p=argparse.ArgumentParser()
p.add_argument("release",type=pathlib.Path)
p.add_argument("--certificate",type=pathlib.Path,required=True)
p.add_argument("--root",type=pathlib.Path,default=pathlib.Path("/srv/avc-android-updates"))
p.add_argument("--publish",action="store_true",help="omit for verification only")
a=p.parse_args()
def check(condition,message):
 if not condition:raise SystemExit(message)
def digest(path):
 h=hashlib.sha256()
 with path.open("rb") as f:
  for chunk in iter(lambda:f.read(65536),b""):h.update(chunk)
 return h.hexdigest()
manifest=a.release/"manifest.json";apk=a.release/"ai-video-creator.apk"
check(manifest.stat().st_size<=50000,"Manifest too large")
envelope=json.loads(manifest.read_bytes())
raw=base64.b64decode(envelope["payload"],validate=True);signature=base64.b64decode(envelope["signature"],validate=True)
check(len(raw)<=24000 and len(signature)<=1024,"Envelope size")
with tempfile.TemporaryDirectory() as d:
 t=pathlib.Path(d);(t/"payload").write_bytes(raw);(t/"signature").write_bytes(signature)
 with (t/"public.pem").open("wb") as out:subprocess.run(["openssl","x509","-inform","DER","-in",str(a.certificate),"-pubkey","-noout"],stdout=out,check=True)
 subprocess.run(["openssl","dgst","-sha256","-verify",str(t/"public.pem"),"-signature",str(t/"signature"),str(t/"payload")],check=True)
m=json.loads(raw)
check(m["certificateSha256"]==digest(a.certificate),"Wrong owner certificate")
check(m["packageName"]=="com.petherson.avc" and m["channel"] in ("stable","experimental"),"Wrong package/channel")
check(type(m["versionCode"]) is int and 0<m["versionCode"]<2100000000,"Invalid version")
check(type(m["size"]) is int and 0<m["size"]<=128*1024*1024 and apk.stat().st_size==m["size"],"Size mismatch")
check(re.fullmatch(r"[a-f0-9]{64}",m["sha256"]) and m["sha256"]==digest(apk),"APK SHA-256 mismatch")
check(m["url"]=="https://137-131-243-114.sslip.io/android-updates/apk/"+m["sha256"]+".apk","Unexpected URL")
check(m["minBackend"]=="cinema-production-v1" and type(m["minAndroid"]) is int and m["minAndroid"]>=23,"Unsupported contract")
print("Verified:",m["channel"],m["versionName"],m["versionCode"],m["sha256"])
if not a.publish:raise SystemExit(0)
root=a.root.resolve();root.mkdir(mode=0o755,parents=True,exist_ok=True)
# Root must be controlled by owner/admin, Caddy only reads.
with (root.parent/".avc-android-publish.lock").open("a") as lock:
 fcntl.flock(lock,fcntl.LOCK_EX)
 channel=root/m["channel"];channel.mkdir(mode=0o755,exist_ok=True)
 target=channel/"manifest.json"
 if target.exists():
  old=json.loads(base64.b64decode(json.loads(target.read_bytes())["payload"]))
  check(m["versionCode"]>old["versionCode"] or (m["versionCode"]==old["versionCode"] and target.read_bytes()==manifest.read_bytes()),"Non-monotonic publication")
 files=root/"apk";files.mkdir(mode=0o755,exist_ok=True)
 dest=files/(m["sha256"]+".apk")
 if not dest.exists():
  used=sum(f.stat().st_size for f in files.glob("*.apk"))
  check(used+m["size"]<=512*1024*1024,"512 MiB distribution cap; review old releases manually")
  check(shutil.disk_usage(root).free>m["size"]+128*1024*1024,"Insufficient free disk")
  fd,tmp=tempfile.mkstemp(prefix=".apk-",dir=files)
  try:
   with os.fdopen(fd,"wb") as out,apk.open("rb") as inp:shutil.copyfileobj(inp,out,65536);out.flush();os.fsync(out.fileno())
   check(digest(pathlib.Path(tmp))==m["sha256"],"Copy hash mismatch")
   os.chmod(tmp,0o644);os.replace(tmp,dest)
  finally:
   if os.path.exists(tmp):os.unlink(tmp)
 else:check(digest(dest)==m["sha256"],"Existing immutable APK corrupted")
 # APK first, manifest last. No broken reference on interrupted copy.
 fd,tmp=tempfile.mkstemp(prefix=".manifest-",dir=channel)
 try:
  with os.fdopen(fd,"wb") as out:out.write(manifest.read_bytes());out.flush();os.fsync(out.fileno())
  os.chmod(tmp,0o644);os.replace(tmp,target)
 finally:
  if os.path.exists(tmp):os.unlink(tmp)
 print("Published signed manifest and immutable APK; no service changes")
