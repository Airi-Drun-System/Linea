
use std::sync::atomic::{AtomicBool,Ordering};
use tauri::{AppHandle,Emitter,Manager,WindowEvent,WebviewWindow};
use tauri::menu::{Menu,MenuItem};
use tauri::tray::{TrayIconBuilder,TrayIconEvent,MouseButton,MouseButtonState};

#[derive(Default)]
pub struct TrayState { enabled:AtomicBool, quitting:AtomicBool }
fn available(app:&AppHandle)->bool { app.tray_by_id("linea").is_some() }
fn should_hide(app:&AppHandle)->bool { available(app)&&app.state::<TrayState>().enabled.load(Ordering::SeqCst) }
fn show(app:&AppHandle) { if let Some(w)=app.get_webview_window("main"){ let _=w.show();let _=w.unminimize();let _=w.set_focus(); } }
pub(crate) fn show_instance(app:&AppHandle){
    if !app.state::<TrayState>().quitting.load(Ordering::SeqCst){show(app);}
}
fn quit(app:&AppHandle){
    let state=app.state::<TrayState>();
    if state.quitting.swap(true,Ordering::SeqCst){return}
    // Save renderer playback progress via bounded handshake, even when hidden.
    if let Some(w)=app.get_webview_window("main"){let _=w.emit("ln-tray-exit",());}
    let handle=app.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_millis(1500));handle.exit(0);});
}
pub fn install(app:&AppHandle)->tauri::Result<()> {
    let open=MenuItem::with_id(app,"linea-open","Открыть Linea",true,None::<&str>)?;
    let exit=MenuItem::with_id(app,"linea-exit","Выйти из Linea",true,None::<&str>)?;
    let menu=Menu::with_items(app,&[&open,&exit])?;
    let icon=tauri::image::Image::new(include_bytes!("../../build/tray-icon.rgba"), 32, 32);
    TrayIconBuilder::with_id("linea").icon(icon).tooltip("Linea").menu(&menu)
      .show_menu_on_left_click(false)
      .on_menu_event(|app,event| match event.id().as_ref(){"linea-open"=>show(app),"linea-exit"=>quit(app),_=>{}})
      .on_tray_icon_event(|tray,event| if matches!(event,TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}|TrayIconEvent::DoubleClick{button:MouseButton::Left,..}){show(tray.app_handle());})
      .build(app)?;
    app.state::<TrayState>().enabled.store(true,Ordering::SeqCst);
    Ok(())
}
pub fn window_event(window:&tauri::Window,event:&WindowEvent){
    if window.label()!="main"{return}
    if let WindowEvent::CloseRequested{api,..}=event{
        if window.app_handle().state::<TrayState>().quitting.load(Ordering::SeqCst){return}
        api.prevent_close();
        if should_hide(window.app_handle()){if window.hide().is_err(){quit(window.app_handle());}}else{quit(window.app_handle())}
    }
}
#[tauri::command]
pub fn tray_prefs(window:WebviewWindow,enabled:bool)->Result<bool,String>{
    if window.label()!="main"{return Err("Invalid window".into())}
    let enabled=enabled&&available(window.app_handle());window.app_handle().state::<TrayState>().enabled.store(enabled,Ordering::SeqCst);Ok(enabled)
}
#[tauri::command]
pub fn tray_action(window:WebviewWindow,action:String)->Result<(),String>{
    if window.label()!="main"{return Err("Invalid window".into())}
    let app=window.app_handle();
    match action.as_str() {
      "min"=>if should_hide(app){window.hide().map_err(|e|e.to_string())?}else{window.minimize().map_err(|e|e.to_string())?},
      "open"=>show(app),
      "exit"=>quit(app),
      _=>return Err("Unknown tray action".into())
    }
    Ok(())
}
#[tauri::command]
pub fn tray_exit_ready(window:WebviewWindow)->Result<(),String>{
    let app=window.app_handle();
    if window.label()=="main"&&app.state::<TrayState>().quitting.load(Ordering::SeqCst){app.exit(0);Ok(())}else{Err("No pending exit".into())}
}
#[tauri::command]
pub fn tray_state(window:WebviewWindow)->Result<serde_json::Value,String>{
    if window.label()!="main"{return Err("Invalid window".into())}
    let app=window.app_handle();
    Ok(serde_json::json!({"available":available(app),"enabled":should_hide(app),"visible":window.is_visible().map_err(|e|e.to_string())?,"minimized":window.is_minimized().map_err(|e|e.to_string())?}))
}
