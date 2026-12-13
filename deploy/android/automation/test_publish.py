import hashlib,io,json,pathlib,tempfile,unittest,zipfile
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

if __name__=="__main__":unittest.main()
