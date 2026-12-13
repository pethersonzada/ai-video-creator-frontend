#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Generate the standard Android project from exact Capacitor packages, then apply tracked native source.
npm install --no-audit --no-fund --save-exact @capacitor/core@7.4.3 @capacitor/android@7.4.3 @capacitor/cli@7.4.3 @capacitor/app@7.1.2
npm run build
test -f dist/studio.html
npx --no-install cap add android
cp android-source/*.java android/app/src/main/java/com/petherson/avc/
mkdir -p android/app/src/androidTest/java/com/petherson/avc
cp android-source/CodecProbe.java.test android/app/src/androidTest/java/com/petherson/avc/CodecProbe.java
python3 android-source/configure.py
npx --no-install cap sync android

# Kotlin 1.8 merged JDK7/JDK8 classes into stdlib. Align legacy transitive modules.
cat >> android/build.gradle <<'GRADLE'
subprojects {
    configurations.configureEach {
        resolutionStrategy.eachDependency { details ->
            if (details.requested.group == 'org.jetbrains.kotlin' && details.requested.name in ['kotlin-stdlib', 'kotlin-stdlib-jdk7', 'kotlin-stdlib-jdk8']) {
                details.useVersion('1.8.22')
                details.because('Keep merged Kotlin standard library and compatibility artifacts aligned')
            }
        }
    }
}
GRADLE
