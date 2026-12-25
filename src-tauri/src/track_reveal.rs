use sha2::{Digest,Sha256};
use std::{fs::{self,File,OpenOptions},io::{Read,Write},path::{Path,PathBuf},sync::Mutex,time::{SystemTime,UNIX_EPOCH}};
use tauri::{Manager,State};
use tauri_plugin_opener::OpenerExt;

const CHUNK: usize=256*1024;
const MAX_BYTES:u64=1024*1024*1024;
const EXTENSIONS:&[&str]=&["mp3","wav","ogg","opus","flac","m4a","aac","mp4","webm","mov","mkv"];
fn valid_id(s:&str)->bool{!s.is_empty()&&s.len()<=96&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-')}
fn media_ext(ext:&str,mime:&str)->bool{
    if !EXTENSIONS.contains(&ext){return false}
    match mime{
        ""|"application/octet-stream"=>true,
        "audio/mpeg"|"audio/mp3"=>ext=="mp3",
        "audio/wav"|"audio/x-wav"|"audio/wave"|"audio/vnd.wave"=>ext=="wav",
        "audio/ogg"|"application/ogg"=>matches!(ext,"ogg"|"opus"),
        "audio/opus"=>ext=="opus",
        "audio/flac"|"audio/x-flac"=>ext=="flac",
        "audio/mp4"|"audio/x-m4a"=>matches!(ext,"m4a"|"mp4"),
        "audio/aac"|"audio/x-aac"=>ext=="aac",
        "video/mp4"=>ext=="mp4",
        "audio/webm"|"video/webm"=>ext=="webm",
        "video/quicktime"=>ext=="mov",
        "audio/x-matroska"|"video/x-matroska"=>ext=="mkv",
        _=>false
    }
}
fn stem(s:&str)->String{
    let result:String=s.chars().filter(|c|!c.is_control()).map(|c|if matches!(c,'<'|'>'|':'|'"'|'/'|'\\'|'|'|'?'|'*'){'_'}else{c}).take(78).collect();
    let t=result.trim().trim_matches('.').trim();
    if t.is_empty(){return "Track".into()}
    // Prefix prevents DOS-reserved device names (including CON.mp3 and NUL).
    format!("Track - {t}")
}
fn checked_dir(parent:&Path,name:&str)->Result<PathBuf,String>{
    let p=parent.join(name);
    match fs::create_dir(&p){Ok(())=>{},Err(e) if e.kind()==std::io::ErrorKind::AlreadyExists=>{},Err(e)=>return Err(e.to_string())}
    let meta=fs::symlink_metadata(&p).map_err(|e|e.to_string())?;
    let real=p.canonicalize().map_err(|e|e.to_string())?;
    if !meta.is_dir()||meta.file_type().is_symlink()||real.parent()!=Some(parent){return Err("Unsafe library directory".into())}
    Ok(real)
}
fn library_dir(app:&tauri::AppHandle)->Result<PathBuf,String>{
    let root=if let Some(p)=crate::migration::selected_storage()?{p}else{
        let p=app.path().app_data_dir().map_err(|e|e.to_string())?;
        fs::create_dir_all(&p).map_err(|e|e.to_string())?;
        p
    };
    let root=root.canonicalize().map_err(|e|e.to_string())?;
    checked_dir(&root,"Music files")
}
fn digest_file(p:&Path,expected:u64)->Result<Option<String>,String>{
    let meta=fs::symlink_metadata(p).map_err(|e|e.to_string())?;
    let real=p.canonicalize().map_err(|e|e.to_string())?;
    if meta.file_type().is_symlink()||!meta.is_file()||real!=p{return Err("Unsafe existing file".into())}
    if meta.len()!=expected{return Ok(None)}
    let mut f=File::open(p).map_err(|e|e.to_string())?;
    let mut hash=Sha256::new();let mut n=0u64;let mut b=vec![0u8;CHUNK];
    loop{let count=f.read(&mut b).map_err(|e|e.to_string())?;if count==0{break}n+=count as u64;if n>expected{return Ok(None)}hash.update(&b[..count]);}
    Ok(if n==expected{Some(hash.finalize().iter().map(|b|format!("{b:02x}")).collect::<String>())}else{None})
}
fn checked_file(p:&Path,dir:&Path,size:u64)->Result<PathBuf,String>{
    let meta=fs::symlink_metadata(p).map_err(|e|e.to_string())?;
    let real=p.canonicalize().map_err(|e|e.to_string())?;
    if !meta.is_file()||meta.file_type().is_symlink()||real.parent()!=Some(dir)||meta.len()!=size||real!=p{return Err("Track file missing or unsafe".into())}
    Ok(real)
}
struct Pending{ id:String,dir:PathBuf,temp:PathBuf,stem:String,ext:String,expected:u64,written:u64,file:Option<File>,hash:Sha256,done:bool }
impl Drop for Pending{
    fn drop(&mut self){self.file.take();if !self.done && self.temp.parent()==Some(self.dir.as_path()) {let _=fs::remove_file(&self.temp);}}
}
impl Pending{
    fn begin(root:&Path,id:String,name:&str,ext:&str,mime:&str,size:u64)->Result<Self,String>{
        if !valid_id(&id)||size==0||size>MAX_BYTES||!media_ext(ext,mime){return Err("Unsupported track data".into())}
        let dir=checked_dir(root,&format!("track-{id}"))?;
        let nonce=SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
        let temp=dir.join(format!("export-{nonce}.part"));let file=OpenOptions::new().write(true).create_new(true).open(&temp).map_err(|e|e.to_string())?;
        Ok(Self{id,dir,temp,stem:stem(name),ext:ext.into(),expected:size,written:0,file:Some(file),hash:Sha256::new(),done:false})
    }
    fn write(&mut self,id:&str,offset:u64,bytes:&[u8])->Result<(),String>{
        if id!=self.id||offset!=self.written||bytes.is_empty()||bytes.len()>CHUNK||offset.checked_add(bytes.len() as u64).is_none_or(|n|n>self.expected){return Err("Invalid track chunk".into())}
        self.file.as_mut().ok_or("Transfer closed")?.write_all(bytes).map_err(|e|e.to_string())?;
        self.hash.update(bytes);self.written+=bytes.len() as u64;Ok(())
    }
    fn finish(mut self,id:&str)->Result<(PathBuf,bool),String>{
        if id!=self.id||self.written!=self.expected{return Err("Local track transfer incomplete".into())}
        let file=self.file.take().ok_or("Transfer closed")?;file.sync_all().map_err(|e|e.to_string())?;drop(file);
        checked_file(&self.temp,&self.dir,self.expected)?;
        let hash=self.hash.clone().finalize().iter().map(|b|format!("{b:02x}")).collect::<String>();
        for n in 0..32{
            let suffix=if n==0{String::new()}else{format!(" ({n})")};
            let candidate=self.dir.join(format!("{} - {}{}.{}",self.stem,&hash[..16],suffix,self.ext));
            match fs::symlink_metadata(&candidate){
                Ok(_)=>{if digest_file(&candidate,self.expected)?.as_deref()==Some(&hash){return Ok((checked_file(&candidate,&self.dir,self.expected)?,true))}},
                Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{
                    // Atomic no-clobber link (same volume); never overwrite an external edit.
                    match fs::hard_link(&self.temp,&candidate){
                        Ok(())=>{let path=checked_file(&candidate,&self.dir,self.expected)?;return Ok((path,false))}
                        Err(e) if e.kind()==std::io::ErrorKind::AlreadyExists=>{},
                        Err(e)=>return Err(e.to_string()),
                    }
                },
                Err(e)=>return Err(e.to_string())
            }
        }
        Err("Too many existing edited copies".into())
    }
}
#[derive(Default)]pub struct TrackReveal(Mutex<Option<Pending>>);
#[tauri::command]
pub fn track_reveal_begin(app:tauri::AppHandle,state:State<'_,TrackReveal>,id:String,name:String,ext:String,mime:String,size:u64)->Result<(),String>{
    let mut g=state.0.lock().map_err(|_|"Track lock failed")?;
    if g.is_some(){return Err("Another track is being prepared".into())}
    *g=Some(Pending::begin(&library_dir(&app)?,id,&name,&ext,&mime,size)?);Ok(())
}
#[tauri::command]
pub fn track_reveal_chunk(state:State<'_,TrackReveal>,id:String,offset:u64,bytes:Vec<u8>)->Result<(),String>{
    state.0.lock().map_err(|_|"Track lock failed")?.as_mut().ok_or("Track transfer missing")?.write(&id,offset,&bytes)
}
#[tauri::command]
pub fn track_reveal_cancel(state:State<'_,TrackReveal>,id:String)->Result<(),String>{
    let mut g=state.0.lock().map_err(|_|"Track lock failed")?;
    if g.as_ref().is_some_and(|p|p.id==id){g.take();}Ok(())
}
#[derive(serde::Serialize)]pub struct RevealResult{reused:bool}
#[tauri::command]
pub async fn track_reveal_finish(app:tauri::AppHandle,state:State<'_,TrackReveal>,id:String)->Result<RevealResult,String>{
    let pending={let mut g=state.0.lock().map_err(|_|"Track lock failed")?;if !g.as_ref().is_some_and(|p|p.id==id){return Err("Track transfer missing".into())}g.take().unwrap()};
    let (path,reused)=tauri::async_runtime::spawn_blocking(move||pending.finish(&id)).await.map_err(|e|e.to_string())??;
    app.opener().reveal_item_in_dir(&path).map_err(|e|e.to_string())?;
    Ok(RevealResult{reused})
}
#[cfg(test)]mod tests{
    use super::*;
    fn fixture()->PathBuf{
      let p=std::env::temp_dir().join(format!("linea-reveal-test-{}-{}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
      fs::create_dir(&p).unwrap();p.canonicalize().unwrap()
    }
    #[test]fn real_file_bytes_reuse_and_no_clobber(){
        let root=fixture();let data=b"RIFF0000WAVE-test-fixture";
        let export=||{let mut p=Pending::begin(&root,"f_test123".into(),"Яркий трек & / .. : ","wav","audio/wav",data.len() as u64).unwrap();assert!(p.write("other",0,data).is_err());assert!(p.write("f_test123",1,data).is_err());p.write("f_test123",0,data).unwrap();p.finish("f_test123").unwrap()};
        let (a,old)=export();assert!(!old);assert!(a.file_name().unwrap().to_string_lossy().contains("Яркий трек"));assert_eq!(fs::read(&a).unwrap(),data);assert_eq!(export(),(a.clone(),true));
        fs::write(&a,b"edited").unwrap();let (b,old)=export();assert!(!old);assert_ne!(a,b);assert_eq!(fs::read(&a).unwrap(),b"edited");assert_eq!(fs::read(&b).unwrap(),data);assert_eq!(export(),(b.clone(),true));
        fs::remove_file(&b).unwrap();assert!(checked_file(&b,b.parent().unwrap(),data.len() as u64).is_err());assert_eq!(export().0,b);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]fn reject_path_and_invalid_media(){
        let root=fixture();
        for id in ["../escape","C:\\outside","a/b","","a:b","a%20b"]{assert!(Pending::begin(&root,id.into(),"x","wav","audio/wav",20).is_err())}
        assert!(Pending::begin(&root,"safe".into(),"x","exe","audio/mpeg",20).is_err());
        assert!(Pending::begin(&root,"safe".into(),"x","wav","text/html",20).is_err());
        assert!(Pending::begin(&root,"safe".into(),"x","wav","audio/wav",0).is_err());
        assert!(Pending::begin(&root,"safe".into(),"x","wav","audio/wav",MAX_BYTES+1).is_err());
        let p=Pending::begin(&root,"safe".into(),"NUL","wav","audio/wav",20).unwrap();let tmp=p.temp.clone();assert!(p.finish("safe").is_err());assert!(!tmp.exists());
        fs::remove_dir_all(root).unwrap();
    }
}
