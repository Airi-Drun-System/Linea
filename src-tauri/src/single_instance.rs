/* Windows single-instance gate: no libraries, sockets, files, commands or
 * argument forwarding. The kernel mutex protects profile configuration and
 * Tauri creation; an auto-reset event requests that the existing window show.
 * The updater's independently verified helper runs before this gate. */
#[cfg(windows)]
mod native {
    use std::{io, marker::PhantomData, path::Path, rc::Rc, sync::{Arc, atomic::{AtomicU32,AtomicU64,Ordering}}, time::Duration};
    use sha2::{Digest,Sha256};

    type Raw = isize;
    const WAIT_OBJECT_0:u32=0;
    const WAIT_ABANDONED:u32=0x80;
    const WAIT_TIMEOUT:u32=0x102;
    const INFINITE:u32=u32::MAX;
    #[repr(C)] #[derive(Default)] struct FileTime { low:u32, high:u32 }
    impl FileTime { fn ticks(&self)->u64 { ((self.high as u64)<<32)|self.low as u64 } }

    #[link(name="kernel32")] unsafe extern "system" {
        fn CreateMutexW(attr:*const (),initial_owner:i32,name:*const u16)->Raw;
        fn ReleaseMutex(mutex:Raw)->i32;
        fn CreateEventW(attr:*const (),manual:i32,initial:i32,name:*const u16)->Raw;
        fn SetEvent(event:Raw)->i32;
        fn WaitForSingleObject(handle:Raw,millis:u32)->u32;
        fn WaitForMultipleObjects(count:u32,handles:*const Raw,all:i32,millis:u32)->u32;
        fn CloseHandle(handle:Raw)->i32;
        fn CreateFileMappingW(file:Raw,attr:*const (),protect:u32,max_high:u32,max_low:u32,name:*const u16)->Raw;
        fn MapViewOfFile(mapping:Raw,access:u32,offset_high:u32,offset_low:u32,size:usize)->*mut ();
        fn UnmapViewOfFile(address:*const ())->i32;
        fn GetCurrentProcess()->Raw;
        fn OpenProcess(access:u32,inherit:i32,pid:u32)->Raw;
        fn GetProcessTimes(process:Raw,created:*mut FileTime,exit:*mut FileTime,kernel:*mut FileTime,user:*mut FileTime)->i32;
        fn QueryFullProcessImageNameW(process:Raw,flags:u32,filename:*mut u16,size:*mut u32)->i32;
    }
    #[link(name="user32")] unsafe extern "system" { fn AllowSetForegroundWindow(pid:u32)->i32; }
    fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
    fn last_error()->String {io::Error::last_os_error().to_string()}
    fn path_key(path:&Path)->Result<String,String>{
        Ok(path.canonicalize().map_err(|e|e.to_string())?.to_string_lossy().to_lowercase())
    }
    fn namespace(profile:&Path)->Result<String,String>{
        let hash=Sha256::digest(path_key(profile)?.as_bytes()).iter().map(|b|format!("{b:02x}")).collect::<String>();
        Ok(format!(r"Local\com.vegasdev.linea.instance.v1.{hash}"))
    }
    struct Handle(Raw);
    impl Handle {
        fn checked(h:Raw)->Result<Self,String>{if h==0 {Err(last_error())} else {Ok(Self(h))}}
        fn event(name:Option<&str>,manual:bool)->Result<Self,String>{
            let name=name.map(wide);
            Self::checked(unsafe{CreateEventW(std::ptr::null(),manual as i32,0,name.as_ref().map_or(std::ptr::null(),|v|v.as_ptr()))})
        }
        fn wait(&self,ms:u32)->Result<u32,String>{
            let status=unsafe{WaitForSingleObject(self.0,ms)};
            if status==u32::MAX {Err(last_error())} else {Ok(status)}
        }
        fn signal(&self)->Result<(),String>{if unsafe{SetEvent(self.0)}!=0{Ok(())}else{Err(last_error())}}
    }
    impl Drop for Handle {fn drop(&mut self){unsafe{CloseHandle(self.0);}}}
    // The owning thread retains this until Tauri exits. Never move it to
    // another thread: Windows mutex ownership is thread-affine.
    struct OwnedMutex(Handle,PhantomData<Rc<()>>);
    impl Drop for OwnedMutex {fn drop(&mut self){unsafe{ReleaseMutex(self.0.0);}}}

    // One PID and its creation time, not instructions or paths. Verify BOTH
    // against an open handle to the exact executable before foreground delegation.
    #[repr(C)] struct OwnerData { pid:AtomicU32, reserved:AtomicU32, started:AtomicU64 }
    struct OwnerMap { _mapping:Handle, ptr:*mut OwnerData }
    impl OwnerMap {
        fn open(name:&str)->Result<Self,String>{
            let name=wide(name);
            let mapping=Handle::checked(unsafe{CreateFileMappingW(-1,std::ptr::null(),0x04,0,std::mem::size_of::<OwnerData>() as u32,name.as_ptr())})?;
            let ptr=unsafe{MapViewOfFile(mapping.0,0x06,0,0,std::mem::size_of::<OwnerData>())} as *mut OwnerData;
            if ptr.is_null(){return Err(last_error())}
            Ok(Self{_mapping:mapping,ptr})
        }
        fn data(&self)->&OwnerData{unsafe{&*self.ptr}}
        fn publish(&self){
            let started=creation_time(unsafe{GetCurrentProcess()}).unwrap_or(0);
            self.data().started.store(started,Ordering::Relaxed);
            self.data().pid.store(std::process::id(),Ordering::Release);
        }
        fn clear(&self){self.data().pid.store(0,Ordering::Release);}
        fn owner(&self)->(u32,u64){
            let pid=self.data().pid.load(Ordering::Acquire);
            let started=self.data().started.load(Ordering::Relaxed);
            if pid!=self.data().pid.load(Ordering::Acquire){(0,0)}else{(pid,started)}
        }
    }
    impl Drop for OwnerMap{fn drop(&mut self){unsafe{UnmapViewOfFile(self.ptr.cast());}}}
    fn creation_time(process:Raw)->Option<u64>{
        let(mut c,mut e,mut k,mut u)=(FileTime::default(),FileTime::default(),FileTime::default(),FileTime::default());
        if unsafe{GetProcessTimes(process,&mut c,&mut e,&mut k,&mut u)}!=0{Some(c.ticks())}else{None}
    }
    fn verified_process(pid:u32,started:u64,expected:&Path)->Option<Handle>{
        if pid==0||started==0{return None}
        let process=Handle::checked(unsafe{OpenProcess(0x1000,0,pid)}).ok()?;
        if creation_time(process.0)?!=started{return None}
        let mut data=[0u16;32768];let mut len=data.len() as u32;
        if unsafe{QueryFullProcessImageNameW(process.0,0,data.as_mut_ptr(),&mut len)}==0{return None}
        let image=std::path::PathBuf::from(String::from_utf16(&data[..len as usize]).ok()?);
        if path_key(&image).ok()?!=path_key(expected).ok()?{return None}
        Some(process)
    }
    fn delegate_foreground(map:&OwnerMap){
        let (pid,started)=map.owner();
        // Keep the handle open across this call so a recycled PID cannot
        // refer to a different process. Failure only affects focus, not activation.
        if let Ok(exe)=std::env::current_exe(){
            if let Some(_process)=verified_process(pid,started,&exe){
                unsafe{AllowSetForegroundWindow(pid);}
            }
        }
    }
    #[derive(Clone)]
    pub struct Activation{event:Arc<Handle>,stop:Arc<Handle>}
    impl Activation {
        pub fn listen<F>(self,mut on_activate:F) where F:FnMut()+Send+'static {
            std::thread::spawn(move||{
                let handles=[self.stop.0,self.event.0];
                loop {
                    match unsafe{WaitForMultipleObjects(2,handles.as_ptr(),0,INFINITE)}{
                        WAIT_OBJECT_0=>break,
                        1=>on_activate(),
                        _=>break,
                    }
                }
            });
        }
    }
    pub struct Primary{_owned:OwnedMutex,map:OwnerMap,activation:Activation}
    impl Primary {pub fn activation(&self)->Activation{self.activation.clone()}}
    impl Drop for Primary {
        fn drop(&mut self){self.map.clear();let _=self.activation.stop.signal();/* owned released by Drop */}
    }
    fn acquire_named(name:&str)->Result<Option<Primary>,String>{
        // Event and owner map precede the mutex, so an activation is retained
        // even if the primary hasn't configured WebView or registered its listener yet.
        let event=Arc::new(Handle::event(Some(&format!("{name}.activate")),false)?);
        let map=OwnerMap::open(&format!("{name}.owner"))?;
        let mutex_name=wide(&format!("{name}.mutex"));
        let mutex=Handle::checked(unsafe{CreateMutexW(std::ptr::null(),0,mutex_name.as_ptr())})?;
        let mut status=mutex.wait(0)?;
        if status==WAIT_TIMEOUT {
            // If the first process is still publishing its identity, wait
            // briefly for it. Coalesced clicks are one activation, not a new tray.
            for _ in 0..10 {
                if map.owner().0!=0{break}
                std::thread::sleep(Duration::from_millis(25));
            }
            // During normal shutdown, ownership may have become available.
            // Acquire it atomically rather than signal a process that just exited.
            status=mutex.wait(0)?;
            if status==WAIT_TIMEOUT {
                delegate_foreground(&map);
                event.signal()?;
                return Ok(None)
            }
        }
        if status!=WAIT_OBJECT_0&&status!=WAIT_ABANDONED{return Err(format!("Unexpected instance mutex status {status}"))}
        let owned=OwnedMutex(mutex,PhantomData);
        let stop=Arc::new(Handle::event(None,true)?);
        map.publish();
        Ok(Some(Primary{_owned:owned,map,activation:Activation{event,stop}}))
    }
    pub fn acquire()->Result<Option<Primary>,String>{
        let profile=std::env::var_os("APPDATA").ok_or("No application-data directory")?;
        acquire_named(&namespace(Path::new(&profile))?)
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::{process::{Command,Stdio}, sync::atomic::AtomicUsize};
        static SEQ:AtomicUsize=AtomicUsize::new(0);
        fn fresh()->String{format!(r"Local\Linea-single-instance-test-{}-{}",std::process::id(),SEQ.fetch_add(1,Ordering::Relaxed))}
        fn child(name:&str,mode:&str)->std::process::Child {
            Command::new(std::env::current_exe().unwrap()).args(["--exact","single_instance::native::tests::child_probe","--nocapture"])
                .env("LINEA_SI_TEST_NAME",name).env("LINEA_SI_TEST_MODE",mode).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap()
        }
        fn result(child:std::process::Child)->String{
            let output=child.wait_with_output().unwrap();
            assert!(output.status.success(),"{}",String::from_utf8_lossy(&output.stderr));
            String::from_utf8_lossy(&output.stdout).into_owned()
        }
        #[test] fn child_probe(){
            let Ok(name)=std::env::var("LINEA_SI_TEST_NAME")else{return};
            let mode=std::env::var("LINEA_SI_TEST_MODE").unwrap();
            match acquire_named(&name).unwrap(){
                None=>{assert_ne!(mode,"primary");println!("LINEA_TEST_SECONDARY");},
                Some(p)=>{
                    assert_ne!(mode,"secondary");println!("LINEA_TEST_PRIMARY");
                    if mode=="race"{assert_eq!(p.activation.event.wait(5000).unwrap(),WAIT_OBJECT_0);}
                    if mode=="abandon"{std::process::exit(0);}
                }
            }
        }
        #[test] fn launch_before_listener_and_reopen(){
            let name=fresh();let p=acquire_named(&name).unwrap().unwrap();
            assert!(result(child(&name,"secondary")).contains("LINEA_TEST_SECONDARY"));
            // No listener was created: the signal must still be pending.
            assert_eq!(p.activation.event.wait(1000).unwrap(),WAIT_OBJECT_0);
            // Auto reset means no extra/stale signal.
            assert_eq!(p.activation.event.wait(0).unwrap(),WAIT_TIMEOUT);
            drop(p);
            assert!(result(child(&name,"primary")).contains("LINEA_TEST_PRIMARY"));
        }
        #[test] fn concurrent_startup_has_exactly_one_owner(){
            for _ in 0..5 {
                let name=fresh();let a=child(&name,"race");let b=child(&name,"race");
                let out=result(a)+&result(b);
                assert_eq!(out.matches("LINEA_TEST_PRIMARY").count(),1,"{out}");
                assert_eq!(out.matches("LINEA_TEST_SECONDARY").count(),1,"{out}");
            }
        }
        #[test] fn callback_delivery_and_release() {
            let name=fresh();let p=acquire_named(&name).unwrap().unwrap();
            let (tx,rx)=std::sync::mpsc::channel();
            p.activation().listen(move||tx.send(()).unwrap());
            assert!(result(child(&name,"secondary")).contains("LINEA_TEST_SECONDARY"));
            rx.recv_timeout(Duration::from_secs(2)).unwrap();
            drop(p);
            assert_eq!(rx.recv_timeout(Duration::from_secs(2)),Err(std::sync::mpsc::RecvTimeoutError::Disconnected));
        }
        #[test] fn crashed_owner_leaves_no_stale_mutex(){
            let name=fresh();
            // Keep a handle so Windows retains the object and returns abandoned.
            let mutex_name=wide(&format!("{name}.mutex"));
            let _keep=Handle::checked(unsafe{CreateMutexW(std::ptr::null(),0,mutex_name.as_ptr())}).unwrap();
            assert!(result(child(&name,"abandon")).contains("LINEA_TEST_PRIMARY"));
            let recovered=acquire_named(&name).unwrap().unwrap();drop(recovered);
            assert!(result(child(&name,"primary")).contains("LINEA_TEST_PRIMARY"));
        }
        #[test] fn verified_pid_rejects_wrong_birth_and_image(){
            let id=std::process::id();let exe=std::env::current_exe().unwrap();
            let time=creation_time(unsafe{GetCurrentProcess()}).unwrap();
            assert!(verified_process(id,time,&exe).is_some());
            assert!(verified_process(id,time+1,&exe).is_none());
            assert!(verified_process(id,time,exe.parent().unwrap()).is_none());
            assert!(verified_process(0,time,&exe).is_none());
        }
    }
}

#[cfg(windows)]
pub use native::acquire;

#[cfg(not(windows))]
pub struct Primary;
#[cfg(not(windows))]
pub struct Activation;
#[cfg(not(windows))]
impl Primary {pub fn activation(&self)->Activation{Activation}}
#[cfg(not(windows))]
impl Activation {pub fn listen<F>(self,_on_activate:F) where F:FnMut()+Send+'static{}}
#[cfg(not(windows))]
pub fn acquire()->Result<Option<Primary>,String>{Ok(Some(Primary))}