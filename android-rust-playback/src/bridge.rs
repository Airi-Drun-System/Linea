use crate::playback::Player;
use jni::{JNIEnv,objects::{JClass,JString},sys::{jboolean,jint,jlong,jlongArray,jshortArray}};
use std::{collections::BTreeMap,path::Path,sync::{Mutex,OnceLock,atomic::{AtomicU64,Ordering}},ptr::null_mut};
fn registry()->&'static Mutex<BTreeMap<u64,Player>> {
    static P:OnceLock<Mutex<BTreeMap<u64,Player>>>=OnceLock::new();
    P.get_or_init(||Mutex::new(BTreeMap::new()))
}
fn with<T>(h:jlong,f:impl FnOnce(&mut Player)->T)->Option<T>{
    if h<=0{return None;}
    registry().lock().ok()?.get_mut(&(h as u64)).map(f)
}
fn create()->jlong{
    static NEXT:AtomicU64=AtomicU64::new(1);
    let Ok(mut p)=registry().lock() else{return 0;};
    if p.len()>=8{return 0;}
    let h=NEXT.fetch_add(1,Ordering::Relaxed);
    if h>i64::MAX as u64{return 0;}
    p.insert(h,Player::default());h as jlong
}
fn destroy(h:jlong){if let Ok(mut p)=registry().lock(){p.remove(&(h as u64));}}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeCreate(_:JNIEnv,_:JClass)->jlong{create()}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeDestroy(_:JNIEnv,_:JClass,h:jlong){destroy(h);}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeAppend(mut e:JNIEnv,_:JClass,h:jlong,path:JString)->jboolean{
    let Ok(path)=e.get_string(&path) else{return 0};
    let p:String=path.into();
    with(h,|x|x.append(Path::new(&p)).is_ok()).unwrap_or(false) as jboolean
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeStep(_:JNIEnv,_:JClass,h:jlong,d:jint)->jboolean{
    if !matches!(d,-1|1){return 0;}
    with(h,|p|p.step(d).unwrap_or(false)).unwrap_or(false) as jboolean
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativePlay(_:JNIEnv,_:JClass,h:jlong)->jboolean{
    with(h,|p|p.play().is_ok()).unwrap_or(false) as jboolean
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativePause(_:JNIEnv,_:JClass,h:jlong){with(h,Player::pause);}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeSeek(_:JNIEnv,_:JClass,h:jlong,frame:jlong)->jlong{
    with(h,|p|p.seek(frame.max(0) as u64).map(|n|n as i64).unwrap_or(-1)).unwrap_or(-1)
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeRendered(_:JNIEnv,_:JClass,h:jlong,frame:jlong){
    with(h,|p|p.report_rendered(frame.max(0) as u64));
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeState(e:JNIEnv,_:JClass,h:jlong)->jlongArray{
    let Some(s)=with(h,|p|p.snapshot()) else{return null_mut()};
    let Ok(a)=e.new_long_array(s.len() as jint) else{return null_mut()};
    if e.set_long_array_region(&a,0,&s).is_err(){return null_mut();}a.into_raw()
}
#[no_mangle]pub extern "system" fn Java_com_vegasdev_linea_RustPlayback_nativeRead(e:JNIEnv,_:JClass,h:jlong,frames:jint)->jshortArray{
    let Some(Ok(pcm))=with(h,|p|p.pull(frames.clamp(1,4096) as usize)) else{return null_mut()};
    let Ok(a)=e.new_short_array(pcm.len() as jint) else{return null_mut()};
    if e.set_short_array_region(&a,0,&pcm).is_err(){return null_mut();}a.into_raw()
}

#[cfg(test)]
#[test]fn handle_isolation_and_late_calls(){
    let a=create();let b=create();assert!(a>0&&b>0&&a!=b);
    assert_eq!(with(a,|p|p.snapshot()[5]),Some(0));
    destroy(a);assert!(with(a,|p|p.snapshot()).is_none());
    assert_eq!(with(b,|p|p.snapshot()[5]),Some(0));destroy(b);
}
