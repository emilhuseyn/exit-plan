#!/bin/bash
# Build the release APK (arm64-v8a + x86_64). Usage: bash build-apk.sh
# Windows: CMake object paths of native libraries (react-native-screens,
# gesture-handler codegen) pass MAX_PATH from this deep folder, and the SDK's
# ninja 1.10 refuses them even with long paths enabled. So the app is mirrored
# to a short real folder (C:\e) and built there; subst drives do not help,
# Node resolves them back to the long path. The app's own CMake also gets
# CMAKE_OBJECT_PATH_MAX from plugins/with-windows-build-fixes.js.
set -e
REPO="$(cd "$(dirname "$0")" && pwd -W | tr / '\\')"
SHORT="${SHORT_BUILD_DIR:-C:\\e}"
# Sources: exact mirror (deleted routes must disappear). node_modules and
# android: copy without purge, so the mirror keeps its own Gradle and CMake
# outputs (they hold absolute paths and are never copied from here).
powershell.exe -NoProfile -Command "
robocopy '$REPO\\app' '$SHORT\\app' /MIR /XD '$REPO\\app\\node_modules' '$REPO\\app\\android' '$SHORT\\app\\node_modules' '$SHORT\\app\\android' /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null; if (\$LASTEXITCODE -ge 8) { exit 1 }
robocopy '$REPO\\app\\node_modules' '$SHORT\\app\\node_modules' /E /XD .cxx /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null; if (\$LASTEXITCODE -ge 8) { exit 1 }
robocopy '$REPO\\app\\android' '$SHORT\\app\\android' /E /XD '$REPO\\app\\android\\.gradle' '$REPO\\app\\android\\build' '$REPO\\app\\android\\app\\build' .cxx /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null; if (\$LASTEXITCODE -ge 8) { exit 1 }
exit 0"
cd "$(cygpath -u "$SHORT")/app/android"
export JAVA_HOME="${JAVA_HOME:?set JAVA_HOME to a JDK 17-21}"
export ANDROID_HOME="${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew assembleRelease --no-daemon -x lint 2>&1
mkdir -p "$(cygpath -u "$REPO")/release"
cp app/build/outputs/apk/release/app-release.apk "$(cygpath -u "$REPO")/release/exit-plan.apk"
ls -la "$(cygpath -u "$REPO")/release/"
