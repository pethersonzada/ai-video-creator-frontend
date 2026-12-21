"""Offline fixtures; no signing key, Android build, service or network access."""
import hashlib
import importlib.util
import os
import pathlib
import tempfile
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

if __name__=="__main__":unittest.main()
