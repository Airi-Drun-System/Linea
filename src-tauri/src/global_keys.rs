//! Four opt-out Windows media shortcuts, matching the legacy Electron binding.
//! RegisterHotKey receives only those four combinations, not ordinary keyboard
//! events. The worker thread owns registrations and never records key data.
use std::sync::{Mutex,mpsc};
use std::time::Duration;
use tauri::{Emitter,Manager,WebviewWindow};

const KEYS: [(u32, i32);4] = [(0x25, 1),(0x27, 2),(0x22, 3),(0x21, 4)];
const FULL_MASK:u8=(1<<KEYS.len())-1;

#[derive(Default)]
pub struct GlobalKeysState {
    sender:Mutex<Option<mpsc::Sender<Request>>>,
}
struct Request { enabled:bool, reply:mpsc::SyncSender<bool> }

fn action_for(id:usize,vk:u32)->Option<serde_json::Value>{
    let (_,hotkey_id)=KEYS.iter().find(|(key,hotkey_id)|*hotkey_id as usize==id&&*key==vk)?;
    Some(match hotkey_id {
        1=>serde_json::json!(-1),
        2=>serde_json::json!(1),
        3=>serde_json::json!("play"),
        4=>serde_json::json!("pause"),
        _=>return None
    })
}

#[derive(Default)]
struct Registered(u8);
impl Registered {
    fn grab(&mut self,mut register:impl FnMut(u32,i32)->bool)->bool{
        for (i,(vk,id)) in KEYS.into_iter().enumerate(){
            if self.0&(1<<i)==0 && register(vk,id){self.0|=1<<i;}
        }
        self.complete()
    }
    fn release(&mut self,mut unregister:impl FnMut(i32)){
        for (i,(_,id)) in KEYS.into_iter().enumerate(){
            if self.0&(1<<i)!=0 {unregister(id);}
        }
        self.0=0;
    }
    fn complete(&self)->bool{self.0==FULL_MASK}
    fn contains(&self,id:usize)->bool{
        KEYS.iter().position(|(_,known)|*known as usize==id)
            .is_some_and(|i| self.0&(1<<i)!=0)
    }
}

#[cfg(windows)]
mod platform{
    use super::*;
    use std::time::Instant;
    const WM_HOTKEY:u32=0x0312;
    const MOD_NOREPEAT:u32=0x4000;
    const PM_REMOVE:u32=1;
    // ABI of Windows MSG (including its private last DWORD), no pointer dereferences.
    #[repr(C)]
    struct Msg{ hwnd:isize, message:u32, w_param:usize, l_param:isize, time:u32, x:i32, y:i32, l_private:u32 }
    #[link(name="user32")]
    extern "system" {
        fn RegisterHotKey(hwnd:isize,id:i32,modifiers:u32,vk:u32)->i32;
        fn UnregisterHotKey(hwnd:isize,id:i32)->i32;
        fn PeekMessageW(msg:*mut Msg,hwnd:isize,min:u32,max:u32,remove:u32)->i32;
    }
    fn register(vk:u32,id:i32)->bool{unsafe{RegisterHotKey(0,id,MOD_NOREPEAT,vk)!=0}}
    fn unregister(id:i32){unsafe{UnregisterHotKey(0,id);}}
    fn get_hotkey()->Option<(usize,u32)>{
        let mut msg=std::mem::MaybeUninit::<Msg>::zeroed();
        // Filter only WM_HOTKEY; no low-level keyboard hook or input inspection.
        if unsafe{PeekMessageW(msg.as_mut_ptr(),0,WM_HOTKEY,WM_HOTKEY,PM_REMOVE)}==0{return None;}
        let msg=unsafe{msg.assume_init()};
        if msg.message!=WM_HOTKEY{return None;}
        Some((msg.w_param,((msg.l_param as usize>>16)&0xffff) as u32))
    }
    fn drain(){while get_hotkey().is_some(){}}
    pub fn run(app:tauri::AppHandle,rx:mpsc::Receiver<Request>){
        let mut registered=Registered::default();
        let mut enabled=false;
        let mut next_retry=Instant::now();
        // Initialize a Win32 message queue on this thread before registration.
        drain();
        loop{
            let next=if enabled{rx.recv_timeout(Duration::from_millis(20))}else{rx.recv().map_err(|_|mpsc::RecvTimeoutError::Disconnected)};
            match next{
                Ok(request)=>{
                    enabled=request.enabled;
                    let ok=if enabled {
                        drain();
                        next_retry=Instant::now()+Duration::from_secs(3);
                        registered.grab(register)
                    }else{
                        registered.release(unregister);
                        drain();
                        true
                    };
                    let _=request.reply.send(ok);
                },
                Err(mpsc::RecvTimeoutError::Disconnected)=>break,
                Err(mpsc::RecvTimeoutError::Timeout)=>{}
            }
            if enabled&&!registered.complete()&&Instant::now()>=next_retry{
                registered.grab(register);
                next_retry=Instant::now()+Duration::from_secs(3);
            }
            while let Some((id,vk))=get_hotkey(){
                if enabled&&registered.contains(id){
                    if let Some(action)=action_for(id,vk){
                        if let Some(window)=app.get_webview_window("main"){
                            let _=window.emit("ln-global-step",action);
                        }
                    }
                }
            }
        }
        registered.release(unregister);
    }
}

#[tauri::command]
pub async fn global_keys_set(window:WebviewWindow,enabled:bool)->Result<bool,String>{
    if window.label()!="main"{return Err("Invalid window".into());}
    #[cfg(windows)]
    {
        let app=window.app_handle();
        let state=app.state::<GlobalKeysState>();
        let mut sender=state.sender.lock().map_err(|_|"Hotkey state unavailable")?;
        if sender.is_none(){
            if !enabled{return Ok(true);}
            let (tx,rx)=mpsc::channel();
            let handle=app.clone();
            std::thread::Builder::new().name("linea-hotkeys".into()).spawn(move||platform::run(handle,rx))
                .map_err(|e|e.to_string())?;
            *sender=Some(tx);
        }
        let (tx,rx)=mpsc::sync_channel(1);
        if sender.as_ref().unwrap().send(Request{enabled,reply:tx}).is_err(){
            *sender=None;
            return Err("Hotkey worker stopped".into());
        }
        // Serialize concurrent requests so a checkbox change cannot race a prior change.
        rx.recv_timeout(Duration::from_secs(2)).map_err(|_|"Hotkey worker timed out".into())
    }
    #[cfg(not(windows))]
    { Ok(!enabled) }
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn only_four_exact_actions(){
        for (id,vk,want) in [(1,0x25,serde_json::json!(-1)),(2,0x27,serde_json::json!(1)),(3,0x22,serde_json::json!("play")),(4,0x21,serde_json::json!("pause"))]{
            assert_eq!(action_for(id,vk),Some(want));
            assert!(action_for(id,0x20).is_none());
        }
        assert!(action_for(10,0x25).is_none());
    }
    #[test]
    fn retry_only_unavailable_and_release_all(){
        let mut r=Registered::default();
        let mut seen=vec![];
        assert!(!r.grab(|vk,id|{seen.push((vk,id));id!=2}));
        assert_eq!(seen,KEYS);
        assert!(r.contains(1)&&!r.contains(2)&&r.contains(3)&&r.contains(4));
        seen.clear();
        assert!(r.grab(|vk,id|{seen.push((vk,id));true}));
        assert_eq!(seen,vec![(0x27,2)]);
        assert!(r.complete());
        seen.clear();
        assert!(r.grab(|vk,id|{seen.push((vk,id));false}));
        assert!(seen.is_empty());
        let mut released=vec![];
        r.release(|id|released.push(id));
        assert_eq!(released,vec![1,2,3,4]);
        r.release(|_|panic!("already released"));
        assert!(!r.complete());
    }
}
