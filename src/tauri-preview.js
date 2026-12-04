'use strict';
// This adapter runs only inside the independent Tauri prototype.
(() => {
  const native = window.__TAURI__?.core;
  if (!native || window.lnApp) return;
  document.documentElement.dataset.runtime = 'tauri-preview';
  const notice = document.createElement('p');
  notice.className = 'small';
  notice.textContent = 'Rust Preview: локальная музыка и интерфейс. Сетевой мост, оверлей и «Минус» ещё не перенесены.';
  document.querySelector('.settingsTitle')?.append(notice);
  const mark = () => {
    const version = document.getElementById('verTxt');
    if (version) version.textContent = 'Rust / Tauri — экспериментальная версия';
  };
  native.invoke('preview_info').then(mark).catch(() => {});
  document.getElementById('bgBtn')?.addEventListener('click', () => queueMicrotask(mark));
  for (const id of ['libraryDiscover', 'urlBtn', 'searchBtn']) {
    const el = document.getElementById(id);
    if (el) { el.disabled = true; el.title = 'Ещё не перенесено в Tauri'; }
  }
})();
