# Linea Rust desktop channel
The Rust source is built separately from Electron and Android. The public update trust anchor is docs/linea-rust-updater.pub. To build a matching release, set LINEA_RUST_UPDATER_PUBKEY to its text, then run cargo build --release --manifest-path src-tauri/Cargo.toml (default features, Windows x64 MSVC). Never use the update-e2e-qa feature for production.
The Rust channel uses signed manifests, fixed GitHub release asset names, and hash-bound rollback. The secret signing key is not part of this repository or the release. No user library or audio is bundled.
