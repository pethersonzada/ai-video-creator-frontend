import base64,hashlib,io,json,pathlib,tempfile,unittest,zipfile
from unittest.mock import patch
import publish as p

class GateTests(unittest.TestCase):
    def test_installation_token_formats(self):
        for token in ("ghs_"+"a"*36,"ghs_123456_eyJhbGciOiJSUzI1NiJ9."+"a-b_"*200+".sig"):
            self.assertTrue(p.valid_installation_token(token))
        for token in (None,"ghp_"+"a"*36,"ghs_short","ghs_"+"a"*4093,"ghs_"+"a"*36+"\r\nX-Header: bad","ghs_"+"a"*36+" "):
            self.assertFalse(p.valid_installation_token(token))

    def test_provenance(self):
        r={"head_sha":"a"*40,"head_branch":p.BRANCH,"path":".github/workflows/android-candidate.yml","head_repository":{"full_name":p.REPO}}
        p.provenance(r,"a"*40,".github/workflows/android-candidate.yml")
        for field,value in [("head_sha","b"*40),("head_branch","main"),("path","other.yml"),("head_repository",{"full_name":"other/repo"})]:
            with self.subTest(field=field),self.assertRaises(RuntimeError):
                p.provenance(dict(r,**{field:value}),"a"*40,".github/workflows/android-candidate.yml")
    def fixture(self,revision="a"*40,checksum=None):
        apk=b"test unsigned APK bytes"
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,"w") as z:
            z.writestr("revision.txt",revision+"\n")
            z.writestr("SHA256SUMS",(checksum or hashlib.sha256(apk).hexdigest())+"  ai-video-creator-unsigned.apk\n")
            z.writestr("ai-video-creator-unsigned.apk",apk)
        return buf.getvalue(),apk
    def test_artifact_integrity(self):
        data,apk=self.fixture()
        art={"id":123,"digest":"sha256:"+hashlib.sha256(data).hexdigest()}
        with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)):
            self.assertEqual(p.fetch_apk("fixture",{"commit":"a"*40},art,pathlib.Path(d)).read_bytes(),apk)
    def test_reject_tampered_checksum_and_revision(self):
        for revision,checksum in [("b"*40,None),("a"*40,"0"*64)]:
            data,_=self.fixture(revision,checksum)
            art={"id":123,"digest":"sha256:"+hashlib.sha256(data).hexdigest()}
            with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)),self.assertRaises(RuntimeError):
                p.fetch_apk("fixture",{"commit":"a"*40},art,pathlib.Path(d))
    def test_reject_bad_archive_digest(self):
        data,_=self.fixture()
        with tempfile.TemporaryDirectory() as d,patch.object(p,"get",return_value=io.BytesIO(data)),self.assertRaises(RuntimeError):
            p.fetch_apk("fixture",{"commit":"a"*40},{"id":123,"digest":"sha256:"+"0"*64},pathlib.Path(d))

    def test_approval_requires_exact_successful_candidate(self):
        commit="a"*40
        approval={"run_id":100,"commit":commit,"decision":"PUBLICAR-ANDROID"}
        def mock_api(path,token):
            base={"head_sha":commit,"head_branch":p.BRANCH,"head_repository":{"full_name":p.REPO}}
            if path=="/actions/runs/200":
                return dict(base,head_sha="b"*40,path=".github/workflows/android-publish-approved.yml",event="push",actor={"login":p.OWNER},triggering_actor={"login":p.OWNER},status="in_progress")
            if path.startswith("/commits/"):
                return {"commit":{"message":"PUBLICAR-ANDROID"},"files":[{"filename":"deploy/android/approval.json"}]}
            if path=="/actions/runs/100":
                return dict(base,path=".github/workflows/android-candidate.yml",status="completed",conclusion="success")
            if "/jobs?" in path:return {"jobs":[{"name":"apk","conclusion":"success"},{"name":"emulator","conclusion":emulator}]}
            if "/workflows/452443493/" in path:return {"workflow_runs":[dict(base,conclusion="success")]}
            if "/workflows/452624939/" in path:return {"workflow_runs":[dict(base,conclusion="success")] if native else []}
            if "/artifacts?" in path:return {"artifacts":[{"id":321,"name":"android-private-candidate","expired":False,"size_in_bytes":123,"digest":"sha256:"+"c"*64}]}
            raise AssertionError(path)
        for emulator,native,ok in [("success",True,True),("failure",True,False),("success",False,False)]:
            with self.subTest(emulator=emulator,native=native),patch.object(p,"api",side_effect=mock_api),patch.object(p,"get",return_value=io.BytesIO(json.dumps(approval).encode())):
                if ok:
                    result,artifact=p.verify_approval({"approval_run":200},"fixture")
                    self.assertEqual(result,approval);self.assertEqual(artifact["id"],321)
                else:
                    with self.assertRaises(RuntimeError):p.verify_approval({"approval_run":200},"fixture")


    def test_apk31_exact_test_only_evidence(self):
        raw=base64.b64decode("UEsDBBQACAAIAKMGjl0AAAAAAAAAAAAAAAALAAAAcmVwb3J0Lmpzb25VUj2P2zAM3fMrHjwH6J6brh1uuAI3FoeiAyPRtnoqqVKU06Dofy9kx+l11BP4Psj3+wAMY/rlzXg4wa3xsUNlvtYUKA8njJTrBhpTflKdMv8HO1evwwlfD0AftbSQM6qTeSuIXEtyhhZPKpQh5GlhnC3FiTFSys24giSiCS2UMp0z4wufnz4/QBSBZKEKNbBMSRjGPxtXH46bYuRMV447caDS4+Dx0zOKcWVbuO4zHLsx5yOMv3Po7zCTTAzTnCvOFN5QaeR8fUArkZztva1d041iugXKOiX5x5dkoZwignFk8UR5C1fYalodbP+ubyzw2bRNM35oeMNCLd9j7TmCipvmCpWbVGejELSJH9/JrPjH15dncPcmE4qpb6bOPKoxkpR2F6hca9LuvLoaR9DY0xpnpYhL8lmbo1CtF7W4T922/PLYfEagnNeVbekrLqYyQS1NST6sm15dGZdM1zvn2o1u0FgiG9tOfjtwN9C/b+VAVK4Q9X7PhcX39BBa0kT9Dr0eWSdtPhyAb2szu37r1Rx6CI7D4c9fUEsHCKoJPKuZAQAA8QIAAFBLAQItAxQACAAIAKMGjl2qCTyrmQEAAPECAAALAAAAAAAAAAAAIACkgQAAAAByZXBvcnQuanNvblBLBQYAAAAAAQABADkAAADSAQAAAAA=")
        approval={"run_id":49187703947,"commit":p.APK31_SOURCE,"decision":"PUBLICAR-ANDROID"}
        art={"id":16707216901,"digest":"sha256:9d6431651d075e5e99fd0342a906f1e1e25d4d3efa3de787b5522614509f45af"}
        for variant in ("valid","wrong_artifact","app_change","different_patch","not_descendant","failed_native","failed_browser","wrong_workflow","wrong_actor","expired","wrong_report","tampered_zip"):
            with self.subTest(variant=variant):
                def mock_api(path,token):
                    if path.startswith("/compare/"):
                        base,head=path.removeprefix("/compare/").split("...")
                        native=head==p.APK31_NATIVE
                        name=p.APK31_TEST_PATH if native else p.APK31_BROWSER_PATH
                        old="await integration.locator('summary').click();" if native else "paths: ['web/studio/auth*',]"
                        new="await integration.locator(':scope > summary').click();" if native else "paths: ['web/studio/auth*','web/studio/screen-capture.js',]"
                        if variant=="different_patch":new="assert True"
                        files=[{"filename":name,"status":"modified","additions":1,"deletions":1,"patch":"@@ -1 +1 @@\n-"+old+"\n+"+new}]
                        if variant=="app_change":files.append({"filename":"web/studio/main.js"})
                        return {"status":"ahead","ahead_by":1,"behind_by":1 if variant=="not_descendant" else 0,"total_commits":1,"base_commit":{"sha":base},"merge_base_commit":{"sha":base},"commits":[{"sha":head}],"files":files}
                    if path in ("/actions/runs/49187865280","/actions/runs/49189745715"):
                        native=path.endswith("49187865280")
                        return {"id":49187865280 if native else 49189745715,"workflow_id":0 if variant=="wrong_workflow" else (452624939 if native else 452443493),"head_sha":p.APK31_NATIVE if native else p.APK31_BROWSER,"head_branch":p.BRANCH,"head_repository":{"full_name":p.REPO},"path":".github/workflows/android-native-auth.yml" if native else p.APK31_BROWSER_PATH,"event":"push","actor":{"login":p.OWNER if variant!="wrong_actor" else "other"},"triggering_actor":{"login":p.OWNER},"status":"completed","conclusion":"failure" if (native and variant=="failed_native") or (not native and variant=="failed_browser") else "success","run_attempt":1}
                    if path.endswith("/jobs?per_page=100"):
                        return {"jobs":[{"name":"native-auth" if "49187865280" in path else "smoke","conclusion":"success"}]}
                    if path=="/actions/artifacts/16706886582":
                        return {"id":16706886582,"name":"native-auth-evidence","expired":variant=="expired","digest":"sha256:"+("0"*64 if variant=="wrong_report" else hashlib.sha256(raw).hexdigest()),"workflow_run":{"id":49187865280,"head_sha":p.APK31_NATIVE},"size_in_bytes":len(raw)}
                    raise AssertionError(path)
                selected=dict(art,id=1) if variant=="wrong_artifact" else art
                with patch.object(p,"api",side_effect=mock_api),patch.object(p,"get",return_value=io.BytesIO(raw+b"x" if variant=="tampered_zip" else raw)),patch.object(p.syslog,"syslog"):
                    if variant=="valid":p.verify_apk31_equivalence(approval,selected,"fixture")
                    else:
                        with self.assertRaises(RuntimeError):p.verify_apk31_equivalence(approval,selected,"fixture")

if __name__=="__main__":unittest.main()
