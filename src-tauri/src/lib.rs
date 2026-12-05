use std::time::Duration;
use tauri_plugin_opener::OpenerExt;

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

// Never accept arbitrary network destinations or follow redirects.
fn lyrics_url(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw).map_err(|_| "Invalid URL".to_string())?;
    if raw.len() > 4096 || url.scheme() != "https"
        || url.host_str() != Some("lrclib.net")
        || url.port_or_known_default() != Some(443)
        || !url.username().is_empty() || url.password().is_some()
        || !matches!(url.path(), "/api/get" | "/api/search")
    {
        return Err("Unsupported lyrics request".into());
    }
    Ok(url)
}

#[tauri::command]
async fn lyrics_json(client: tauri::State<'_, reqwest::Client>, url: String) -> Result<serde_json::Value, String> {
    let mut res = client.get(lyrics_url(&url)?).send().await.map_err(|e| e.to_string())?;
    if res.status() == reqwest::StatusCode::NOT_FOUND { return Ok(serde_json::Value::Null); }
    if !res.status().is_success() { return Err(format!("LRCLIB: {}", res.status())); }
    const LIMIT: usize = 2 * 1024 * 1024;
    let mut bytes = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        if chunk.len() > LIMIT.saturating_sub(bytes.len()) { return Err("Response too large".into()); }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_music(app: tauri::AppHandle, query: String) -> Result<(), String> {
    let query: String = query.trim().chars().take(200).collect();
    let mut url = reqwest::Url::parse("https://music.youtube.com/").map_err(|e| e.to_string())?;
    if !query.is_empty() {
        url.set_path("/search");
        url.query_pairs_mut().append_pair("q", &query);
    }
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Linea-Rust-Preview/0.1")
        .build().expect("failed to initialize network client");
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(client)
        .invoke_handler(tauri::generate_handler![preview_info, lyrics_json, open_music])
        .run(tauri::generate_context!())
        .expect("failed to start Linea Tauri preview");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_lyrics_destination() {
        assert!(lyrics_url("https://lrclib.net/api/search?q=test").is_ok());
        assert!(lyrics_url("https://lrclib.net/api/get?track_name=test").is_ok());
        for url in ["http://lrclib.net/api/get", "https://lrclib.net.evil.example/api/get",
            "https://lrclib.net:8443/api/get", "https://user@lrclib.net/api/get",
            "https://lrclib.net/api/other", "https://127.0.0.1/api/get"] {
            assert!(lyrics_url(url).is_err(), "{url}");
        }
    }
}
