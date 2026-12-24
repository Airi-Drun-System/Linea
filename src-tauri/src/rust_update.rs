use serde::{Serialize,Deserialize};
use base64::{Engine as _,engine::general_purpose::STANDARD};
use minisign_verify::{PublicKey, Signature};
use semver::Version;
use sha2::{Digest,Sha256};
const MAX_MANIFEST:usize=16384;
const MAX_ARTIFACT:u64=128*1024*1024;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SignedRelease {schema:u32,channel:String,pub(crate) version:String,bytes:u64,pub(crate) sha256:String}
fn verify_signature(key:&str, signature:&str, data:&[u8])->Result<(),String>{
    if key.is_empty()||key.len()>2048||signature.len()>4096{return Err("Missing or oversized signature key".into())}
    let raw_key=STANDARD.decode(key).map_err(|_|"Malformed signature key")?;
    let raw_sig=STANDARD.decode(signature).map_err(|_|"Malformed signature")?;
    let pk=PublicKey::decode(std::str::from_utf8(&raw_key).map_err(|_|"Malformed signature key")?).map_err(|_|"Invalid signature key")?;
    let sig=Signature::decode(std::str::from_utf8(&raw_sig).map_err(|_|"Malformed signature")?).map_err(|_|"Invalid signature")?;
    pk.verify(data,&sig,false).map_err(|_|"Signature verification failed".into())
}
pub(crate) fn parse_release(key:&str, signature:&str, data:&[u8], current:&Version)->Result<SignedRelease,String>{
    if data.len()>MAX_MANIFEST{return Err("Oversized manifest".into())}
    verify_signature(key,signature,data)?;
    let r:SignedRelease=serde_json::from_slice(data).map_err(|_|"Invalid manifest")?;
    let v=Version::parse(&r.version).map_err(|_|"Invalid release version")?;
    if r.schema!=1||r.channel!=CHANNEL||r.version!=v.to_string()||!v.pre.is_empty()||!v.build.is_empty()||r.bytes==0||r.bytes>MAX_ARTIFACT||r.sha256.len()!=64||!r.sha256.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase()){
        return Err("Invalid or stale signed release".into())
    }
    if &v<=current{return Err("No newer signed Rust version available".into())}
    Ok(r)
}
fn artifact_url(r:&SignedRelease)->String{
    format!("https://github.com/Airi-Drun-System/Linea/releases/download/linea-rust-v{0}/Linea-Rust-{0}-windows-x64.exe",r.version)
}
pub(crate) fn verify_artifact(r:&SignedRelease,data:&[u8])->Result<(),String>{
    if data.len() as u64!=r.bytes||data.len()<64||!data.starts_with(b"MZ"){return Err("Invalid portable artifact".into())}
    let digest=Sha256::digest(data).iter().map(|b|format!("{:02x}",b)).collect::<String>();
    if digest!=r.sha256{return Err("Artifact digest mismatch".into())}
    Ok(())
}

#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
pub struct UpdateStatus {
    version: String,
    channel: &'static str,
    can: bool,
    available: Option<String>,
    ready: Option<String>,
    reason: String,
}
const CHANNEL: &str = "linea-rust-windows-x64";
const MANIFEST: &str = "https://github.com/Airi-Drun-System/Linea/releases/download/linea-rust-channel/linea-rust-windows-x64.json";
pub(crate) const KEY:Option<&str>=option_env!("LINEA_RUST_UPDATER_PUBKEY");
#[derive(Default)] pub struct UpdateState(std::sync::Mutex<Option<Checked>>);
struct Checked{release:SignedRelease,raw:Vec<u8>,sig:String}
fn status(version: String, reason:&str) -> UpdateStatus {
    UpdateStatus {version,channel:CHANNEL,can:KEY.is_some_and(|k|!k.is_empty()),available:None,ready:None,reason:reason.into()}
}
fn trusted(window: &tauri::WebviewWindow) -> Result<(), String> {
    let url = window.url().map_err(|_| "Invalid update caller")?;
    if window.label() != "main" || !matches!((url.scheme(),url.host_str()),("http",Some("tauri.localhost"))|("https",Some("tauri.localhost"))|("tauri",Some("localhost"))) {
        return Err("Untrusted update caller".into());
    }
    Ok(())
}
fn release_url(u:&reqwest::Url,initial:&reqwest::Url)->bool{
 #[cfg(feature="update-e2e-qa")] if initial.scheme()=="http"&&initial.host_str()==Some("127.0.0.1")&&initial.port()==Some(9297){return u.scheme()=="http"&&u.host_str()==Some("127.0.0.1")&&u.port()==Some(9297)&&u.path()==initial.path()&&u.query().is_none()&&u.fragment().is_none();}
    if u.scheme()!="https"||u.port().is_some_and(|p|p!=443)||!u.username().is_empty()||u.password().is_some()||u.fragment().is_some(){return false}
    match u.host_str(){Some("github.com")=>u.path()==initial.path()&&u.query().is_none(),Some("release-assets.githubusercontent.com")|Some("objects.githubusercontent.com")=>true,_=>false}
}
async fn bounded_fetch(client:&reqwest::Client,raw:&str,cap:usize,allow:impl Fn(&reqwest::Url,&reqwest::Url)->bool)->Result<Vec<u8>,String>{
    let start=reqwest::Url::parse(raw).map_err(|_|"Invalid URL")?;let mut url=start.clone();
    for _ in 0..4{
        if !allow(&url,&start){return Err("Update redirect destination rejected".into())}
        let mut res=client.get(url.clone()).send().await.map_err(|_|"Update network error")?;
        if res.status().is_redirection(){let loc=res.headers().get(reqwest::header::LOCATION).ok_or("Missing update redirect")?.to_str().map_err(|_|"Invalid update redirect")?;url=url.join(loc).map_err(|_|"Invalid update redirect URL")?;continue}
        if !res.status().is_success(){return Err(format!("Update HTTP {}",res.status().as_u16()))}
        if res.content_length().is_some_and(|n|n>cap as u64){return Err("Oversized update response".into())}
        let mut out=Vec::new();while let Some(chunk)=res.chunk().await.map_err(|_|"Update response interrupted")?{if out.len().saturating_add(chunk.len())>cap{return Err("Oversized update response".into())}out.extend_from_slice(&chunk)}
        if out.is_empty(){return Err("Empty update response".into())}return Ok(out)
    }
    Err("Too many update redirects".into())
}
fn client()->Result<reqwest::Client,String>{reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).connect_timeout(std::time::Duration::from_secs(12)).timeout(std::time::Duration::from_secs(120)).user_agent("Linea-Rust-Updater/1").build().map_err(|_|"Unable to initialize update transport".into())}
async fn check_feed(client:&reqwest::Client,manifest_url:&str,key:&str,current:&Version,allow:impl Fn(&reqwest::Url,&reqwest::Url)->bool+Copy)->Result<Checked,String>{
    let raw=bounded_fetch(client,manifest_url,MAX_MANIFEST,allow).await?;
    let sig_bytes=bounded_fetch(client,&format!("{}.sig",manifest_url),4096,allow).await?;
    let sig=String::from_utf8(sig_bytes).map_err(|_|"Invalid signature encoding")?;
    let release=parse_release(key,sig.trim(),&raw,current)?;
    Ok(Checked{release,raw,sig:sig.trim().into()})
}
async fn fetch_candidate(client:&reqwest::Client,check:&Checked,url:&str,allow:impl Fn(&reqwest::Url,&reqwest::Url)->bool)->Result<Vec<u8>,String>{
    let bytes=bounded_fetch(client,url,check.release.bytes as usize,allow).await?;
    verify_artifact(&check.release,&bytes)?;Ok(bytes)
}
#[tauri::command]
pub fn rust_update_state(app:tauri::AppHandle, window:tauri::WebviewWindow,state:tauri::State<'_,UpdateState>)->Result<UpdateStatus,String>{
    trusted(&window)?;
    let mut v=status(app.package_info().version.to_string(),if KEY.is_some(){"ready-to-check"}else{"signing-key-not-provisioned"});
    if let Some(c)=state.0.lock().map_err(|_|"Update state unavailable")?.as_ref(){v.available=Some(c.release.version.clone());v.ready=Some(c.release.version.clone());v.reason="signed-release-available".into();}
    Ok(v)
}
#[tauri::command]
pub async fn rust_update_check(app:tauri::AppHandle, window:tauri::WebviewWindow,state:tauri::State<'_,UpdateState>)->Result<UpdateStatus,String>{
    trusted(&window)?;
    let version=app.package_info().version.to_string();let Some(key)=KEY.filter(|x|!x.is_empty()) else{return Ok(status(version,"signing-key-not-provisioned"))};
    { *state.0.lock().map_err(|_|"Update state unavailable")?=None; }
    let current=Version::parse(&version).map_err(|_|"Invalid current version")?;
    #[cfg(feature="update-e2e-qa")] let feed="http://127.0.0.1:9297/manifest";
 #[cfg(not(feature="update-e2e-qa"))] let feed=MANIFEST;
    let checked=check_feed(&client()?,feed,key,&current,release_url).await?;
    let mut v=status(version,"signed-release-available");v.available=Some(checked.release.version.clone());v.ready=v.available.clone();
    *state.0.lock().map_err(|_|"Update state unavailable")?=Some(checked);Ok(v)
}
#[tauri::command]
pub async fn rust_update_install(app:tauri::AppHandle,window:tauri::WebviewWindow,state:tauri::State<'_,UpdateState>)->Result<(),String>{
    trusted(&window)?;
    let key=KEY.filter(|s|!s.is_empty()).ok_or("Signed updater trust is not provisioned")?;
    let checked=state.0.lock().map_err(|_|"Update state unavailable")?.take().ok_or("Check and approve a signed version first")?;
    let current=Version::parse(&app.package_info().version.to_string()).map_err(|_|"Invalid current version")?;
    parse_release(key,&checked.sig,&checked.raw,&current)?;
    #[cfg(feature="update-e2e-qa")] let artifact="http://127.0.0.1:9297/artifact".to_string();
 #[cfg(not(feature="update-e2e-qa"))] let artifact=artifact_url(&checked.release);
    let candidate=fetch_candidate(&client()?,&checked,&artifact,release_url).await?;
    crate::portable_apply::prepare_and_spawn(&checked.raw,&checked.sig,&candidate,&checked.release.sha256)?;
    app.exit(0);Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    // Public test vector from tauri-plugin-updater's offline_tests, never a production trust root.
    const TEST_KEY:&str="untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe";
    const TEST_SIG:&str="untrusted comment: signature from tauri secret key\nRUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\ntrusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\nDDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA==";
    #[test] fn upstream_signature_accepts_exact_payload_and_rejects_mutation(){
        let key=STANDARD.encode(TEST_KEY);let sig=STANDARD.encode(TEST_SIG);
        assert!(verify_signature(&key,&sig,b"test").is_ok());
        for bytes in [b"tesu".as_slice(),b"test\n",b"",b"MZ"]{assert!(verify_signature(&key,&sig,bytes).is_err());}
        assert!(verify_signature("",&sig,b"test").is_err());
        assert!(verify_signature(&key,"invalid",b"test").is_err());
        assert!(parse_release(&key,&sig,b"test",&Version::new(1,0,0)).is_err());
    }
    #[test] fn portable_artifact_exact_digest_and_url(){
        let bytes=[b'M',b'Z'].into_iter().chain([0;62]).collect::<Vec<_>>();
        let r=SignedRelease{schema:1,channel:CHANNEL.into(),version:"0.2.0".into(),bytes:64,sha256:Sha256::digest(&bytes).iter().map(|b|format!("{:02x}",b)).collect::<String>()};
        assert_eq!(artifact_url(&r),"https://github.com/Airi-Drun-System/Linea/releases/download/linea-rust-v0.2.0/Linea-Rust-0.2.0-windows-x64.exe");
        assert!(verify_artifact(&r,&bytes).is_ok());
        let mut corrupt=bytes.clone();corrupt[63]=1;assert!(verify_artifact(&r,&corrupt).is_err());
        assert!(verify_artifact(&r,&bytes[..63]).is_err());
    }
    // Never writes test keys; signature generated in memory. Loopback URLs exist only in cfg(test).
    #[test] fn signed_local_feed_download_and_negative_cases(){
        use std::{net::TcpListener,io::{Read,Write,Cursor},thread};
        let k=minisign::KeyPair::generate_unencrypted_keypair().unwrap();
        let other=minisign::KeyPair::generate_unencrypted_keypair().unwrap();
        let pk=STANDARD.encode(k.pk.to_box().unwrap().to_string());let wrong=STANDARD.encode(other.pk.to_box().unwrap().to_string());
        let art=[b'M',b'Z'].into_iter().chain([9u8;62]).collect::<Vec<_>>();let raw=serde_json::to_vec(&serde_json::json!({"schema":1,"channel":CHANNEL,"version":"0.2.0","bytes":art.len(),"sha256":Sha256::digest(&art).iter().map(|b|format!("{:02x}",b)).collect::<String>()})).unwrap();
        let sig=STANDARD.encode(minisign::sign(Some(&k.pk),&k.sk,Cursor::new(&raw),Some("disposable-test"),None).unwrap().to_string());
        assert!(parse_release(&pk,&sig,&raw,&Version::new(0,1,0)).is_ok());assert!(parse_release(&wrong,&sig,&raw,&Version::new(0,1,0)).is_err());assert!(parse_release(&pk,&sig,&raw,&Version::new(0,2,0)).is_err());assert!(parse_release(&pk,&sig,&raw,&Version::new(0,3,0)).is_err());
        let mut mutated=raw.clone();mutated.push(b' ');assert!(parse_release(&pk,&sig,&mutated,&Version::new(0,1,0)).is_err());
        let ln=TcpListener::bind("127.0.0.1:0").unwrap();let addr=ln.local_addr().unwrap();let raw_copy=raw.clone();let sig_copy=sig.clone();let art_copy=art.clone();
        let srv=thread::spawn(move||{for _ in 0..4{let(mut stream,_)=ln.accept().unwrap();stream.set_read_timeout(Some(std::time::Duration::from_secs(5))).unwrap();let mut request=Vec::new();let mut b=[0;1024];while !request.windows(4).any(|w|w==b"\r\n\r\n"){let n=stream.read(&mut b).unwrap();if n==0{break}request.extend_from_slice(&b[..n]);}let line=String::from_utf8_lossy(&request);let path=line.split_whitespace().nth(1).unwrap_or("");let body=match path{"/manifest"=>raw_copy.as_slice(),"/manifest.sig"=>sig_copy.as_bytes(),"/artifact"=>art_copy.as_slice(),"/corrupt"=>b"MZ corrupted",_=>b"not found"};write!(stream,"HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",body.len()).unwrap();stream.write_all(body).unwrap();}});
        let url=format!("http://{}",addr);let allow=|u:&reqwest::Url,_:&reqwest::Url|u.scheme()=="http"&&u.host_str()==Some("127.0.0.1")&&u.port()==Some(addr.port());
        tauri::async_runtime::block_on(async{let c=client().unwrap();let check=check_feed(&c,&format!("{url}/manifest"),&pk,&Version::new(0,1,0),allow).await.unwrap();assert_eq!(fetch_candidate(&c,&check,&format!("{url}/artifact"),allow).await.unwrap(),art);assert!(fetch_candidate(&c,&check,&format!("{url}/corrupt"),allow).await.is_err());});srv.join().unwrap();
        let start=reqwest::Url::parse(MANIFEST).unwrap();for u in ["http://github.com/a","https://github.com.evil.test/a","https://127.0.0.1/a","https://x@github.com/a","https://release-assets.githubusercontent.com:8443/a"]{assert!(!release_url(&reqwest::Url::parse(u).unwrap(),&start));}
    }
    #[test] fn unsigned_build_is_fail_closed(){
        let s=status("0.1.0".into(),"signing-key-not-provisioned");
        assert!(!s.can);
        assert_eq!(s.reason,"signing-key-not-provisioned");
        assert_eq!(s.version,"0.1.0");
        assert_eq!(s.channel,"linea-rust-windows-x64");
        assert!(MANIFEST.contains("/linea-rust-channel/"));
        assert!(!MANIFEST.contains("/releases/latest/"));
        assert!(!MANIFEST.contains("latest.yml"));
    }
}
