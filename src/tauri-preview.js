'use strict';
// Runs only in the independent Tauri application. Unsupported Electron functions are not emulated.
(() => {
  const native = window.__TAURI__?.core;
  if (!native || window.lnApp) return;
  document.documentElement.dataset.runtime = 'tauri-preview';
  window.lnApp = Object.freeze({
    tauriPreview: true,
    mobile: false,
    findLyrics: (q) => lrclibFind((url) => native.invoke('lyrics_json', { url }), q),
    browse: (site, query = '') => site === 'music'
      ? native.invoke('open_music', { query: String(query) })
      : Promise.reject(new Error('Источник ещё не перенесён')),
    updState: async () => ({ version: '0.1 · Rust Preview', can: false, ready: null }),
    log: (...args) => console.warn(...args),
  });
  const notice = document.createElement('p');
  notice.className = 'small';
  notice.textContent = 'Rust Preview: локальная музыка, поиск текстов и YouTube Music в браузере. Встроенный онлайн-плеер, оверлей и «Минус» ещё не перенесены.';
  document.querySelector('.settingsTitle')?.append(notice);
  for (const id of ['libraryDiscover', 'urlBtn']) {
    const el = document.getElementById(id);
    if (el) { el.disabled = true; el.title = 'Ещё не перенесено в Tauri'; }
  }
})();
