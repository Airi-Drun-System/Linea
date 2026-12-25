# Stage 4 verification
Actual Windows host build with installed Rust 1.100.1, cached official Symphonia 0.5.5 and JNI 0.21.1:
`cargo test --offline --locked --features jni-host-test -- --nocapture`
- 10 passed; 0 failed.
- JNI handle isolation, WAV PCM formats, malformed/truncated WAV, nonfinite PCM, chunk-and-seek, queue transport/drain.
- Compressed bad-file and truncated-FLAC detection.
- Four-format mixed queue and decoded vs rendered end/drain.
- Mono MP3 / FLAC / M4A exact seek relative to decoded PCM, rewind and replay; FLAC equals original WAV bit-for-bit.
- Mono MP3/FLAC each 11200 frames at 16000 Hz. AAC-LC M4A 12288 frames at 16000 Hz (AAC priming/padding, no gapless promise).
- Actual 44.1 kHz stereo MP3/FLAC/AAC-LC M4A: two channels differ, counts in frames not interleaved samples; exact seek PCM equality.
- Host Rust JNI compiled; this is not proof of Android output or background behavior.

JavaScript checks on stage 4:
`node test/rust-playback-entry.test.js`: PASS preview gating for stage3/stage4, stable excluded, open/close/legacy suspension/fallback.
`node test/rust-android-lab.test.js`: PASS original DSP bridge.
`git diff --check` and bash script syntax: PASS.
Android CI and Xiaomi playback still pending.
