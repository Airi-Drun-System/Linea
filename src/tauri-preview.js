'use strict';
// Official player bridge and bounded native requests; no Electron-only APIs are emulated.
(() => {
  const native = window.__TAURI__?.core;
  if (!native || window.lnApp) return;
  document.documentElement.dataset.runtime = 'tauri-preview';
  const currentWindow=window.__TAURI__?.window?.getCurrentWindow();
  async function winAction(action){
    if(!currentWindow)return;
    try{
      if(action==='min')await native.invoke('tray_action',{action:'min'});
      else if(action==='max')await currentWindow.toggleMaximize();
      else if(action==='close')await currentWindow.close();
      else if(action==='fullscreen')await currentWindow.setFullscreen(!(await currentWindow.isFullscreen()));
    }catch(e){console.warn('Linea window action:',e);}
  }
  // Tauri has no Electron app-region integration on Windows; only the
  // unobstructed topbar surface forwards native drag/double-click gestures.
  function chromeReady(){
    const top=document.querySelector('.topbar');if(!top||!currentWindow)return;
    const interactive='button,a,input,select,textarea,[role=button],[contenteditable],.winBtns';
    top.addEventListener('mousedown',e=>{
      if(e.button!==0||e.target.closest(interactive))return;
      e.preventDefault();
      if(e.detail===2)winAction('max');
      else if(e.detail===1)currentWindow.startDragging().catch(e=>console.warn('Linea drag:',e));
    });
    addEventListener('keydown',e=>{
      if(e.key==='F11'&&!e.repeat){e.preventDefault();winAction('fullscreen');}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',chromeReady,{once:true});else chromeReady();
  let stepReady=null,keysQueue=Promise.resolve(),keysEnabled=false;
  window.lnApp = Object.freeze({
    onStep:cb=>{
      stepReady=window.__TAURI__.event.listen('ln-global-step',e=>{if(keysEnabled&&[-1,1,'play','pause'].includes(e.payload))cb(e.payload);});
      return stepReady;
    },
    globalKeys:enabled=>{
      keysEnabled=!!enabled;
      const requested=keysEnabled;
      // Keep rapid toggle changes ordered and suppress any queued events after off.
      keysQueue=keysQueue.then(async()=>{
        try{if(!stepReady)return false;await stepReady;return await native.invoke('global_keys_set',{enabled:requested});}
        catch(e){console.warn('Linea hotkeys:',e);return false;}
      });
      return keysQueue;
    },
    colonizationTrack:async()=>{
      const raw=await native.invoke('colonization_track').catch(()=>null);
      const data=raw instanceof ArrayBuffer?new Uint8Array(raw):ArrayBuffer.isView(raw)?new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength):Array.isArray(raw)&&raw.length<=32*1024*1024+1?Uint8Array.from(raw):null;
      if(!data||data.byteLength<2||data.byteLength>32*1024*1024+1||![1,2].includes(data[0]))return null;
      return {bytes:data.subarray(1),type:data[0]===1?'audio/mpeg':'video/mp4'};
    },
    trackReveal:Object.freeze({
      begin:meta=>native.invoke('track_reveal_begin',meta),
      chunk:(id,offset,bytes)=>native.invoke('track_reveal_chunk',{id,offset,bytes:Array.from(bytes)}),
      finish:id=>native.invoke('track_reveal_finish',{id}),
      cancel:id=>native.invoke('track_reveal_cancel',{id})
    }),
    tauriPreview: true,
    win:winAction,
    prefs:q=>native.invoke('tray_prefs',{enabled:q.tray!==false}).catch(console.warn),
    trayState:()=>native.invoke('tray_state'),
    trayAction:action=>native.invoke('tray_action',{action}),
    trayExitReady:()=>native.invoke('tray_exit_ready'),
    onTrayExit:cb=>window.__TAURI__.event.listen('ln-tray-exit',cb),
    migration:Object.freeze({probe:()=>native.invoke("migration_probe"),receipt:id=>native.invoke("migration_receipt",{id}),confirm:(id,verifiedSongs,verifiedBgs,verifiedBytes)=>native.invoke("migration_confirm",{id,verifiedSongs,verifiedBgs,verifiedBytes}),open:()=>native.invoke("migration_open"),read:(id,offset,len)=>native.invoke("migration_read",{id,offset,len}),close:()=>native.invoke("migration_close")}),
    pinIdentity:()=>native.invoke("pin_identity"),voiceTextOnly:true,voiceStatus:async()=>({ok:false,code:"unsupported"}),
    mobile: false,
    catalogJson: (url) => native.invoke('catalog_json',{url}),
    findLyrics: (q) => lrclibFind((url) => native.invoke('lyrics_json', { url }), q),
    openLyricsSearch: (site,query) => native.invoke('open_lyrics_search',{site,query}),
    bridgeUrl: () => native.invoke('bridge_url'),
    oembed: (kind, url) => native.invoke('net_oembed', { kind, url }).catch(() => null),
    netImg: async (url) => {
      const bytes = await native.invoke('net_img', { url }).catch(() => null);
      if (!bytes) return null;
      if (bytes instanceof ArrayBuffer) return bytes;
      if (ArrayBuffer.isView(bytes)) return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice().buffer;
      if (Array.isArray(bytes)) return Uint8Array.from(bytes).buffer;
      return null;
    },
    netFinal: (url) => native.invoke('net_final', { url }),
    netFile: async () => { throw new Error('В Rust прямые ссылки на файлы пока не поддерживаются. Добавь аудиофайл с устройства.'); },
    browse: (site, query = '') => native.invoke('open_site', { site, query: String(query) }),
    openTrack: (kind, url) => native.invoke('open_track', { kind, url }),
    updState:async()=>{const s=await native.invoke('rust_update_state');return {...s,version:s.version+' - Rust'+(s.can?'':' (\u043f\u043e\u0434\u043f\u0438\u0441\u044c \u0435\u0449\u0451 \u043d\u0435 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043d\u0430)')};},
    updCheck:()=>native.invoke('rust_update_check'),
    updInstall:()=>native.invoke('rust_update_install'),
    updateStartupReady:()=>native.invoke('update_startup_ready'),
    log: (...args) => console.warn(...args),
  });
  const notice = document.createElement('p');
  notice.className = 'small';
  notice.textContent = 'Linea работает на Rust/Tauri. Закрытие и сворачивание в трей доступны в настройках внешнего вида. Нативный оверлей пока не поддерживается.';
  document.querySelector('[data-settings-panel="about"] .settingsTitle')?.append(notice);
})();
