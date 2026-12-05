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

## Player appearance
The default wide-screen layout keeps cover art and synchronized lyrics side by side, with a CSS perspective transform on artwork only. The classic layout remains selectable. The optional Material 3-inspired styling uses lightweight tonal color mixing (not the full official Material color algorithm). Appearance preferences are saved locally; mobile and narrow layouts remain compact. Runtime visual checks on Windows and Android remain pending.

## Design systems
The desktop split layout now uses a compact transport dock with track artwork, progress, transport and modes in a grid. The classic player remains available. Material 3-inspired styling has distinct navigation destinations, surface roles, tonal controls, search fields and settings hierarchy. Liquid Glass uses static CSS highlights and optional bounded dock blur, with no SVG displacement filters. Blur is disabled by the adaptive quality fallback. The effect is a visual approximation, not physical refraction. Actual GPU/CPU measurements and runtime visual checks remain necessary.

The wide transport dock was reverted at user request: the split player again centers the track title beneath the waveform, with playback buttons and modes underneath. MD3 and glass styling remain. Frosted blur is limited to small transport buttons.

User correction: the centered lower controls now retain the original order (title, artist, waveform, transport, modes, next track). The existing perspective artwork and lyrics layout are unchanged. The experimental Liquid Glass theme and its controls were removed; existing glass-theme preferences fall back to Linea. Material 3 remains an inspired style. No audio or library changes in this patch.

Recommendation loading now supports cancellation without starting playback or replacing the existing feed. Already issued artwork requests may finish but are discarded. Particle rendering runs independently of the idle audio UI, adds eight modes and local appearance preferences, and uses bounded canvas resolution/count with adaptive quality. No player layout changes.

The waveform now uses a continuous rail and a smooth endpoint envelope with an exact playhead marker. Falling mascot particles reuse the existing cr.png sprite, are capped at 40 on desktop and 16 in lite mode, and respect the existing speed, size, opacity, wind and density settings. Mascot colors stay original. Shared frontend changes apply to Windows and Android.

Mascot particles have an independent size setting up to 1000%, with adaptive count limits and size-aware spawn margins. Recommendations now rank existing public source candidates using local artist/source preferences, listened duration and saves, with a personalization toggle and reset. This is a lightweight heuristic, not a global catalog or audio similarity service. Windows and Android share the implementation.

## Global catalog
MusicBrainz recording/artist/release-group searches, artist and album drill-down, pagination, and ListenBrainz similar-artist radio are implemented through bounded, allowlisted public API adapters with serialized requests and a small session cache. Catalog lookups do not need an API key. Playback inside Linea uses the existing YouTube Data API key and official embed; without a key, the catalog opens a YouTube Music search. No Metrolist code or unofficial stream extraction is included. Android native HTTP/fallback and Windows runtime still require live verification.

Catalog radio can now start a finite playlist of up to 25 distinct recordings. Matches in the local library are reused, other tracks are resolved through the official YouTube search only when selected, and automatic failure skipping stops after three consecutive failures. A new search does not alter the active radio. The feature still requires a user-provided YouTube API key for online tracks. No background work or release to main is performed.
