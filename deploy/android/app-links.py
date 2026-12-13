#!/usr/bin/env python3
"""Prepare or verify public Android association using the owner certificate only."""
import argparse,hashlib,json,pathlib,urllib.request
p=argparse.ArgumentParser()
p.add_argument("certificate",type=pathlib.Path)
p.add_argument("--prepare",action="store_true",help="write candidate file in web/public, never deploy")
p.add_argument("--verify",action="store_true",help="read-only check of live association and callback")
a=p.parse_args()
if not a.prepare and not a.verify:p.error("choose --prepare or --verify")
fingerprint=":".join(f"{b:02X}" for b in hashlib.sha256(a.certificate.read_bytes()).digest())
expected={"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.petherson.avc","sha256_cert_fingerprints":[fingerprint]}}
if a.prepare:
 root=pathlib.Path(__file__).resolve().parents[2]
 path=root/"web/public/.well-known/assetlinks.json"
 path.parent.mkdir(parents=True,exist_ok=True)
 path.write_text(json.dumps([expected],indent=2)+"\n")
 print("Prepared public association only:",path)
if a.verify:
 class NoRedirect(urllib.request.HTTPRedirectHandler):
  def redirect_request(self,*args,**kwargs):return None
 opener=urllib.request.build_opener(NoRedirect())
 origin="https://ai-video-creator-pearl.vercel.app"
 with opener.open(origin+"/.well-known/assetlinks.json",timeout=15) as r:
  assert r.status==200 and r.headers.get_content_type()=="application/json","Association must return direct JSON 200"
  body=r.read(65537);assert len(body)<=65536
  data=json.loads(body)
  assert any(x.get("target",{}).get("package_name")=="com.petherson.avc" and x["target"].get("namespace")=="android_app" and fingerprint in x["target"].get("sha256_cert_fingerprints",[]) and "delegate_permission/common.handle_all_urls" in x.get("relation",[]) for x in data),"Fingerprint missing"
 for path in ("/oauth-google.html","/android-oauth-return.html"):
  with opener.open(origin+path,timeout=15) as r:
   assert r.status==200 and r.headers.get_content_type()=="text/html","Callback must return direct HTML 200"
 print("PASS: public HTTPS association and callback endpoints. Physical Google login is still required.")
