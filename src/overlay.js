'use strict';
const $ = (id) => document.getElementById(id);
let lastKey = '';
// плеер присылает: текущую строку (со словами или без), сколько слов спето, заливку и следующую строку
const onState = (st) => {
  if (!st || typeof st !== 'object') return;
  if (st.color) document.body.style.setProperty('--a1', st.color);
  document.body.classList.toggle('grad', !!st.grad);
  if (st.grad) { document.body.style.setProperty('--t1', st.grad[0]); document.body.style.setProperty('--t2', st.grad[1]); }
  $('box').classList.toggle('hide', !st.text && !document.body.classList.contains('move'));
  const key = st.i + '|' + st.text;
  const line = $('line');
  if (key !== lastKey) {
    lastKey = key;
    line.textContent = '';
    line.className = 'line swap' + (st.words ? '' : ' fill');
    if (st.words) st.words.forEach((w, k) => { const s = document.createElement('span'); s.className = 'w'; s.textContent = (k ? ' ' : '') + w; line.appendChild(s); });
    else line.textContent = st.text || '';
    $('next').textContent = st.next || '';
  }
  if (st.words) [...line.children].forEach((s, k) => s.classList.toggle('sung', k < st.sung));
  else line.style.setProperty('--p', st.p || 0);
};
const onMove = (m) => {
  document.body.classList.toggle('move', m);
  if (m && !$('line').textContent) $('line').textContent = 'Тут будут слова песни';
  $('box').classList.toggle('hide', !m && !lastKey.split('|')[1]);
};
if (window.ov) {
  window.ov.onState(onState);
  window.ov.onMove(onMove);
} else if (window.__TAURI__) {
  const { event, core } = window.__TAURI__;
  Promise.all([
    event.listen('linea-overlay-state', e => onState(e.payload)),
    event.listen('linea-overlay-move', e => onMove(e.payload))
  ]).then(() => core.invoke('overlay_snapshot')).then(st => {
    onMove(st.move_mode);
    if (st.lyrics) onState(st.lyrics);
  }).catch(console.warn);
  $('box').addEventListener('pointerdown', e => {
    if (e.button === 0 && document.body.classList.contains('move')) {
      window.__TAURI__.window.getCurrentWindow().startDragging().catch(console.warn);
    }
  });
}
