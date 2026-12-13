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


    def test_candidate27_independent_recovery_requires_all_exact_evidence(self):
        cfg=p.RECOVERY27
        approval={"run_id":cfg["source_run"],"commit":cfg["source_commit"],"decision":"PUBLICAR-ANDROID"}
        build={"conclusion":"failure"}
        jobs=[{"name":"apk","conclusion":"success"},{"name":"emulator","conclusion":"failure","steps":[{"name":"Install Android emulator SDK","conclusion":"failure"}]}]
        original=cfg["artifacts"][0]
        art={"id":original["id"],"digest":"sha256:"+original["sha256"]}
        steps=["Confirm owner budget approval and unchanged test source","Host dependencies, resources and KVM preflight","Install Android emulator SDK","Verify installed Android SDK","Retrieve original signed-test and unsigned APK artifacts","Compile only replacement test instrumentation and verify unchanged APK payloads","Execute mandatory emulator suite on candidate 27"]
        phase_names=["artifact_integrity","A_infrastructure","B_application","C_update","D_audiovisual"]
        for variant in ("valid","wrong_candidate","wrong_zip","wrong_workflow","wrong_owner","failed_run","missing_step","wrong_input_digest","failed_phase","no_boot","tampered_zip","wrong_report_commit","changed_production_apk","changed_test_payload"):
            with self.subTest(variant=variant),tempfile.TemporaryDirectory() as d:
                prov={"source_run":cfg["source_run"],"source_commit":cfg["source_commit"],"recheck_run":str(cfg["run"]),"recheck_commit":cfg["commit"],"artifacts":json.loads(json.dumps(cfg["artifacts"])),"publication_authorized":False}
                report={"commit":cfg["source_commit"],"status":"passed","api":35,"abi":"x86_64","data_partition_mb":3072,"host":{"kvm":True},"phases":{n:{"status":"passed"} for n in phase_names},"attempts":[{"status":"booted"}]}
                if variant=="wrong_input_digest":prov["artifacts"][1]["sha256"]="0"*64
                if variant=="failed_phase":report["phases"]["C_update"]["status"]="failed"
                if variant=="no_boot":report["attempts"]=[]
                if variant=="wrong_report_commit":report["commit"]="0"*40
                instrument={"test_only":True,"release_unsigned_sha256":"e7d9bb516c4b0280a1c73b0afc8dea45425bee9fbda29102376ad1cd1adb9ad8","instrumentation_sha256":"f"*64,"copies":[{"name":"ai-video-creator-test.apk","original_sha256":"96a3d8a7e9c711aac0df26f7d7f11eb7cb02bf3eb73c93565db0d1b365610e42","test_copy_sha256":"a"*64,"payload_identical":True},{"name":"update-n-plus-one.apk","original_sha256":"3d330a5df860fe66d70e7626027a377ff37d531e26a4782e06a99faf9fc50fcb","test_copy_sha256":"b"*64,"payload_identical":True}]}
                if variant=="changed_production_apk":instrument["release_unsigned_sha256"]="0"*64
                if variant=="changed_test_payload":instrument["copies"][0]["payload_identical"]=False
                buf=io.BytesIO()
                with zipfile.ZipFile(buf,"w") as z:
                    z.writestr("recheck-provenance.json",json.dumps(prov))
                    z.writestr("report.json",json.dumps(report))
                    z.writestr("instrumentation-rebuild.json",json.dumps(instrument))
                raw=buf.getvalue()
                evidence={"id":900,"name":"android-27-recheck-evidence","expired":False,"size_in_bytes":len(raw),"digest":"sha256:"+hashlib.sha256(raw).hexdigest(),"workflow_run":{"id":cfg["run"],"head_sha":cfg["commit"]}}
                def mock_api(path,token):
                    for a in cfg["artifacts"]:
                        if path=="/actions/artifacts/"+str(a["id"]):
                            return {"id":a["id"],"name":a["name"],"expired":False,"size_in_bytes":100,"digest":"sha256:"+a["sha256"],"workflow_run":{"id":cfg["source_run"],"head_sha":cfg["source_commit"]}}
                    if path=="/actions/runs/"+str(cfg["run"]):
                        return {"id":cfg["run"],"head_sha":cfg["commit"] if variant!="wrong_workflow" else "0"*40,"head_branch":cfg["branch"],"head_repository":{"full_name":p.REPO},"path":cfg["path"],"event":"push","actor":{"login":p.OWNER if variant!="wrong_owner" else "other"},"triggering_actor":{"login":p.OWNER},"status":"completed","conclusion":"failure" if variant=="failed_run" else "success","run_attempt":1}
                    if path.endswith("/jobs?per_page=100"):
                        return {"jobs":[{"name":"emulator-recheck","conclusion":"success","steps":[{"name":n,"conclusion":"success"} for n in (steps[:-1] if variant=="missing_step" else steps)]}]}
                    if path.endswith("/artifacts?per_page=100"):return {"artifacts":[evidence]}
                    if path=="/actions/artifacts/900":return evidence
                    raise AssertionError(path)
                request=dict(approval,commit="0"*40) if variant=="wrong_candidate" else approval
                candidate=dict(art,digest="sha256:"+"0"*64) if variant=="wrong_zip" else art
                with patch.object(p,"STATE",pathlib.Path(d)),patch.object(p,"api",side_effect=mock_api),patch.object(p,"get",return_value=io.BytesIO(raw+b"tamper" if variant=="tampered_zip" else raw)),patch.object(p.syslog,"syslog"):
                    if variant=="valid":p.verify_recovery27(request,build,jobs,candidate,"fixture")
                    else:
                        with self.assertRaises(RuntimeError):p.verify_recovery27(request,build,jobs,candidate,"fixture")

if __name__=="__main__":unittest.main()
