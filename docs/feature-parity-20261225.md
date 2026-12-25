# Linea feature parity (Electron and Android)

Source: main v0.2.67 (169f027) compared with Rust 0.2.75 (2195660).
No library storage/key changes; old RMS cache and previous cat selection migrate lazily. New statistics are device-local and separate from library exports.

| Rust release | Electron/Android adaptation |
| --- | --- |
| 0.2.69 | Existing native Electron tray/global shortcuts/single-instance and Electron update mechanism retained. Local listening position now resumes across all runtimes without autoplay. Rust-specific signed portable installation/migration are not applicable to these shells. Android keeps its native media controls. |
| 0.2.70 | Shared BS.1770 K-weighted LUFS estimator, bounded lazy analysis/caching and independent 0–12 dB bass shelf with clipping guard. Own local files only; remote player audio unchanged. |
| 0.2.71 | Refractive desktop glass, responsive mobile glass (one bounded lens where supported; frosted fallback), accessible manual update feedback across all three editions. Native Electron shortcut implementation retained; desktop-wide shortcuts are not appropriate on Android. |
| 0.2.72 | Exact repaired Rust compatibility-launcher trust policy is Rust-only. Existing Electron and Android native update mechanisms retained. |
| 0.2.73 | Folk Cat display name changed to Серость while stable stored ID remains unchanged. |
| 0.2.74 | Individual cat modes, redesigned reversible colonization meme, video vinyl and local listening statistics; selection-safe import/analysis. |
| 0.2.75 | Electron already requests a single-instance lock. Android uses its app activity lifecycle; no Windows tray or named mutex is imported. |

Tests: `npm test` includes the existing library/bridge suites plus Rust-derived DSP, cat, listening-stat, loudness, update-state and vinyl tests. Android build path uses shared `src/` via `scripts/mobile-build.js`.
