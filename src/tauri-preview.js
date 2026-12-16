'use strict';
// Official player bridge and bounded native requests; no Electron-only APIs are emulated.
(() => {
  const native = window.__TAURI__?.core;
  if (!native || window.lnApp) return;
  document.documentElement.dataset.runtime = 'tauri-preview';
  let keyReady = Promise.resolve();
  const report = e => console.warn('Linea native:', e);
  window.lnApp = Object.freeze({
    globalKeys: on => keyReady.then(() => native.invoke('global_keys', { on: !!on })).catch(e => { report(e); return false; }),
    onStep: fn => { keyReady = window.__TAURI__.event.listen('linea-global-key', e => fn(e.payload)); },
    prefs: q => native.invoke('tray_prefs', { tray: !!q.tray }).catch(report),
    overlay: q => native.invoke('overlay_set', { q }).catch(report),
    overlayState: st => native.invoke('overlay_state', { st }).catch(report),
    tauriPreview: true,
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
    netFile: async () => { throw new Error('В Rust Preview прямые ссылки на файлы пока не поддерживаются. Добавь аудиофайл с устройства.'); },
    browse: (site, query = '') => native.invoke('open_site', { site, query: String(query) }),
    openTrack: (kind, url) => native.invoke('open_track', { kind, url }),
    updState: async () => { const info = await native.invoke('preview_info'); return { version: info.version + ' · Rust Preview', can: false, ready: null }; },
    log: (...args) => console.warn(...args),
  });
  const notice = document.createElement('p');
  notice.className = 'small';
  notice.textContent = 'Rust Preview: локальная музыка, экспериментальное онлайн-воспроизведение, глобальные клавиши, трей и оверлей. Автообновления и Discord пока не перенесены.';
  document.querySelector('.settingsTitle')?.append(notice);
})();
