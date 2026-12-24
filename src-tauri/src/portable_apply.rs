//! Windows owner portable update. Only exact pre-approved owner layout; no general-purpose installer.
//! No production public key in this source. QA is isolated and only tests synthetic layouts.
use crate::rust_update::{parse_release,verify_artifact,KEY};
use semver::Version;
use serde::{Deserialize,Serialize};
use serde_json::{Value,json};
use sha2::{Digest,Sha256};
use std::{fs::{self,File,OpenOptions},io::{Read,Write},path::{Path,PathBuf},process::{Command,Child},time::{Duration,Instant},thread};
#[cfg(feature="update-e2e-qa")]
fn qa_root()->Option<PathBuf>{
 let p=PathBuf::from(std::env::var_os("LINEA_UPDATER_QA_ROOT")?);
 let root=PathBuf::from("D:/GPT/Linea-Rust-Signed-Updater-Staging/qa-live").canonicalize().ok()?;
 let q=p.canonicalize().ok()?;
 if q.starts_with(root)&&q.file_name()?.to_str()?=="Linea-Rust-Data"{Some(q)}else{None}
}
#[cfg(not(feature="update-e2e-qa"))] fn qa_root()->Option<PathBuf>{None}
const MAX:usize=128*1024*1024;const META:usize=65536;
const APPID:&str="com.vegasdev.linea";
const REDIRECT_SHA:&str="38826c6760988cd4eae2b994b8b64b8d4e9e3c7a0a2623df5b5f5ec8dc657230";
const REPAIRED_REDIRECT_SHA:&str="e05e2f08c9bf697b6d552c7ce3fa19275e98df75a444ffae31a2469958d7b001";
const ARG:&str="--linea-rust-update-helper";const RECOVER:&str="--linea-rust-update-recover";
const ACK:&str="startup-ack.json";
type R<T>=Result<T,String>;
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn hash(b:&[u8])->String{Sha256::digest(b).iter().map(|x|format!("{:02x}",x)).collect()}
fn hex(s:&str,n:usize)->bool{s.len()==n&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())}
fn safe(p:&Path,dir:bool)->R<()> {
 let m=fs::symlink_metadata(p).map_err(err)?;
 #[cfg(windows)] let link={use std::os::windows::fs::MetadataExt; m.file_attributes()&0x400!=0};
 #[cfg(not(windows))] let link=m.file_type().is_symlink();
 if link||if dir{!m.is_dir()}else{!m.is_file()}{return Err("Unsafe update filesystem path".into())}Ok(())
}
fn parents(p:&Path)->R<()>{for q in p.ancestors(){safe(q,true)?;}Ok(())}
fn read(p:&Path,cap:usize)->R<Vec<u8>>{parents(p.parent().ok_or("Missing parent")?)?;safe(p,false)?;let mut f=File::open(p).map_err(err)?;let n=f.metadata().map_err(err)?.len();if n==0||n>cap as u64{return Err("Update file size limit".into())}let mut b=Vec::with_capacity(n as usize);(&mut f).take(n+1).read_to_end(&mut b).map_err(err)?;if b.len() as u64!=n{return Err("Update file changed".into())}Ok(b)}
fn val(p:&Path)->R<Value>{serde_json::from_slice(&read(p,META)?).map_err(err)}
fn encode(v:&Value)->R<Vec<u8>>{serde_json::to_vec_pretty(v).map_err(err)}
fn create(p:&Path,b:&[u8])->R<()>{parents(p.parent().ok_or("Missing parent")?)?;let mut f=OpenOptions::new().write(true).create_new(true).open(p).map_err(err)?;f.write_all(b).map_err(err)?;f.sync_all().map_err(err)}
fn same(a:&Path,b:&Path)->R<bool>{Ok(a.canonicalize().map_err(err)?==b.canonicalize().map_err(err)?)}
fn path_value_eq(v:&Value,p:&Path)->R<bool>{let Some(x)=v.as_str()else{return Ok(false)};same(Path::new(x),p)}
fn bytes_hash(p:&Path,cap:usize)->R<String>{Ok(hash(&read(p,cap)?))}
#[cfg(windows)] fn atomic_replace(p:&Path,b:&[u8])->R<()> {
 use std::os::windows::ffi::OsStrExt;#[link(name="kernel32")]extern "system"{fn ReplaceFileW(a:*const u16,b:*const u16,c:*const u16,d:u32,e:isize,f:isize)->i32;}
 safe(p,false)?;let mut selected=None;
 for n in 0..16{let t=p.with_extension(format!("linea-upd-stage-{}-{n}",std::process::id()));if t.exists(){safe(&t,false)?;continue}create(&t,b)?;selected=Some(t);break}
 let t=selected.ok_or("No free staging file slot")?;let w=|x:&Path|x.as_os_str().encode_wide().chain(Some(0)).collect::<Vec<u16>>();let a=w(p);let z=w(&t);
 if unsafe{ReplaceFileW(a.as_ptr(),z.as_ptr(),std::ptr::null(),0,0,0)}==0{return Err(err(std::io::Error::last_os_error()))}
 if bytes_hash(p,MAX)?!=hash(b){return Err("Atomic replacement verification failed".into())}Ok(())
}
#[cfg(not(windows))] fn atomic_replace(_:&Path,_:&[u8])->R<()>{Err("Portable update only supports Windows".into())}
#[cfg(windows)] fn lock(p:&Path)->R<File>{use std::os::windows::fs::OpenOptionsExt;parents(p.parent().ok_or("Missing lock parent")?)?;if p.exists(){safe(p,false)?}let f=OpenOptions::new().read(true).write(true).create(true).share_mode(0).open(p).map_err(err)?;safe(p,false)?;Ok(f)}
#[derive(Clone)] struct Layout{root:PathBuf,old_install:PathBuf,pending:PathBuf}
impl Layout{
 fn exe(&self)->PathBuf{self.root.join("app/Linea.exe")}
 fn marker(&self)->PathBuf{self.root.join("handoff/pin-transition.json")}
 fn plan(&self)->PathBuf{self.root.join("owner-transition-plan.json")}
 fn redirect(&self)->PathBuf{self.old_install.join("Linea-Rust-Redirect.json")}
 fn profile(&self)->PathBuf{self.root.join("profile")}
 fn receipt(&self,id:&str,sha:&str)->R<PathBuf>{if !hex(id,32)||!hex(sha,64){return Err("Invalid update receipt ID".into())}Ok(self.root.join("handoff").join(format!("transition-{id}-{}.json",&sha[..12])))}
 fn paths(&self)->[PathBuf;4]{[self.exe(),self.marker(),self.redirect(),self.plan()]}
 fn journal(&self)->PathBuf{self.pending.join("journal.json")}
 fn backup(&self,i:usize)->PathBuf{self.pending.join(format!("old-{i}.bin"))}
 fn new_data(&self,i:usize)->PathBuf{self.pending.join(format!("new-{i}.bin"))}
 fn lock_path(&self)->PathBuf{self.pending.parent().unwrap().join("transaction.lock")}
 fn discover()->R<Self>{
  if std::env::var_os("LINEA_MIGRATION_QA_DIR").is_some(){return Err("Portable update disabled in migration QA".into())}
  let appdata=PathBuf::from(std::env::var_os("APPDATA").ok_or("No application data")?);
  let pointer=val(&appdata.join("Linea-Rust-Storage.json"))?;let requested=qa_root().unwrap_or_else(||PathBuf::from("D:/Linea-Rust-Data"));
  if pointer["schema"]!=1||!path_value_eq(&pointer["root"],&requested)?{return Err("Unapproved update storage root".into())}
  let old_install=PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("No local application data")?).join("Programs/Linea");
    #[cfg(feature="update-e2e-qa")]{if qa_root().is_none(){return Err("QA build cannot use owner profile".into())}let base=PathBuf::from("D:/GPT/Linea-Rust-Signed-Updater-Staging/qa-live").canonicalize().map_err(err)?;if !old_install.canonicalize().map_err(err)?.starts_with(&base)||!appdata.canonicalize().map_err(err)?.starts_with(&base){return Err("QA profile escaped isolation".into())}}
  let root=requested;let owner=val(&root.join("linea-storage.json"))?;if owner["schema"]!=1||owner["owner"]!="Linea Rust storage"{return Err("Unapproved update storage owner".into())}
  parents(&root)?;parents(&old_install)?;for sub in ["app","profile","handoff"]{parents(&root.join(sub))?;}
  if ![REDIRECT_SHA,REPAIRED_REDIRECT_SHA].contains(&bytes_hash(&old_install.join("Linea.exe"),MAX)?.as_str()){return Err("Unrecognized legacy redirect executable (no update)".into())}
  let pending=root.join("app/updates/pending");Ok(Self{root,old_install,pending})
 }
}
#[derive(Serialize,Deserialize,Clone,Debug,PartialEq,Eq)] enum Phase{Prepared,Applied,Committed,RolledBack}
#[derive(Serialize,Deserialize,Clone)] #[serde(deny_unknown_fields)] struct Journal{schema:u32,phase:Phase,old_hash:String,new_hash:String,old:[String;4],new:[String;4],new_receipt_hash:String,old_receipt_hash:String,migration:String,snapshot:String,version:String,nonce:String,parent_pid:u32}
fn journal(l:&Layout)->R<Journal>{let j:Journal=serde_json::from_slice(&read(&l.journal(),META)?).map_err(err)?;if j.schema!=1||!hex(&j.old_hash,64)||!hex(&j.new_hash,64)||!hex(&j.migration,32)||!hex(&j.snapshot,64)||!hex(&j.nonce,32)||j.parent_pid==0||j.old.iter().chain(j.new.iter()).any(|s|!hex(s,64))||!hex(&j.new_receipt_hash,64)||!hex(&j.old_receipt_hash,64)||j.old[0]!=j.old_hash||j.new[0]!=j.new_hash{return Err("Malformed update journal".into())}Ok(j)}
fn save_journal(l:&Layout,j:&Journal,first:bool)->R<()>{let b=serde_json::to_vec(j).map_err(err)?;if first{create(&l.journal(),&b)}else{atomic_replace(&l.journal(),&b)}}
fn bind(l:&Layout,old:&str,new:&str,version:&str,nonce:&str,parent_pid:u32,candidate:&[u8])->R<Journal>{
 let paths=l.paths();let prev:[Vec<u8>;4]=[read(&paths[0],MAX)?,read(&paths[1],META)?,read(&paths[2],META)?,read(&paths[3],META)?];
 if hash(&prev[0])!=old||hash(candidate)!=new||!candidate.starts_with(b"MZ"){return Err("Executable digest mismatch".into())}
 let mut marker:Value=serde_json::from_slice(&prev[1]).map_err(err)?;let mut redirect:Value=serde_json::from_slice(&prev[2]).map_err(err)?;let mut plan:Value=serde_json::from_slice(&prev[3]).map_err(err)?;
 let migration=marker["migrationId"].as_str().ok_or("Missing migration id")?.to_string();let snapshot=marker["snapshotSha256"].as_str().ok_or("Missing snapshot digest")?.to_string();
 let old_receipt_path=l.receipt(&migration,old)?;let old_receipt=read(&old_receipt_path,META)?;let mut r:Value=serde_json::from_slice(&old_receipt).map_err(err)?;
 if !hex(&snapshot,64)||marker["schema"]!=1||marker["approved"]!=true||marker["appId"]!=APPID||redirect["schema"]!=1||redirect["approved"]!=true||r["schema"]!=1||r["verified"]!=true||r["migrationId"]!=migration||r["snapshotSha256"]!=snapshot||plan["migrationId"]!=migration||plan["snapshotSha256"]!=snapshot||plan["expectedRustSha256"]!=old||!path_value_eq(&plan["storageRoot"],&l.root)?||!path_value_eq(&plan["oldInstall"],&l.old_install)?||!path_value_eq(&r["profilePath"],&l.profile())?||!path_value_eq(&r["receiptPath"],&old_receipt_path)?||r["sourceSongs"].as_u64().is_none()||r["sourceSongs"]!=r["verifiedSongs"]||r["sourceBgs"].as_u64().is_none()||r["sourceBgs"]!=r["verifiedBgs"]||r["verifiedBytes"].as_u64().is_none(){return Err("Unapproved or inconsistent migration/redirect records".into())}
 for v in [&marker,&redirect,&r]{if v["rustExeSha256"]!=old||!path_value_eq(&v["rustExePath"],&l.exe())?{return Err("Old identity hash/path mismatch".into())}}
 let new_path=l.receipt(&migration,new)?;if new_path.exists(){return Err("New receipt already exists; inspect prior transaction".into())}
 let canonical_exe=l.exe().canonicalize().map_err(err)?;
 for v in [&mut marker,&mut redirect,&mut r]{v["rustExeSha256"]=json!(new);v["rustExePath"]=json!(canonical_exe);}
 r["receiptPath"]=json!(new_path); // existing verification counts remain authenticated by prior marker; no profile reimport.
 plan["expectedRustSha256"]=json!(new);plan["sourceExe"]=json!(canonical_exe);
 let new_records=[candidate.to_vec(),encode(&marker)?,encode(&redirect)?,encode(&plan)?];let new_receipt=encode(&r)?;
 let j=Journal{schema:1,phase:Phase::Prepared,old_hash:old.into(),new_hash:new.into(),old:std::array::from_fn(|i|hash(&prev[i])),new:std::array::from_fn(|i|hash(&new_records[i])),new_receipt_hash:hash(&new_receipt),old_receipt_hash:hash(&old_receipt),migration,snapshot,version:version.into(),nonce:nonce.into(),parent_pid};
 for i in 0..4{create(&l.backup(i),&prev[i])?;create(&l.new_data(i),&new_records[i])?;}
 create(&l.pending.join("new-receipt.json"),&new_receipt)?;save_journal(l,&j,true)?;Ok(j)
}
fn validate_tx(l:&Layout,j:&Journal)->R<([Vec<u8>;4],[Vec<u8>;4],Vec<u8>)>{
 let p=l.paths();let old:[Vec<u8>;4]=[read(&l.backup(0),MAX)?,read(&l.backup(1),META)?,read(&l.backup(2),META)?,read(&l.backup(3),META)?];let new:[Vec<u8>;4]=[read(&l.new_data(0),MAX)?,read(&l.new_data(1),META)?,read(&l.new_data(2),META)?,read(&l.new_data(3),META)?];
 let nr=read(&l.pending.join("new-receipt.json"),META)?;
 for i in 0..4{let actual=bytes_hash(&p[i],if i==0{MAX}else{META})?;if hash(&old[i])!=j.old[i]||hash(&new[i])!=j.new[i]||actual!=j.old[i]&&actual!=j.new[i]{return Err("Transaction record changed (no overwrite)".into())}}
 if hash(&nr)!=j.new_receipt_hash||bytes_hash(&l.receipt(&j.migration,&j.old_hash)?,META)?!=j.old_receipt_hash{return Err("Receipt or backup changed".into())}
 let new_receipt=l.receipt(&j.migration,&j.new_hash)?;if new_receipt.exists()&&bytes_hash(&new_receipt,META)?!=j.new_receipt_hash{return Err("Conflicting new receipt".into())}
 Ok((old,new,nr))
}
fn apply(l:&Layout,j:&mut Journal,stop:Option<usize>)->R<()>{
 if j.phase!=Phase::Prepared{return Err("Wrong transaction phase".into())}let (_,new,nr)=validate_tx(l,j)?;
 let rp=l.receipt(&j.migration,&j.new_hash)?;if !rp.exists(){create(&rp,&nr)?}
 for(i,p)in l.paths().iter().enumerate(){if stop==Some(i){return Err("Simulated interruption".into())}let current=bytes_hash(p,MAX)?;if current!=j.new[i]{if current!=j.old[i]{return Err("Record changed before swap".into())}atomic_replace(p,&new[i])?}}
 if stop==Some(4){return Err("Simulated interruption".into())}j.phase=Phase::Applied;save_journal(l,j,false)
}
fn rollback(l:&Layout,j:&mut Journal,stop:Option<usize>)->R<()>{
 if matches!(j.phase,Phase::Committed|Phase::RolledBack){return Ok(())}let(old,_,_)=validate_tx(l,j)?;
 for(i,p)in l.paths().iter().enumerate(){if stop==Some(i){return Err("Simulated rollback interruption".into())}let current=bytes_hash(p,MAX)?;if current!=j.old[i]{if current!=j.new[i]{return Err("Record changed before rollback".into())}atomic_replace(p,&old[i])?}}
 if stop==Some(4){return Err("Simulated rollback interruption".into())}
 let rp=l.receipt(&j.migration,&j.new_hash)?;if rp.exists(){if bytes_hash(&rp,META)?!=j.new_receipt_hash{return Err("New receipt changed".into())}fs::remove_file(rp).map_err(err)?;}
 j.phase=Phase::RolledBack;save_journal(l,j,false)
}
fn commit(l:&Layout,j:&mut Journal,child_pid:u32)->R<()>{
 if j.phase!=Phase::Applied{return Err("Wrong startup phase".into())}validate_tx(l,j)?;
 for(i,p)in l.paths().iter().enumerate(){if bytes_hash(p,MAX)?!=j.new[i]{return Err("New record not present".into())}}
 let ack=val(&l.pending.join(ACK))?;if ack["nonce"]!=j.nonce||ack["pid"].as_u64()!=Some(child_pid as u64)||ack["hash"]!=j.new_hash||ack["appId"]!=APPID||ack["version"]!=j.version{return Err("Unverified startup ack".into())}
 j.phase=Phase::Committed;save_journal(l,j,false)
}
#[cfg(windows)] fn random_nonce()->R<String>{#[link(name="bcrypt")]extern "system"{fn BCryptGenRandom(a:isize,b:*mut u8,c:u32,d:u32)->i32;}let mut b=[0u8;16];if unsafe{BCryptGenRandom(0,b.as_mut_ptr(),16,2)}<0{return Err("Unable to generate update nonce".into())}Ok(b.iter().map(|v|format!("{:02x}",v)).collect())}
#[cfg(windows)] struct Process(isize);
#[cfg(windows)] impl Drop for Process{fn drop(&mut self){#[link(name="kernel32")]extern "system"{fn CloseHandle(a:isize)->i32;}unsafe{CloseHandle(self.0);}}}
#[cfg(windows)] fn open_verified_pid(pid:u32,path:&Path)->R<Process>{
 #[link(name="kernel32")]extern "system"{fn OpenProcess(access:u32,inherit:i32,pid:u32)->isize;fn QueryFullProcessImageNameW(h:isize,flags:u32,buf:*mut u16,size:*mut u32)->i32;}
 let h=unsafe{OpenProcess(0x00100000|0x1000,0,pid)};if h==0{return Err("Old Linea process not available".into())}let guard=Process(h);let mut b=[0u16;32768];let mut n=b.len() as u32;if unsafe{QueryFullProcessImageNameW(h,0,b.as_mut_ptr(),&mut n)}==0||!same(Path::new(&String::from_utf16_lossy(&b[..n as usize])),path)?{return Err("Wrong old process image".into())}Ok(guard)
}
#[cfg(windows)] fn wait_exit(p:&Process)->R<()>{#[link(name="kernel32")]extern "system"{fn WaitForSingleObject(h:isize,ms:u32)->u32;}if unsafe{WaitForSingleObject(p.0,60000)}!=0{return Err("Old Linea did not exit".into())}Ok(())}
#[cfg(windows)] fn spawn(path:&Path,args:&[&str])->R<Child>{use std::os::windows::process::CommandExt;Command::new(path).args(args).creation_flags(0x08000000).spawn().map_err(err)}
// Production owner key must be explicitly provisioned in a trusted bootstrap. Until then no side effects.
#[cfg(windows)] pub fn prepare_and_spawn(raw:&[u8],sig:&str,candidate:&[u8],new:&str)->R<()>{
 let key=KEY.filter(|k|!k.is_empty()).ok_or("Owner trust key is not provisioned")?;let l=Layout::discover()?;if !same(&std::env::current_exe().map_err(err)?,&l.exe())?{return Err("Update can only be started by installed owner EXE".into())}
 let ver=Version::parse(env!("CARGO_PKG_VERSION")).map_err(err)?;let signed=parse_release(key,sig,raw,&ver)?;verify_artifact(&signed,candidate)?;if signed.sha256!=new{return Err("Candidate SHA differs".into())}
 let updates=l.pending.parent().unwrap();if !updates.exists(){fs::create_dir(updates).map_err(err)?;}parents(updates)?;let _guard=lock(&l.lock_path())?;
 // Never reuse a previous transaction directory. Archive only completed/rolled-back records, retaining backups.
 if l.pending.exists(){parents(&l.pending)?;let j=journal(&l)?;if !matches!(j.phase,Phase::Committed|Phase::RolledBack){return Err("Unfinished update; recovery required".into())}let archive=updates.join(format!("history-{}",j.nonce));if archive.exists(){return Err("History destination occupied".into())}fs::rename(&l.pending,archive).map_err(err)?;}
 fs::create_dir(&l.pending).map_err(err)?;parents(&l.pending)?;let old=bytes_hash(&l.exe(),MAX)?;let nonce=random_nonce()?;
 let j=bind(&l,&old,new,&signed.version,&nonce,std::process::id(),candidate)?;
 create(&l.pending.join("manifest.json"),raw)?;create(&l.pending.join("manifest.sig"),sig.as_bytes())?;
 let helper=l.pending.join("helper.exe");create(&helper,&read(&l.exe(),MAX)?)?;if bytes_hash(&helper,MAX)?!=old{return Err("Helper verification failed".into())}
 // Release first-process lock only after complete journal exists. Helper then owns exclusive transaction.
 drop(_guard);let mut child=spawn(&helper,&[ARG])?;let started=Instant::now();
 while started.elapsed()<Duration::from_secs(8){let p=l.pending.join("helper-ready.json");if p.exists(){let a=val(&p)?;if a["nonce"]==j.nonce&&a["pid"].as_u64()==Some(child.id() as u64){return Ok(())}return Err("Invalid helper readiness".into())}if child.try_wait().map_err(err)?.is_some(){return Err("Update helper stopped before readiness".into())}thread::sleep(Duration::from_millis(50))}
 let _=child.kill();let _=child.wait();Err("Update helper readiness timeout".into())
}
#[cfg(not(windows))]pub fn prepare_and_spawn(_: &[u8],_:&str,_:&[u8],_:&str)->R<()>{Err("Windows portable update only".into())}
#[cfg(windows)] fn helper(recovery:bool)->R<()>{
 let key=KEY.filter(|k|!k.is_empty()).ok_or("Owner trust key is not provisioned")?;let l=Layout::discover()?;let _guard=lock(&l.lock_path())?;let mut j=journal(&l)?;
 if !same(&std::env::current_exe().map_err(err)?,&l.pending.join("helper.exe"))?||bytes_hash(&l.pending.join("helper.exe"),MAX)?!=j.old_hash{return Err("Unrecognized update helper".into())}
 let raw=read(&l.pending.join("manifest.json"),16384)?;let sig=String::from_utf8(read(&l.pending.join("manifest.sig"),4096)?).map_err(err)?;let current=Version::parse(env!("CARGO_PKG_VERSION")).map_err(err)?;let signed=parse_release(key,&sig,&raw,&current)?;let candidate=read(&l.new_data(0),MAX)?;verify_artifact(&signed,&candidate)?;if signed.sha256!=j.new_hash||signed.version!=j.version{return Err("Wrong signed transaction".into())}
 if recovery {
    if !matches!(j.phase,Phase::Prepared|Phase::Applied){return Err("No unfinished transaction".into())}
    let req=val(&l.pending.join("recovery-request.json"))?;
    if req["nonce"]!=j.nonce{return Err("Recovery request nonce mismatch".into())}
    let pid=req["pid"].as_u64().filter(|p|*p>0&&*p<=u32::MAX as u64).ok_or("Missing recovery PID")? as u32;
    let proc=open_verified_pid(pid,&l.exe())?;
    create(&l.pending.join("recovery-ready.json"),&encode(&json!({"nonce":j.nonce,"pid":std::process::id()}))?)?;wait_exit(&proc)?;
    rollback(&l,&mut j,None)?;let _=spawn(&l.exe(),&[]);return Ok(())
 }
 if j.phase!=Phase::Prepared{return Err("Helper cannot start non-prepared transaction".into())}
 // Open exact old process before acknowledgement so its exit cannot race process identity validation.
 let old_proc=open_verified_pid(j.parent_pid,&l.exe())?;
 create(&l.pending.join("helper-ready.json"),&encode(&json!({"nonce":j.nonce,"pid":std::process::id()}))?)?;wait_exit(&old_proc)?;
 if let Err(e)=apply(&l,&mut j,None){rollback(&l,&mut j,None)?;let _=spawn(&l.exe(),&[]);return Err(e)}
 let mut child=match spawn(&l.exe(),&[]){Ok(c)=>c,Err(e)=>{rollback(&l,&mut j,None)?;let _=spawn(&l.exe(),&[]);return Err(e)}};
 if let Err(e)=create(&l.pending.join("expected-startup.json"),&encode(&json!({"nonce":j.nonce,"pid":child.id()}))?){let _=child.kill();let _=child.wait();rollback(&l,&mut j,None)?;let _=spawn(&l.exe(),&[]);return Err(e)}
 let start=Instant::now();while start.elapsed()<Duration::from_secs(40){if child.try_wait().map_err(err)?.is_some(){break}if l.pending.join(ACK).exists()&&commit(&l,&mut j,child.id()).is_ok(){return Ok(())}thread::sleep(Duration::from_millis(100))}
 // Only terminate the child this helper directly launched, never an unrelated process.
 let _=child.kill();let _=child.wait();rollback(&l,&mut j,None)?;let _=spawn(&l.exe(),&[]);Err("New startup not confirmed; restored previous executable".into())
}
/// Called before ordinary WebView startup. A stale interrupted transaction goes through the signed existing helper;
/// never launch an unverified partial image or mutate an unrelated executable.
#[cfg(windows)] fn guard_startup()->R<bool>{
 if KEY.is_none(){return Ok(false)}
 let l=match Layout::discover(){Ok(l)=>l,Err(_)=>return Ok(false)};
 if !l.journal().exists(){return Ok(false)}let j=journal(&l)?;
 if matches!(j.phase,Phase::Committed|Phase::RolledBack){return Ok(false)}
 if !same(&std::env::current_exe().map_err(err)?,&l.exe())?{return Err("Unexpected startup executable".into())}
 let h=bytes_hash(&l.exe(),MAX)?;if h!=j.old_hash&&h!=j.new_hash{return Err("Unverified partial update executable".into())}
 match lock(&l.lock_path()){
  Ok(guard)=>{
   let helper=l.pending.join("helper.exe");if bytes_hash(&helper,MAX)?!=j.old_hash{return Err("Unverified recovery helper".into())}
   // The helper independently revalidates signature, candidate, journal and records before rollback.
   let req=l.pending.join("recovery-request.json");if req.exists(){return Err("Prior recovery request still exists; manual recovery needed".into())}
   create(&req,&encode(&json!({"nonce":j.nonce,"pid":std::process::id()}))?)?;drop(guard);
   let mut c=spawn(&helper,&[RECOVER])?;let started=Instant::now();while started.elapsed()<Duration::from_secs(8){let p=l.pending.join("recovery-ready.json");if p.exists(){let a=val(&p)?;if a["nonce"]==j.nonce&&a["pid"].as_u64()==Some(c.id() as u64){return Ok(true)}return Err("Wrong recovery helper ready".into())}if c.try_wait().map_err(err)?.is_some(){return Err("Recovery helper stopped".into())}thread::sleep(Duration::from_millis(50));}let _=c.kill();let _=c.wait();Err("Recovery helper did not acknowledge".into())
  },
  Err(_)=>{
   // The helper lock can legitimately be held while it launches the expected new child.
   if h!=j.new_hash||j.phase!=Phase::Applied{return Err("Update transaction active".into())}
   let started=Instant::now();while started.elapsed()<Duration::from_secs(3){let p=l.pending.join("expected-startup.json");if p.exists(){let a=val(&p)?;if a["nonce"]==j.nonce&&a["pid"].as_u64()==Some(std::process::id() as u64){return Ok(false)}return Err("Unexpected update startup process".into())}thread::sleep(Duration::from_millis(30));}Err("Update helper startup request unavailable".into())
  }
 }
}
pub fn maybe_helper()->bool{
 #[cfg(feature="update-e2e-qa")] if qa_root().is_none(){return true;}
 let arg=std::env::args().nth(1);if matches!(arg.as_deref(),Some(ARG)|Some(RECOVER)){
   #[cfg(windows)]if let Err(e)=helper(arg.as_deref()==Some(RECOVER)){eprintln!("Linea update: {e}")}
   return true;
 }
 #[cfg(windows)]{match guard_startup(){Ok(block)=>return block,Err(e)=>{eprintln!("Linea update recovery: {e}");return true}}}
 #[cfg(not(windows))] false
}
#[tauri::command] pub fn update_startup_ready(app:tauri::AppHandle,window:tauri::WebviewWindow)->R<bool>{
 if KEY.is_none(){return Ok(false)};let url=window.url().map_err(err)?;if window.label()!="main"||!matches!((url.scheme(),url.host_str()),("http",Some("tauri.localhost"))|("https",Some("tauri.localhost"))|("tauri",Some("localhost"))){return Err("Untrusted startup acknowledgement".into())}
 let l=Layout::discover()?;if !l.journal().exists(){return Ok(false)}let j=journal(&l)?;if j.phase!=Phase::Applied{return Ok(false)}
 if !same(&std::env::current_exe().map_err(err)?,&l.exe())?||bytes_hash(&l.exe(),MAX)?!=j.new_hash||app.package_info().version.to_string()!=j.version{return Err("Wrong startup executable".into())}
 let id=crate::migration::pin_identity()?;if id["appId"]!=APPID{return Err("New AppID not preserved".into())}
 if !same(Path::new(&std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").ok_or("No WebView profile")?),&l.profile())?{return Err("New WebView profile changed".into())}
 let expected=val(&l.pending.join("expected-startup.json"))?;if expected["nonce"]!=j.nonce||expected["pid"].as_u64()!=Some(std::process::id() as u64){return Err("Startup acknowledgement source not authorized".into())}
 validate_tx(&l,&j)?;let receipt=val(&l.receipt(&j.migration,&j.new_hash)?)?;if receipt["verifiedSongs"]!=receipt["sourceSongs"]||receipt["verifiedBgs"]!=receipt["sourceBgs"]{return Err("New receipt counts differ".into())}
 create(&l.pending.join(ACK),&encode(&json!({"nonce":j.nonce,"pid":std::process::id(),"hash":j.new_hash,"appId":APPID,"version":j.version}))?)?;Ok(true)
}

#[cfg(test)] mod tests{
 use super::*;use std::sync::atomic::{AtomicU64,Ordering};static SEQ:AtomicU64=AtomicU64::new(0);
 struct F{l:Layout,old:[Vec<u8>;4],song:Vec<u8>,new:Vec<u8>,j:Journal}
 impl F{
  fn make()->Self{
   let base=PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("qa-update-fixtures");fs::create_dir_all(&base).unwrap();let base=base.join(format!("synthetic-{}-{}",std::process::id(),SEQ.fetch_add(1,Ordering::Relaxed)));
   let root=base.join("D/Linea-Rust-Data");let old_install=base.join("C/Local/Programs/Linea");let pending=root.join("app/updates/pending");for p in [&root.join("handoff"),&root.join("profile"),&old_install,&pending]{fs::create_dir_all(p).unwrap()}
   let l=Layout{root,old_install,pending};let old=b"MZ synthetic old executable, never executed".to_vec();let new=b"MZ synthetic new executable, never executed".to_vec();let h=hash(&old);let n=hash(&new);let id="a".repeat(32);let snap="b".repeat(64);let rp=l.receipt(&id,&h).unwrap();
   let marker=json!({"schema":1,"approved":true,"appId":APPID,"migrationId":id,"snapshotSha256":snap,"rustExePath":l.exe(),"rustExeSha256":h,"backup":"synthetic backup","created":1});
   let redirect=json!({"schema":1,"approved":true,"rustExePath":l.exe(),"rustExeSha256":h});
   let plan=json!({"storageRoot":l.root,"oldInstall":l.old_install,"sourceExe":l.exe(),"expectedRustSha256":h,"migrationId":id,"snapshotSha256":snap,"approved":false});
   let receipt=json!({"schema":1,"verified":true,"migrationId":id,"snapshotSha256":snap,"rustExePath":l.exe(),"rustExeSha256":h,"receiptPath":rp,"profilePath":l.profile(),"sourceSongs":78,"verifiedSongs":78,"sourceBgs":2,"verifiedBgs":2,"verifiedBytes":6500,"completedAt":1});
   let olds=[old,encode(&marker).unwrap(),encode(&redirect).unwrap(),encode(&plan).unwrap()];for(i,p)in l.paths().iter().enumerate(){create(p,&olds[i]).unwrap()}
   create(&rp,&encode(&receipt).unwrap()).unwrap();let song=b"Only synthetic profile fixture. Preserve these bytes".to_vec();create(&l.profile().join("library.fixture"),&song).unwrap();
   let j=bind(&l,&h,&n,"0.2.0",&"f".repeat(32),1234,&new).unwrap();Self{l,old:olds,song,new,j}
  }
  fn assert_old(&self){for(i,p)in self.l.paths().iter().enumerate(){assert_eq!(read(p,MAX).unwrap(),self.old[i]);}assert_eq!(read(&self.l.profile().join("library.fixture"),META).unwrap(),self.song);assert!(!self.l.receipt(&self.j.migration,&self.j.new_hash).unwrap().exists());assert_eq!(bytes_hash(&self.l.receipt(&self.j.migration,&self.j.old_hash).unwrap(),META).unwrap(),self.j.old_receipt_hash);}
 }
 #[test] fn split_layout_commit_keeps_receipt_profile_identity(){let mut f=F::make();apply(&f.l,&mut f.j,None).unwrap();assert_eq!(read(&f.l.exe(),MAX).unwrap(),f.new);assert!(commit(&f.l,&mut f.j,123).is_err());create(&f.l.pending.join(ACK),&encode(&json!({"nonce":f.j.nonce,"pid":123,"hash":f.j.new_hash,"version":f.j.version,"appId":APPID})).unwrap()).unwrap();assert!(commit(&f.l,&mut f.j,124).is_err());commit(&f.l,&mut f.j,123).unwrap();let r=val(&f.l.receipt(&f.j.migration,&f.j.new_hash).unwrap()).unwrap();assert_eq!(r["verifiedSongs"],78);assert_eq!(r["sourceSongs"],78);assert_eq!(r["verifiedBytes"],6500);assert!(path_value_eq(&r["profilePath"],&f.l.profile()).unwrap());assert_eq!(val(&f.l.marker()).unwrap()["appId"],APPID);assert_eq!(val(&f.l.redirect()).unwrap()["rustExeSha256"],f.j.new_hash);assert_eq!(read(&f.l.profile().join("library.fixture"),META).unwrap(),f.song);assert!(f.l.receipt(&f.j.migration,&f.j.old_hash).unwrap().exists());}
 #[test] fn every_interruption_and_rollback_resumes(){for i in 0..=4{let mut f=F::make();assert!(apply(&f.l,&mut f.j,Some(i)).is_err());f.j=journal(&f.l).unwrap();assert!(rollback(&f.l,&mut f.j,Some(i)).is_err());f.j=journal(&f.l).unwrap();rollback(&f.l,&mut f.j,None).unwrap();f.assert_old();assert_eq!(journal(&f.l).unwrap().phase,Phase::RolledBack);}}
 #[test] fn corruption_and_external_changes_refused(){let mut f=F::make();fs::write(f.l.new_data(3),b"corrupt planned metadata").unwrap();assert!(apply(&f.l,&mut f.j,None).is_err());f.assert_old();let mut f=F::make();apply(&f.l,&mut f.j,None).unwrap();fs::write(f.l.redirect(),b"external owner change").unwrap();assert!(rollback(&f.l,&mut f.j,None).is_err());assert_eq!(read(&f.l.redirect(),META).unwrap(),b"external owner change");}
 #[test] fn old_hash_signature_and_lock_guard(){let f=F::make();assert!(prepare_and_spawn(b"untrusted","bad",b"MZ",&"0".repeat(64)).is_err());let held=lock(&f.l.lock_path()).unwrap();assert!(lock(&f.l.lock_path()).is_err());drop(held);assert!(lock(&f.l.lock_path()).is_ok());f.assert_old();}
}
