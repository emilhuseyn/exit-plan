#!/bin/bash
# Build the release APK (arm64-v8a + x86_64). Usage: bash build-apk.sh
# Windows: CMake object paths in react-native-screens pass MAX_PATH from this
# deep folder, so the app is mirrored to a short real folder and built there
# (subst drives do not help: Node resolves them back to the long path).
# Gradle and CMake outputs are never mirrored: they hold absolute paths.
set -e
REPO="$(cd "$(dirname "$0")" && pwd -W | tr / '\\')"
SHORT="${SHORT_BUILD_DIR:-C:\\Users\\Emil\\ep}"
powershell.exe -NoProfile -Command "robocopy '$REPO\\app' '$SHORT\\app' /MIR /XD '$REPO\\app\\android\\.gradle' '$REPO\\app\\android\\build' '$REPO\\app\\android\\app\\build' '$REPO\\app\\android\\app\\.cxx' '$SHORT\\app\\android\\.gradle' '$SHORT\\app\\android\\build' '$SHORT\\app\\android\\app\\build' .cxx /NFL /NDL /NJH /NJS /NP /R:1 /W:1; if (\$LASTEXITCODE -ge 8) { exit 1 } else { exit 0 }"
cd "$(cygpath -u "$SHORT")/app/android"
export JAVA_HOME="C:/Users/Emil/jdk21/jdk-21.0.11+10"
export ANDROID_HOME="C:/Users/Emil/AppData/Local/Android/Sdk"
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew assembleRelease --no-daemon -x lint 2>&1
mkdir -p "$(cygpath -u "$REPO")/release"
cp app/build/outputs/apk/release/app-release.apk "$(cygpath -u "$REPO")/release/exit-plan.apk"
ls -la "$(cygpath -u "$REPO")/release/"
