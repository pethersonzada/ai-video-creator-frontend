"""Offline fixtures; no signing key, Android build, service or network access."""
import hashlib
import importlib.util
import os
import pathlib
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

MODULE = pathlib.Path(__file__).with_name("owner-foreword37.py")
spec = importlib.util.spec_from_file_location("release37", MODULE)
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

class PreparedCandidateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = release.stage_root(pathlib.Path(self.tmp.name) / "store")
        self.out = pathlib.Path(self.tmp.name) / "signed"
        self.out.mkdir()
        self.apk = self.out / "ai-video-creator.apk"
        self.apk.write_bytes(b"fixture APK")
        (self.out / "manifest.json").write_bytes(b"fixture manifest")
        self.sha = hashlib.sha256(self.apk.read_bytes()).hexdigest()
        self.patch = patch.object(release, "APPROVED_APK_SHA", self.sha)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def stage(self):
        return release.persist_candidate(self.root,self.out,b"old","stable")

    def test_persistence_and_exact_bytes(self):
        target = self.stage()
        self.apk.unlink()
        self.assertEqual(release.load_candidate(self.root,b"old","stable"),target)
        self.assertEqual((target/"ai-video-creator.apk").read_bytes(),b"fixture APK")
        self.assertEqual((target/"manifest.json").read_bytes(),b"fixture manifest")
        self.assertEqual(target.stat().st_mode&0o777,0o700)
        self.assertEqual((target/"ai-video-creator.apk").stat().st_mode&0o777,0o400)

    def test_wrong_hash_is_never_staged(self):
        self.apk.write_bytes(b"another APK")
        with self.assertRaises(RuntimeError):self.stage()
        self.assertEqual(list(self.root.iterdir()),[])

    def test_no_overwrite(self):
        target = self.stage()
        with self.assertRaises(RuntimeError):self.stage()
        self.assertEqual(release.load_candidate(self.root,b"old","stable"),target)

    def test_previous_channels_must_match(self):
        self.stage()
        for old,stable in [(b"changed","stable"),(b"old","changed")]:
            with self.subTest(old=old,stable=stable),self.assertRaises(RuntimeError):
                release.load_candidate(self.root,old,stable)

    def test_manifest_tamper(self):
        path=self.stage()/"manifest.json"
        path.chmod(0o600)
        path.write_bytes(b"different")
        with self.assertRaises(RuntimeError):release.load_candidate(self.root,b"old","stable")

    def test_symlink_rejected(self):
        target=self.stage()
        path=target/"ai-video-creator.apk"
        path.unlink()
        path.symlink_to(self.apk)
        with self.assertRaises(RuntimeError):release.load_candidate(self.root,b"old","stable")

    def test_apk_tamper(self):
        path=self.stage()/"ai-video-creator.apk"
        path.chmod(0o600)
        path.write_bytes(b"wrong")
        with self.assertRaises(RuntimeError):release.load_candidate(self.root,b"old","stable")

    def test_insecure_root_rejected(self):
        self.root.chmod(0o755)
        with self.assertRaises(RuntimeError):release.stage_root(self.root)

    def test_failed_stage_keeps_no_candidate(self):
        with patch.object(release.o,"atomic",side_effect=OSError("fixture failure")):
            with self.assertRaises(OSError):self.stage()
        self.assertEqual(list(self.root.iterdir()),[])



class PublicationFixture(unittest.TestCase):
    def setUp(self):
        PreparedCandidateTest.setUp(self)
        base=pathlib.Path(self.tmp.name)
        self.doc=base/"doc"
        self.doc.mkdir()
        for name in ("experimental","stable","apk"):(self.doc/name).mkdir()
        self.exp=self.doc/"experimental"/"manifest.json"
        self.exp.write_bytes(b"old")
        self.stable=self.doc/"stable"/"manifest.json"
        self.stable.write_bytes(b"stable")
        self.stable_hash=release.file_digest(self.stable)
        self.new=(self.out/"manifest.json").read_bytes()
        self.meta={"sha256":self.sha,"size":self.apk.stat().st_size}
        self.backup=base/"journal"

    def publish_fixture(self):
        with release.publication_lock(self.doc):
            release.promote_apk(self.doc,self.out,self.meta,b"old",self.stable_hash)

    def journal(self):
        release.make_journal(self.backup,self.out,b"old",self.stable_hash)

    def test_publication_exact_bytes_and_previous_channel(self):
        self.journal()
        self.publish_fixture()
        self.assertEqual(self.exp.read_bytes(),self.new)
        self.assertEqual((self.doc/"apk"/(self.sha+".apk")).read_bytes(),b"fixture APK")
        self.assertEqual(self.stable.read_bytes(),b"stable")
        self.assertEqual(release.read_journal(self.backup)[:2],(b"old",self.new))

    def test_stable_drift_prevents_publication(self):
        self.stable.write_bytes(b"changed")
        with self.assertRaises(RuntimeError):self.publish_fixture()
        self.assertEqual(self.exp.read_bytes(),b"old")
        self.assertEqual(list((self.doc/"apk").iterdir()),[])

    def test_experimental_drift_prevents_publication(self):
        self.exp.write_bytes(b"newer")
        with self.assertRaises(RuntimeError):self.publish_fixture()
        self.assertEqual(self.exp.read_bytes(),b"newer")

    def test_fsync_precedes_manifest(self):
        original_sync=release.fsync_directory
        original_atomic=release.o.atomic
        events=[]
        def sync(path):events.append(("sync",path));original_sync(path)
        def atomic(path,data,mode):events.append(("atomic",path));original_atomic(path,data,mode)
        with patch.object(release,"fsync_directory",side_effect=sync),patch.object(release.o,"atomic",side_effect=atomic):
            self.publish_fixture()
        self.assertLess(events.index(("sync",self.doc/"apk")),events.index(("atomic",self.exp)))

    def test_failure_after_copy_keeps_old_manifest(self):
        with patch.object(release,"fsync_directory",side_effect=OSError("fixture crash")):
            with self.assertRaises(OSError):self.publish_fixture()
        self.assertEqual(self.exp.read_bytes(),b"old")

    def test_drift_after_durable_copy_is_rejected(self):
        def drift(_):self.stable.write_bytes(b"changed")
        with patch.object(release,"fsync_directory",side_effect=drift):
            with self.assertRaises(RuntimeError):self.publish_fixture()
        self.assertEqual(self.exp.read_bytes(),b"old")

    def test_lock_contention_and_symlink_rejected(self):
        with release.publication_lock(self.doc):
            with self.assertRaises(BlockingIOError):
                with release.publication_lock(self.doc):pass
        lock=self.doc.parent/".avc-android-publish.lock"
        lock.unlink();lock.symlink_to(self.apk)
        with self.assertRaises(OSError):
            with release.publication_lock(self.doc):pass

    def test_existing_oracle_group_lock(self):
        lock=self.doc.parent/".avc-android-publish.lock"
        lock.touch();lock.chmod(0o660)
        before=lock.stat()
        with patch.object(release.grp,"getgrnam",return_value=SimpleNamespace(gr_gid=before.st_gid)):
            with release.publication_lock(self.doc):
                with self.assertRaises(BlockingIOError):
                    with release.publication_lock(self.doc):pass
            with self.assertRaises(RuntimeError):
                with release.verified_lock(lock):pass
            global_lock=self.doc.parent/"ai-video-ops.lock"
            global_lock.touch();global_lock.chmod(0o644)
            with release.verified_lock(global_lock):pass
            global_lock.chmod(0o660)
            with self.assertRaises(RuntimeError):
                with release.verified_lock(global_lock):pass
        after=lock.stat()
        self.assertEqual((before.st_ino,before.st_mode,before.st_uid,before.st_gid),
                         (after.st_ino,after.st_mode,after.st_uid,after.st_gid))

    def test_group_lock_rejects_wrong_group_or_missing_group(self):
        lock=self.doc.parent/".avc-android-publish.lock"
        lock.touch();lock.chmod(0o660)
        for group in (SimpleNamespace(gr_gid=lock.stat().st_gid+1),KeyError("missing")):
            with patch.object(release.grp,"getgrnam",side_effect=group if isinstance(group,Exception) else None,return_value=group):
                with self.assertRaisesRegex(RuntimeError,"Lock de publicação inseguro"):
                    with release.publication_lock(self.doc):pass

    def test_group_lock_rejects_world_access_write_content_and_hardlink(self):
        lock=self.doc.parent/".avc-android-publish.lock"
        lock.touch()
        with patch.object(release.grp,"getgrnam",return_value=SimpleNamespace(gr_gid=lock.stat().st_gid)):
            for mode in (0o666,0o662,0o670,0o2660):
                lock.chmod(mode)
                with self.assertRaises(RuntimeError):
                    with release.publication_lock(self.doc):pass
            lock.chmod(0o660);lock.write_bytes(b"x")
            with self.assertRaises(RuntimeError):
                with release.publication_lock(self.doc):pass
            lock.write_bytes(b"");os.link(lock,lock.with_name("alias"))
            with self.assertRaises(RuntimeError):
                with release.publication_lock(self.doc):pass

    def test_journal_tamper_rejected(self):
        self.journal()
        path=self.backup/"manifest-after.json"
        path.chmod(0o600);path.write_bytes(b"tamper")
        with self.assertRaises(RuntimeError):release.read_journal(self.backup)

    def recover_fixture(self):
        old_meta={"versionCode":36}
        new_meta={"versionCode":37,"versionName":"0.1.5-native","sha256":self.sha}
        with patch.object(release.o,"signed_manifest",side_effect=[old_meta,new_meta]),patch.object(release,"verify_installed_apk"),patch.object(release,"get",return_value=b"old"):
            with release.publication_lock(self.doc):
                release.restore_incomplete(self.doc,self.backup,None)

    def test_crash_after_manifest_recovery(self):
        self.journal();self.publish_fixture();self.recover_fixture()
        self.assertEqual(self.exp.read_bytes(),b"old")
        self.assertEqual(self.stable.read_bytes(),b"stable")
        self.assertTrue((self.backup/"rolled-back").exists())
        self.assertTrue((self.doc/"apk"/(self.sha+".apk")).exists())
        self.recover_fixture()
        self.exp.write_bytes(self.new)
        with self.assertRaises(RuntimeError):self.recover_fixture()

    def test_completed_cannot_be_recovered(self):
        self.journal();self.publish_fixture()
        (self.backup/"completed").write_bytes(b"OK")
        with self.assertRaises(RuntimeError):self.recover_fixture()
        self.assertEqual(self.exp.read_bytes(),self.new)

    def test_unrelated_manifest_not_overwritten(self):
        self.journal();self.exp.write_bytes(b"unrelated")
        with self.assertRaises(RuntimeError):self.recover_fixture()
        self.assertEqual(self.exp.read_bytes(),b"unrelated")

    def test_snapshot_checks_permissions_and_symlinks(self):
        dest=self.root/"snapshot"
        self.apk.chmod(0o644)
        with self.assertRaises(RuntimeError):release.snapshot_local_file(self.apk,dest,{os.geteuid()},True)
        self.apk.chmod(0o600)
        release.snapshot_local_file(self.apk,dest,{os.geteuid()},True)
        self.assertEqual(dest.read_bytes(),b"fixture APK")
        self.assertEqual(dest.stat().st_mode&0o777,0o400)
        link=self.root/"link";link.symlink_to(self.apk)
        with self.assertRaises(OSError):release.snapshot_local_file(link,self.root/"bad",{os.geteuid()},True)

if __name__=="__main__":unittest.main()
