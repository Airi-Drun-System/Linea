'use strict';
// Linea на Android (Capacitor): то же окно, что на ПК, но вместо Electron — запросы из самой страницы
// (Capacitor пускает их нативно, без CORS) и маленький нативный плагин Linea: «Поделиться», фоновая музыка, «Назад»
(() => {
  const C = window.Capacitor;
  if (window.lnApp || !C || !C.isNativePlatform || !C.isNativePlatform()) return;
  document.documentElement.classList.add('mobile');
  // без плагина (старый мост) всё остальное — поиск, обновления, настройки — всё равно работает
  const L = C.registerPlugin ? C.registerPlugin('Linea') : { addListener: () => {}, playing: async () => {}, minimize: async () => {} };
  // Native transparent bars: reserve insets only for interactive content.
  const root = document.documentElement;
  window.lnApplySystemInsets = data => {
    if (!data || data.edge !== true) return;
    for (const side of ["top", "bottom", "left", "right"]) {
      const n = Number(data[side]);
      root.style.setProperty("--ln-native-" + side, Math.max(0, Math.min(180, Number.isFinite(n) ? n : 0)) + "px");
    }
    root.classList.add("ln-edge");
  };
  let lastLight = null;
  function syncSystemBars(force = false) {
    const light = root.dataset.theme === "light";
    if (!force && lastLight === light) return;
    lastLight = light;
    if (typeof L.systemBars === "function")
      Promise.resolve(L.systemBars({light})).then(window.lnApplySystemInsets).catch(() => {});
  }
  new MutationObserver(() => syncSystemBars()).observe(root, {attributes:true, attributeFilter:["data-theme"]});
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncSystemBars(true); });
  window.addEventListener("resize", () => syncSystemBars(true), {passive:true});
  syncSystemBars(true);
  const BUILD = window.LN_BUILD || 0; // номер сборки, его вписывает сборка APK (build.js)
  const PREVIEW = window.LN_PREVIEW === true;
  const RUST_PLAYBACK = PREVIEW && /^0[.]0[.][23]-rustlab$/.test(window.LN_VERSION || '');
  const RUST_COMPRESSED = RUST_PLAYBACK && window.LN_VERSION === '0.0.3-rustlab';
  let rustStatusMarker = null, rustRuns = 0, rustPlaybackOpening = false;
  if (PREVIEW && /^0[.]0[.][123]-rustlab$/.test(window.LN_VERSION || '')) {
    const identity = document.getElementById?.('verTxt')?.parentElement;
    if (identity) {
      rustStatusMarker = document.createElement('div');
      rustStatusMarker.className = 'small';
      rustStatusMarker.textContent = 'Rust Lab · проверка ядра…';
      identity.append(rustStatusMarker);
      if (RUST_PLAYBACK) {
        const btn=document.createElement('button');
        btn.type='button';btn.className='chipB';btn.id='rustPlaybackLab';
        btn.textContent='Открыть Rust Playback Lab';btn.disabled=true;
        const note=document.createElement('div');note.className='small';
        note.textContent=RUST_COMPRESSED ? 'Локальный тест WAV / MP3 / FLAC / M4A · отдельно от обычного плеера' : 'Локальный тест WAV · не заменяет обычный плеер';
        identity.append(note,btn);
        Promise.resolve(L.rustPlaybackState?.()).then(s=>{
          btn.disabled=!(s?.available===true);
          if(btn.disabled)note.textContent='Native playback недоступен';
        }).catch(()=>{note.textContent='Native playback недоступен';});
        btn.addEventListener('click',async()=>{
          if(rustPlaybackOpening||window.lnRustPlaybackActive)return;
          rustPlaybackOpening=true;window.lnRustPlaybackActive=true;btn.disabled=true;
          try{
            if(typeof window.lnPrepareRustPlaybackLab!=='function'||!window.lnPrepareRustPlaybackLab()){
              throw Error('Останови онлайн-трек: для теста выбери локальную песню или пустой плеер');
            }
            await L.openRustPlayback();
            note.textContent=RUST_COMPRESSED ? 'Native Playback: WAV / MP3 / FLAC / M4A' : 'Native Playback: тестовый WAV';
          }catch(error){
            window.lnRustPlaybackActive=false;
            note.textContent=String(error?.message||'Не удалось открыть Rust Playback Lab');
            btn.disabled=false;
          }finally{rustPlaybackOpening=false;}
        });
        L.addListener?.('rustPlaybackClosed',()=>{
          window.lnRustPlaybackActive=false;btn.disabled=false;
          note.textContent=RUST_COMPRESSED ? 'Локальный тест WAV / MP3 / FLAC / M4A · отдельно от обычного плеера' : 'Локальный тест WAV · не заменяет обычный плеер';
        });
        document.addEventListener('visibilitychange',()=>{
          if(document.hidden||rustPlaybackOpening||!window.lnRustPlaybackActive)return;
          Promise.resolve(L.rustPlaybackState?.()).then(s=>{
            if(s&&s.active===false){window.lnRustPlaybackActive=false;btn.disabled=!s.available;}
          }).catch(()=>{});
        });
      }
      Promise.resolve(L.rustStatus?.()).then(result => {
        if (!rustRuns) rustStatusMarker.textContent = result?.available ? 'Rust Lab · native DSP готов' : 'Rust Lab · JavaScript fallback';
      }).catch(() => { if (!rustRuns) rustStatusMarker.textContent = 'Rust Lab · JavaScript fallback'; });
    }
  }
  const REL = 'https://github.com/Airi-Drun-System/Linea/releases/download/android/';
  const getJson = async (url) => {
    const r = await fetch(url);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Сервер ответил ${r.status}`);
    return r.json();
  };
  const OEMBED = { yt: 'https://www.youtube.com/oembed?format=json&url=', sc: 'https://soundcloud.com/oembed?format=json&url=' };
  const SITES = { sc: 'https://soundcloud.com/discover', yt: 'https://m.youtube.com/', music: 'https://music.youtube.com/' };
  let updReady = null, artId = '', art = '';
  const updListeners = [];
  async function updCheck() {
    if (PREVIEW) return {version:window.LN_VERSION || 'Android',can:false,ready:null};
    const v = await getJson(REL + 'android.json?t=' + Date.now());
    if (!v || !Number.isSafeInteger(v.build) || typeof v.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(v.version))
      throw new Error('Некорректные данные обновления');
    updReady = v.build > BUILD ? v.version : null;
    if (updReady) updListeners.forEach(f=>f(updReady));
    return {version:window.LN_VERSION || 'Android',can:true,ready:updReady};
  }
  window.lnApp = {
    mobile: true,
    rustWaveform: async data => {
      if (!PREVIEW || typeof L.rustWaveform !== 'function' || !(data instanceof Float32Array)) return null;
      try {
        const groups=200, step=data.length/groups, ranges=[];
        let bytes=groups*4;
        for(let k=0;k<groups;k++){
          const begin=Math.floor(k*step), end=Math.min(data.length,Math.floor((k+1)*step));
          const count=Math.ceil(Math.max(0,end-begin)/4);
          ranges.push([begin,count]); bytes+=count*4;
        }
        if(bytes>2*1024*1024)return null;
        const buffer=new ArrayBuffer(bytes), view=new DataView(buffer);
        let at=0;
        for(const [begin,count] of ranges){
          view.setUint32(at,count,true); at+=4;
          for(let j=0;j<count;j++){view.setFloat32(at,data[begin+j*4],true);at+=4;}
        }
        const b64=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');
          reader.onerror=reject; reader.readAsDataURL(new Blob([buffer]));
        });
        const result=await L.rustWaveform({b64}), peaks=result?.peaks;
        if(!Array.isArray(peaks)||peaks.length!==groups||!peaks.every(x=>Number.isFinite(x)&&x>=0&&x<=1))return null;
        if(rustStatusMarker)rustStatusMarker.textContent='Rust Lab · native DSP: '+(++rustRuns);
        return peaks;
      } catch { return null; }
    },
    catalogJson: async url=>{
      if(!catalogAllowed(url))throw new Error('Unsupported catalog request');
      const http=window.Capacitor?.Plugins?.CapacitorHttp;
      if(http?.get){
        const r=await http.get({url,headers:{'User-Agent':'Linea/0.1 (https://github.com/Airi-Drun-System/Linea)'},connectTimeout:12000,readTimeout:12000,disableRedirects:true,responseType:'json'});
        if(r.status!==200)throw new Error('Catalog HTTP '+r.status);
        if(JSON.stringify(r.data).length>2*1024*1024)throw new Error('Catalog response too large');
        return r.data;
      }
      const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
      try{const r=await fetch(url,{signal:c.signal,redirect:'error'});if(!r.ok)throw new Error('Catalog HTTP '+r.status);const t=await r.text();if(t.length>2*1024*1024)throw new Error('Catalog response too large');return JSON.parse(t);}
      finally{clearTimeout(timer);}
    },
    findLyrics: (q) => lrclibFind(getJson, q),
    openLyricsSearch: (site,q) => { const u=lyricsSearchUrl(site,q); if(u) window.open(u,'_blank','noopener'); },
    log: () => {}, prefs: () => {},
    bridgeUrl: async () => new URL('bridge/player.html', location.href).href,
    oembed: async (kind, url) => { try { return await getJson(OEMBED[kind] + encodeURIComponent(url)); } catch { return null; } },
    netImg: async (url) => {
      if (!/^https:\/\/([a-z0-9-]+\.sndcdn\.com|i\.ytimg\.com)\//.test(String(url))) return null;
      try { const r = await fetch(url); return r.ok ? await r.arrayBuffer() : null; } catch { return null; }
    },
    netFile: async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`Сервер ответил ${r.status}`);
      // файл целиком ложится в память страницы: на огромном телефон падает (на ПК предел — 400 МБ в main.js)
      if (Number(r.headers.get('content-length')) > 1.5e8) { r.body && r.body.cancel().catch(() => {}); throw new Error('Файл больше 150 МБ — для телефона слишком большой'); }
      const buf = await r.arrayBuffer();
      return { buf, type: r.headers.get('content-type') || '', name: decodeURIComponent(new URL(url).pathname.split('/').pop() || 'song.mp3') };
    },
    netFinal: async (url) => { try { const r = await fetch(url); return r.url || url; } catch { return url; } },
    // искать удобнее в самих приложениях SoundCloud и YouTube, а оттуда «Поделиться → Linea»
    browse: (site, query) => {
      if (!Object.hasOwn(SITES, site)) return;
      const q = typeof query === 'string' ? query.trim().slice(0, 200) : '';
      const url = site === 'music' && q ? new URL('/search?q=' + encodeURIComponent(q), SITES.music).href : SITES[site];
      window.open(url, '_blank', 'noopener');
    },
    onNetAdd: (fn) => L.addListener('share', (d) => { const m = String((d && d.text) || '').match(/https?:\/\/\S+/); if (m) fn(m[0]); }),
    onStep: (fn) => L.addListener('cmd', (d) => {
      const c = d && d.cmd;
      if (c === 'back') return back();
      fn(c === 'next' ? 1 : c === 'prev' ? -1 : c);
    }),
    // уведомление с кнопками и работа в фоне, пока что-то играет
    media: (st) => {
      if(RUST_PLAYBACK && window.lnRustPlaybackActive)return Promise.resolve();
      // обложка для шторки и экрана блокировки: квадрат 256×256, считаем один раз на песню
      if (st.img && st.id !== artId) {
        try {
          const c = document.createElement('canvas'), w = st.img.naturalWidth, h = st.img.naturalHeight, m = Math.min(w, h);
          c.width = c.height = 256;
          c.getContext('2d').drawImage(st.img, (w - m) / 2, (h - m) / 2, m, m, 0, 0, 256, 256);
          art = c.toDataURL('image/jpeg', 0.85).split(',')[1];
          artId = st.id;
        } catch { art = ''; }
      }
      return L.playing({ title: st.title, artist: st.artist, playing: st.playing, pos: Math.round(st.pos * 1000), dur: Math.round(st.dur * 1000), art: st.id === artId ? art : '' }).catch(() => {});
    },
    // «Перенос»: куда сохранить, спрашивает Android; файл передаём кусками — со своими песнями он бывает большим
    saveFile: async (name, blob, progress) => {
      const r = await L.saveOpen({ name });
      if (!r || !r.ok) return false;
      try {
        for (let at = 0; at < blob.size; at += 1 << 19) {
          progress(at / blob.size);
          const b64 = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(',')[1] || ''); f.onerror = rej; f.readAsDataURL(blob.slice(at, at + (1 << 19))); });
          await L.saveWrite({ b64 });
        }
      } finally { await L.saveClose(); }
      return true;
    },
    updState: async () => ({ version: window.LN_VERSION || 'Android', ready: updReady, can: !PREVIEW }),
    updCheck,
    updInstall: () => { if (!PREVIEW) window.open(REL + 'Linea-android.apk', '_blank'); },
    onUpd: (fn) => updListeners.push(fn),
  };
  // «Назад» закрывает окна и список песен; если закрывать нечего — сворачивает, музыка играет дальше
  function back() {
    const open = document.querySelector('.over:not([hidden]), #menu:not([hidden])') || document.body.classList.contains('lib');
    if (open) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
    else L.minimize().catch(() => {});
  }
  if (!PREVIEW) { setTimeout(()=>updCheck().catch(()=>{}),5000); setInterval(()=>updCheck().catch(()=>{}),2 * 60 * 60 * 1000); }
})();
