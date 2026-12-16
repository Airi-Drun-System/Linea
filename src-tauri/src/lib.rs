use std::time::Duration;
use tauri::{Emitter, Manager};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Mutex, atomic::{AtomicBool, Ordering}};
use tauri_plugin_opener::OpenerExt;

#[derive(serde::Serialize)]
struct PreviewInfo {
    runtime: &'static str,
    version: &'static str,
    online_bridge: bool,
    native_overlay: bool,
}

#[tauri::command]
fn preview_info() -> PreviewInfo {
    PreviewInfo {
        runtime: "Tauri 2 / Rust",
        version: env!("CARGO_PKG_VERSION"),
        online_bridge: true,
        native_overlay: true,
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

// The loopback server has no file access, IPC or arbitrary proxy routes.
// It serves only the two compiled player assets, on demand, on an ephemeral port.
#[derive(Default)]
struct BridgeServer(Mutex<Option<u16>>);

fn bridge_asset(path: &str) -> Option<(&'static str, &'static [u8])> {
    match path {
        "/player.html" => Some(("text/html; charset=utf-8", include_bytes!("../../src/bridge/player.html"))),
        "/player.js" => Some(("text/javascript; charset=utf-8", include_bytes!("../../src/bridge/player.js"))),
        _ => None,
    }
}

fn serve_bridge(mut stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(2)))?;
    stream.set_write_timeout(Some(Duration::from_secs(2)))?;
    let mut request = String::new();
    {
        let mut reader = BufReader::new((&mut stream).take(8192));
        if reader.read_line(&mut request)? == 0 { return Ok(()); }
        loop {
            let mut line = Vec::new();
            if reader.read_until(b'\n', &mut line)? == 0 || line == b"\r\n" || line == b"\n" { break; }
        }
    }
    let mut parts = request.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts.next().unwrap_or("");
    let asset = if method == "GET" { bridge_asset(path) } else { None };
    let (status, mime, body): (&str, &str, &[u8]) = match asset {
        Some((mime, bytes)) => ("200 OK", mime, bytes),
        None => ("404 Not Found", "text/plain", b"Not found"),
    };
    write!(stream, "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nConnection: close\r\n\r\n", status, mime, body.len())?;
    stream.write_all(body)
}

#[tauri::command]
fn bridge_url(state: tauri::State<'_, BridgeServer>) -> Result<String, String> {
    let mut port = state.0.lock().map_err(|_| "Player lock failed".to_string())?;
    if let Some(p) = *port { return Ok(format!("http://127.0.0.1:{p}/player.html")); }
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let p = listener.local_addr().map_err(|e| e.to_string())?.port();
    std::thread::Builder::new().name("linea-bridge".into()).spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = serve_bridge(stream);
        }
    }).map_err(|e| e.to_string())?;
    *port = Some(p);
    Ok(format!("http://127.0.0.1:{p}/player.html"))
}

fn checked_https(raw: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw).map_err(|_| "Invalid URL".to_string())?;
    if raw.len() > 4096 || url.scheme() != "https" || url.port_or_known_default() != Some(443)
        || !url.username().is_empty() || url.password().is_some() {
        return Err("Unsupported URL".into());
    }
    Ok(url)
}

fn media_url(kind: &str, raw: &str) -> Result<reqwest::Url, String> {
    let url = checked_https(raw)?;
    let host = url.host_str().unwrap_or("");
    let ok = match kind {
        "yt" => matches!(host, "youtube.com" | "www.youtube.com" | "music.youtube.com" | "m.youtube.com" | "youtu.be"),
        "sc" => matches!(host, "soundcloud.com" | "www.soundcloud.com" | "api.soundcloud.com" | "on.soundcloud.com"),
        _ => false,
    };
    if !ok { return Err("Unsupported media host".into()); }
    Ok(url)
}

async fn bounded_bytes(mut response: reqwest::Response, limit: usize) -> Result<Vec<u8>, String> {
    if !response.status().is_success() { return Err(format!("HTTP {}", response.status())); }
    if response.content_length().is_some_and(|n| n > limit as u64) { return Err("Response too large".into()); }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if chunk.len() > limit.saturating_sub(bytes.len()) { return Err("Response too large".into()); }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[tauri::command]
async fn net_oembed(client: tauri::State<'_, reqwest::Client>, kind: String, url: String) -> Result<serde_json::Value, String> {
    let media = media_url(&kind, &url)?;
    let endpoint = match kind.as_str() {
        "yt" => "https://www.youtube.com/oembed",
        "sc" => "https://soundcloud.com/oembed",
        _ => return Err("Unsupported provider".into()),
    };
    let mut api = reqwest::Url::parse(endpoint).map_err(|e| e.to_string())?;
    api.query_pairs_mut().append_pair("format", "json").append_pair("url", media.as_str());
    let response = client.get(api).send().await.map_err(|e| e.to_string())?;
    let bytes = bounded_bytes(response, 512 * 1024).await?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

#[tauri::command]
async fn net_img(client: tauri::State<'_, reqwest::Client>, url: String) -> Result<tauri::ipc::Response, String> {
    let url = checked_https(&url)?;
    let host = url.host_str().unwrap_or("");
    if host != "i.ytimg.com" && !(host.ends_with(".sndcdn.com") && host.matches('.').count() == 2) {
        return Err("Unsupported cover host".into());
    }
    let response = client.get(url).send().await.map_err(|e| e.to_string())?;
    if !response.headers().get(reqwest::header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("").starts_with("image/") {
        return Err("Not an image".into());
    }
    Ok(tauri::ipc::Response::new(bounded_bytes(response, 5_000_000).await?))
}

#[tauri::command]
async fn net_final(client: tauri::State<'_, reqwest::Client>, url: String) -> Result<String, String> {
    let mut url = media_url("sc", &url)?;
    for _ in 0..5 {
        if url.host_str() != Some("on.soundcloud.com") { return Ok(url.to_string()); }
        let response = client.get(url.clone()).send().await.map_err(|e| e.to_string())?;
        if !response.status().is_redirection() { return Err("Short link could not be resolved".into()); }
        let location = response.headers().get(reqwest::header::LOCATION).and_then(|v| v.to_str().ok()).ok_or("Missing redirect")?;
        url = media_url("sc", url.join(location).map_err(|e| e.to_string())?.as_str())?;
    }
    Err("Too many redirects".into())
}

#[tauri::command]
fn open_site(app: tauri::AppHandle, site: String, query: String) -> Result<(), String> {
    let base = match site.as_str() {
        "yt" => "https://www.youtube.com/",
        "sc" => "https://soundcloud.com/discover",
        "music" => "https://music.youtube.com/",
        _ => return Err("Unsupported provider".into()),
    };
    let mut url = reqwest::Url::parse(base).map_err(|e| e.to_string())?;
    let query: String = query.trim().chars().take(200).collect();
    if site == "music" && !query.is_empty() {
        url.set_path("/search");
        url.query_pairs_mut().append_pair("q", &query);
    }
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_track(app: tauri::AppHandle, kind: String, url: String) -> Result<(), String> {
    let url = media_url(&kind, &url)?;
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_lyrics_search(app: tauri::AppHandle, site: String, query: String) -> Result<(), String> {
    let target = match site.as_str() {
        "all" => "", "genius" => "site:genius.com", "musixmatch" => "site:musixmatch.com",
        "azlyrics" => "site:azlyrics.com", "ru" => "текст песни", "lrc" => "LRC",
        _ => return Err("Unknown search source".into()),
    };
    let query: String = query.trim().chars().take(400).collect();
    if query.is_empty() { return Ok(()); }
    let mut url = reqwest::Url::parse("https://www.google.com/search").map_err(|e| e.to_string())?;
    url.query_pairs_mut().append_pair("q", &format!("{} {} {}", query, if site == "ru" { "" } else { "lyrics" }, target));
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

fn catalog_url(raw: &str) -> Result<reqwest::Url,String> {
    let url=checked_https(raw)?;
    if url.fragment().is_some(){return Err("Unsupported catalog URL".into());}
    let ok=match url.host_str(){
        Some("musicbrainz.org")=>{
            let mut query=false;let mut fmt=false;
            matches!(url.path(),"/ws/2/recording"|"/ws/2/artist"|"/ws/2/release-group") &&
            url.query_pairs().all(|(k,v)|match k.as_ref(){
                "query"=>{query=!v.is_empty();query},
                "fmt"=>{fmt=v=="json";fmt},
                "limit"=>v.parse::<u32>().is_ok_and(|n|n>0&&n<=25),
                "offset"=>v.parse::<u32>().is_ok_and(|n|n<=500),
                _=>false,
            }) && query && fmt
        },
        Some("api.listenbrainz.org")=>{
            let id=url.path().strip_prefix("/1/lb-radio/artist/").unwrap_or("");
            id.len()==36 && id.bytes().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){b==b'-'}else{b.is_ascii_hexdigit()}) &&
            url.query()==Some("mode=medium&max_similar_artists=8&max_recordings_per_artist=2&pop_begin=0&pop_end=100")
        },
        _=>false,
    };
    if ok{Ok(url)}else{Err("Unsupported catalog URL".into())}
}
#[tauri::command]
async fn catalog_json(client:tauri::State<'_,reqwest::Client>,url:String)->Result<serde_json::Value,String>{
    let response=client.get(catalog_url(&url)?).header(reqwest::header::USER_AGENT,"Linea/0.1 (https://github.com/Airi-Drun-System/Linea)").send().await.map_err(|e|e.to_string())?;
    let bytes=bounded_bytes(response,2*1024*1024).await?;
    serde_json::from_slice(&bytes).map_err(|e|e.to_string())
}


#[derive(Default)]
struct OverlayState(Mutex<OverlayData>);

#[derive(Default, Clone, serde::Serialize)]
struct OverlayData {
    on: bool,
    move_mode: bool,
    positioned: bool,
    lyrics: serde_json::Value,
}

#[derive(serde::Deserialize)]
struct OverlayOptions {
    on: bool,
    #[serde(rename = "move")]
    move_mode: bool,
}

#[tauri::command]
async fn overlay_set(window: tauri::WebviewWindow, app: tauri::AppHandle, state: tauri::State<'_, OverlayState>, q: OverlayOptions) -> Result<(), String> {
    if window.label() != "main" { return Err("Not the main window".into()); }
    let overlay = app.get_webview_window("lyrics-overlay").ok_or("Overlay window unavailable")?;
    let data = {
        let mut data = state.0.lock().map_err(|_| "Overlay lock failed")?;
        data.on = q.on;
        data.move_mode = q.on && q.move_mode;
        if !q.on { data.lyrics = serde_json::Value::Null; }
        data.clone()
    };
    if !data.on {
        overlay.hide().map_err(|e| e.to_string())?;
        return Ok(());
    }
    if !data.positioned {
        if let Ok(Some(m)) = window.current_monitor() {
            if let Ok(size) = overlay.outer_size() {
                let x = m.position().x + (m.size().width as i32 - size.width as i32).max(0) / 2;
                let y = m.position().y + (m.size().height as i32 - size.height as i32 - 80).max(0);
                if overlay.set_position(tauri::PhysicalPosition::new(x, y)).is_ok() {
                    state.0.lock().map_err(|_| "Overlay lock failed")?.positioned = true;
                }
            }
        }
    }
    overlay.set_ignore_cursor_events(!data.move_mode).map_err(|e| e.to_string())?;
    overlay.set_focusable(data.move_mode).map_err(|e| e.to_string())?;
    overlay.show().map_err(|e| e.to_string())?;
    app.emit_to("lyrics-overlay", "linea-overlay-move", data.move_mode).map_err(|e| e.to_string())?;
    if !data.lyrics.is_null() {
        app.emit_to("lyrics-overlay", "linea-overlay-state", data.lyrics).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn overlay_state(window: tauri::WebviewWindow, app: tauri::AppHandle, state: tauri::State<'_, OverlayState>, st: serde_json::Value) -> Result<(), String> {
    if window.label() != "main" { return Err("Not the main window".into()); }
    if !st.is_object() || st.to_string().len() > 32768 { return Err("Invalid overlay state".into()); }
    {
        let mut data = state.0.lock().map_err(|_| "Overlay lock failed")?;
        if !data.on { return Ok(()); }
        data.lyrics = st.clone();
    }
    app.emit_to("lyrics-overlay", "linea-overlay-state", st).map_err(|e| e.to_string())
}

#[tauri::command]
fn overlay_snapshot(window: tauri::WebviewWindow, state: tauri::State<'_, OverlayState>) -> Result<OverlayData, String> {
    if window.label() != "lyrics-overlay" { return Err("Not the overlay window".into()); }
    Ok(state.0.lock().map_err(|_| "Overlay lock failed")?.clone())
}

#[cfg(windows)]
#[tauri::command]
async fn global_keys(window: tauri::WebviewWindow, app: tauri::AppHandle, on: bool) -> Result<bool, String> {
    use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};
    if window.label() != "main" { return Err("Not the main window".into()); }
    let keys = app.global_shortcut();
    if !on {
        keys.unregister_all().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    let mut ok = true;
    for (code, payload) in [
        (Code::ArrowLeft, serde_json::json!(-1)),
        (Code::ArrowRight, serde_json::json!(1)),
        (Code::PageDown, serde_json::json!("play")),
        (Code::PageUp, serde_json::json!("pause")),
    ] {
        let shortcut = Shortcut::new(None, code);
        if keys.is_registered(shortcut) { continue; }
        if keys.on_shortcut(shortcut, move |app, _, event| {
            if event.state() == ShortcutState::Pressed {
                let _ = app.emit_to("main", "linea-global-key", payload.clone());
            }
        }).is_err() { ok = false; }
    }
    Ok(ok)
}

#[cfg(not(windows))]
#[tauri::command]
async fn global_keys(_on: bool) -> bool { false }


#[derive(Default)]
struct TrayPrefs(AtomicBool);

#[tauri::command]
fn tray_prefs(window: tauri::WebviewWindow, state: tauri::State<'_, TrayPrefs>, tray: bool) -> Result<(), String> {
    if window.label() != "main" { return Err("Not the main window".into()); }
    state.0.store(tray, Ordering::Relaxed);
    Ok(())
}

#[cfg(windows)]
fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg(windows)]
fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let open = MenuItem::with_id(app, "open", "Открыть Linea", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Играть / пауза", true, None::<&str>)?;
    let previous = MenuItem::with_id(app, "previous", "Предыдущая песня", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "Следующая песня", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выйти из Linea", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &toggle, &previous, &next, &quit])?;
    let mut builder = TrayIconBuilder::with_id("linea")
        .tooltip("Linea")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            match event.id().as_ref() {
                "open" => show_main(app),
                "toggle" => { let _ = app.emit_to("main", "linea-global-key", "toggle"); }
                "previous" => { let _ = app.emit_to("main", "linea-global-key", -1); }
                "next" => { let _ = app.emit_to("main", "linea-global-key", 1); }
                "quit" => app.exit(0),
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() { builder = builder.icon(icon.clone()); }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Linea-Rust-Preview/0.1")
        .build().expect("failed to initialize network client");
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main(app);
            let _ = app.emit_to("main", "linea-global-key", "already");
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            setup_tray(app)?;
            Ok(())
        });
    builder
        .plugin(tauri_plugin_opener::init())
        .manage(client)
        .manage(BridgeServer::default())
        .manage(OverlayState::default())
        .manage(TrayPrefs::default())
        .on_window_event(|window, event| {
            if window.label() != "main" { return; }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<TrayPrefs>().0.load(Ordering::Relaxed) {
                    if window.hide().is_ok() { api.prevent_close(); }
                }
            } else if matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![preview_info, lyrics_json, open_music, bridge_url, net_oembed, net_img, net_final, open_site, open_track, open_lyrics_search, catalog_json, overlay_set, overlay_state, overlay_snapshot, global_keys, tray_prefs])
        .run(tauri::generate_context!())
        .expect("failed to start Linea Tauri preview");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_media_and_bridge() {
        assert!(bridge_asset("/player.html").is_some());
        assert!(bridge_asset("/player.js").is_some());
        assert!(bridge_asset("/../package.json").is_none());
        assert!(media_url("yt", "https://music.youtube.com/watch?v=test").is_ok());
        assert!(media_url("sc", "https://soundcloud.com/artist/track").is_ok());
        assert!(media_url("yt", "https://youtube.com.evil.example/watch").is_err());
        assert!(media_url("sc", "https://127.0.0.1/").is_err());
        assert!(media_url("sc", "https://soundcloud.com:1234/").is_err());
    }
    #[test]
    fn restrict_catalog_destination(){
        assert!(catalog_url("https://musicbrainz.org/ws/2/recording?query=test&fmt=json&limit=25&offset=0").is_ok());
        assert!(catalog_url("https://musicbrainz.org.evil.example/ws/2/recording?query=test&fmt=json").is_err());
        assert!(catalog_url("https://musicbrainz.org/ws/2/recording?query=test&fmt=json&limit=1000").is_err());
    }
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
