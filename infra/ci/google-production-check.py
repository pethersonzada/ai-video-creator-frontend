"""Read-only public production checks, plus one ephemeral OAuth transaction.
No credentials, tokens, authorization URLs, or user identities appear in evidence.
"""
import base64,hashlib,json,pathlib,re,secrets,subprocess,sys,urllib.request,urllib.error,urllib.parse
ROOT=pathlib.Path("google-production-evidence");ROOT.mkdir(exist_ok=True)
HOST="ai-video-creator-pearl.vercel.app"
ORIGIN="https://137-131-243-114.sslip.io"
FP="4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2"
evidence={}
def fetch(url,body=None,limit=200000):
    request=urllib.request.Request(url,data=json.dumps(body).encode() if body is not None else None,
      headers={"Accept":"application/json, text/html, */*","Content-Type":"application/json","User-Agent":"AVC-production-check/1"})
    try:
        with urllib.request.urlopen(request,timeout=20) as r:
            data=r.read(limit+1)
            if len(data)>limit:raise ValueError("Response too large")
            return r.status,r.geturl(),r.headers.get("Content-Type",""),data
    except urllib.error.HTTPError as e:return e.code,url,e.headers.get("Content-Type",""),b""
def check(name,fn):
    try:evidence[name]=fn()
    except Exception as e:evidence[name]={"ok":False,"error_type":type(e).__name__}
def assetlinks():
    url="https://"+HOST+"/.well-known/assetlinks.json"
    status,actual,content,body=fetch(url)
    matched=False
    if status==200:
        for x in json.loads(body):
            t=x.get("target",{})
            if t.get("package_name")=="com.petherson.avc" and t.get("namespace")=="android_app":
                matched="delegate_permission/common.handle_all_urls" in x.get("relation",[]) and FP in [v.replace(":","").lower() for v in t.get("sha256_cert_fingerprints",[])]
                if matched:break
    return {"ok":status==200 and actual==url and matched and "application/json" in content,"http":status,"direct":actual==url,"certificate_match":matched,"content_type":content.split(";")[0]}
def page(name):
    url="https://"+HOST+"/"+name
    status,actual,content,body=fetch(url)
    return {"ok":status==200 and actual==url and "text/html" in content,"http":status,"direct":actual==url,"script_present":b"<script" in body}
def google_status():
    status,_,_,body=fetch(ORIGIN+"/api/auth/google/status")
    enabled=status==200 and json.loads(body).get("enabled") is True
    return {"ok":enabled,"http":status,"enabled":enabled}
def google_start():
    if not evidence.get("google_status",{}).get("ok"):return {"ok":False,"skipped":"Google not enabled"}
    status,_,_,body=fetch(ORIGIN+"/api/auth/google/start",{"browser":secrets.token_hex(32)})
    if status!=200:return {"ok":False,"http":status}
    value=json.loads(body);u=urllib.parse.urlsplit(value["url"]);q=urllib.parse.parse_qs(u.query)
    checks={"https_google":u.scheme=="https" and u.netloc=="accounts.google.com" and u.path=="/o/oauth2/v2/auth",
       "redirect":q.get("redirect_uri")==["https://"+HOST+"/oauth-google.html"],
       "pkce":q.get("code_challenge_method")==["S256"] and len(q.get("code_challenge",[""])[0])==43,
       "state":q.get("state")==[value["state"]] and len(value["state"])>=43,
       "nonce":len(q.get("nonce",[""])[0])>=43,
       "response_type":q.get("response_type")==["code"]}
    return {"ok":all(checks.values()),"http":status,**checks}
def apk():
    status,_,_,body=fetch(ORIGIN+"/android-updates/experimental/manifest.json")
    if status!=200:return {"ok":False,"http":status}
    envelope=json.loads(body);m=json.loads(base64.b64decode(envelope["payload"],validate=True))
    if m.get("versionCode")!=32:return {"ok":False,"version":m.get("versionCode"),"reason":"expected production APK32"}
    digest=m["sha256"]
    if not re.fullmatch(r"[a-f0-9]{64}",digest) or m["url"]!=ORIGIN+"/android-updates/apk/"+digest+".apk":raise ValueError()
    status,_,_,data=fetch(m["url"],limit=128*1024*1024)
    if status!=200 or len(data)!=m["size"] or hashlib.sha256(data).hexdigest()!=digest:raise ValueError("APK hash")
    path=ROOT/"apk32.apk";path.write_bytes(data)
    tools=pathlib.Path(sys.argv[1]);sign=subprocess.check_output([str(tools/"apksigner"),"verify","--print-certs",str(path)],text=True)
    info=subprocess.check_output([str(tools/"aapt"),"dump","badging",str(path)],text=True)
    xml=subprocess.check_output([str(tools/"aapt"),"dump","xmltree",str(path),"AndroidManifest.xml"],text=True)
    cert=("Signer #1 certificate SHA-256 digest: "+FP) in sign and m.get("certificateSha256")==FP
    pkg="package: name='com.petherson.avc' versionCode='32'" in info
    links=HOST in xml and "/android-oauth-return.html" in xml and "autoVerify" in xml
    return {"ok":cert and pkg and links,"version":32,"certificate_match":cert,"application_id_match":pkg,"manifest_app_link":links,"apk_sha256":digest}
check("assetlinks",assetlinks)
check("oauth_redirect",lambda:page("oauth-google.html"))
check("android_return",lambda:page("android-oauth-return.html"))
check("google_status",google_status)
check("google_start",google_start)
check("signed_apk32",apk)
(ROOT/"diagnostic.json").write_text(json.dumps(evidence,indent=2))
print(json.dumps(evidence,indent=2))
# Install and check the signed production APK in an emulator in a separate step.
