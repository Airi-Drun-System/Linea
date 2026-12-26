fn main() {
    println!("cargo:rerun-if-env-changed=LINEA_RUST_UPDATER_PUBKEY");
    println!("cargo:rerun-if-env-changed=LINEA_OWNER_RELEASE");
    if std::env::var("LINEA_OWNER_RELEASE").as_deref() == Ok("1") {
        let key = std::env::var("LINEA_RUST_UPDATER_PUBKEY")
            .expect("Owner release requires the pinned public updater key");
        assert!(!key.trim().is_empty(), "Owner release public updater key must not be empty");
    }
    tauri_build::build();
}
