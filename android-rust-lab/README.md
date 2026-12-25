# Linea Rust Android Lab

Experimental source based on main bd9066d579a9b2f93d9091e856b3e0aadf0278e6.
Not a stable update. No APK is claimed until the Android build script completes.
No signing secrets, remote changes or device installation are required.

Implemented stage: actual Rust audio DSP for RMS waveform (the samples
selected by the current 8 kHz PCM algorithm, encoded in bounded groups),
JNI bridge, native result validation and original JavaScript fallback.
The bridge is preview-only. The player keeps the previous decoding,
loudness, auto-lyrics, library, MediaSession service, native file pickers
and playback unchanged. Wave analysis still uses WebAudio decoding; no
claim of native decoding or reduced UI latency until profiling on device.

Build using a disposable clone, JDK17/21, npm, rustup/cargo, the Android SDK
matching Capacitor 6, NDK and targets aarch64-linux-android,
armv7-linux-androideabi and x86_64-linux-android. Set ANDROID_HOME and
ANDROID_NDK_HOME; run `bash scripts/build-rust-android-lab.sh`. Debug build
package ID com.vegasdev.linea.rustlab and separate label; no updater or
stable signing key. No publishing step. Empty isolated app storage;
test using only locally generated test tones, not the main library.
The Rust host test command is `cargo test --manifest-path android-rust-lab/Cargo.toml`.
The bridge entry test is `node test/rust-android-lab.test.js`.

Migration: the existing library is IndexedDB in Capacitor's WebView
origin, with audio blobs and metadata. A different application ID, signer,
origin or WebView data directory cannot directly inherit the old library.
Do not use this experimental package as an update. For the final app,
preserve original package/signing and storage/origin, and verify a staged
read-only inventory/byte-integrity check before any version writes. Keep
the old database intact until a subsequent explicitly approved migration
has been proven on a copy. No transfer of the user's entire collection is
necessary if the original WebView origin and app data are retained.

Next: move decoding and audio transport to a native Android Media3 or
Rust decoding backend with Rust queue/metadata/index; use Android native
MediaSessionService (notification, headset controls, foreground service,
audio focus, lock screen and Bluetooth) and SAF ContentResolver.
Rust owns state and batch processing; Kotlin/Java only OS adapters.
Validate background playback (screen off, phone call, headphones,
notification seek, resume), real file import and database persistence
on debug preview first. Tauri desktop Windows updater/tray/single-instance
are not Android implementations; Tauri mobile would still require these
Android adapters and a storage migration strategy. Replacing the UI
shell alone does not improve compositor performance. Profile rendering
and JNI boundary cost on Xiaomi 14T before promoting a stable update.
