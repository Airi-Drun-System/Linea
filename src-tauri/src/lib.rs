#[derive(serde::Serialize)]
struct PreviewInfo {
    runtime: &'static str,
    version: &'static str,
    online_bridge: bool,
    separator: bool,
    native_overlay: bool,
}

#[tauri::command]
fn preview_info() -> PreviewInfo {
    PreviewInfo {
        runtime: "Tauri 2 / Rust",
        version: env!("CARGO_PKG_VERSION"),
        online_bridge: false,
        separator: false,
        native_overlay: false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![preview_info])
        .run(tauri::generate_context!())
        .expect("failed to start Linea Tauri preview");
}
