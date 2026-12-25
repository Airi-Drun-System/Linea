use std::{fs::{self,File,OpenOptions},io::{Read,Seek,SeekFrom},path::PathBuf,sync::Mutex};
use serde::{Deserialize,Serialize};
use sha2::{Digest,Sha256};
const MAX:u64=512*1024*1024*1024;
const CHUNK:u64=512*1024;
#[derive(Clone,Debug,Deserialize,Serialize)]
struct Manifest{
    schema:u32,id:String,size:u64,sha256:String,filename:String,created:u64
}
#[derive(Default)]
pub struct MigrationState(Mutex<Option<(Manifest,File)>>);
#[derive(Deserialize)]
struct StoragePointer {schema:u32,root:PathBuf}
pub(crate) fn selected_storage()->Result<Option<PathBuf>,String>{
    if std::env::var_os("LINEA_MIGRATION_QA_DIR").is_some(){return Ok(None)}
    let p=std::env::var_os("APPDATA").ok_or("No application-data directory")?;
    let pointer=PathBuf::from(p).join("Linea-Rust-Storage.json");
    if !pointer.exists(){return Ok(None)}
    let meta=fs::symlink_metadata(&pointer).map_err(|e|e.to_string())?;
    if !meta.is_file()||meta.file_type().is_symlink()||meta.len()>16384{return Err("Invalid Linea storage pointer".into())}
    let x:StoragePointer=serde_json::from_slice(&fs::read(&pointer).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
    if x.schema!=1||!x.root.is_absolute()||x.root.file_name().and_then(|n|n.to_str())!=Some("Linea-Rust-Data"){return Err("Unsafe Linea storage root".into())}
    let root=x.root.canonicalize().map_err(|e|e.to_string())?;
    if fs::symlink_metadata(&x.root).map_err(|e|e.to_string())?.file_type().is_symlink(){return Err("Unsafe Linea storage link".into())}
    let owner=fs::read(root.join("linea-storage.json")).map_err(|e|e.to_string())?;
    if owner.len()>16384{return Err("Invalid Linea storage owner".into())}
    let owner:serde_json::Value=serde_json::from_slice(&owner).map_err(|e|e.to_string())?;
    if owner["schema"]!=1||owner["owner"]!="Linea Rust storage"{return Err("Unrecognized Linea storage".into())}
    for n in ["handoff","profile"]{
      let child=root.join(n);let m=fs::symlink_metadata(&child).map_err(|e|e.to_string())?;
      if !m.is_dir()||m.file_type().is_symlink()||child.canonicalize().map_err(|e|e.to_string())?.parent()!=Some(root.as_path()){return Err("Unsafe Linea storage subdirectory".into())}
    }
    Ok(Some(root))
}
pub fn configure_profile()->Result<(),String>{
    if let Some(root)=selected_storage()?{
        // Set before Tauri/WebView2 creates any threads or windows. This is a process-local setting.
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER",root.join("profile"));
    }
    Ok(())
}
fn root()->Result<PathBuf,String>{
    if let Some(p)=std::env::var_os("LINEA_MIGRATION_QA_DIR"){return Ok(PathBuf::from(p))}
    if let Some(p)=selected_storage()?{return Ok(p.join("handoff"))}
    let p=std::env::var_os("APPDATA").ok_or("No application-data directory")?;
    Ok(PathBuf::from(p).join("Linea-Rust-Migration"))
}
#[cfg(windows)]
fn free_bytes(path:&std::path::Path)->Result<u64,String>{
    use std::os::windows::ffi::OsStrExt;
    #[link(name="kernel32")]
    extern "system" {fn GetDiskFreeSpaceExW(path:*const u16,available:*mut u64,total:*mut u64,total_free:*mut u64)->i32;}
    let wide:Vec<u16>=path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let mut n=0;let ok=unsafe{GetDiskFreeSpaceExW(wide.as_ptr(),&mut n,std::ptr::null_mut(),std::ptr::null_mut())};
    if ok==0{Err(std::io::Error::last_os_error().to_string())}else{Ok(n)}
}
fn valid_hex(s:&str,n:usize)->bool{s.len()==n&&s.bytes().all(|b|b.is_ascii_hexdigit())}
fn find_manifest()->Result<Option<(Manifest,PathBuf)>,String>{
    let root=root()?;
    if !root.exists(){return Ok(None)}
    let canonical=root.canonicalize().map_err(|e|e.to_string())?;
    let mut dirs=Vec::new();
    for entry in fs::read_dir(&root).map_err(|e|e.to_string())?{
        let e=entry.map_err(|e|e.to_string())?;
        let name=e.file_name().to_string_lossy().into_owned();
        if !name.starts_with("ready-")||!valid_hex(&name[6..],32)||!e.file_type().map_err(|e|e.to_string())?.is_dir(){continue}
        let p=e.path();if !p.canonicalize().map_err(|e|e.to_string())?.starts_with(&canonical){continue}
        let modified=e.metadata().and_then(|m|m.modified()).ok();dirs.push((modified,name,p));
    }
    dirs.sort_by(|a,b|b.0.cmp(&a.0).then_with(||b.1.cmp(&a.1)));
    let Some((_,name,dir))=dirs.into_iter().next() else{return Ok(None)};
    let mf=dir.join("manifest.json");let data=dir.join("library.linea");
    for p in [&mf]{let meta=fs::symlink_metadata(p).map_err(|e|e.to_string())?;if !meta.is_file()||meta.file_type().is_symlink()||!p.canonicalize().map_err(|e|e.to_string())?.starts_with(&canonical){return Err("Unsafe migration file".into())}}
    if fs::metadata(&mf).map_err(|e|e.to_string())?.len()>65536{return Err("Migration manifest too large".into())}
    let m:Manifest=serde_json::from_slice(&fs::read(&mf).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
    if m.schema!=1||m.id!=name[6..]||m.filename!="library.linea"||m.size<1||m.size>MAX||!valid_hex(&m.sha256,64){return Err("Invalid migration manifest".into())}
    Ok(Some((m,data)))
}
fn locate()->Result<Option<(Manifest,File)>,String>{
    let Some((m,data))=find_manifest()? else{return Ok(None)};
    #[cfg(windows)] if let Some(root)=selected_storage()?{let reserve=(m.size/10).max(256*1024*1024);if free_bytes(&root.join("profile"))?<m.size.saturating_add(reserve){return Err("Insufficient space in target profile; original migration source retained".into())}}
    let meta=fs::symlink_metadata(&data).map_err(|e|e.to_string())?;
    if !meta.is_file()||meta.file_type().is_symlink()||!data.canonicalize().map_err(|e|e.to_string())?.starts_with(root()?.canonicalize().map_err(|e|e.to_string())?){return Err("Unsafe migration payload".into())}
    let mut opt=OpenOptions::new();opt.read(true);
    #[cfg(windows)]{use std::os::windows::fs::OpenOptionsExt;opt.share_mode(1);}
    let mut f=opt.open(&data).map_err(|e|e.to_string())?;
    if f.metadata().map_err(|e|e.to_string())?.len()!=m.size{return Err("Migration file is incomplete".into())}
    let mut hash=Sha256::new();let mut b=vec![0u8;CHUNK as usize];let mut count=0u64;
    loop{let n=f.read(&mut b).map_err(|e|e.to_string())?;if n==0{break}hash.update(&b[..n]);count+=n as u64;}
    if count!=m.size||hash.finalize().iter().map(|b|format!("{b:02x}")).collect::<String>()!=m.sha256.to_ascii_lowercase(){return Err("Migration checksum mismatch".into())}
    f.seek(SeekFrom::Start(0)).map_err(|e|e.to_string())?;Ok(Some((m,f)))
}
#[tauri::command]
pub fn migration_probe()->Result<Option<serde_json::Value>,String>{
    find_manifest()?.map(|(m,_)|serde_json::to_value(m).map_err(|e|e.to_string())).transpose()
}
#[tauri::command]
pub async fn migration_open(state:tauri::State<'_,MigrationState>)->Result<Option<serde_json::Value>,String>{
    let item=tauri::async_runtime::spawn_blocking(locate).await.map_err(|e|e.to_string())??;
    let mut guard=state.0.lock().map_err(|_|"Migration lock failed")?;
    *guard=item;
    guard.as_ref().map(|(m,_)|serde_json::to_value(m).map_err(|e|e.to_string())).transpose()
}
#[tauri::command]
pub fn migration_read(state:tauri::State<'_,MigrationState>,id:String,offset:u64,len:u64)->Result<tauri::ipc::Response,String>{
    let mut guard=state.0.lock().map_err(|_|"Migration lock failed")?;
    let Some((m,f))=guard.as_mut() else{return Err("Migration not verified".into())};
    if m.id!=id||len==0||len>CHUNK||offset.checked_add(len).is_none_or(|n|n>m.size){return Err("Invalid migration read".into())}
    let mut bytes=vec![0;len as usize];f.seek(SeekFrom::Start(offset)).map_err(|e|e.to_string())?;f.read_exact(&mut bytes).map_err(|e|e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
pub fn migration_close(state:tauri::State<'_,MigrationState>)->Result<(),String>{
    *state.0.lock().map_err(|_|"Migration lock failed")?=None;Ok(())
}
fn sha_file(path:&std::path::Path)->Result<String,String>{
    let mut f=File::open(path).map_err(|e|e.to_string())?;
    let mut hash=Sha256::new();let mut bytes=vec![0u8;CHUNK as usize];
    loop{let n=f.read(&mut bytes).map_err(|e|e.to_string())?;if n==0{break}hash.update(&bytes[..n]);}
    Ok(hash.finalize().iter().map(|b|format!("{b:02x}")).collect::<String>())
}
fn exe_identity()->Result<(PathBuf,String),String>{
    let exe=std::env::current_exe().and_then(|p|p.canonicalize()).map_err(|e|e.to_string())?;
    let hash=sha_file(&exe)?;Ok((exe,hash))
}
fn receipt_location(id:&str,exe_hash:&str)->Result<PathBuf,String>{
    if !valid_hex(id,32)||!valid_hex(exe_hash,64){return Err("Invalid transition receipt ID".into())}
    Ok(root()?.join(format!("transition-{id}-{}.json",&exe_hash[..12])))
}
fn read_receipt(id:&str,exe:&std::path::Path,hash:&str,snapshot_sha:&str)->Result<Option<serde_json::Value>,String>{
    let p=receipt_location(id,hash)?;
    if !p.exists(){return Ok(None)}
    let meta=fs::symlink_metadata(&p).map_err(|e|e.to_string())?;
    if !meta.is_file()||meta.file_type().is_symlink()||meta.len()>65536{return Err("Unsafe transition receipt".into())}
    let v:serde_json::Value=serde_json::from_slice(&fs::read(&p).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
    if v["schema"]==1&&v["verified"]==true&&v["migrationId"]==id&&v["snapshotSha256"]==snapshot_sha&&v["rustExeSha256"]==hash&&v["rustExePath"].as_str().is_some_and(|x|PathBuf::from(x)==exe)&&v["sourceSongs"]==v["verifiedSongs"]&&v["sourceBgs"]==v["verifiedBgs"]{Ok(Some(v))}else{Ok(None)}
}
#[tauri::command]
pub fn migration_receipt(id:String)->Result<Option<serde_json::Value>,String>{
    let Some((m,_))=find_manifest()? else{return Ok(None)};
    if m.id!=id{return Ok(None)}
    let(exe,hash)=exe_identity()?;read_receipt(&id,&exe,&hash,&m.sha256)
}
#[tauri::command]
pub fn migration_confirm(state:tauri::State<'_,MigrationState>,id:String,verified_songs:u64,verified_bgs:u64,verified_bytes:u64)->Result<serde_json::Value,String>{
    use std::io::{BufRead,BufReader,Write};
    let mut guard=state.0.lock().map_err(|_|"Migration lock failed")?;
    let Some((m,f))=guard.as_mut() else{return Err("Migration payload not verified".into())};
    if m.id!=id{return Err("Migration ID mismatch".into())}
    f.seek(SeekFrom::Start(0)).map_err(|e|e.to_string())?;
    let mut header=Vec::new();let n=BufReader::new((&mut *f).take(16*1024*1024)).read_until(b'\n',&mut header).map_err(|e|e.to_string())?;
    if n==0||header.last()!=Some(&b'\n'){return Err("Invalid migration header".into())}
    let h:serde_json::Value=serde_json::from_slice(&header).map_err(|e|e.to_string())?;
    let songs=h["songs"].as_array().ok_or("Missing song records")?;let bgs=h["bgs"].as_array().ok_or("Missing background records")?;
    let expected_bytes:u64=songs.iter().chain(bgs.iter()).filter_map(|r|r["blob"]["n"].as_u64()).try_fold(0u64,|a,b|a.checked_add(b)).ok_or("Migration byte count overflow")?;
    if songs.len() as u64!=verified_songs||bgs.len() as u64!=verified_bgs||expected_bytes!=verified_bytes{return Err("Persistent target verification totals differ".into())}
    let(exe,hash)=exe_identity()?;
    if let Some(v)=read_receipt(&m.id,&exe,&hash,&m.sha256)?{return Ok(v)}
    let profile=if let Some(p)=selected_storage()?{p.join("profile")}else{PathBuf::from(std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").ok_or("No isolated runtime profile")?)};
    let profile=profile.canonicalize().map_err(|e|e.to_string())?;
    let path=receipt_location(&m.id,&hash)?;
    let value=serde_json::json!({"schema":1,"verified":true,"migrationId":m.id,"snapshotSha256":m.sha256,"sourceSongs":songs.len(),"verifiedSongs":verified_songs,"sourceBgs":bgs.len(),"verifiedBgs":verified_bgs,"verifiedBytes":verified_bytes,"rustExePath":exe,"rustExeSha256":hash,"profilePath":profile,"receiptPath":path,"completedAt":std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_millis()});
    let tmp=path.with_extension(format!("pending-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos()));
    let mut out=OpenOptions::new().write(true).create_new(true).open(&tmp).map_err(|e|e.to_string())?;
    out.write_all(&serde_json::to_vec_pretty(&value).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;out.sync_all().map_err(|e|e.to_string())?;drop(out);
    fs::rename(&tmp,&path).map_err(|e|e.to_string())?;Ok(value)
}
#[cfg(windows)]
fn set_app_id(id:&str)->Result<(),String>{
    #[link(name="shell32")]extern "system"{fn SetCurrentProcessExplicitAppUserModelID(id:*const u16)->i32;}
    let w:Vec<u16>=id.encode_utf16().chain(std::iter::once(0)).collect();
    let hr=unsafe{SetCurrentProcessExplicitAppUserModelID(w.as_ptr())};if hr<0{Err(format!("AppUserModelID HRESULT {hr:#x}"))}else{Ok(())}
}
// This runs before Tauri builds a window. Generic Preview never claims the Electron ID;
// only the separately approved local marker plus matching verified receipt enables it.
pub fn configure_app_identity()->Result<(),String>{
    #[cfg(windows)]{
        let marker=root()?.join("pin-transition.json");let mut id="com.vegasdev.linea.rustpreview";
        if marker.exists(){
            let take=(||->Result<bool,String>{
              let meta=fs::symlink_metadata(&marker).map_err(|e|e.to_string())?;
              if !meta.is_file()||meta.file_type().is_symlink()||meta.len()>65536{return Ok(false)}
              let v:serde_json::Value=serde_json::from_slice(&fs::read(&marker).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
              if v["schema"]!=1||v["approved"]!=true||v["appId"]!="com.vegasdev.linea"{return Ok(false)}
              let Some(mid)=v["migrationId"].as_str() else{return Ok(false)};
              let Some(sha)=v["snapshotSha256"].as_str() else{return Ok(false)};
              let(exe,hash)=exe_identity()?;
              if v["rustExeSha256"]!=hash||!v["rustExePath"].as_str().is_some_and(|p|PathBuf::from(p).canonicalize().ok()==Some(exe.clone())){return Ok(false)}
              Ok(read_receipt(mid,&exe,&hash,sha)?.is_some())
            })();
            if take==Ok(true){id="com.vegasdev.linea";}
        }
        set_app_id(id)?;
    }
    Ok(())
}
#[tauri::command]
pub fn pin_identity()->Result<serde_json::Value,String>{
    #[cfg(windows)]{
        #[link(name="shell32")]extern "system"{fn GetCurrentProcessExplicitAppUserModelID(p:*mut *mut u16)->i32;}
        #[link(name="ole32")]extern "system"{fn CoTaskMemFree(p:*mut std::ffi::c_void);}
        let mut p=std::ptr::null_mut();let hr=unsafe{GetCurrentProcessExplicitAppUserModelID(&mut p)};
        if hr<0||p.is_null(){return Err("No explicit app identity".into())}
        let mut len=0;while unsafe{*p.add(len)}!=0{len+=1;}
        let id=String::from_utf16_lossy(unsafe{std::slice::from_raw_parts(p,len)});unsafe{CoTaskMemFree(p.cast())};
        return Ok(serde_json::json!({"appId":id,"pid":std::process::id(),"exePath":std::env::current_exe().map_err(|e|e.to_string())?}))
    }
    #[cfg(not(windows))]{Ok(serde_json::json!({"appId":null}))}
}

#[tauri::command]
pub fn colonization_track(window:tauri::WebviewWindow)->Result<tauri::ipc::Response,String>{
    let url=window.url().map_err(|e|e.to_string())?;
    if window.label()!="main" || !matches!((url.scheme(),url.host_str()),("http",Some("tauri.localhost"))|("https",Some("tauri.localhost"))|("tauri",Some("localhost"))){return Err("Untrusted media request".into())}
    let base=selected_storage()?.ok_or("No verified local storage")?.join("profile");
    for (name,tag) in [("colonization-anthem.mp3",1u8),("colonization-anthem.mp4",2u8)]{
        let p=base.join(name);let Ok(m)=fs::symlink_metadata(&p) else{continue};
        if !m.is_file()||m.file_type().is_symlink()||m.len()==0||m.len()>32*1024*1024{continue}
        if p.canonicalize().map_err(|e|e.to_string())?.parent()!=Some(base.as_path()){continue}
        let mut bytes=vec![tag];
        File::open(p).map_err(|e|e.to_string())?.take(m.len()+1).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
        if bytes.len() as u64==m.len()+1{return Ok(tauri::ipc::Response::new(bytes))}
    }
    Err("Local anthem unavailable".into())
}
