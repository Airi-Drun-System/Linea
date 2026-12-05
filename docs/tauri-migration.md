# Linea — migration preview

The existing Electron/Capacitor release remains the reference implementation. The Tauri prototype uses a separate application identifier and its own WebView storage. It is not a replacement release.

## Acceptance checklist
- [x] Independent Tauri 2 project and Rust entry point.
- [x] Reuse the redesigned frontend for the experimental local player.
- [x] Initial Windows compilation succeeded (run 47448209519).
- [ ] Manual playback verification.
- [x] Native LRCLIB adapter and external YouTube Music search implemented; new build and runtime verification pending.
- [x] Implement the official playback bridge and allowlisted oEmbed / artwork adapters in Rust; compilation and playback verification pending.
- [ ] Verify playback and playlist imports in WebView2; direct audio URL downloads are not yet implemented.
- [ ] Port library migration, overlay, media keys and tray.
- [x] Remove optional neural vocal separation from the product; keep original audio and synchronized lyrics. Existing cached files are not automatically deleted.
- [ ] Port Android media service, audio focus, share handling, widget, and signing.
- [ ] Measure memory and CPU against identical Electron workloads.
- [ ] Verify playback, library preservation, offline operation, and update isolation before publishing.

The current online player uses the official YouTube player and YouTube Data API where available. Metrolist is a design reference, not a bundled dependency.

## Shared performance pass
Settings no longer use full-window liquid glass. Background visual rendering pauses while settings are open, inactive playback redraws less frequently, visible rows defer layout and image decoding, and library filters preserve access to local files. Runtime FPS and memory still require measurement on the target device.
