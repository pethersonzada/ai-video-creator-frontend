import base64,hashlib,json,pathlib,subprocess,tempfile,unittest
from datetime import datetime,timezone
SCRIPT=pathlib.Path(__file__).with_name("publish-release.py")
def run(*args,**kwargs):return subprocess.run(args,check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,**kwargs)
def create_cert(root,name):
 key=root/(name+".pem");cert=root/(name+".der")
 run("openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=CI fixture only","-keyout",str(key),"-outform","DER","-out",str(cert))
 return key,cert
class Publication(unittest.TestCase):
 def test_verified_release_rejections_and_atomic_publication(self):
  with tempfile.TemporaryDirectory() as tmp:
   d=pathlib.Path(tmp);r=d/"release";r.mkdir();root=d/"distribution"
   key,cert=create_cert(d,"owner");_,wrong=create_cert(d,"wrong")
   apk=r/"ai-video-creator.apk";apk.write_bytes(b"SYNTHETIC TEST BYTES NOT AN APK")
   sha=hashlib.sha256(apk.read_bytes()).hexdigest()
   m=dict(versionName="0.1.0-test.100",versionCode=100,packageName="com.petherson.avc",url="https://137-131-243-114.sslip.io/android-updates/apk/"+sha+".apk",sha256=sha,certificateSha256=hashlib.sha256(cert.read_bytes()).hexdigest(),size=apk.stat().st_size,publishedAt=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),changelog="Fixture",minBackend="cinema-production-v1",minAndroid=23,critical=False,channel="experimental")
   manifest=r/"manifest.json"
   def sign(data):
    raw=json.dumps(data,separators=(",",":")).encode();(d/"raw").write_bytes(raw)
    sig=subprocess.check_output(["openssl","dgst","-sha256","-sign",str(key),str(d/"raw")])
    manifest.write_text(json.dumps(dict(payload=base64.b64encode(raw).decode(),signature=base64.b64encode(sig).decode())))
   def invoke(certificate=cert,publish=False):
    args=["python3",str(SCRIPT),str(r),"--root",str(root),"--certificate",str(certificate)]
    if publish:args.append("--publish")
    return subprocess.run(args,capture_output=True,text=True)
   sign(m);valid=manifest.read_bytes()
   self.assertEqual(invoke().returncode,0);self.assertFalse(root.exists())
   self.assertNotEqual(invoke(wrong).returncode,0)
   altered=json.loads(valid);altered["payload"]=base64.b64encode(b"{}").decode();manifest.write_text(json.dumps(altered));self.assertNotEqual(invoke().returncode,0)
   manifest.write_bytes(valid);original=apk.read_bytes();apk.write_bytes(original[:-1]+b"x");self.assertNotEqual(invoke().returncode,0);apk.write_bytes(original)
   sign(dict(m,url="https://evil.invalid/update.apk"));self.assertNotEqual(invoke().returncode,0)
   sign(m);self.assertEqual(invoke(publish=True).returncode,0)
   self.assertEqual((root/"apk"/(sha+".apk")).read_bytes(),original)
   self.assertEqual((root/"experimental/manifest.json").read_bytes(),manifest.read_bytes())
   self.assertEqual(invoke(publish=True).returncode,0) # idempotent retry of exact signed bytes
   sign(dict(m,changelog="Changed same version"));self.assertNotEqual(invoke(publish=True).returncode,0)
   sign(dict(m,versionCode=99));self.assertNotEqual(invoke(publish=True).returncode,0)
   sign(dict(m,versionCode=101,versionName="0.1.0-test.101"));self.assertEqual(invoke(publish=True).returncode,0)
   self.assertEqual(json.loads(base64.b64decode(json.loads((root/"experimental/manifest.json").read_bytes())["payload"]))["versionCode"],101)
   # Export only signed synthetic test metadata, never fixture private keys.
   evidence=pathlib.Path("android-distribution-evidence");evidence.mkdir(exist_ok=True)
   (evidence/"fixture-manifest.json").write_bytes(manifest.read_bytes())
   (evidence/"fixture-manifest-readable.json").write_text(json.dumps(dict(m,versionCode=101,versionName="0.1.0-test.101"),indent=2))
   (evidence/"fixture-cert.der").write_bytes(cert.read_bytes())
if __name__=="__main__":unittest.main()
