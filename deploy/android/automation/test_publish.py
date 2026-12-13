import hashlib,io,json,pathlib,tempfile,unittest,zipfile
from unittest.mock import patch
import publish as p

class GateTests(unittest.TestCase):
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
if __name__=="__main__":unittest.main()
