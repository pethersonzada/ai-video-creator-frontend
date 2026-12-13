#!/usr/bin/env bash
# Build ONLY a replacement instrumentation package; original candidate APKs remain untouched.
set -Eeuo pipefail
umask 077
mkdir -p emulator-evidence
exec > >(tee emulator-evidence/instrumentation-build.log) 2>&1
sdk="$ANDROID_HOME"
bt="$sdk/build-tools/35.0.0"
android="$sdk/platforms/android-35/android.jar"
for t in aapt2 d8 apksigner zipalign; do test -x "$bt/$t"; done
test -f "$android"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/src/com/petherson/avc" "$work/src/com/getcapacitor" "$work/classes" "$work/stubs" "$work/dex" ci-test-apks
# Compile-time API declarations only. The real classes are loaded from the target APK.
cat > "$work/src/com/getcapacitor/Bridge.java" <<'JAVA'
package com.getcapacitor;
public class Bridge {public android.webkit.WebView getWebView(){throw new AssertionError("compile-only");}}
JAVA
cat > "$work/src/com/petherson/avc/MainActivity.java" <<'JAVA'
package com.petherson.avc;
public class MainActivity extends android.app.Activity {public com.getcapacitor.Bridge getBridge(){throw new AssertionError("compile-only");}}
JAVA
cat > "$work/src/com/petherson/avc/AvcUpdate.java" <<'JAVA'
package com.petherson.avc;
public class AvcUpdate {
 interface TransferProgress {void update(long received,long total);}
 static void transfer(java.net.HttpURLConnection c,java.io.File f,long offset,long total,java.util.function.BooleanSupplier allowed,TransferProgress progress)throws Exception{throw new AssertionError("compile-only");}
 static String fileDigest(java.io.File f)throws Exception{throw new AssertionError("compile-only");}
 static String digest(byte[] data)throws Exception{throw new AssertionError("compile-only");}
 static org.json.JSONObject validateEnvelope(String raw,byte[] certificate,long current,int sdk,String channel)throws Exception{throw new AssertionError("compile-only");}
}
JAVA
cp deploy/android/ci/CodecProbe.java "$work/src/com/petherson/avc/"
"$JAVA_HOME/bin/javac" -source 17 -target 17 -classpath "$android" -d "$work/stubs" $(find "$work/src" -name '*.java' ! -name CodecProbe.java)
"$JAVA_HOME/bin/javac" -source 17 -target 17 -classpath "$android:$work/stubs" -d "$work/classes" "$work/src/com/petherson/avc/CodecProbe.java"
# Only the instrumentation classes go into the replacement APK.
mapfile -t classes < <(find "$work/classes/com/petherson/avc" -name 'CodecProbe*.class' | sort)
test "${#classes[@]}" -gt 0
"$bt/d8" --lib "$android" --classpath "$work/stubs" --min-api 23 --output "$work/dex" "${classes[@]}"
cat > "$work/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.petherson.avc.test" android:versionCode="1" android:versionName="1">
 <uses-sdk android:minSdkVersion="23" android:targetSdkVersion="35"/>
 <application android:debuggable="true" android:label="AVC CI instrumentation"/>
 <instrumentation android:name="com.petherson.avc.CodecProbe" android:targetPackage="com.petherson.avc" android:functionalTest="true"/>
</manifest>
XML
"$bt/aapt2" link -I "$android" --manifest "$work/AndroidManifest.xml" -o "$work/runner-unsigned.apk"
(cd "$work/dex"; zip -q "$work/runner-unsigned.apk" classes*.dex)
"$bt/zipalign" -f 4 "$work/runner-unsigned.apk" "$work/runner-aligned.apk"
# Original debug certificate private key is not retained by CI. Use a new disposable certificate
# for the test runner and copies of N and N+1; the production unsigned artifact stays byte-identical.
export AVC_CI_TEST_PASSWORD="$(openssl rand -hex 24)"
"$JAVA_HOME/bin/keytool" -genkeypair -keystore "$work/ci-only.p12" -storetype PKCS12 -alias ci-only -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=Disposable CI instrumentation' -storepass:env AVC_CI_TEST_PASSWORD -keypass:env AVC_CI_TEST_PASSWORD
for pair in "ai-video-creator-test.apk:ai-video-creator-test.apk" "update-n-plus-one.apk:update-n-plus-one.apk" "$work/runner-aligned.apk:app-debug-androidTest.apk"; do
  src="${pair%:*}"; dest="${pair##*:}"
  "$bt/apksigner" sign --ks "$work/ci-only.p12" --ks-key-alias ci-only --ks-pass env:AVC_CI_TEST_PASSWORD --key-pass env:AVC_CI_TEST_PASSWORD --out "ci-test-apks/$dest" "$src"
  "$bt/apksigner" verify --print-certs "ci-test-apks/$dest" > "emulator-evidence/$dest-signing.log"
done
unset AVC_CI_TEST_PASSWORD
python3 - <<'PY'
import hashlib,json,pathlib,re,zipfile
def sha(p):
    with open(p,"rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def payload(p):
    with zipfile.ZipFile(p) as z:
        names=[n for n in z.namelist() if not re.fullmatch(r"META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))",n,re.I)]
        if len(names)!=len(set(names)):raise ValueError("Duplicate APK entry")
        return {n:hashlib.sha256(z.read(n)).hexdigest() for n in names}
rows=[]
for name in ("ai-video-creator-test.apk","update-n-plus-one.apk"):
    original=pathlib.Path(name);copy=pathlib.Path("ci-test-apks")/name
    if payload(original)!=payload(copy):raise SystemExit("Non-signature APK content changed")
    rows.append({"name":name,"original_sha256":sha(original),"test_copy_sha256":sha(copy),"payload_identical":True})
p=pathlib.Path("emulator-evidence/instrumentation-rebuild.json")
p.write_text(json.dumps({"test_only":True,"release_unsigned_sha256":sha("ai-video-creator-unsigned.apk"),"instrumentation_sha256":sha("ci-test-apks/app-debug-androidTest.apk"),"copies":rows},indent=2)+"\n")
print("PASS: test-only re-signing preserves every non-signature APK entry")
PY
sha256sum -c SHA256SUMS
sha256sum -c instrumentation-SHA256SUMS
