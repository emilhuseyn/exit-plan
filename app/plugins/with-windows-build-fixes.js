// Keeps the Android build working on Windows across `expo prebuild`.
// - CMAKE_OBJECT_PATH_MAX: CMake's default for Android targets is 1000, so
//   codegen objects of autolinked libraries get paths longer than the SDK's
//   ninja 1.10 can create (MAX_PATH). With a limit, CMake hashes long object
//   paths instead.
// - No R8 minify: it breaks WorkManager (background guard) at startup.
// - Only the ABIs we ship (Seeker is arm64; x86_64 for emulators), and more
//   Gradle memory for the release bundle.
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins')

const MARK = '// exit-plan: short CMake object paths'

function setProp(props, key, value) {
  const item = props.find((p) => p.type === 'property' && p.key === key)
  if (item) item.value = value
  else props.push({ type: 'property', key, value })
}

module.exports = function withWindowsBuildFixes(config) {
  config = withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes(MARK)) {
      c.modResults.contents += `
${MARK}
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=240"
            }
        }
    }
}
`
    }
    return c
  })
  return withGradleProperties(config, (c) => {
    setProp(c.modResults, 'reactNativeArchitectures', 'arm64-v8a,x86_64')
    setProp(c.modResults, 'org.gradle.jvmargs', '-Xmx4096m -XX:MaxMetaspaceSize=1024m')
    // R8 strips WorkManager's Room constructor (WorkDatabase_Impl) and the app dies at start.
    setProp(c.modResults, 'android.enableMinifyInReleaseBuilds', 'false')
    return c
  })
}
