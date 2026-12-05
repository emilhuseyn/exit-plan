#!/bin/bash
# Build the release APK (arm64-v8a + x86_64). Usage: bash build-apk.sh
set -e
cd "$(dirname "$0")/app/android"
export JAVA_HOME="C:/Users/Emil/jdk21/jdk-21.0.11+10"
export ANDROID_HOME="C:/Users/Emil/AppData/Local/Android/Sdk"
export PATH="$JAVA_HOME/bin:$PATH"
./gradlew assembleRelease --no-daemon -x lint 2>&1
ls -la app/build/outputs/apk/release/
