# Linea — Windows Rust migration

The Rust build uses Tauri 2 and the Windows WebView2 runtime. It keeps the existing frontend and the official embedded online players. The Electron build remains the stable download until Windows smoke tests and migration checks pass.

## Test build

Open Actions → Build Linea Rust Windows → successful run → Artifacts → Linea-Rust-Windows-x64. The ZIP contains the independent NSIS setup executable and the portable executable. WebView2 must already be installed for portable use. No Electron runtime is bundled.

Local build (Windows, Rust stable, Node 22, MSVC build tools and WebView2):

```powershell
npm ci --ignore-scripts
npm test
cargo test --manifest-path src-tauri/Cargo.toml
npx --yes @tauri-apps/cli@2.13.1 build --bundles nsis
```

## Migration checklist

- [x] Rust backend and independent Windows packaging configured.
- [x] Native Windows global keys, lyrics overlay, tray controls and single instance implemented.
- [ ] Verify installer, portable startup, close-to-tray, keyboard conflict handling, overlay click-through/drag and media keys on Windows.
- [ ] Verify actual YouTube/SoundCloud playback, login and recommendations in WebView2.
- [ ] Port Discord presence, native icon switching, direct media links and signed Tauri updates.
- [ ] Verify library transfer. Before testing, export a .linea backup using the current Electron application. Rust Preview uses a separate application identifier and storage; import the backup explicitly. Do not remove the Electron installation or its data.
- [ ] Only after compatibility is verified, switch public release and update channels. Do not offer the preview as an Electron auto-update.

No signing secrets are included in source or CI. The preview is not a production replacement.
