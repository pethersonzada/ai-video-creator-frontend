#!/usr/bin/env python3
import argparse,datetime,hashlib,json,os,pathlib,re,subprocess,tempfile,base64,getpass
p=argparse.ArgumentParser()
p.add_argument("apk",type=pathlib.Path);p.add_argument("keystore",type=pathlib.Path);p.add_argument("out",type=pathlib.Path)
p.add_argument("--channel",choices=["experimental","stable"],default="experimental")
p.add_argument("--changelog",required=True);p.add_argument("--critical",action="store_true")
a=p.parse_args()
tools=pathlib.Path(os.environ.get("AVC_BUILD_TOOLS") or (pathlib.Path(os.environ["ANDROID_HOME"])/"build-tools/35.0.0"))
def run(*cmd):return subprocess.check_output(cmd,text=True)
info=re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",run(str(tools/"aapt"),"dump","badging",str(a.apk)))
minimum=re.search(r"sdkVersion:'(\d+)'",run(str(tools/"aapt"),"dump","badging",str(a.apk)))
fingerprint=re.search(r"Signer #1 certificate SHA-256 digest: ([a-fA-F0-9]{64})",run(str(tools/"apksigner"),"verify","--print-certs",str(a.apk)))
assert info and minimum and fingerprint and info[1]=="com.petherson.avc" and 1<=int(info[2])<2100000000
assert len(a.changelog)<=4000 and 0<a.apk.stat().st_size<=128*1024*1024
assert re.fullmatch(r"[A-Za-z0-9.\-]{1,64}",info[3])
digest=hashlib.sha256()
with a.apk.open("rb") as apk:
 for chunk in iter(lambda:apk.read(65536),b""):digest.update(chunk)
sha=digest.hexdigest()
meta=dict(versionName=info[3],versionCode=int(info[2]),packageName=info[1],url="https://137-131-243-114.sslip.io/android-updates/apk/"+sha+".apk",sha256=sha,certificateSha256=fingerprint[1].lower(),size=a.apk.stat().st_size,publishedAt=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),changelog=a.changelog,minBackend="cinema-production-v1",minAndroid=int(minimum[1]),critical=a.critical,channel=a.channel)
a.out.mkdir(parents=True,exist_ok=True)
payload=json.dumps(meta,ensure_ascii=False,separators=(",",":")).encode("utf-8")
with tempfile.TemporaryDirectory() as t:
 raw=pathlib.Path(t)/"payload";raw.write_bytes(payload)
 source=pathlib.Path(t)/"SignManifest.java";source.write_bytes(pathlib.Path(__file__).with_name("SignManifest.java.tool").read_bytes())
 env=dict(os.environ)
 if not env.get("AVC_STORE_PASSWORD"):env["AVC_STORE_PASSWORD"]=getpass.getpass("Senha da chave: ")
 signature=subprocess.check_output(["java",str(source),str(a.keystore),str(raw),meta["certificateSha256"]],text=True,env=env)
 del env["AVC_STORE_PASSWORD"]
envelope={"payload":base64.b64encode(payload).decode(),"signature":signature.strip()}
(a.out/"manifest.json").write_text(json.dumps(envelope,separators=(",",":"))+"\n")
(a.out/"manifest-readable.json").write_text(json.dumps(meta,ensure_ascii=False,indent=2)+"\n")
