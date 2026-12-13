#!/usr/bin/env python3
"""Mandatory Android CI. Separate infrastructure failures from functional failures."""
import json, os, pathlib, re, shutil, signal, subprocess, sys, time
ROOT=pathlib.Path.cwd()
OUT=ROOT/"emulator-evidence"
OUT.mkdir(exist_ok=True)
REPORT={"commit":os.environ.get("GITHUB_SHA"),"api":35,"abi":"x86_64","data_partition_mb":3072,"phases":{},"attempts":[],"status":"failed"}
SERIAL="emulator-5554"
AVD="avc-ci"
ENV=dict(os.environ,ANDROID_SERIAL=SERIAL,ANDROID_AVD_HOME=str(pathlib.Path(os.environ["RUNNER_TEMP"])/"avc-avd"))
pathlib.Path(ENV["ANDROID_AVD_HOME"]).mkdir(exist_ok=True)
EMU=pathlib.Path(os.environ["ANDROID_HOME"])/"emulator/emulator"
ADB=pathlib.Path(os.environ["ANDROID_HOME"])/"platform-tools/adb"
proc=None
bootlog=None
def report():
    (OUT/"report.json").write_text(json.dumps(REPORT,indent=2)+"\n")
def ensure(ok,msg):
    if not ok:raise RuntimeError(msg)
def run(args,seconds=30,check=True,input=None):
    result=subprocess.run([str(x) for x in args],env=ENV,input=input,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=seconds)
    text=result.stdout.decode(errors="replace")
    if check and result.returncode:raise RuntimeError(f"{args[0]} {args[1:3]} rc={result.returncode}: {text[-2000:]}")
    return result.returncode,text
def alive():
    return proc is not None and proc.poll() is None
def adb(*args,seconds=15,check=True):
    ensure(alive(),"Emulator process exited")
    return run([ADB,"-s",SERIAL,*args],seconds,check)
def online():
    try:return run([ADB,"-s",SERIAL,"get-state"],3,False)[1].strip()=="device"
    except (subprocess.TimeoutExpired,OSError):return False
def capture(label):
    if online():
        for name,args in (("logcat",["logcat","-d","-t","1500"]),("ci-trace",["logcat","-d","-s","AVC_CI:I","Capacitor:V","AndroidRuntime:E","chromium:E"]),("services",["shell","service","list"]),("window",["shell","dumpsys","window","windows"])):
            try:
                _,data=run([ADB,"-s",SERIAL,*args],8,False)
                (OUT/f"{label}-{name}.log").write_text(data)
            except Exception as e:(OUT/f"{label}-{name}.log").write_text(type(e).__name__+"\n")
    else:(OUT/f"{label}-logcat.log").write_text("ADB not online; logcat skipped.\n")
def cleanup():
    global proc,bootlog
    if alive() and online():
        try:run([ADB,"-s",SERIAL,"emu","kill"],4,False)
        except Exception:pass
    if proc is not None:
        for sig in (signal.SIGTERM,signal.SIGKILL):
            try:os.killpg(proc.pid,sig)
            except ProcessLookupError:break
            try:proc.wait(timeout=5)
            except subprocess.TimeoutExpired:continue
            break
    if bootlog:bootlog.close()
    proc=None;bootlog=None
    try:run([ADB,"kill-server"],5,False)
    except Exception:pass
def phase(name,fn):
    start=time.monotonic()
    REPORT["phases"][name]={"status":"running"};report()
    print(f"::group::{name}",flush=True)
    try:
        fn()
        REPORT["phases"][name]={"status":"passed","seconds":round(time.monotonic()-start,2)}
    except BaseException as e:
        REPORT["phases"][name]={"status":"failed","seconds":round(time.monotonic()-start,2),"error":str(e)[:2000]}
        raise
    finally:
        report();print("::endgroup::",flush=True)
def infrastructure():
    global proc,bootlog
    host=shutil.disk_usage(ENV["ANDROID_AVD_HOME"])
    mem=int(re.search(r"MemAvailable:\s+(\d+)",pathlib.Path("/proc/meminfo").read_text())[1])*1024
    diagnostics={"free_disk_bytes":host.free,"available_ram_bytes":mem,"cpu_count":os.cpu_count(),"kvm":os.access("/dev/kvm",os.R_OK|os.W_OK)}
    REPORT["host"]=diagnostics
    ensure(host.free>=7*1024**3,"Insufficient host disk for 3 GiB userdata plus overhead")
    ensure(mem>=4*1024**3,"Insufficient host memory")
    ensure(diagnostics["kvm"],"KVM unavailable or inaccessible")
    for name,args in (("accel",[EMU,"-accel-check"]),("version",[EMU,"-version"]),("adb",[ADB,"version"])):
        _,v=run(args,15);(OUT/f"host-{name}.log").write_text(v)
        if name=="accel":ensure("KVM" in v and "usable" in v,"KVM acceleration not usable")
    run([ADB,"start-server"],15)
    # Only retry a bounded boot timeout with a fresh AVD. Fatal process exits fail immediately.
    for attempt in (1,2):
        if attempt==2:run([ADB,"start-server"],15)
        _,v=run(["avdmanager","create","avd","--force","--name",AVD,"--package","system-images;android-35;google_apis;x86_64","--device","pixel_2"],60,input=b"no\n")
        (OUT/f"avd-create-{attempt}.log").write_text(v)
        config=pathlib.Path(ENV["ANDROID_AVD_HOME"])/f"{AVD}.avd/config.ini"
        ensure(config.is_file(),"AVD configuration missing")
        values=dict(line.split("=",1) for line in config.read_text().splitlines() if "=" in line)
        values.update({"disk.dataPartition.size":"3072M","hw.ramSize":"2048","hw.cpu.ncore":"2","hw.gpu.enabled":"yes","hw.gpu.mode":"swiftshader","fastboot.forceColdBoot":"yes","hw.keyboard":"yes","hw.lcd.width":"720","hw.lcd.height":"1280","hw.lcd.density":"320"})
        config.write_text("".join(f"{k}={v}\n" for k,v in values.items()))
        shutil.copyfile(config,OUT/f"avd-{attempt}.ini")
        bootlog=(OUT/f"boot-{attempt}.log").open("wb")
        proc=subprocess.Popen([str(EMU),"-avd",AVD,"-port","5554","-no-window","-no-audio","-no-boot-anim","-no-snapshot","-no-metrics","-wipe-data","-gpu","swiftshader","-accel","on","-cores","2","-memory","2048","-partition-size","3072","-skin","720x1280","-camera-back","none","-camera-front","none"],env=ENV,stdin=subprocess.DEVNULL,stdout=bootlog,stderr=subprocess.STDOUT,start_new_session=True)
        deadline=time.monotonic()+180
        while time.monotonic()<deadline:
            if not alive():
                log=(OUT/f"boot-{attempt}.log").read_text(errors="replace")
                REPORT["attempts"].append({"attempt":attempt,"status":"process-exited","exit_code":proc.returncode})
                raise RuntimeError("Emulator exited before boot: "+log[-1800:])
            if online():
                try:
                    _,boot=adb("shell","getprop","sys.boot_completed",seconds=4,check=False)
                    _,service=adb("shell","service","check","package",seconds=5,check=False)
                    _,animation=adb("shell","getprop","init.svc.bootanim",seconds=4,check=False)
                    if boot.strip()=="1" and service.strip().endswith("found") and animation.strip()=="stopped":
                        REPORT["attempts"].append({"attempt":attempt,"status":"booted"})
                        adb("shell","wm","size","720x1280")
                        adb("shell","wm","density","320")
                        _,display=adb("shell","wm size; wm density")
                        (OUT/"display.log").write_text(display)
                        adb("shell","input","keyevent","82")
                        for cmd in ("settings put global window_animation_scale 0","settings put global transition_animation_scale 0","settings put global animator_duration_scale 0"):adb("shell",cmd)
                        _,facts=adb("shell","getprop ro.build.version.sdk; getprop ro.product.cpu.abi; df -h /data; getprop init.svc.bootanim")
                        (OUT/"android-system.log").write_text(facts)
                        ensure(facts.splitlines()[0:2]==["35","x86_64"],"Unexpected Android API/ABI")
                        ensure("stopped" in facts.splitlines()[-1:],"Boot animation not stopped")
                        return
                except subprocess.TimeoutExpired:pass
            time.sleep(2)
        REPORT["attempts"].append({"attempt":attempt,"status":"boot-timeout"})
        capture(f"timeout-{attempt}");cleanup()
    raise RuntimeError("Boot timed out twice")
def install(path):
    _,s=adb("install","-r",path,seconds=100)
    ensure("Success" in s,"APK install failed")
def verify_artifacts():
    run(["sha256sum","-c","SHA256SUMS"],30)
    ensure(pathlib.Path("revision.txt").read_text().strip()==REPORT["commit"],"Artifact commit mismatch")
    run(["sha256sum","-c","instrumentation-SHA256SUMS"],30)
def instrument(mode):
    _,data=adb("shell","am","instrument","-w","-e","mode",mode,"com.petherson.avc.test/com.petherson.avc.CodecProbe",seconds=110,check=False)
    (OUT/f"{mode}.log").write_text(data)
    ensure(re.search(r"(?m)^INSTRUMENTATION_CODE: 0\s*$",data) is not None and "INSTRUMENTATION_RESULT: error=" not in data,"Instrumentation failed: "+data[-1000:])
def application():
    install("ci-test-apks/ai-video-creator-test.apk");install("ci-test-apks/app-debug-androidTest.apk")
    instrument("application")
def update():
    # App-private file and encrypted fixture data created by instrumentation on N.
    _,before=adb("shell","run-as com.petherson.avc cat files/upgrade-proof.txt")
    ensure(before.strip()=="retained","Missing pre-upgrade data")
    rc,s=adb("install","-r","wrong-signer.apk",seconds=80,check=False);(OUT/"wrong-signer.log").write_text(s)
    ensure(rc!=0 and "INSTALL_FAILED_UPDATE_INCOMPATIBLE" in s,"Wrong signer not rejected")
    install("ci-test-apks/update-n-plus-one.apk")
    _,after=adb("shell","run-as com.petherson.avc cat files/upgrade-proof.txt")
    ensure(after.strip()==before.strip(),"Local file lost after update")
    rc,s=adb("install","-r","ci-test-apks/ai-video-creator-test.apk",seconds=80,check=False);(OUT/"downgrade.log").write_text(s)
    ensure(rc!=0 and "INSTALL_FAILED_VERSION_DOWNGRADE" in s,"Downgrade not rejected")
    # Send disposable certificate/manifest to app-private fixture files, never real credentials.
    for name in ("fixture-manifest.json","fixture-cert.der"):
        run([ADB,"-s",SERIAL,"shell","run-as com.petherson.avc sh -c 'cat > files/"+name+"'"],20,input=pathlib.Path(name).read_bytes())
    instrument("update")
def audiovisual():
    instrument("codec")
    with (OUT/"codec-proof.mp4").open("wb") as f:
        p=subprocess.run([str(ADB),"-s",SERIAL,"exec-out","run-as","com.petherson.avc","cat","cache/codec-proof.mp4"],env=ENV,stdout=f,stderr=subprocess.PIPE,timeout=25)
        ensure(p.returncode==0 and f.tell()>0,"Codec MP4 not exported")
    _,s=run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",OUT/"codec-proof.mp4"],25)
    (OUT/"codec.json").write_text(s)
    d=json.loads(s);v=next(x for x in d["streams"] if x["codec_type"]=="video");a=next(x for x in d["streams"] if x["codec_type"]=="audio")
    ensure(v["codec_name"]=="h264" and a["codec_name"]=="aac" and v["width"]==320 and v["height"]==576 and 2.8<float(d["format"]["duration"])<3.3,"MP4 contract mismatch")
    run(["ffmpeg","-v","error","-xerror","-i",OUT/"codec-proof.mp4","-f","null","-"],45)
def terminate(signum,frame):raise RuntimeError("CI interrupted")
def main():
    signal.signal(signal.SIGTERM,terminate)
    signal.signal(signal.SIGINT,terminate)
    try:
        phase("artifact_integrity",verify_artifacts)
        phase("A_infrastructure",infrastructure)
        phase("B_application",application)
        phase("C_update",update)
        phase("D_audiovisual",audiovisual)
        REPORT["status"]="passed"
    except BaseException as e:
        print(f"::error::{type(e).__name__}: {str(e)[:1500]}",flush=True)
        REPORT["error"]=str(e)[:2000]
        sys.exit(1)
    finally:
        capture("final")
        cleanup()
        report()

if __name__=='__main__':main()
