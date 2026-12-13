import importlib.util, os, pathlib, subprocess, sys, tempfile, unittest
from unittest import mock
SOURCE=pathlib.Path(__file__).with_name("run_emulator.py").resolve()

class SupervisorTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        previous=os.getcwd()
        os.chdir(self.temp.name)
        self.addCleanup(os.chdir,previous)
        self.env=mock.patch.dict(os.environ,{"RUNNER_TEMP":self.temp.name,"ANDROID_HOME":self.temp.name})
        self.env.start();self.addCleanup(self.env.stop)
        spec=importlib.util.spec_from_file_location("supervisor_fixture",SOURCE)
        self.s=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.s)

    def test_offline_logcat_never_waits(self):
        with mock.patch.object(self.s,"online",return_value=False),mock.patch.object(self.s,"run") as run:
            self.s.capture("offline")
            run.assert_not_called()
            self.assertIn("skipped",(self.s.OUT/"offline-logcat.log").read_text())

    def test_command_timeout(self):
        with self.assertRaises(subprocess.TimeoutExpired):
            self.s.run([sys.executable,"-c","import time; time.sleep(5)"],seconds=0.1)

    def test_dead_emulator_refuses_adb_immediately(self):
        self.s.proc=mock.Mock()
        self.s.proc.poll.return_value=7
        with mock.patch.object(self.s,"run") as run:
            with self.assertRaisesRegex(RuntimeError,"Emulator process exited"):
                self.s.adb("shell","getprop")
            run.assert_not_called()

    def test_phase_failure_is_structured_and_propagates(self):
        def fail():raise RuntimeError("fixture infrastructure failure")
        with self.assertRaisesRegex(RuntimeError,"fixture infrastructure"):
            self.s.phase("A_infrastructure",fail)
        self.assertEqual(self.s.REPORT["phases"]["A_infrastructure"]["status"],"failed")
        self.assertTrue((self.s.OUT/"report.json").is_file())

if __name__=="__main__":unittest.main()
