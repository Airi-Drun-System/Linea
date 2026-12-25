#!/usr/bin/env bash
# Use a disposable checkout. Never run against the normal release checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
test -f android-rust-lab/Cargo.toml
test -f android-rust-playback/Cargo.toml
test ! -e android || { echo 'Refusing to modify existing Android project; use a fresh lab checkout.' >&2; exit 1; }
: "${ANDROID_HOME:?Android SDK required}"
: "${ANDROID_NDK_HOME:?Android NDK required}"
command -v cargo >/dev/null; command -v rustup >/dev/null
unset LN_KEYSTORE
export LN_VERSION=0.0.3-rustlab LN_BUILD=3 LN_PREVIEW=true
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) host=linux-x86_64;;
  Darwin-x86_64|Darwin-arm64) host=darwin-x86_64;;
  *) echo 'Unsupported host. Use Linux x86_64/macOS NDK.'; exit 1;;
esac
toolchain="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/$host/bin"
for target in aarch64-linux-android armv7-linux-androideabi x86_64-linux-android; do
  rustup target list --installed | grep -qx "$target" || { echo "Install rustup target $target" >&2; exit 1; }
done
export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$toolchain/aarch64-linux-android23-clang"
export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER="$toolchain/armv7a-linux-androideabi23-clang"
export CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER="$toolchain/x86_64-linux-android23-clang"
for linker in "$CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER" "$CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER" "$CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER"; do
  test -x "$linker"
done
cargo test --locked --manifest-path android-rust-lab/Cargo.toml --features jni-host-test
cargo test --locked --manifest-path android-rust-playback/Cargo.toml --features jni-host-test
npm ci --ignore-scripts
npm test
node test/rust-android-lab.test.js
node test/rust-playback-entry.test.js
node scripts/mobile-build.js
npx --no-install cap add android
node mobile/patch.js
# Keep Java namespace intact; change application ID and label ON generated Android ONLY.
node <<'JS'
const fs=require('fs');
const gradle='android/app/build.gradle';
let s=fs.readFileSync(gradle,'utf8');
if (!/applicationId "com\.vegasdev\.linea"/.test(s)) throw Error('Unexpected application id');
s=s.replace(/applicationId "com\.vegasdev\.linea"/,'applicationId "com.vegasdev.linea.rustlab"');
fs.writeFileSync(gradle,s);
const strings='android/app/src/main/res/values/strings.xml';
s=fs.readFileSync(strings,'utf8').replace(/(<string name="(?:app_name|title_activity_main)">)[^<]+/g,'$1Linea Rust Lab').replace(/(<string name="(?:package_name|custom_url_scheme)">)com\.vegasdev\.linea(?=<)/g,'$1com.vegasdev.linea.rustlab');
fs.writeFileSync(strings,s);
// cap sync copies this config in assets; never use the production ID in the lab runtime.
const config='capacitor.config.json';
const c=JSON.parse(fs.readFileSync(config,'utf8'));
if(c.appId!=='com.vegasdev.linea')throw Error('Unexpected base config');
c.appId='com.vegasdev.linea.rustlab';c.appName='Linea Rust Lab';
fs.writeFileSync(config,JSON.stringify(c,null,2)+'\n');
JS
npx --no-install cap sync android
for entry in 'aarch64-linux-android:arm64-v8a' 'armv7-linux-androideabi:armeabi-v7a' 'x86_64-linux-android:x86_64'; do
  target="${entry%:*}"; abi="${entry#*:}"
  cargo build --locked --manifest-path android-rust-lab/Cargo.toml --release --target "$target"
  cargo build --locked --manifest-path android-rust-playback/Cargo.toml --release --target "$target"
  mkdir -p "android/app/src/main/jniLibs/$abi"
  cp "android-rust-lab/target/$target/release/liblinea_rust_core.so" "android/app/src/main/jniLibs/$abi/"
  cp "android-rust-playback/target/$target/release/liblinea_playback.so" "android/app/src/main/jniLibs/$abi/"
done
(cd android && ./gradlew assembleDebug --no-daemon)
apk=android/app/build/outputs/apk/debug/app-debug.apk
aapt="$(find "$ANDROID_HOME/build-tools" -path '*/aapt' -type f | sort -V | tail -1)"
test -x "$aapt"
"$aapt" dump badging "$apk" | grep -F "package: name='com.vegasdev.linea.rustlab'"
unzip -l "$apk" | grep -F 'lib/arm64-v8a/liblinea_rust_core.so'
unzip -l "$apk" | grep -F 'lib/armeabi-v7a/liblinea_rust_core.so'
unzip -l "$apk" | grep -F 'lib/x86_64/liblinea_rust_core.so'
"$aapt" dump badging "$apk" | grep -F 'application-debuggable'
for abi in arm64-v8a armeabi-v7a x86_64; do
  unzip -l "$apk" | grep -F "lib/$abi/liblinea_playback.so"
done
cp "$apk" Linea-Rust-Lab-debug.apk
echo 'Preview APK built. No stable signing key. No install or publish performed.'
