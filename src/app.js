'use strict';
const $ = (id) => document.getElementById(id);

// ---------- хранилище: всё в try/catch, без него плеер тоже работает ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } },
};
const APPEARANCE_DEFAULTS = Object.freeze({ uiStyle: 'linea', liquidGlass:false, vinylCovers:true, vinyl3d:true, uiFont: 'rounded', lyricFont: 'rounded', lyricMotion: 'flow', lyricColor: 'accent', lyricTiming: 'auto', playerLayout: 'split', coverAngle: 16, coverScale: 85, coverRound: 16, uiDensity: 'compact', lyricAlign: 'auto', lyricBlur: 1.5, lyricDim: 30, waveStyle: 'wave', mascot: true, mascotChoice:'mix', dancingCat:false, dancingCatChoice:'komaru', motion: 'system', motionCraft:true, coverPulse: true, libraryWidth: 340 });
const FX_DEFAULTS = Object.freeze({fx:'off',fxDensity:100,fxSpeed:100,fxSize:100,fxCatSize:100,fxOpacity:75,fxWind:0,fxBeat:true,fxColorMode:'auto',fxColor:'#ffffff',fxRate:'auto'});
const settings = Object.assign({ volume: 0.8, bassBoost: 0 }, APPEARANCE_DEFAULTS, FX_DEFAULTS, store.get('ln.settings', {}));
const saveSettings = () => store.set('ln.settings', settings);
if(!settings.fontCollectionV1){
  if(settings.uiFont==='system')settings.uiFont='neo';
  if(settings.lyricFont==='onest')settings.lyricFont='code';
  settings.fontCollectionV1=true;
  saveSettings();
}
// Adopt the new bundled typography for the previous default presets once.
if (!settings.roundedTypographyV1) {
  if (settings.uiFont === 'neo') settings.uiFont = 'rounded';
  if (settings.lyricFont === 'code') settings.lyricFont = 'rounded';
  settings.roundedTypographyV1 = true;
  saveSettings();
}
// Retire the experimental glass theme without affecting library or playback preferences.
if (settings.uiStyle === 'glass') settings.uiStyle = 'linea';
delete settings.glass; delete settings.glassOpacity; delete settings.glassShine;
// слабые устройства: насколько упрощена картинка (0–2, см. «кадр»). Телефон сразу полегче; при запуске пробуем
// на ступень богаче прошлого раза — случайные тормоза (игра или другая нагрузка) не остаются навсегда
const LITE_MIN = window.lnApp && window.lnApp.mobile ? 1 : 0;
let lite = Math.max(LITE_MIN, store.get('ln.lite', 0) - 1);
document.body.dataset.lite = lite;

// песни лежат в IndexedDB вместе с файлом: библиотека переживает перезапуск
const DB = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('linea', 2);
      r.onupgradeneeded = () => { for (const n of ['songs', 'bgs']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  }));
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result);
      // кончилось место — транзакция не «ошибается», а отменяется (abort): без onabort промис висел бы вечно
      t.onerror = t.onabort = () => rej(t.error || (req && req.error) || new Error('запись отменена'));
    });
  };
  const api = (store) => ({
    all: () => tx(store, 'readonly', (s) => s.getAll()).catch((e) => { if (window.lnApp && window.lnApp.log) window.lnApp.log('база: не открылась ' + e); return []; }),
    get: (id) => tx(store, 'readonly', (s) => s.get(id)).catch((e) => { if(window.lnApp?.log)window.lnApp.log('база: чтение не удалось '+e); return null; }),
    put: (v) => tx(store, 'readwrite', (s) => s.put(v)).then(() => true, (e) => { if (window.lnApp && window.lnApp.log) window.lnApp.log('база: не сохранилось ' + e); dbFail(e); return false; }),
    del: (id) => tx(store, 'readwrite', (s) => s.delete(id)).catch(() => {}),
  });
  return Object.assign(api('songs'), { bgs: api('bgs') });
})();
// несохранённое пропадёт после перезапуска — говорим сразу; при импорте плейлиста ошибок может быть сотня, поэтому не чаще раза в 5 с
let dbWarned = 0;
function dbFail(e) {
  if (Date.now() - dbWarned < 5000) return;
  dbWarned = Date.now();
  toast(e && e.name === 'QuotaExceededError' ? 'Не сохранилось: кончилось место на диске' : 'Не сохранилось в базу');
}

// ---------- теги mp3: название, исполнитель и обложка из ID3 ----------
async function readTags(file) {
  const out = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return out;
    const ver = head[3];
    const syncsafe = (b, i) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);
    const be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const size = syncsafe(head, 6);
    const buf = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer());
    if (ver < 3) return out; // ID3v2.2 почти не встречается
    let p = 0;
    if (head[5] & 0x40) p = ver === 4 ? syncsafe(buf, 0) : be32(buf, 0) + 4;
    const text = (b) => {
      const enc = b[0], body = b.subarray(1);
      const dec = new TextDecoder(enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1');
      return dec.decode(body).replace(/\0+$/g, '').split('\0')[0].trim();
    };
    while (p + 10 < buf.length) {
      const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fsz = ver === 4 ? syncsafe(buf, p + 4) : be32(buf, p + 4);
      const start = p + 10, data = buf.subarray(start, start + fsz);
      if (id === 'TIT2') out.title = text(data);
      else if (id === 'TPE1') out.artist = text(data);
      else if (id === 'APIC' && !out.cover) {
        const enc = data[0];
        let q = 1, mime = '';
        while (q < data.length && data[q]) mime += String.fromCharCode(data[q++]);
        q += 2; // ноль и тип картинки
        if (enc === 1 || enc === 2) { while (q + 1 < data.length && (data[q] || data[q + 1])) q += 2; q += 2; } else { while (q < data.length && data[q]) q++; q++; }
        out.cover = new Blob([data.slice(q)], { type: /\//.test(mime) ? mime : 'image/jpeg' });
      }
      p = start + fsz;
    }
  } catch { /* битые теги — просто без них */ }
  return out;
}

// ---------- цвета песни: из обложки, как в музыкальных плеерах ----------
function hsl(h, s, l) { return `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`; }
function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0');
  return '#' + f(0) + f(8) + f(4);
}
function paletteOf(img){
  try{
    const c=document.createElement('canvas');c.width=c.height=32;
    const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,32,32);
    return artworkPalette(x.getImageData(0,0,32,32).data);
  }catch{return null;}
}
const paletteOfId=id=>{
  const h=hashStr(id)>>>0,a=h%360,b=(a+18+(h>>>9)%30)%360;
  return [hslToHex(a,48,69),hslToHex(b,45,43),hslToHex(a,32,20),hslToHex((a+340)%360,30,30)];
};
// Cached record-sleeve fallback for files without embedded artwork.
const fallbackArtCache = new Map();
function makeArt(song){
  const raw=song.pal?.[0] || '#d4d4da';
  const accent=/^#[0-9a-f]{6}$/i.test(raw)?raw:'#d4d4da';
  if(fallbackArtCache.has(accent))return fallbackArtCache.get(accent);
  let grooves='';
  for(let r=96;r<223;r+=7)grooves+='<circle cx="256" cy="256" r="'+r+'" fill="none" stroke="#ffffff" stroke-opacity="'+(r%3===0?.055:.026)+'" stroke-width="1.5"/>';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#202123"/><circle cx="256" cy="256" r="224" fill="#101114" stroke="#2d2e32" stroke-width="2"/>'+grooves+'<circle cx="256" cy="256" r="84" fill="#25272a"/><circle cx="256" cy="256" r="74" fill="'+accent+'" opacity=".28"/><circle cx="256" cy="256" r="69" fill="none" stroke="#e5e5e5" stroke-opacity=".16"/><path d="M256 215l35 20v41l-35 20-35-20v-41z M221 235l35 20 35-20 M256 255v41" fill="none" stroke="#e0e0e0" stroke-width="5" stroke-linejoin="round"/><circle cx="256" cy="256" r="4" fill="#101114"/></svg>';
  const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  if(fallbackArtCache.size>=32)fallbackArtCache.delete(fallbackArtCache.keys().next().value);
  fallbackArtCache.set(accent,url);return url;
}

// картинка песни: из тегов, своя или сгенерированная; цвета берутся из неё
function songImage(song) {
  if (song.imgPromise) return song.imgPromise;
  song.imgPromise = new Promise((resolve) => {
    const blob = song.customBg || song.cover;
    if(!blob || !song.pal || song.paletteVersion!==2)song.pal=paletteOfId(song.id);
    song.paletteVersion=2;
    const url = blob ? URL.createObjectURL(blob) : makeArt(song);
    const img = new Image();
    img.onload = () => { const p = blob ? paletteOf(img) : null; if (p) song.pal = p; song.img = img; song.imgUrl = url; resolve(img); };
    img.onerror = () => { if(blob)URL.revokeObjectURL(url); song.pal=paletteOfId(song.id); song.imgUrl = makeArt(song); const i2 = new Image(); i2.onload = () => { song.img = i2; resolve(i2); }; i2.src = song.imgUrl; };
    img.src = url;
  });
  return song.imgPromise;
}


// ==================== библиотека ====================
const songs = [];
let cur = null; // песня, которая играет
const found = []; // результаты поиска: играют, но в библиотеку попадают только по сердечку или «+»
const radioSongs=[];
let radioIndex=-1,radioFailures=0;
const feed = []; // лента: песни SoundCloud, которых нет в библиотеке (пока не нажал сердечко)
let query = '';
const decks = [new Audio(), new Audio()];
let audio = decks[0]; // та, что играет сейчас
const deckUrl = new Map(), deckGain = new Map();
decks.forEach((d) => { d.volume = settings.volume; d.preservesPitch = false; });
// песни с SoundCloud и YouTube играют их официальные плееры в «мостике» (iframe с http(s)-адреса: на ПК localhost из main.js, на телефоне свой адрес приложения).
// Снаружи мостик выглядит как ещё одна дека <audio>: те же currentTime, paused, play() и события,
// поэтому слова, полоса, оверлей и клавиши работают с ним без переделок
let bridgeEl = null, bridgeOrigin = '', bridgeUp = false, bridgeQ = [], openN = 0, listReq = 0;
const listWait = new Map();
function bridge(m) {
  if (bridgeUp) { bridgeEl.contentWindow.postMessage(m, bridgeOrigin); return; }
  if (!window.lnApp?.bridgeUrl) return;
  if(m.cmd==='open'||m.cmd==='stop')bridgeQ=bridgeQ.filter(x=>x.cmd==='list'||x.cmd==='vol');
  bridgeQ.push(m);
  if (bridgeEl) return;
  bridgeEl = document.createElement('iframe');
  bridgeEl.className = 'bridge';
  bridgeEl.allow = 'autoplay; encrypted-media';
  bridgeEl.title = 'Плеер';
  document.querySelector('.cover').appendChild(bridgeEl);
  window.lnApp.bridgeUrl().then((u) => { bridgeOrigin = new URL(u).origin; bridgeEl.src = u; })
    .catch(() => toast('Не запустился плеер для SoundCloud и YouTube'));
}
class NetDeck extends EventTarget {
  constructor() { super(); this.t = 0; this.d = 0; this.v = 1; this.paused = true; this.playbackRate = this.defaultPlaybackRate = 1; this.preservesPitch = false; this.err = ''; }
  get currentTime() { return this.t; }
  set currentTime(t) { this.t = Math.max(0, t); bridge({ cmd: 'seek', n:openN, t: this.t }); this.fire('seeked'); }
  get duration() { return this.d; }
  get volume() { return this.v; }
  set volume(v) { this.v = v; if (bridgeEl) bridge({ cmd: 'vol', v }); }
  open(song, play) {
    this.t = 0; this.d = (song.duration || 0) / 1000; this.paused = !play; this.err='';
    bridge({ cmd: 'vol', v: this.v });
    bridge({ cmd: 'open', n: ++openN, kind: song.kind, src: song.kind === 'yt' ? song.vid : song.url, play: !!play, t: 0 });
  }
  play() { this.paused = false; bridge({ cmd: 'play', n:openN }); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.fire('pause'); } bridge({ cmd: 'pause', n:openN }); }
  removeAttribute() { this.paused = true; this.t=0; this.d=0; if(bridgeEl)bridge({ cmd: 'stop', n:++openN }); }
  fire(n) { this.dispatchEvent(new Event(n)); }
}
const net = new NetDeck();
net.v = settings.volume;
addEventListener('message', (e) => {
  if (!bridgeEl || e.source !== bridgeEl.contentWindow || e.origin !== bridgeOrigin || !e.data || !e.data.linea) return;
  const m = e.data;
  if (m.ev === 'hello') { bridgeUp = true; const q = bridgeQ; bridgeQ = []; q.forEach(bridge); return; }
  if (m.ev === 'list') { const w = listWait.get(m.req); if (w) w.done(m); return; }
  if (m.n !== openN || audio!==net) return; // ignore retired playback sessions
  if (m.ev === 'time') {
    net.t = m.t; if (m.d) net.d = m.d;
    net.fire('timeupdate');
  } else if (m.ev === 'play') { if (net.paused) { net.paused = false; } net.fire('play'); }
  else if (m.ev === 'pause') { if (!net.paused) { net.paused = true; net.fire('pause'); } }
  else if (m.ev === 'ended') { net.paused = true; net.fire('ended'); }
  else if (m.ev === 'error') { net.err = m.msg; net.paused = true; net.fire('error'); net.fire('pause'); }
  else if (m.ev === 'meta') netMeta(m);
  // плеер в мостике действительно встал: теперь можно гасить и беззвучную деку (см. keepSync)
  if (m.ev === 'pause' || m.ev === 'ended' || m.ev === 'error') keepSync(true);
});
// узнали длину (и название, если его не было) только когда трек заиграл
function netMeta(m) {
  const s = cur;
  if (!s || !s.kind) return;
  let ch = false;
  if (m.d && Math.abs(s.duration - m.d * 1000) > 1500) { s.duration = Math.round(m.d * 1000); ch = true; $('dur').textContent = fmtDur(s.duration); }
  if (s.noName && m.title) { Object.assign(s, splitTitle(m.title, m.artist)); delete s.noName; ch = true; showSong(); }
  if (ch) { saveSong(s); renderSongs(); msPush(); }
  // у треков из плейлиста слова ищем, когда они впервые заиграли, а не все сразу
  if (settings.lyricsEnabled!==false && !s.lyrBlocked && !lyricsOf(s) && (ch || !s.lyrTried)) { s.lyrTried = true; findLyrics(s, true); }
}
// список треков плейлиста через невидимый плеер в мостике. Мостик перезапускается, когда закрыли окно сайта, —
// тогда запрос шлётся заново (onBrowseClosed); а если мостик так и не ответил, экран загрузки не должен висеть вечно
const netList = (kind, src, signal) => new Promise((res) => {
  if (signal?.aborted) { res({items:[],cancelled:true}); return; }
  const req = ++listReq, m = { cmd: 'list', kind, src, req };
  const abort = () => { bridgeQ = bridgeQ.filter(x => x.req !== req || x.cmd !== 'list'); done({items:[],cancelled:true}); };
  const done = (r) => { clearTimeout(to); signal?.removeEventListener('abort',abort); listWait.delete(req); res(r); };
  const to = setTimeout(() => done({ items: [], err: 'Плеер не ответил. Проверь интернет и попробуй ещё раз' }), 60000);
  signal?.addEventListener('abort',abort,{once:true});
  listWait.set(req, { m, done });
  bridge(m);
});
function setSrc(el, blob) {
  const old = deckUrl.get(el);
  const u = URL.createObjectURL(blob);
  deckUrl.set(el, u);
  el.src = u;
  el.load();
  if (old) URL.revokeObjectURL(old);
}
// Всегда воспроизводим исходный аудиофайл.

const saveSong = (song) => { if (song.feed) return; const { img, imgUrl, imgPromise, bgUrl, vox, ...rec } = song; DB.put(rec); };
const lyricsOf = (s) => (s && s.lyrics && s.lyrics.length ? s.lyrics : null);
// свой файл, который можно разобрать целиком: декодер держит в памяти всю песню, часовой микс — около 2.7 ГБ,
// телефон от такого падает. Волна и авторазметка — украшения, у длинных обойдёмся без них
const decodable = (s) => !!s.blob && !s.kind && !(s.duration > 10 * 60000 || s.blob.size > 1e8);
// есть только текст без таймингов — строки расставим по звуку сами
const autoNeed = (s) => !s.lyrBlocked && decodable(s) && !!s.plain && !lyricsOf(s);

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => { const a=window.LNMotionCraft?.toastExit(t); if(a)setTimeout(()=>t.remove(),200);else t.remove(); }, 2400);
}
let loadingCancel = null;
$('loadCancel').addEventListener('click',()=>loadingCancel?.());
function showLoading(title, text, p, cancel = null) {
  loadingCancel = cancel;
  $('loadCancel').hidden = !cancel;
  $('loading').hidden = false;
  $('loadTitle').textContent = title;
  $('loadText').textContent = text;
  $('loadBar').style.width = Math.round((p || 0) * 100) + '%';
}
function fileDuration(file) {
  return new Promise((res) => {
    const a = new Audio(), url = URL.createObjectURL(file);
    let finished=false;
    const timer=setTimeout(()=>done(-1),15000);
    const done = (v) => { if(finished)return;finished=true;clearTimeout(timer);a.onloadedmetadata=a.onerror=null;a.removeAttribute('src');a.load();URL.revokeObjectURL(url);res(v); };
    a.preload='metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration * 1000 : 0);
    a.onerror = () => done(-1);
    a.src = url;
    a.load();
  });
}
let resolveLibraryReady; const libraryReady=new Promise(r=>resolveLibraryReady=r);
async function addFiles(list) {
  await libraryReady;
  let added = 0, first = null;
  for (const [k, file] of list.entries()) {
    const id = 'f' + hashStr(`${file.name}|${file.size}|${file.lastModified}`).toString(36);
    if (songs.some((s) => s.id === id)) continue;
    showLoading('Добавляю песни', file.name, k / list.length);
    const duration = await fileDuration(file);
    if (duration < 0) { toast(`Не получилось открыть ${file.name}`); continue; }
    const vid = isVideoFile(file);
    const tags = vid ? { cover: await videoFrame(file) } : await readTags(file);
    const song = { id, name: tags.title || cleanName(file.name), artist: tags.artist || '', cover: tags.cover || null, blob: file, duration, added: Date.now() };
    if (!(await DB.put(song))) continue; // не легла в базу — не показываем
    // File from a drop/input may still point at the original disk path. Use the
    // copy committed by IndexedDB, so moving the download never breaks playback.
    const stored = await DB.get(id);
    if (!stored?.blob || stored.blob.size !== file.size) { toast('Песня сохранена, но не открылась из библиотеки. Перезапусти Linea.'); continue; }
    song.blob = stored.blob;
    songs.unshift(song);
    if (plById(view)) plById(view).ids.push(song.id);
    added++;
    first = first || song;
    findLyrics(song, true); // слова ищутся сами, в фоне
  }
  $('loading').hidden = true;
  savePls(); renderPls();
  renderSongs();
  if (first && !cur) load(first, true);
  else upText();
  if (added > 1) toast(`Добавлено песен: ${added}`);
}
$('file').addEventListener('change', (e) => { addFiles([...e.target.files]); e.target.value = ''; });
for (const ev of ['dragenter', 'dragover']) addEventListener(ev, (e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); $('drop').classList.add('over'); });
for (const ev of ['dragleave', 'drop']) addEventListener(ev, (e) => { e.preventDefault(); $('drop').classList.remove('over'); });
addEventListener('drop', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return;
  const fs = [...(e.dataTransfer?.files || [])], lib = fs.find((x) => /\.linea$/i.test(x.name));
  const lyricFile=fs.find(x=>/\.(lrc|txt)$/i.test(x.name));
  if(lyricFile){if(cur)importLyrics(lyricFile,cur).catch(()=>toast('Не удалось открыть текст'));else toast('Сначала выбери песню');return;}
  if (lib) libImport(lib);
  else addFiles(fs.filter((x) => /^audio\//.test(x.type) || /^video\//.test(x.type) || /\.(mp3|ogg|wav|flac|m4a|opus|aac|mp4|webm|mov|mkv)$/i.test(x.name)));
});
let searchFilterTimer;
$('find').addEventListener('input', () => {
  clearTimeout(searchFilterTimer);
  searchFilterTimer = setTimeout(() => { query = $('find').value.trim().toLowerCase(); renderSongs(); }, 90);
});
$('librarySource').value = settings.librarySource || 'all';
$('librarySort').value = settings.librarySort || 'added';
for (const [id, key] of [['librarySource', 'librarySource'], ['librarySort', 'librarySort']]) {
  $(id).addEventListener('change', () => { settings[key] = $(id).value; saveSettings(); $('songs').scrollTop = 0; renderSongs(); });
}

// ==================== песни по ссылке: SoundCloud, YouTube и прямые ссылки на файл ====================
const netId = (it) => (it.kind === 'yt' ? 'yt' + it.vid : 'sc' + hashStr(it.url).toString(36));
const netPage = (s) => (s.kind === 'yt' ? `https://www.youtube.com/watch?v=${s.vid}` : s.url);
async function netCover(it, thumb) {
  const urls = it.kind === 'yt' ? [`https://i.ytimg.com/vi/${it.vid}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${it.vid}/mqdefault.jpg`] : [it.art, thumb];
  for (const u of urls.filter(Boolean)) {
    const b = await window.lnApp.netImg(u).catch(() => null);
    if (b && b.byteLength > 2000) return new Blob([b], { type: 'image/jpeg' });
  }
  return null;
}
async function netSong(it) {
  let title = it.title, author = it.artist, thumb = '';
  if (!title) {
    const o = await window.lnApp.oembed(it.kind, netPage(it)).catch(() => null);
    if (o) { title = o.title; author = o.author_name; thumb = o.thumbnail_url; }
  }
  const song = Object.assign({ id: netId(it), kind: it.kind, duration: it.dur || 0, added: Date.now(), cover: await netCover(it, thumb) }, splitTitle(title, author));
  if (it.kind === 'yt') song.vid = it.vid; else { song.url = it.url; if (/^https:/.test(it.art || thumb)) song.art = it.art || thumb; } // обложка по ссылке — для Discord
  if (!title) { song.noName = true; song.name = it.kind === 'yt' ? 'Видео с YouTube' : 'Трек с SoundCloud'; }
  return song;
}
// по 6 треков за раз: большой плейлист переносится за секунды, а не минуты
async function addNet(items, title) {
  const out = [], fresh = [];
  for (let k = 0; k < items.length; k += 6) {
    showLoading(title ? 'Переношу плейлист' : 'Добавляю песню', title || '', k / items.length);
    const part = await Promise.all(items.slice(k, k + 6).map((it) => songs.find((s) => s.id === netId(it)) || netSong(it)));
    for (let s of part) {
      const same = songs.find((x) => x.id === s.id) || fresh.find((x) => x.id === s.id); // один трек дважды в плейлисте
      if (same) s = same; else { fresh.push(s); await DB.put(s); }
      out.push(s);
    }
  }
  songs.unshift(...fresh);
  return out;
}
async function addUrl(text) {
  if (!window.lnApp || !window.lnApp.oembed) return;
  let p = parseNetUrl(text);
  if (!p) { toast('Нужна ссылка на SoundCloud, YouTube или прямая ссылка на mp3'); return; }
  try {
    if (p.short) p = parseNetUrl(await window.lnApp.netFinal(p.url)) || p;
    if (p.kind === 'file') {
      showLoading('Скачиваю песню', p.url, 0);
      const f = await window.lnApp.netFile(p.url);
      $('loading').hidden = true;
      await addFiles([new File([f.buf], f.name, { type: f.type })]);
      return;
    }
    if (p.list) { await importList(p); return; }
    const [s] = await addNet([p.kind === 'yt' ? { kind: 'yt', vid: p.vid } : { kind: 'sc', url: p.url }]);
    if (plById(view) && !plById(view).ids.includes(s.id)) plById(view).ids.push(s.id);
    savePls(); renderPls(); renderSongs();
    toast(`Добавлено: ${s.name}`);
    if (!cur || audio.paused) { pushHist(); load(s, true); }
  } catch (e) {
    toast(String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
  } finally { $('loading').hidden = true; }
}
// плейлист (или альбом, или лайки) переносится целиком и становится плейлистом Linea
async function importList(p) {
  showLoading('Переношу плейлист', 'Получаю список треков…', 0);
  const src = p.kind === 'yt' ? p.list : p.url;
  const [r, o] = await Promise.all([netList(p.kind, src), window.lnApp.oembed(p.kind, p.kind === 'yt' ? `https://www.youtube.com/playlist?list=${p.list}` : p.url).catch(() => null)]);
  const items = (r.items || []).map((it) => Object.assign({ kind: p.kind }, it));
  if (!items.length) { toast(r.err || 'Плейлист пустой, закрытый или не открылся'); return; }
  let name = (o && o.title) || (p.kind === 'yt' ? 'Плейлист с YouTube' : 'Плейлист с SoundCloud');
  if (o && o.author_name && name.endsWith(' by ' + o.author_name)) name = name.slice(0, -(' by ' + o.author_name).length);
  const list = await addNet(items, name);
  const pl = { id: 'p' + Date.now().toString(36), name: name.slice(0, 60), ids: [...new Set(list.map((s) => s.id))] };
  playlists.push(pl);
  view = pl.id;
  savePls(); renderPls(); renderSongs(); upText();
  toast(`Плейлист «${pl.name}»: треков ${pl.ids.length}`);
  if (!cur) load(list[0], false);
}
function urlOpen() {
  $('urlIn').value = '';
  $('urlDlg').hidden = false;
  $('urlIn').focus();
}
$('urlBtn').addEventListener('click', urlOpen);
$('urlGo').addEventListener('click', () => { const v = $('urlIn').value; $('urlDlg').hidden = true; addUrl(v); });
$('urlIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('urlGo').click(); });
$('urlCancel').addEventListener('click', () => { $('urlDlg').hidden = true; });
document.querySelectorAll('[data-site]').forEach((b) => b.addEventListener('click', () => {
  $('urlDlg').hidden = true;
  Promise.resolve(window.lnApp?.browse?.(b.dataset.site)).catch(() => toast('Не удалось открыть источник'));
}));
if (window.lnApp && window.lnApp.onNetAdd) window.lnApp.onNetAdd((u) => addUrl(u));
// закрыли окно сайта (могли войти в YouTube) — перезапускаем мостик, чтобы плеер подхватил вход
if (window.lnApp && window.lnApp.onBrowseClosed) window.lnApp.onBrowseClosed(() => {
  if (!bridgeEl || !bridgeUp) return;
  bridgeUp = false;
  bridgeEl.src = bridgeEl.src;
  listWait.forEach((w) => bridge(w.m)); // старый мостик уже не ответит
  if (cur && cur.kind) net.open(cur, false);
});
// Ctrl+V со ссылкой в любом месте плеера — сразу добавить
addEventListener('paste', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  const v = (e.clipboardData && e.clipboardData.getData('text')) || '';
  if (/^\s*https?:\/\//.test(v)) { e.preventDefault(); addUrl(v); }
});
// клип YouTube встаёт на место обложки; у SoundCloud и YouTube — ссылка на оригинал
function netLook(s) {
  const yt = !!s && s.kind === 'yt';
  $('stage').classList.toggle('yt', yt);
  $('stage').classList.toggle('local-video',!!s && isVideoFile(s.blob));
  $('srcLink').hidden = !(s && s.kind && (!yt || s.vid));
  if (s && s.kind) $('srcLink').textContent = yt ? 'Открыть на YouTube' : 'Слушать на SoundCloud';
}
$('srcLink').addEventListener('click', () => {
  if (!cur?.kind) return;
  if (window.lnApp?.openTrack) window.lnApp.openTrack(cur.kind, netPage(cur)).catch(() => toast('Не удалось открыть источник'));
  else window.open(netPage(cur));
});

// ==================== лента: песни играют сами, как в Лейне или TikTok ====================
// источники — открытые страницы SoundCloud (артисты, плейлисты, лайки); играют официальным плеером
const FEED_BASE = [
  { id: 'mine', name: 'Артисты из моих песен' },
  // фонк: большие открытые плейлисты SoundCloud и YouTube (проверены в ноябре 2026)
  { id: 'phonk', name: 'Фонк', urls: [
    'https://soundcloud.com/daithan-841369678/sets/phonk-2025',
    'https://soundcloud.com/db8splwu1i5t/sets/ykt0mjsjlomt',
    'https://soundcloud.com/artoricast/sets/aggressive-brazilian-gym-phonk',
    'https://soundcloud.com/tyler-durden-639992246/sets/absolute-gym-phonk',
    'https://soundcloud.com/misha-739253814/sets/untitled-playlist',
    'https://www.youtube.com/playlist?list=PLliiMqsVIF-OPMfR4mlwvdVLMp9ko0QKY',
    'https://www.youtube.com/playlist?list=PLNrz3YPMGMM6uvULJYIdLFflAi_xxah0x',
    'https://www.youtube.com/playlist?list=PLGBKsNyGY-afmc5ff3n1HOYGTmZO1xJGw',
  ] },
  { id: 'ncs', name: 'NCS', url: 'https://soundcloud.com/nocopyrightsounds' },
  { id: 'mcat', name: 'Monstercat', url: 'https://soundcloud.com/monstercat' },
  { id: 'chill', name: 'Chillhop', url: 'https://soundcloud.com/chillhopdotcom' },
];
const feedLists = new Map();
let feedBusy = null;
settings.feedOff = settings.feedOff || []; // выключенные источники
settings.feedOwn = settings.feedOwn || []; // свои: [{ id, name, url }]
const seen = new Set(store.get('ln.seen', []));
const recPrefs = new Map(store.get('ln.recPrefs', []).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1])));
const recArtist = x=>String(x||'').trim().toLowerCase().slice(0,150);
const recScore = k=>recPrefs.get(k)||0;
function recAdjust(song,delta){
  if(!song||settings.recPersonal===false)return;
  const artist=recArtist(song.artist);
  for(const key of [artist?'a:'+artist:'',song.recSource?'s:'+song.recSource:''].filter(Boolean)){
    const v=Math.max(-12,Math.min(24,recScore(key)+delta));recPrefs.delete(key);recPrefs.set(key,v);
  }
  while(recPrefs.size>500)recPrefs.delete(recPrefs.keys().next().value);
  store.set('ln.recPrefs',[...recPrefs]);
}
let recSession=null;
function recFinish(){
  if(!recSession)return;
  const {song,seconds}=recSession;recSession=null;
  if(seconds>=Math.min(35,Math.max(10,(song.duration||180000)/1000*.5)))recAdjust(song,1);
  else if(seconds>=2&&seconds<8)recAdjust(song,-.5);
}
function recTick(now){
  if(!cur||!recSession||recSession.song!==cur)return;
  const dt=(now-recSession.at)/1000;
  if(dt<.5)return;
  const pos=Number(audio.currentTime)||0,dp=pos-recSession.pos;
  if(!audio.paused&&dt<5&&dp>0&&dp<dt*2.5+.25)recSession.seconds+=Math.min(dt,dp);
  recSession.at=now;recSession.pos=pos;
}
function recRank(item,source,artists){
  if(settings.recPersonal===false)return Math.random()*4;
  const a=recArtist(item.artist), affinity=a?recScore('a:'+a):0;
  return Math.random()*5+Math.max(-8,Math.min(10,affinity))+(artists.has(a)?2:0)+Math.max(-5,Math.min(6,recScore('s:'+source)))*.5+(item.title?.length?1:0);
}
const feedSrcs = () => [...FEED_BASE, ...settings.feedOwn].filter((x) => !settings.feedOff.includes(x.id));
// «артисты из моих песен»: страницы авторов треков SoundCloud, которые уже есть в библиотеке
const myArtists = () => [...new Set(songs.filter((x) => x.kind === 'sc' && /^https:\/\/soundcloud\.com\/[^/]+\/[^/]+/.test(x.url || '')).map((x) => x.url.split('/').slice(0, 4).join('/')))];
let feedController = null;
let feedDialog = null;
function cancelFeed() { feedController?.abort(); }
function feedFill(refresh = false) {
  if (feedBusy) return feedBusy;
  const controller = new AbortController(), signal = controller.signal;
  feedController = controller;
  const task = (async () => {
    const artists=new Set(songs.map(s=>recArtist(s.artist)).filter(Boolean));
    const urls=feedSrcs().flatMap(x=>(x.id==='mine'?myArtists():x.urls||[x.url]).filter(Boolean).map(url=>({url,source:x.id,rank:Math.random()*5+(settings.recPersonal===false?0:Math.max(-5,Math.min(8,recScore('s:'+x.id)))+(x.id==='mine'?2:0))}))).sort((a,b)=>b.rank-a.rank);
    const batch = [], cache = refresh ? new Map() : feedLists;
    for (let tries = 0; tries < 5 && urls.length && !signal.aborted; tries++) {
      const {url,source}=urls.shift();
      const p = parseNetUrl(url), kind = p && p.kind === 'yt' ? 'yt' : 'sc';
      if (!cache.has(url)) {
        const r = await netList(kind, kind === 'yt' ? p.list : url, signal);
        if (signal.aborted) return false;
        if (r.err || r.cancelled) continue;
        cache.set(url, r.items || []);
      }
      const have = new Set([...songs, ...feed].map(x=>x.id).concat(batch.map(netId)));
      const pool=cache.get(url).map(it=>Object.assign({kind},it,{recSource:source})).filter(it=>!have.has(netId(it))&&!seen.has(netId(it)));
      const ranked=pool.map(it=>({it,rank:recRank(it,source,artists)})).sort((a,b)=>b.rank-a.rank);
      batch.push(...ranked.slice(0,4).map(x=>x.it));
      if(batch.length>=10)break;
    }
    if(signal.aborted)return false;
    const fresh = [];
    const mixed=batch.map(it=>({it,rank:recRank(it,it.recSource,artists)})).sort((a,b)=>b.rank-a.rank).map(x=>x.it);
    for(let i=0;i<mixed.length&&!signal.aborted;i+=4){
      const part=await Promise.allSettled(mixed.slice(i,i+4).map(async it=>{const song=await netSong(it);song.recSource=it.recSource;return song;}));
      if(signal.aborted)return false;
      for(const r of part)if(r.status==='fulfilled')fresh.push(r.value);
    }
    if(signal.aborted || !fresh.length)return false;
    if(refresh){
      const keep = ctx==='feed' && cur && feed.includes(cur) ? feed.indexOf(cur)+1 : 0;
      feed.splice(keep);
      feedLists.clear(); for(const [k,v] of cache)feedLists.set(k,v);
    }
    fresh.forEach(x=>{x.feed=true;});
    feed.push(...fresh);
    return true;
  })().catch(e=>{console.warn('Recommendation load failed',e);return false;});
  let abort;
  const cancelled = new Promise(resolve=>{abort=()=>resolve(false);signal.addEventListener('abort',abort,{once:true});});
  const result=Promise.race([task,cancelled]).finally(()=>{
    signal.removeEventListener('abort',abort);
    if(feedController!==controller)return;
    feedBusy=null;feedController=null;
    if(view==='feed')renderSongs();renderPls();upText();
  });
  feedBusy=result;
  return result;
}
async function feedLoadDialog(refresh) {
  if(feedDialog)return false;
  const job={cancelled:false};
  feedDialog=job;
  const cancel=()=>{
    job.cancelled=true;
    cancelFeed();
    if(loadingCancel===cancel){loadingCancel=null;$('loading').hidden=true;}
  };
  showLoading('Собираю ленту','Беру песни из источников…',.3,cancel);
  try {
    if(refresh && feedBusy){cancelFeed();await feedBusy;}
    if(job.cancelled)return false;
    const ok=await feedFill(refresh);
    if(job.cancelled)return false;
    if(refresh)toast(ok?'Рекомендации обновлены':'Новых песен не нашлось. Старая лента сохранена.');
    return !refresh || ok;
  }finally{
    if(feedDialog===job)feedDialog=null;
    if(loadingCancel===cancel){loadingCancel=null;$('loading').hidden=true;$('loadCancel').hidden=true;}
  }
}
async function feedStart() {
  if (!window.lnApp?.bridgeUrl) { toast('Онлайн-воспроизведение ещё переносится в Tauri'); return; }
  if (cur && feed.includes(cur) && ctx === 'feed') { if (audio.paused) play(); return; }
  if (!feed.length && !await feedLoadDialog(false)) return;
  if (!feed.length) { toast('Лента пустая: включи источник или добавь свой — ссылку на артиста или плейлист SoundCloud'); return; }
  ctx = 'feed';
  pushHist();
  load(feed.find((x) => !seen.has(x.id)) || feed[0], true);
}
// что услышали — в ленту больше не попадает; когда песни кончаются, подгружаем ещё
function feedOnLoad(song) {
  if (!song.feed || !feed.includes(song)) return;
  seen.add(song.id);
  store.set('ln.seen', [...seen].slice(-400));
  if (feed.length - feed.indexOf(song) <= 3) feedFill();
}
// сердечко: песня из ленты переезжает в «Мои песни»
function like(s) {
  if (!s || !s.feed) return;
  if (songs.some((x) => x.id === s.id)) { toast('Уже в Моих песнях'); return; }
  recAdjust(s,4);
  delete s.feed;
  songs.unshift(s);
  saveSong(s);
  renderSongs(); renderPls(); likeBtn();
  toast(`В Моих песнях: ${s.name}`);
}
function likeBtn() {
  const b = $('like');
  b.hidden = !(cur && cur.kind && (cur.kind!=='yt'||cur.vid));
  const on = !!cur && !cur.feed;
  b.ariaPressed = String(on);
  b.title = on ? 'Уже в Моих песнях' : 'Сохранить в Мои песни';
}
$('like').addEventListener('click', () => { if (cur && cur.feed) like(cur); else if (cur) toast('Уже в Моих песнях'); });
$('recPersonal').addEventListener('change',()=>{settings.recPersonal=$('recPersonal').checked;saveSettings();recSession=null;});
$('recReset').addEventListener('click',()=>{recPrefs.clear();seen.clear();recSession=null;store.set('ln.recPrefs',[]);store.set('ln.seen',[]);toast('Предпочтения рекомендаций сброшены');});
function renderFeedSrc() {
  $('recPersonal').checked=settings.recPersonal!==false;
  const box = $('feedSrc');
  box.textContent = '';
  for (const x of [...FEED_BASE, ...settings.feedOwn]) {
    const b = document.createElement('button');
    b.className = 'chip' + (settings.feedOff.includes(x.id) ? '' : ' on');
    b.textContent = x.name;
    b.title = x.id === 'mine' ? 'Авторы треков SoundCloud, которые ты уже добавил' : x.urls ? 'Плейлисты SoundCloud и YouTube' : x.url;
    b.addEventListener('click', () => {
      settings.feedOff = settings.feedOff.includes(x.id) ? settings.feedOff.filter((i) => i !== x.id) : [...settings.feedOff, x.id];
      saveSettings(); renderFeedSrc();
    });
    if (!FEED_BASE.includes(x)) b.addEventListener('contextmenu', (e) => { e.preventDefault(); showMenu([{ text: 'Убрать источник', bad: true, act: () => { settings.feedOwn = settings.feedOwn.filter((o) => o !== x); saveSettings(); renderFeedSrc(); } }], e.clientX, e.clientY); });
    box.appendChild(b);
  }
}
$('feedAdd').addEventListener('click', async () => {
  const v = await askName('Источник для ленты', '');
  const p = v && parseNetUrl(v);
  if (!v) return;
  if (!p || !(p.kind === 'sc' || (p.kind === 'yt' && p.list))) { toast('Нужна ссылка: артист, плейлист или лайки SoundCloud либо плейлист YouTube'); return; }
  const url = p.kind === 'yt' ? `https://www.youtube.com/playlist?list=${p.list}` : p.short ? await window.lnApp.netFinal(p.url) : p.url;
  const o = await window.lnApp.oembed(p.kind, url).catch(() => null);
  let name = (o && (o.author_name && url.split('/').length <= 4 ? o.author_name : o.title)) || url.split('/').slice(3).join('/');
  if (o && o.author_name && name.endsWith(' by ' + o.author_name)) name = name.slice(0, -(' by ' + o.author_name).length);
  settings.feedOwn.push({ id: 'o' + Date.now().toString(36), name: name.slice(0, 30), url });
  saveSettings(); renderFeedSrc();
  toast('Источник добавлен');
});
// новая лента: всё, что ещё не играло, выкидываем и набираем заново
$('feedNew').addEventListener('click', async () => {
  if (!window.lnApp?.bridgeUrl) { toast('Онлайн-воспроизведение ещё переносится в Tauri'); return; }
  await feedLoadDialog(true);
});

// Не декодируем всю коллекцию при каждом открытии: только видимые обложки и небольшой запас.
const songImageTargets = new WeakMap();
const songImageObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const img = entry.target, song = songImageTargets.get(img);
    songImageObserver.unobserve(img);
    if (song) songImage(song).then(() => { if (img.isConnected) img.src = song.imgUrl; });
  }
}, { root: $('songs'), rootMargin: '160px' }) : null;
function observeSongImage(img, song) {
  if (!songImageObserver) { songImage(song).then(() => { if (img.isConnected) img.src = song.imgUrl; }); return; }
  songImageTargets.set(img, song); songImageObserver.observe(img);
}
let songRows = [], songRowsView = '', songRowsMeta = [], songRowsActive = null;
function visibleLibrarySongs(list = listOf(view)) {
  const source = view === 'feed' ? 'all' : (settings.librarySource || 'all');
  const shown = list.filter((s) => (!query || ((s.name || '') + ' ' + (s.artist || '')).toLowerCase().includes(query)) &&
    (source === 'all' || (source === 'local' ? !s.kind : !!s.kind)));
  if (view !== 'feed' && (settings.librarySort === 'name' || settings.librarySort === 'artist')) {
    const key = settings.librarySort;
    shown.sort((a,b) => String(a[key] || '').localeCompare(String(b[key] || ''), undefined, { numeric: true, sensitivity: 'base' }));
  }
  return shown;
}
function renderSongs() {
  refreshCoverFlow();
  const box = $('songs');
  const keep = box.scrollTop;
  const list = listOf(view);
  const source = view === 'feed' ? 'all' : (settings.librarySource || 'all');
  const shown = visibleLibrarySongs(list);
  const meta = shown.map((s) => [s.name, s.artist, s.duration, !!s.feed, !!lyricsOf(s), !!s.lyrAuto].join('\u001f'));
  $('libraryListTitle').textContent = view === 'feed' ? 'Рекомендации' : (plById(view)?.name || 'Все песни');
  $('libraryCount').textContent = query || source !== 'all' ? shown.length + ' / ' + list.length : plural(list.length);
  if (shown.length && songRowsView === view && shown.length === songRows.length && shown.every((s,i) => s === songRows[i] && meta[i] === songRowsMeta[i])) {
    if (songRowsActive !== cur) {
      box.querySelector('.song.on')?.classList.remove('on');
      const index = shown.indexOf(cur);
      if (index >= 0) box.children[index]?.classList.add('on');
      songRowsActive = cur;
    }
    window.scDesktopRender?.();
    return;
  }
  songRows = shown; songRowsMeta = meta; songRowsView = view; songRowsActive = cur;
  if (songImageObserver) songImageObserver.disconnect();
  box.textContent = '';
  const frag = document.createDocumentFragment();
  shown.forEach((s, i) => {
    const el = document.createElement('div');
    el.className = 'song' + (s === cur ? ' on' : '');
    el.style.setProperty('--i', Math.min(i, 15));
    el.tabIndex = 0;
    el.draggable = true;
    el.innerHTML = '<img alt=""><b></b><button class="del" type="button" title="Убрать из плеера" aria-label="Убрать песню">×</button><small></small>';
    if (view === 'feed' && !s.feed) {
      const saved = el.querySelector('.del');
      saved.textContent = '✓';
      saved.title = saved.ariaLabel = 'Уже в моей музыке';
      saved.disabled = true;
      saved.classList.add('savedTrack');
    }
    if (s.feed) {
      const add = el.querySelector('.del');
      add.textContent = '+';
      add.title = add.ariaLabel = 'Сохранить в мою музыку';
      add.classList.add('saveTrack');
    }
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-linea-song', s.id); e.dataTransfer.effectAllowed = 'copy'; });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); songMenu(s, e.clientX, e.clientY); });
    el.addEventListener('keydown',e=>{if(e.target===el&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){e.preventDefault();const r=el.getBoundingClientRect();songMenu(s,r.left,r.bottom);document.getElementById('menu').querySelector('button')?.focus();}});
    const img = el.querySelector('img');
    img.loading = 'lazy'; img.decoding = 'async';
    { const disc=document.createElement('span'); disc.className='vinyl-thumb'; img.before(disc); disc.appendChild(img); }
    if (s.imgUrl) img.src = s.imgUrl; else observeSongImage(img, s);
    el.querySelector('b').textContent = s.name;
    el.querySelector('small').textContent = [s.artist, s.duration ? fmtDur(s.duration) : '', s.kind && (s.kind === 'yt' ? 'YouTube' : 'SoundCloud'), lyricsOf(s) && (s.lyrAuto ? 'слова примерно' : 'слова')].filter(Boolean).join(' · ');
    const del = el.querySelector('.del');
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (s.feed) { like(s); return; }
      if (!del.classList.contains('sure')) { del.classList.add('sure'); del.textContent = 'Убрать?'; setTimeout(() => { del.classList.remove('sure'); del.textContent = '×'; }, 2500); return; }
      retiredAnalysis.add(s); // cancel in-flight waveform/loudness writes
      await DB.del(s.id);
      songs.splice(songs.indexOf(s), 1);
      for (let i = manualQueue.length - 1; i >= 0; i--) if (manualQueue[i].id === s.id) manualQueue.splice(i, 1);
      const fi = feed.indexOf(s);
      if (fi >= 0) feed.splice(fi, 1);
      playlists.forEach((p) => { p.ids = p.ids.filter((id) => id !== s.id); });
      savePls(); renderPls();
      if (s === cur) { audio.pause(); audio.removeAttribute('src'); cur = null; if (playableSongs(songs)[0]) load(playableSongs(songs)[0], false); else showSong(); }
      renderSongs(); upText();
    });
    el.addEventListener('click', () => { ctx = view; if (s !== cur) { pushHist(); load(s, true); } else toggle(); });
    el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); } });
    frag.appendChild(el);
  });
  box.appendChild(frag);
  if (!list.length && view === 'feed') box.innerHTML = '<p class="none">' + (feedBusy ? 'Подбираем музыку…' : 'Пока нет рекомендаций. Включи источники или нажми «Обновить».') + '</p>';
  else if (!list.length && view === 'all') box.innerHTML = '<p class="none">Тут будут твои песни. Добавь файлы или ссылку.</p>';
  else if (!list.length) box.innerHTML = '<p class="none">Плейлист пустой. Перетащи сюда песни из «Все песни» или нажми на песню правой кнопкой.</p>';
  else if (!shown.length) box.innerHTML = '<p class="none">Ничего не нашлось.</p>';
  box.scrollTop = keep;
  window.scDesktopRender?.();
}


// ==================== плейлисты ====================
let playlists = store.get('ln.playlists', []); // [{ id, name, ids }]
let view = 'all', ctx = 'all'; // что открыто в списке и откуда играет очередь
const savePls = () => store.set('ln.playlists', playlists);
const plById = (id) => playlists.find((p) => p.id === id);
const listOf = (v) => { if (v === 'feed') return feed; if (v === 'search') return found; if(v==='radio')return radioSongs; const p = plById(v); return p ? p.ids.map((id) => songs.find((s) => s.id === id)).filter(Boolean) : songs; };
const playableSongs = (list) => window.lnApp?.bridgeUrl ? list : list.filter((s) => !s.kind);
const queue = () => playableSongs(listOf(ctx));
const manualQueue = [];
function enqueue(song, next) {
  if (!playableSongs([song]).length) { toast('Онлайн-воспроизведение ещё переносится в Tauri'); return; }
  if (manualQueue.length >= 500) { toast('Очередь заполнена'); return; }
  if (next) manualQueue.unshift(song); else manualQueue.push(song);
  upText();
  toast(next ? 'Будет играть следующей' : 'Добавлено в очередь');
}
function renderManualQueue() {
  const box = $('queueList'); box.replaceChildren();
  $('queueCount').textContent = plural(manualQueue.length);
  $('queueClear').disabled = !manualQueue.length;
  if (!manualQueue.length) {
    const empty = document.createElement('p'); empty.className = 'none';
    empty.textContent = 'Дополнительная очередь пуста. Нажми правой кнопкой на песню и выбери «Играть следующей» или «В очередь».';
    box.append(empty); return;
  }
  const frag = document.createDocumentFragment();
  manualQueue.forEach((s, index) => {
    const row = document.createElement('div'); row.className = 'queueItem';
    const title = document.createElement('span'); title.textContent = (index + 1) + '. ' + s.name + (s.artist ? ' · ' + s.artist : '');
    const move = document.createElement('button'); move.type = 'button'; move.textContent = '↑'; move.title = move.ariaLabel = 'Выше'; move.disabled = index === 0;
    move.addEventListener('click', () => { [manualQueue[index - 1], manualQueue[index]] = [manualQueue[index], manualQueue[index - 1]]; upText(); });
    const del = document.createElement('button'); del.type = 'button'; del.textContent = '×'; del.title = del.ariaLabel = 'Убрать из очереди';
    del.addEventListener('click', () => { manualQueue.splice(index, 1); upText(); });
    row.append(title, move, del); frag.append(row);
  });
  box.append(frag);
}
$('queueBtn').addEventListener('click', () => { $('queueDlg').hidden = false; renderManualQueue(); });
$('queueClose').addEventListener('click', () => { $('queueDlg').hidden = true; });
$('queueClear').addEventListener('click', () => { manualQueue.length = 0; upText(); });
$('queueDlg').addEventListener('click', (e) => { if (e.target === $('queueDlg')) $('queueDlg').hidden = true; });
const plural = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'песня' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'песни' : 'песен'}`;

function renderPls() {
  if(window.lnCoverFlow){cfSyncPlaylists();refreshCoverFlow();}
  const box = $('pls');
  box.textContent = '';
  const discover = view === 'feed';
  $('feedBox').hidden = !discover;
  $('libraryFilters').hidden = discover;
  for (const id of ['libraryImport', 'libraryPlaylists', 'pls']) $(id).hidden = discover;
  for (const [id, active] of [['libraryHome', !discover], ['libraryDiscover', discover]]) {
    $(id).classList.toggle('on', active);
    $(id).setAttribute('aria-pressed', String(active));
  }
  if (discover) { renderFeedSrc(); return; }
  [{ id: 'all', name: 'Все песни' }, ...playlists].forEach((p) => {
    const el = document.createElement('div'), list = listOf(p.id);
    el.className = 'pl' + (view === p.id ? ' on' : '');
    el.tabIndex = 0;
    const mos = document.createElement('span');
    mos.className = 'mos' + (p.id === 'all' || p.id === 'feed' ? ' all' : '');
    if (p.id === 'feed') mos.innerHTML = lnIcon('list-music');
    else if (p.id === 'all') mos.innerHTML = lnIcon('music');
    else list.slice(0, 4).forEach((s) => { const i = document.createElement('img'); i.alt = ''; if (s.imgUrl) i.src = s.imgUrl; else songImage(s).then(() => { i.src = s.imgUrl; }); mos.appendChild(i); });
    if (list.length && list.length < 4 && p.id !== 'all' && p.id !== 'feed') mos.classList.add('one');
    const b = document.createElement('b'), sm = document.createElement('small');
    b.textContent = p.name; sm.textContent = p.id === 'feed' ? 'Песни играют сами, листай' : plural(list.length);
    el.append(mos, b, sm);
    const open = () => { openLibrary(p.id); };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    if (p.id !== 'all') {
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); plMenu(p, e.clientX, e.clientY); });
      // песню из списка можно перетащить на плейлист
      el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-linea-song')) { e.preventDefault(); el.classList.add('drop'); } });
      el.addEventListener('dragleave', () => el.classList.remove('drop'));
      el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('drop'); addToPl(p, e.dataTransfer.getData('text/x-linea-song')); });
    }
    box.appendChild(el);
  });
}
let lastLibraryView = 'all';
function openLibrary(next) {
  if (view !== 'feed') lastLibraryView = view;
  view = next;
  clearTimeout(searchFilterTimer); query = ''; $('find').value = ''; $('songs').scrollTop = 0;
  renderPls(); renderSongs();
  if (next === 'feed' && !feed.length && !feedBusy && window.lnApp?.bridgeUrl) {
    feedFill();
    renderSongs();
  }
}
$('libraryHome').addEventListener('click', () => {
  if (view === 'feed') openLibrary(plById(lastLibraryView) ? lastLibraryView : 'all');
});
$('libraryDiscover').addEventListener('click', () => {
  if (view !== 'feed') openLibrary('feed');
});
$('feedPlay').addEventListener('click', feedStart);
function addToPl(p, id) {
  const f = feed.find((x) => x.id === id);
  if (f && f.feed) like(f); // песню из ленты сначала сохраняем к себе
  const s = songs.find((x) => x.id === id);
  if (!s) return;
  if (p.ids.includes(id)) { toast('Эта песня уже в плейлисте'); return; }
  p.ids.push(id);
  savePls(); renderPls();
  if (view === p.id) renderSongs();
  toast(`«${s.name}» → ${p.name}`);
}
function askName(title, value) {
  return new Promise((res) => {
    $('nameTitle').textContent = title;
    $('nameIn').value = value || '';
    $('nameDlg').hidden = false;
    $('nameIn').focus(); $('nameIn').select();
    const done = (v) => { $('nameDlg').hidden = true; $('nameOk').onclick = $('nameCancel').onclick = $('nameIn').onkeydown = null; res(v); };
    $('nameOk').onclick = () => done($('nameIn').value.trim() || null);
    $('nameCancel').onclick = () => done(null);
    $('nameIn').onkeydown = (e) => { if (e.key === 'Enter') done($('nameIn').value.trim() || null); if (e.key === 'Escape') done(null); };
  });
}
async function newPl(withSong) {
  const name = await askName('Новый плейлист', `Плейлист ${playlists.length + 1}`);
  if (!name) return;
  const p = { id: 'p' + Date.now().toString(36), name: name.slice(0, 60), ids: [] };
  playlists.push(p);
  if (withSong) p.ids.push(withSong.id);
  savePls(); renderPls();
}
$('plNew').addEventListener('click', () => newPl());

// меню по правой кнопке
function showMenu(items, x, y) {
  const m = $('menu');
  m.textContent = '';
  for (const it of items) {
    if (it.label) { const h = document.createElement('p'); h.textContent = it.label; m.appendChild(h); continue; }
    const b = document.createElement('button');
    b.textContent = it.text;
    if (it.bad) b.className = 'bad';
    b.addEventListener('click', () => { hideMenu(); it.act(); });
    m.appendChild(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  if(document.documentElement.classList.contains('ln-edge')) {
    const safe = side => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ln-native-' + side)) || 0;
    m.style.left = Math.max(safe('left') + 8, Math.min(x, innerWidth - safe('right') - r.width - 8)) + 'px';
    m.style.top = Math.max(safe('top') + 8, Math.min(y, innerHeight - safe('bottom') - r.height - 8)) + 'px';
  } else {
    m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  }
  window.LNMotionCraft?.menuOpen(m,x,y);
}
function hideMenu() { $('menu').hidden = true; }
addEventListener('pointerdown', (e) => { if (!$('menu').hidden && !$('menu').contains(e.target)) hideMenu(); });
addEventListener('blur', hideMenu);

let trackRevealBusy=false;
async function revealSong(s){
  if(trackRevealBusy)return toast('Уже открываю файл в папке');
  if(!window.lnApp?.trackReveal||s.kind||s.feed||!songs.some(x=>x.id===s.id&&!x.kind))return toast('Файл доступен только для местных песен из медиатеки.');
  trackRevealBusy=true;
  try{
    // The committed IndexedDB copy, not a stale File from Downloads.
    const stored=await DB.get(s.id);
    if(!stored||stored.id!==s.id||!songs.some(x=>x.id===s.id&&!x.kind))throw Error('Местный файл не найден в медиатеке.');
    toast('Подготавливаю читаемую копию из медиатеки…');
    const result=await LineaTrackReveal.run(stored,window.lnApp.trackReveal);
    toast(result?.reused?'Открыта ранее сохранённая копия из медиатеки':'Открыта копия из медиатеки Linea (не исходная папка)');
  }catch(e){toast(e instanceof Error?e.message:'Не удалось открыть файл из медиатеки.');}
  finally{trackRevealBusy=false;}
}

function songMenu(s, x, y) {
  const actions = [{ text: 'Играть следующей', act: () => enqueue(s, true) }, { text: 'В очередь', act: () => enqueue(s, false) }];
  if (window.lnApp?.trackReveal && !s.kind && !s.feed) actions.unshift({ text: 'Показать в папке', act: () => revealSong(s) });
  if (s.feed) { showMenu([{ text: 'Сохранить в Мои песни', act: () => like(s) }, ...actions], x, y); return; }
  const items = [{ text: 'Играть', act: () => { ctx = view; pushHist(); load(s, true); } }, ...actions, { label: 'Добавить в плейлист' }];
  playlists.forEach((p) => items.push({ text: p.name, act: () => addToPl(p, s.id) }));
  items.push({ text: '+ Новый плейлист', act: () => newPl(s) });
  const cp = plById(view);
  if (cp) items.push({ text: 'Убрать из этого плейлиста', bad: true, act: () => { cp.ids = cp.ids.filter((id) => id !== s.id); savePls(); renderPls(); renderSongs(); upText(); } });
  showMenu(items, x, y);
}
function plMenu(p, x, y) {
  showMenu([
    { text: 'Играть', act: () => { const l = listOf(p.id); if (!l.length) return; view = ctx = p.id; renderPls(); renderSongs(); pushHist(); load(settings.shuffle ? l[Math.floor(Math.random() * l.length)] : l[0], true); } },
    { text: 'Переименовать', act: async () => { const n = await askName('Название плейлиста', p.name); if (n) { p.name = n.slice(0, 60); savePls(); renderPls(); } } },
    // один промах мышью не должен стирать плейлист на сотни песен — переспрашиваем
    { text: 'Удалить плейлист', bad: true, act: () => showMenu([{ label: `Удалить «${p.name}»?` }, { text: 'Удалить', bad: true, act: () => { playlists = playlists.filter((x) => x !== p); if (view === p.id) view = 'all'; if (ctx === p.id) ctx = 'all'; savePls(); renderPls(); renderSongs(); upText(); toast('Плейлист удалён, песни остались'); } }, { text: 'Отмена', act: () => {} }], x, y) },
  ], x, y);
}

// ==================== фон: обложка, свои картинки или градиент ====================
const BG = Object.assign({ mode: 'cover', blur: 70, dim: 0.25, bright: 1, interval: 12, react: true, anim: true, colors: null }, settings.bg);
let bgImgs = [], bgLayer = 0, bgTimer = 0, bgIdx = 0, bgShown = null;
const saveBg = () => { settings.bg = BG; saveSettings(); };
// две картинки по очереди: новая проявляется поверх старой
function bgShow(u) {
  if (u === bgShown) return;
  bgShown = u;
  const next = $(bgLayer ? 'bgA' : 'bgB'), prev = $(bgLayer ? 'bgB' : 'bgA');
  bgLayer ^= 1;
  next.style.backgroundImage = u ? `url("${u}")` : 'none';
  next.classList.toggle('show', !!u);
  prev.classList.remove('show');
}
function songBgUrl(s) {
  if (!s || !s.bg) return null;
  if (!s.bgUrl) s.bgUrl = URL.createObjectURL(s.bg);
  return s.bgUrl;
}
function applyBg() {
  const r = document.documentElement.style;
  r.setProperty('--bg-blur', BG.blur + 'px');
  r.setProperty('--bg-dim', BG.dim);
  r.setProperty('--bg-bright', BG.bright);
  r.setProperty('--bg-react', BG.react ? 0.45 : 0);
  const cols = BG.colors || (cur && cur.pal) || ['#4A4A52', '#9A9AA4', '#26262C'];
  cols.slice(0, 3).forEach((c, i) => r.setProperty('--g' + (i + 1), c));
  $('backdrop').classList.toggle('grad-on', BG.mode === 'gradient');
  $('backdrop').classList.toggle('anim', !!BG.anim);
  $('backdrop').classList.toggle('solid-on', BG.mode === 'solid');
  clearInterval(bgTimer);
  if (BG.mode === 'solid') { bgVideo(); bgShow(null); return; }
  const own = songBgUrl(cur);
  if (bgVideo()) { bgShow(null); return; }
  if (BG.mode === 'gradient') bgShow(own);
  else if (own) bgShow(own);
  else if (BG.mode === 'images' && bgImgs.length) {
    bgShow(bgImgs[bgIdx % bgImgs.length].url);
    if (bgImgs.length > 1) bgTimer = setInterval(() => { bgIdx++; bgShow(bgImgs[bgIdx % bgImgs.length].url); }, BG.interval * 1000);
  } else bgShow(cur ? cur.imgUrl || null : null);
}

const BG_RANGES = [
  ['bgBlur', 'blur', (v) => v + ' px'],
  ['bgDim', 'dim', (v) => Math.round(v * 100) + '%'],
  ['bgBright', 'bright', (v) => Math.round(v * 100) + '%'],
  ['bgInt', 'interval', (v) => v + ' с'],
];
let settingsThumbKey = null;
function renderBgDlg() {
  if ($('bgDlg').hidden) return;
  const section = document.querySelector('[data-settings-panel]:not([hidden])')?.dataset.settingsPanel;
  document.querySelectorAll('#bgMode button').forEach((b) => b.classList.toggle('on', b.dataset.m === BG.mode));
  $('bgImagesBox').hidden = BG.mode !== 'images';
  $('bgGradBox').hidden = BG.mode !== 'gradient';
  for (const [id, key, fmt] of BG_RANGES) { $(id).value = BG[key]; $(id + 'V').textContent = fmt(BG[key]); }
  const cols = BG.colors || (cur && cur.pal) || ['#4A4A52', '#9A9AA4', '#26262C'];
  ['g1', 'g2', 'g3'].forEach((id, i) => { $(id).value = cols[i]; });
  $('gAuto').classList.toggle('on', !BG.colors);
  $('gAnim').checked = !!BG.anim;
  $('bgReact').checked = !!BG.react;
  renderAppearanceControls();
  $('liteRow').hidden = lite <= LITE_MIN;
  $('xfSel').value = String(settings.xfade || 0);
  document.querySelectorAll('#eqSeg button').forEach((b) => b.classList.toggle('on', Number(b.dataset.eq) === (settings.eq || 0)));
  $('normOn').checked = settings.norm !== false;
  syncBassControl();
  renderFxControls();
  document.querySelectorAll('.icoB').forEach((b) => b.classList.toggle('on', b.dataset.ico === (settings.icon || 'grey')));
  $('accAuto').classList.toggle('on', !settings.accent);
  $('accCol').value = settings.accent || (cur && cur.pal ? cur.pal[0] : '#d4d4da');
  $('lyrSize').value = settings.lyrScale || 1; $('lyrSizeV').textContent = Math.round((settings.lyrScale || 1) * 100) + '%';
  $('trayOn').checked = settings.tray !== false;
  $('ytKey').value = settings.ytKey || '';
  $('dcId').value = settings.dcId || '';
  if (section === 'services') fmRender();
  if (section === 'about') updRefresh();
  if (section === 'stats') lnStatsRender();
  document.querySelectorAll('#themeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.th === (settings.theme || 'dark')));
  $('sideA').value = settings.sideA || 0.55; $('sideAV').textContent = Math.round((1 - (settings.sideA || 0.55)) * 100) + '%';
  document.querySelectorAll('#txMode button').forEach((b) => b.classList.toggle('on', b.dataset.t === (settings.tx || 'plain')));
  $('txCols').hidden = (settings.tx || 'plain') === 'plain';
  $('tx1').hidden = $('tx2').hidden = settings.tx !== 'own';
  $('tx1').value = settings.tx1 || '#c6ff4a'; $('tx2').value = settings.tx2 || '#1f7a18';
  $('vidBg').checked = settings.videoBg !== false;
  $('keysG').checked = settings.globalKeys !== false;
  $('ovOn').checked = !!settings.overlay;
  $('ovMove').hidden = !settings.overlay;
  $('ovMove').textContent = ovMove ? 'Готово' : 'Подвинуть';
  document.querySelectorAll('.pcOnly').forEach((el) => {
    const api=window.lnApp;
    const supportedRustTray=!!api?.tauriPreview&&typeof api.trayState==='function'&&!!el.querySelector('#trayOn');
    const supportedRustKeys=!!api?.tauriPreview&&typeof api.globalKeys==='function'&&!!el.querySelector('#keysG');
    el.hidden = !api || !!api.mobile || (!!api.tauriPreview&&!supportedRustTray&&!supportedRustKeys);
  });
  if (section === 'data') {
    const own = ownBytes();
    $('expRow').hidden = !own;
    $('expSize').textContent = own ? ` (${fmtBytes(own)}${own > 1e9 ? ' — файл выйдет большим' : ''})` : '';
  }
  $('bgSong').textContent = cur && cur.bg ? 'Убрать картинку этой песни' : 'Своя картинка для этой песни';
  $('bgSong').disabled = !cur;
  if (section !== 'appearance' || BG.mode !== 'images') return;
  const thumbKey = bgImgs.map((im) => im.id + ':' + im.url).join('|');
  if (thumbKey === settingsThumbKey) return;
  settingsThumbKey = thumbKey;
  const box = $('bgThumbs');
  box.textContent = '';
  bgImgs.forEach((im) => {
    const t = document.createElement('div');
    t.className = 'thumb';
    const preview = document.createElement('img');
    preview.alt = ''; preview.loading = 'lazy'; preview.decoding = 'async'; preview.src = im.url;
    t.appendChild(preview);
    const x = document.createElement('button');
    x.textContent = '×'; x.title = 'Убрать';
    x.addEventListener('click', async () => { await DB.bgs.del(im.id); URL.revokeObjectURL(im.url); bgImgs = bgImgs.filter((y) => y !== im); bgShown = null; renderBgDlg(); applyBg(); });
    t.appendChild(x);
    box.appendChild(t);
  });
  const add = document.createElement('button');
  add.className = 'thumb addT'; add.textContent = '+';
  add.title = 'Добавить картинки';
  add.addEventListener('click', () => $('bgFile').click());
  box.appendChild(add);
}
const settingsNavigation=window.LNSettingsNavigation?.init(document,name=>openSettingsTab(name));
const settingsTabs = [...document.querySelectorAll('[data-settings-tab]')];
const settingsPanels = [...document.querySelectorAll('[data-settings-panel]')];
function openSettingsTab(name) {
  settingsNavigation?.onTab(name);
  if (!settingsPanels.some((p) => p.dataset.settingsPanel === name)) return;
  for (const tab of settingsTabs) {
    const active = tab.dataset.settingsTab === name;
    tab.classList.toggle('on', active);
    tab.setAttribute('aria-pressed', String(active));
  }
  const nextPanel=settingsPanels.find(p=>p.dataset.settingsPanel===name),panelChanged=nextPanel?.hidden;
  if(name!=='stats')window.LNMotionCraft?.statsLeave(document);
  for (const panel of settingsPanels) panel.hidden = panel.dataset.settingsPanel !== name;
  if(panelChanged)window.LNMotionCraft?.panelEnter(nextPanel);
  document.querySelector('.settingsBody').scrollTop = 0;
  renderBgDlg();
}
for (const tab of settingsTabs) tab.addEventListener('click', () => openSettingsTab(tab.dataset.settingsTab));
$('bgBtn').addEventListener('click', () => { $('bgDlg').hidden = false; renderBgDlg(); });
new MutationObserver(() => {
  if ($('bgDlg').hidden) { window.LNMotionCraft?.statsLeave(document); waveDirty = true; vSync(true); }
}).observe($('bgDlg'), { attributes: true, attributeFilter: ['hidden'] });
$('bgClose').addEventListener('click', () => { $('bgDlg').hidden = true; });
$('bgDlg').addEventListener('click', (e) => { if (e.target === $('bgDlg')) $('bgDlg').hidden = true; });
document.querySelectorAll('#bgMode button').forEach((b) => b.addEventListener('click', () => { BG.mode = b.dataset.m; bgShown = null; saveBg(); applyBg(); renderBgDlg(); }));
for (const [id, key, fmt] of BG_RANGES) {
  $(id).addEventListener('input', () => { BG[key] = Number($(id).value); $(id + 'V').textContent = fmt(BG[key]); });
  $(id).addEventListener('change', () => { saveBg(); applyBg(); });
}
['g1', 'g2', 'g3'].forEach((id) => $(id).addEventListener('input', () => { BG.colors = ['g1', 'g2', 'g3'].map((g) => $(g).value); saveBg(); applyBg(); $('gAuto').classList.remove('on'); }));
$('gAuto').addEventListener('click', () => { BG.colors = null; saveBg(); applyBg(); renderBgDlg(); });
$('gAnim').addEventListener('change', () => { BG.anim = $('gAnim').checked; saveBg(); applyBg(); });
$('bgReact').addEventListener('change', () => { BG.react = $('bgReact').checked; saveBg(); applyBg(); });
$('bgFile').addEventListener('change', async (e) => {
  for (const f of e.target.files) {
    if (!/^image\//.test(f.type)) continue;
    const rec = { id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), blob: f, added: Date.now() };
    await DB.bgs.put(rec);
    bgImgs.push({ ...rec, url: URL.createObjectURL(f) });
  }
  e.target.value = '';
  if (BG.mode !== 'images') BG.mode = 'images';
  saveBg(); bgShown = null; applyBg(); renderBgDlg();
});
$('bgSong').addEventListener('click', () => {
  if (!cur) return;
  if (cur.bg) { if (cur.bgUrl) URL.revokeObjectURL(cur.bgUrl); cur.bg = null; cur.bgUrl = null; saveSong(cur); applyBg(); renderBgDlg(); }
  else $('bgSongFile').click();
});
$('bgSongFile').addEventListener('change', (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !cur) return;
  cur.bg = f; cur.bgUrl = null;
  saveSong(cur); applyBg(); renderBgDlg();
});
$('liteOff').addEventListener('click', () => { liteSet(LITE_MIN); renderBgDlg(); });
$('xfSel').addEventListener('change', () => { settings.xfade = Number($('xfSel').value); saveSettings(); });
document.querySelectorAll('#eqSeg button').forEach((b) => b.addEventListener('click', () => { settings.eq = Number(b.dataset.eq); saveSettings(); soundFx(); renderBgDlg(); }));
$('normOn').addEventListener('change', () => { settings.norm = $('normOn').checked; saveSettings(); soundFx(); if (settings.norm && cur?.blob) waveOf(cur); });
function syncBassControl() {
  const db = LNBassFx.clampDb(settings.bassBoost);
  $('bassBoost').value = String(db);
  $('bassBoostV').textContent = LNBassFx.label(db);
  $('bassBoost').setAttribute('aria-valuetext', LNBassFx.label(db));
}
$('bassBoost').addEventListener('input', () => {
  settings.bassBoost = LNBassFx.clampDb($('bassBoost').value);
  saveSettings(); syncBassControl(); soundFx();
});
$('keysG').addEventListener('change', () => setGlobalKeys($('keysG').checked));
$('ovOn').addEventListener('change', () => { settings.overlay = $('ovOn').checked; saveSettings(); ovMove = false; ovApply(); renderBgDlg(); });
$('ovMove').addEventListener('click', () => { ovMove = !ovMove; ovApply(); renderBgDlg(); });

// ==================== воспроизведение ====================
let actx = null, analyser = null, freq = null, bassGuard = null;
// эквалайзер и выравнивание громкости — только на своих деках: SoundCloud и YouTube играют в своём плеере в мостике,
// до их звука WebAudio не дотягивается
const EQ = [[0, 0, 0, 0], [6, 0, 1, -4], [-3, 4, 1, -2], [-6, 1, -4, 0]]; // низ, середина, верх, запас против перегруза
const deckSong = new Map(), deckFx = new Map();
function soundFx(tc = 0.1) {
  if (!actx) return;
  const p = EQ[settings.eq || 0] || EQ[0], now = actx.currentTime;
  const boost = LNBassFx.clampDb(settings.bassBoost);
  bassGuard.setEnabled(boost > 0, now, tc);
  for (const [d, { f, bass, n }] of deckFx) {
    const s = deckSong.get(d), db = p[3] + songNormDb(s, settings.norm !== false);
    f.forEach((x, i) => LNBassFx.ramp(x.gain, p[i], now, tc));
    LNBassFx.ramp(bass.gain, boost, now, tc);
    const safeDb = (Number.isFinite(db) ? db : 0) + LNBassFx.headroomDb(boost, p, db, LNBassFx.peakOf(s));
    LNBassFx.ramp(n.gain, 10 ** (safeDb / 20), now, tc);
  }
}
const PATH = LN_ICON_PATHS;
function play(fadeIn) {
  if(document.body.classList.contains("ln-colonized"))return;
  if (!cur) { const first = manualQueue.shift() || playableSongs(songs)[0]; if (first) load(first, true); return; }
  if(cur.kind==='yt'&&!cur.vid){if(!settings.ytKey){toast('Для этой записи нужен ключ YouTube API');return;}load(cur,true);return;}
  // анализатор баса для обложки и громкость каждой деки: подключаем один раз, после первого нажатия
  if (!actx) {
    actx = new AudioContext();
    analyser = actx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    freq = new Uint8Array(analyser.frequencyBinCount);
    bassGuard = LNBassFx.createGuard(actx, analyser);
    decks.forEach((d) => {
      const f = [['lowshelf', 120], ['peaking', 2500], ['highshelf', 8000]].map(([type, frequency]) => new BiquadFilterNode(actx, { type, frequency, Q: 0.9 }));
      const bass = new BiquadFilterNode(actx, { type: "lowshelf", frequency: LNBassFx.SHELF_HZ, gain: 0 });
      const n = actx.createGain(), g = actx.createGain();
      [actx.createMediaElementSource(d), ...f, bass, n, g, bassGuard.input].reduce((a, b) => a.connect(b));
      deckFx.set(d, { f, bass, n }); deckGain.set(d, g);
    });
    analyser.connect(actx.destination);
    soundFx(0);
  }
  if (actx.state === 'suspended') actx.resume();
  if (audio === net) { net.play(); return; }
  const g = deckGain.get(audio).gain, now = actx.currentTime;
  g.cancelScheduledValues(now);
  if (fadeIn) { g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + settings.xfade); } else g.setValueAtTime(1, now);
  localPlayRequested=true;
  audio.play().catch(() => {});
}
function fadeOut(d) {
  const g = deckGain.get(d).gain, now = actx.currentTime;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(0, now + settings.xfade);
  setTimeout(() => { if (d !== audio) d.pause(); }, settings.xfade * 1000 + 80);
}
const toggle = () => (audio.paused ? play() : audio.pause());
function applyPalette(song) {
  const c = (song.pal || paletteOfId(song.id)).slice(), r = document.documentElement.style;
  if (settings.accent) c[0] = settings.accent;
  r.setProperty('--md-seed', /^#[0-9a-f]{6}$/i.test(c[0]) ? c[0] : '#b3a5e8');
  if (settings.uiStyle === 'md3' && window.lnM3Apply?.(c[0],themeNow() !== 'light')) return;
  if (settings.uiStyle === 'md3') {
    // Lightweight tonal palette, not a full Material Color Utilities implementation.
    const light = themeNow() === 'light', base = /^#[0-9a-f]{6}$/i.test(c[0]) ? c[0] : '#b3a5e8';
    const target = light ? 0 : 255, mix = light ? .35 : .46;
    const rgb = [1,3,5].map(i => Math.round(parseInt(base.slice(i,i+2),16) * (1-mix) + target*mix));
    c[0] = '#' + rgb.map(v => v.toString(16).padStart(2,'0')).join('');
  }
  r.setProperty('--a1', c[0]); r.setProperty('--a2', c[1]); r.setProperty('--a3', c[2]);
  const n = parseInt(c[0].slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  const rgb = [1,3,5].map(i => parseInt(c[0].slice(i,i+2),16)/255);
  const relative = rgb.reduce((sum,v,i) => sum + [0.2126,0.7152,0.0722][i] * (v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4),0);
  r.setProperty('--on-a1', settings.uiStyle === 'md3' ? (relative > .179 ? '#000000' : '#FFFFFF') : lum > 0.62 ? '#16070C' : '#FFFFFF');
}
let cfFocus=null,cfLastPlaying=null,cfPlaylistKey='';
function cfCollection(){
  if(window.scDesktopActive?.())return playableSongs(visibleLibrarySongs());
  const id=$('cfLibrary').value||'all';
  const text=$('cfFind').value.trim().toLocaleLowerCase();
  return playableSongs(listOf(id)).filter(song=>!text||((song.name||'')+' '+(song.artist||'')).toLocaleLowerCase().includes(text));
}
function cfSyncPlaylists(){
  const options=[{id:'all',name:'Все песни'},...playlists];
  const key=JSON.stringify(options.map(p=>[p.id,p.name]));
  if(cfPlaylistKey!==key){
    const el=$('cfLibrary'),selected=options.some(p=>p.id===settings.cfLibrary)?settings.cfLibrary:'all';
    el.replaceChildren(...options.map(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name;return o;}));
    el.value=selected;cfPlaylistKey=key;
  }
}
function refreshCoverFlow(){
  if(!window.lnCoverFlow)return;
  const on=settings.playerLayout==='coverflow';
  cfSyncPlaylists();
  const q=on?cfCollection():[];
  if(cur!==cfLastPlaying){cfLastPlaying=cur;if(q.some(s=>s.id===cur?.id))cfFocus=cur;}
  if(!q.some(s=>s.id===cfFocus?.id))cfFocus=q.find(s=>s.id===cur?.id)||q[0]||null;
  const active=on&&(window.scDesktopActive?.()||cur?.kind!=='yt');
  window.lnCoverFlow.render(cfFocus,q,active,cur);
  document.documentElement.dataset.cfBrowsing=String(!!(active&&cfFocus&&cur&&cfFocus.id!==cur.id));
  document.documentElement.dataset.cfEmpty=String(on&&!q.length);
}
function showSong() {
  const meta = $('meta'),metaKey=String(cur?.id??'')+'\0'+String(cur?.name??'')+'\0'+String(cur?.artist??'');
  if(meta.dataset.motionSong!==metaKey){meta.dataset.motionSong=metaKey;meta.classList.remove('swap'); void meta.offsetWidth; meta.classList.add('swap');}
  $('title').textContent = cur ? cur.name : 'Linea';
  if (!cur) $('coverImg').src = `icons/${settings.icon || 'grey'}.png`;
  $('artist').textContent = cur ? cur.artist || 'Неизвестный исполнитель' : 'Добавь песни слева';
  $('sourceText').textContent = !cur ? 'Музыка и тексты' : cur.kind === 'yt' ? 'YouTube' : cur.kind === 'sc' ? 'SoundCloud' : 'Локальная музыка';
  $('dur').textContent = fmtDur(cur ? cur.duration : 0);
  document.title = cur ? `${cur.name} — Linea` : 'Linea';
  netLook(cur);
  renderLines();
  refreshCoverFlow();
}
function upText() {
  refreshCoverFlow();
  const q = queue(), nx = manualQueue[0] || (ctx==='radio'?radioSongs[radioIndex+1]:(cur && q.length && q[(q.indexOf(cur) + 1) % q.length]));
  $('queueBtn').title = manualQueue.length ? 'Очередь: ' + manualQueue.length : 'Очередь воспроизведения';
  if (!$('queueDlg').hidden) renderManualQueue();
  $('up').textContent = '';
  if (!manualQueue.length && settings.shuffle && ctx!=='radio' && q.length > 2) { $('up').textContent = 'Дальше: случайная'; return; }
  if (!nx || nx === cur) return;
  const b = document.createElement('b'); b.textContent = nx.name;
  $('up').append('Дальше: ', b);
}
let loadGeneration=0, localRecoveryGeneration=-1, localPlayRequested=false;
async function load(song, autoplay) {
  lnStats.invalidate();lnStats.flush();
  const generation=++loadGeneration;
  localPlayRequested=!!autoplay;
  if(ctx==='radio'&&radioSongs.includes(song))radioIndex=radioSongs.indexOf(song);
  if (song.kind && !window.lnApp?.bridgeUrl) { toast('Онлайн-воспроизведение ещё переносится в Tauri'); return; }
  if (cur !== song && sleepEnd) { sleepEnd = false; sleepShow(); toast('Таймер до конца трека отменён: выбран другой трек'); }
  recFinish();
  recSession=settings.recPersonal===false?null:{song,seconds:0,at:performance.now(),pos:0};
  if (sync) syncDone(false);
  if(cur!==song){lyricDialogGeneration++;lyricDialogSong=null;$('findDlg').hidden=true;$('syncDlg').hidden=true;}
  // плавный переход: старая песня затихает на своей деке, новая нарастает на другой (песни из интернета — без него)
  const fade = !!(autoplay && actx && settings.xfade && cur && cur !== song && !audio.paused && audio !== net && !song.kind);
  if (audio === net && !song.kind) { net.removeAttribute('src'); audio = decks[0]; }
  const other = decks[decks[0] === audio ? 1 : 0];
  if (fade) { fadeOut(audio); audio = other; } else other.pause();
  xfading = false;
  cur = song;
  fmNew(song);
  store.set('ln.last', song.id);
  if (song.kind) {
    decks.forEach(d=>d.pause()); // no local deck may survive a switch to an online source
    audio = net;
    if (song.kind === 'yt' && !song.vid) { // песня из списка названий: ищем её на YouTube, когда до неё дошла очередь
      net.removeAttribute('src');
      showSong(); upText(); renderSongs();
      const ok = await ytResolve(song);
      if (cur !== song || generation!==loadGeneration) return;
      if (!ok) {
        audio.pause();
        if(ctx==='radio'&&autoplay&&settings.ytKey&&++radioFailures<3&&radioIndex+1<radioSongs.length){
          toast('Запись недоступна, перехожу к следующей');
          step(1);
        }else toast('Не удалось найти доступную запись. Выбери другую песню или проверь ключ YouTube.');
        return;
      }
      radioFailures=0;waveDirty = true;
    }
    net.open(song, autoplay);
  } else {
    if(!(song.blob instanceof Blob) || song.blob.size===0) {
      const stored=await DB.get(song.id);
      if(generation!==loadGeneration || cur!==song)return;
      if(!(stored?.blob instanceof Blob) || !stored.blob.size){audio.pause();showSong();toast('Локальный файл недоступен. Добавь песню заново.');return;}
      song.blob=stored.blob;
    }
    setSrc(audio, song.blob);
    deckSong.set(audio, song); soundFx(0); // дека пока молчит — новую громкость ставим сразу
    audio.defaultPlaybackRate = audio.playbackRate = SPEEDS[settings.speed || 0][0];
    audio.preservesPitch = false; // sped up и slowed как в тиктоке: вместе с темпом меняется и тон
  }
  showSong(); upText(); renderSongs();
  feedOnLoad(song); likeBtn(); mediaPush();
  if (slideDir) { const c = document.querySelector('.cover'); c.classList.remove('inNext', 'inPrev'); void c.offsetWidth; c.classList.add(slideDir > 0 ? 'inNext' : 'inPrev'); slideDir = 0; }
  waveDirty = true;
  if (song.blob) waveOf(song);
  if (autoplay && audio!==net) play(fade);
  showModes();
  await songImage(song);
  if (cur !== song || generation!==loadGeneration) return;
  applyPalette(song);
  waveDirty = true;
  $('coverImg').src = song.imgUrl;
  refreshCoverFlow();
  mediaPush(); // теперь есть обложка (и у плашки Windows тоже)
  applyBg();
  applyTx();
}
// история прослушанного: «назад» возвращает к тому, что реально играло, и в перемешке тоже
const hist = [];
let slideDir = 0;
function pushHist() { if (cur) { hist.push(cur); if (hist.length > 100) hist.shift(); } }
function step(d) {
  if(document.body.classList.contains("ln-colonized"))return;
  const activeQueue = queue();
  const q = activeQueue.length ? activeQueue : playableSongs(songs);
  if (sync) return;
  if (d > 0 && manualQueue.length) {
    const next = manualQueue.shift();
    pushHist(); slideDir = d; load(next, true); return;
  }
  if(ctx==='radio'){
    if(d<0&&audio.currentTime>3){audio.currentTime=0;return;}
    const index=radioIndex+d;
    if(index>=radioSongs.length){audio.pause();toast('Подборка закончилась. Выбери новое радио.');return;}
    if(index<0)return;
    if(d>0)pushHist();slideDir=d;load(radioSongs[index],true);return;
  }
  if (!q.length) return;
  if (d < 0 && audio.currentTime > 3) { audio.currentTime = 0; return; } // как в любом плеере: сначала в начало песни
  let nx = null;
  if (d < 0) while (hist.length && !nx) { const h = hist.pop(); if ((songs.includes(h) || feed.includes(h) || found.includes(h)) && h !== cur) nx = h; }
  if (!nx && d > 0 && settings.shuffle && ctx !== 'feed' && q.length > 1) do nx = q[Math.floor(Math.random() * q.length)]; while (nx === cur);
  if (!nx) { const i = cur ? q.indexOf(cur) : -1; nx = q[(i + d + q.length) % q.length]; }
  if (d > 0) pushHist();
  slideDir = d;
  load(nx, true);
}
function setVolume(v) {
  settings.volume = Math.round(Math.max(0, Math.min(1, v)) * 20) / 20;
  decks.forEach((d) => { d.volume = settings.volume; });
  net.volume = settings.volume;
  $('vol').value = settings.volume;
  $('vol').style.setProperty('--pos', settings.volume * 100 + '%');
  saveSettings();
}
// события слушаем у обеих дек, но реагируем только на текущую
// телефон: уведомление с названием и кнопками, пока играет музыка
const mediaPush = () => { if (cur && window.lnApp && window.lnApp.media) window.lnApp.media({ id: cur.id, title: cur.name, artist: cur.artist || '', playing: !audio.paused, pos: audio.currentTime || 0, dur: audio.duration || cur.duration / 1000 || 0, img: cur.img }); msPush(); };
// ПК: плашка Windows (SMTC), «динамический остров» и медиаклавиши берут название, обложку, время и кнопки из navigator.mediaSession
let msKey = '', keep = null, keepT = 0;
function msPush() {
  const root=document.documentElement, spinning=String(!!cur && !audio.paused && !audio.ended);
  if(root.dataset.vinylPlaying!==spinning)root.dataset.vinylPlaying=spinning;
  dcPush();
  const ms = navigator.mediaSession;
  if (!ms) return;
  keepSync();
  if (!cur) return;
  const key = [cur.id, cur.name, cur.artist, cur.imgUrl].join('\n');
  if (key !== msKey && window.MediaMetadata) { msKey = key; ms.metadata = new MediaMetadata({ title: cur.name, artist: cur.artist || '', artwork: cur.imgUrl ? [{ src: cur.imgUrl }] : [] }); }
  ms.playbackState = audio.paused ? 'paused' : 'playing';
  const dur = audio.duration > 0 && isFinite(audio.duration) ? audio.duration : (cur.duration || 0) / 1000;
  try {
    if (dur > 0) ms.setPositionState({ duration: dur, playbackRate: audio.playbackRate || 1, position: Math.min(dur, Math.max(0, audio.currentTime || 0)) });
    else ms.setPositionState(); // длина ещё неизвестна
  } catch { /* не поддерживается */ }
}
// ПК: в профиле Discord «Слушает» — песня, исполнитель, обложка (у своих файлов — иконка приложения) и сколько осталось
function dcPush() {
  if (!window.lnApp || !window.lnApp.discord) return;
  if (!settings.dcId || !cur || audio.paused) { window.lnApp.discord(settings.dcId || '', null); return; }
  const rate = audio.playbackRate || 1, dur = audio.duration > 0 && isFinite(audio.duration) ? audio.duration : (cur.duration || 0) / 1000;
  const start = Math.round(Date.now() - ((audio.currentTime || 0) * 1000) / rate), artist = cur.artist || '';
  const img = cur.kind === 'yt' ? cur.vid && `https://i.ytimg.com/vi/${cur.vid}/mqdefault.jpg` : cur.art;
  window.lnApp.discord(settings.dcId, {
    type: 2, details: cur.name.slice(0, 128), state: artist.length > 1 ? artist.slice(0, 128) : undefined,
    timestamps: dur > 0 ? { start, end: Math.round(start + (dur * 1000) / rate) } : { start },
    assets: img ? { large_image: img } : undefined,
  });
}
// треки SoundCloud и YouTube звучат в iframe-мостике, а у главного окна своего играющего медиа нет, и тогда Chromium
// не отдаёт Windows его navigator.mediaSession. Поэтому, пока играет мостик, здесь крутится зацикленная тишина.
// Громкость 0 не годится (такую деку Chromium не считает играющей), тишина — в самих данных. Длина больше 5 секунд,
// иначе для Chromium это короткий звук, и плашка им не управляет
function silentWav(sec) {
  const rate = 8000, n = rate * sec * 2, v = new DataView(new ArrayBuffer(44 + n)); // 16 бит, моно, все отсчёты нулевые
  const tag = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + n, true); tag(8, 'WAVE');
  tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, n, true);
  return new Blob([v.buffer], { type: 'audio/wav' });
}
function keepSync(soon) {
  if (!window.lnApp || window.lnApp.mobile) return; // на телефоне шторкой занимается плагин
  if (audio === net && !net.paused) {
    clearTimeout(keepT); keepT = 0;
    if (!keep) { keep = new Audio(URL.createObjectURL(silentWav(10))); keep.loop = true; keep.addEventListener('timeupdate', () => keepSync()); }
    if (keep.paused) keep.play().catch(() => {});
  } else if (keep && !keep.paused && (soon || !keepT)) {
    // гасим после плеера в мостике: на паузе Chromium выкидывает из сессии того, кто встал не последним,
    // а остаться в ней (с названием и кнопками) должна эта дека. soon — мостик уже сказал, что встал
    clearTimeout(keepT);
    keepT = setTimeout(() => { keepT = 0; if (audio !== net || net.paused) keep.pause(); }, soon ? 250 : 1500);
  }
}
const onDeck = (ev, fn) => [...decks, net].forEach((d) => d.addEventListener(ev, (e) => { if (e.target === audio) fn(e); }));
const danceCat=window.lnApp?.mobile||document.documentElement.classList.contains("mobile")?null:window.LNDancingCat?.makeController(document,window.LNCats?.entries||[]);
onDeck('play',()=>danceCat?.setPlaying(true));
for(const event of ['pause','ended','error'])onDeck(event,()=>danceCat?.setPlaying(false));
// Listening statistics use observable active progress, not UI animation or track openings.
const lnStats = LNListeningStats.create({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
let lnStatsPeriod=30, lnStatsCycle=0;
const lnStatsRun=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function lnStatsTick(){
  const local=audio!==net,active=settings.statsOn!==false&&!!cur&&!audio.paused&&!document.body.classList.contains('ln-colonized')&&(!local||(!audio.seeking&&audio.readyState>=2&&deckSong.get(audio)===cur));
  lnStats.sample({track:cur,active,session:lnStatsRun+'-'+loadGeneration+'-'+lnStatsCycle,position:Number(audio.currentTime),rate:local?Number(audio.playbackRate||1):1,at:performance.now(),wall:Date.now()});
}
function lnStatsRender(){
  if(!$('lnStatsOn'))return;
  $('lnStatsOn').checked=settings.statsOn!==false;
  LNListeningStats.render(document,lnStats,lnStatsPeriod);
}
onDeck('timeupdate',lnStatsTick);
for(const ev of ['seeking','seeked','ratechange','play','waiting','stalled','error'])onDeck(ev,()=>lnStats.invalidate());
onDeck('pause',()=>{lnStats.invalidate();lnStats.flush();});
onDeck('ended',()=>{lnStats.invalidate();lnStatsCycle++;lnStats.flush();});
setInterval(()=>{lnStatsTick();if(!$('bgDlg').hidden&&!document.querySelector('[data-settings-panel="stats"]').hidden)lnStatsRender();},1200);
addEventListener('pagehide',()=>lnStats.flush());
$('lnStatsOn').addEventListener('change',()=>{lnStats.flush();lnStats.invalidate();settings.statsOn=$('lnStatsOn').checked;saveSettings();lnStatsRender();});
$('lnStatsPeriod').addEventListener('click',e=>{const b=e.target.closest('button[data-days]');if(!b)return;lnStatsPeriod=Number(b.dataset.days);$('lnStatsPeriod').querySelectorAll('button').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b));});lnStatsRender();});
$('lnStatsClear').addEventListener('click',()=>$('lnStatsConfirm').hidden=false);
$('lnStatsClearNo').addEventListener('click',()=>$('lnStatsConfirm').hidden=true);
$('lnStatsClearYes').addEventListener('click',()=>{if(lnStats.clear()){toast('Статистика очищена');$('lnStatsConfirm').hidden=true;}else toast('Не удалось очистить статистику');lnStatsRender();});

let xfading = false;
onDeck('play', () => { vSync(true); mediaPush();  $('play').querySelector('path').setAttribute('d', PATH.pause); $('play').ariaLabel = 'Пауза'; window.LNMotionCraft?.playIcon($('play')); });
onDeck('seeked', () => { vSync(true); mediaPush(); });
onDeck('ratechange', () => { vSync(false); msPush(); });
onDeck('pause', () => { if(audio!==net && !audio.error && audio.readyState>0) localPlayRequested=false; vSync(false); mediaPush();  $('play').querySelector('path').setAttribute('d', PATH.play); $('play').ariaLabel = 'Играть'; window.LNMotionCraft?.playIcon($('play')); });
// за несколько секунд до конца начинаем следующую — получается переход без тишины
onDeck('timeupdate', () => {
  if (sleepEnd || !settings.xfade || settings.repeat || sync || xfading || !audio.duration || audio.paused || audio === net) return;
  if ((audio.duration - audio.currentTime) / audio.playbackRate <= settings.xfade) { xfading = true; step(1); }
});
onDeck('ended', () => {
  if (sleepEnd) { sleepStop(); return; }
  if (!sync && settings.repeat) { audio.currentTime = 0; play(); return; }
  if (!sync) return step(1);
  // песня кончилась посреди разметки: сохраняем то, что успели
  if (sync.i) { sync.lines.length = sync.i; syncDone(true); } else syncDone(false);
});
onDeck('error', async () => {
  if (!cur) return;
  if (audio===net) { toast(net.err || 'Трек не играет'); return; }
  const song=cur, deck=audio, generation=loadGeneration, wanted=localPlayRequested, code=deck.error?.code;
  if(code===1)return; // media load intentionally aborted by changing the source
  if (localRecoveryGeneration!==generation) {
    localRecoveryGeneration=generation;
    const saved=await DB.get(song.id);
    if(generation!==loadGeneration || cur!==song || audio!==deck)return;
    if(saved?.blob?.size) {
      // One retry from the persisted copy, not the original path.
      song.blob=saved.blob;
      setSrc(deck,song.blob);
      deckSong.set(deck,song);
      if(wanted)play(false);
      return;
    }
  }
  const info=code===2?'Файл недоступен. Добавь его заново.':code===3?'Не удалось декодировать аудио.':code===4?'Формат или содержимое файла не удалось открыть.':'Не удалось открыть локальный файл.';
  if(window.lnApp?.log)window.lnApp.log('локальное воспроизведение: код '+(code||0));
  toast(info);
});
onDeck('ended', () => msPush()); // после следующей, повтора или таймера сна система должна знать, играет ли что-то
// медиа-клавиши клавиатуры и наушников, кнопки плашки Windows: работают и в свёрнутом окне.
// play без аргументов: иначе объект действия попадёт в fadeIn
if ('mediaSession' in navigator) {
  for (const [a, f] of [['play', () => play()], ['pause', () => audio.pause()], ['previoustrack', () => step(-1)], ['nexttrack', () => step(1)],
    ['seekto', (d) => { if (!document.body.classList.contains("ln-colonized") && audio.duration && d.seekTime >= 0) audio.currentTime = Math.min(d.seekTime, audio.duration); }]]) {
    try { navigator.mediaSession.setActionHandler(a, f); } catch { /* нет такой кнопки */ }
  }
}

// ==================== слова ====================
let lineIdx = -2, sungN = -1, lyricFillCache = [], editing = false, sync = null, seeking = false, lastCur = '', kick = 0, bassAvg = 0;
let lyricLayoutDirty=true;
const searching = new Map();
let lyricDialogSong=null, lyricDialogGeneration=0;
const lyricsVisible=s=>!!s&&settings.lyricsEnabled!==false;
function invalidateLyrics(song){searching.delete(song.id);}
function resetLyrics(song){
  if(!song)return;
  invalidateLyrics(song);
  song.lyrics=null;delete song.plain;delete song.lyrAuto;
  song.lyrOff=0;song.lyrTried=true;song.lyrBlocked=true;
  saveSong(song);
  if(song===cur)renderLines();
  renderSongs();
}
function renderLines() {
  const box = $('lines');
  box.textContent = '';
  const lines = sync ? sync.lines.map((text) => ({ text })) : lyricsVisible(cur) ? lyricsOf(cur) || [] : [];
  $('lyr').classList.toggle('syncing', !!sync);
  // в центре либо слова, либо обложка; кнопка «Слова» переключает
  $('stage').classList.toggle('hasTrack', !!cur);
  const showLyrics=lines.some(l=>String(l.text||'').trim());
  $('stage').classList.remove('noLyrics');
  $('stage').classList.toggle('lyrOn', showLyrics);
  $('lyr').hidden=!showLyrics;
  $('lyrFindEmpty').hidden=true;
  $('lyrBtn').hidden=!cur;
  $('lyrTools').hidden=!cur;
  $('lyrBtn').ariaPressed=String(settings.lyricsEnabled!==false);
  $('lyrBtn').title=settings.lyricsEnabled!==false?'Выключить отображение слов для всех песен':'Включить отображение слов для всех песен';
  $('findLrc').hidden = !window.lnApp;
  $('offs').hidden = !lyricsOf(cur) || !!sync;
  $('lyrFix').hidden = !(cur && cur.lyrAuto && lyricsOf(cur)) || !!sync;
  $('offV').textContent = offText();
  lines.forEach((l) => {
    const el = document.createElement('div');
    const mode=settings.lyricTiming||'auto';
    const timed=mode!=='line'&&!cur?.lyrAuto&&!l.estimatedWords&&Array.isArray(l.words)&&l.words.length>0;
    const estimate=mode==='estimate'&&!timed;
    const tokens=!sync&&l.text&&(timed||estimate)?(timed?l.words.map(w=>w.text):l.text.trim().split(/\s+/)):null;
    el.className='ln'+(l.text?'':' gap')+(tokens?' wl':'')+(tokens?(timed?' timed':' estimated'):'');
    if(tokens){
      el.lyricWeights=tokens.map(w=>Array.from(w).length||1);
      tokens.forEach((word,k)=>{
        if(k)el.appendChild(document.createTextNode(' '));
        const sp=document.createElement('span');sp.className='w';sp.textContent=word;el.appendChild(sp);
      });
    }else el.textContent=l.text||'• • •';
    if (!sync) {
      el.addEventListener('click', () => { if (el.isContentEditable) return; audio.currentTime = Math.max(0, (l.t + (cur.lyrOff || 0)) / 1000); if (audio.paused) play(); });
      el.addEventListener('dblclick', () => editLine(el, l));
    }
    box.appendChild(el);
  });
  box.style.transform = '';
  lyricLayoutDirty=true;
  lineIdx = -2;
  sungN = -1;lyricFillCache=[];
}
// опечатка в словах — двойной клик по строке, правишь текст, Enter; время слов сохраняется
const lyricResizeObserver=new ResizeObserver(()=>{lyricLayoutDirty=true;});
lyricResizeObserver.observe($('lyr'));lyricResizeObserver.observe($('lines'));
document.fonts?.addEventListener?.('loadingdone',()=>{lyricLayoutDirty=true;});
function editLine(el, l) {
  if (editing) return;
  editing = true;
  const song = cur, L = song.lyrics, i = L.indexOf(l);
  el.textContent = l.text;
  el.contentEditable = 'true';
  el.focus();
  getSelection().selectAllChildren(el);
  const finish = (save) => {
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('blur', onBlur);
    editing = false;
    if (save && song === cur && i >= 0) {
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (!text) L.splice(i, 1);
      else if (text !== l.text) L[i] = retextLine(l, text, L[i + 1] && L[i + 1].t);
      invalidateLyrics(song);saveSong(song);
    }
    renderLines();
  };
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  };
  const onBlur = () => finish(true);
  el.addEventListener('keydown', onKey);
  el.addEventListener('blur', onBlur);
}
// слова с таймингами — с lrclib.net (только в программе для Windows)
async function findLyrics(song,quiet,q){
  if(!song||!window.lnApp?.findLyrics||(quiet&&(settings.lyricsEnabled===false||song.lyrBlocked||searching.has(song.id))))return false;
  const token={};searching.set(song.id,token);
  try{
    const r=await window.lnApp.findLyrics(Object.assign({title:song.name,artist:song.artist||'',duration:Math.round(song.duration/1000)},q));
    if(searching.get(song.id)!==token)return false;
    if(!quiet&&(song!==cur||$('findDlg').hidden||lyricDialogSong!==song))return false;
    const lines=r?.synced?parseLRC(r.synced):[];
    if(lines.length){
      song.lyrics=lines;song.lyrOff=0;delete song.lyrAuto;delete song.plain;
      song.lyrBlocked=false;if(!quiet)song.lyrHidden=false;
      saveSong(song);return true;
    }
    // Never auto-attach an uncertain plain-text match or invent its timing.
    if(!quiet&&r?.plain&&song===cur){
      $('findDlg').hidden=true;syncOpen(r.plain);toast('Найден текст без точных таймингов. Проверь и разметь его.');
    }
    return false;
  }catch{return false;}finally{
    if(searching.get(song.id)===token){
      searching.delete(song.id);
      if(song===cur)renderLines();
      renderSongs();
    }
  }
}
function findOpen(){
  if(!cur)return;
  lyricDialogSong=cur;lyricDialogGeneration++;
  $('findGo').disabled=false;
  $('findQ').value=cur.artist?cur.artist+' — '+cur.name:cur.name;
  $('lyricsSearchStatus').textContent='Укажи точное название и исполнителя. При сомнении текст не будет подставлен.';
  $('findReset').hidden=!(lyricsOf(cur)||cur.plain);
  $('findDlg').hidden=false;$('findQ').select();
}
async function findGo(){
  const v=$('findQ').value.trim(),song=cur;
  if(!v||!song||lyricDialogSong!==song)return;
  const gen=++lyricDialogGeneration;
  $('findGo').disabled=true;$('lyricsSearchStatus').textContent='Ищу точное совпадение…';
  const m=v.split(/\s+[-—–]\s+/);
  try{
    const found=await findLyrics(song,false,m.length>1?{artist:m[0],title:m.slice(1).join(' - '),loose:true}:{artist:cur.artist||'',title:v,loose:true});
    if(gen!==lyricDialogGeneration||cur!==song||$('findDlg').hidden)return;
    if(found){$('findDlg').hidden=true;return;}
    $('lyricsSearchStatus').textContent='Надёжного совпадения нет. Уточни исполнителя или добавь свой текст.';
  }finally{if(gen===lyricDialogGeneration)$('findGo').disabled=false;}
}
document.querySelectorAll('[data-lyrics-site]').forEach(b=>b.addEventListener('click',()=>{
  const q = $('findQ').value.trim(), site = b.dataset.lyricsSite;
  const url = lyricsSearchUrl(site,q);
  if (!url) return;
  if (window.lnApp?.openLyricsSearch) Promise.resolve(window.lnApp.openLyricsSearch(site,q)).catch(()=>toast('Не удалось открыть браузер'));
  else window.open(url,'_blank','noopener');
}));
$('lyrTools').addEventListener('click',()=>{if(cur)$('lyricsToolsDlg').hidden=false;});
$('lyricsToolsClose').addEventListener('click',()=>{$('lyricsToolsDlg').hidden=true;});
$('lyricsToolsDlg').addEventListener('click',e=>{if(e.target===$('lyricsToolsDlg'))$('lyricsToolsDlg').hidden=true;});
$('findLrc').addEventListener('click',()=>{$('lyricsToolsDlg').hidden=true;findOpen();});
$('lyrFindEmpty').addEventListener('click', findOpen);
$('findGo').addEventListener('click', findGo);
$('findCancel').addEventListener('click',()=>{$('findDlg').hidden=true;lyricDialogGeneration++;});
$('findReset').addEventListener('click',()=>{
  if(cur!==lyricDialogSong)return;
  resetLyrics(cur);$('findReset').hidden=true;$('findGo').disabled=false;
  lyricDialogGeneration++;$('lyricsSearchStatus').textContent='Текст удалён. Автопоиск для этой песни отключён; можно найти вручную.';
});
$('findPaste').addEventListener('click',()=>{if(!cur)return;invalidateLyrics(cur);$('findDlg').hidden=true;syncOpen('');});
$('findImport').addEventListener('click',()=>{if(cur)$('lrcFile').click();});
$('findQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') findGo(); });
$('fileLrc').addEventListener('click',()=>{if(cur){$('lyricsToolsDlg').hidden=true;$('lrcFile').click();}});
async function importLyrics(f,song){
  if(!f||!song)return;
  if(f.size>1024*1024){toast('Файл текста слишком большой');return;}
  invalidateLyrics(song);
  const text=await f.text();
  if(cur!==song)return;
  const lines=parseLRC(text);
  $('findDlg').hidden=true;
  if(!lines.length){syncOpen(text);return;}
  song.lyrics=lines;song.lyrOff=0;song.lyrHidden=false;song.lyrBlocked=false;delete song.lyrAuto;delete song.plain;
  saveSong(song);renderLines();renderSongs();toast('Слова добавлены');
}
$('lrcFile').addEventListener('change',async e=>{
  const f=e.target.files[0],song=cur;e.target.value='';
  await importLyrics(f,song).catch(()=>toast('Не удалось открыть текст'));
});

// разметка: песня с начала, пробел на каждой новой строке
function syncOpen(text) {
  if (!cur) return;
  const L = lyricsOf(cur);
  $('syncText').value = typeof text === 'string' ? text : L ? L.map((l) => l.text).filter(Boolean).join('\n') : cur.plain || '';
  $('syncClear').hidden = !(L||cur.plain);
  $('syncDlg').hidden = false;
  $('syncText').focus();
}
function syncTap() {
  sync.stamps[sync.i] = Math.max(0, audio.currentTime * 1000 - 120); // люди жмут чуть позже, чем начинают петь
  sync.i++;
  if (sync.i >= sync.lines.length) syncDone(true);
}
function syncUndo() {
  if (!sync.i) return;
  sync.i--;
  audio.currentTime = Math.max(0, sync.stamps[sync.i] / 1000 - 3);
}
function syncDone(save) {
  if (save) {
    cur.lyrics = sync.lines.map((text, k) => ({ t: sync.stamps[k], text }));
    invalidateLyrics(cur);cur.lyrOff = 0;cur.lyrHidden=false;cur.lyrBlocked=false;delete cur.plain;
    delete cur.lyrAuto;
    saveSong(cur);
    renderSongs();
  }
  sync = null;
  $('syncBar').hidden = true;
  renderLines();
  if (save) { audio.currentTime = 0; play(); toast('Слова сохранены'); }
}
$('editLrc').addEventListener('click',()=>{$('lyricsToolsDlg').hidden=true;syncOpen();});
$('lyrFix').addEventListener('click', syncOpen);
$('syncGo').addEventListener('click', () => {
  const lines = $('syncText').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (!lines.length) { $('syncText').focus(); return; }
  $('syncDlg').hidden = true;
  sync = { lines, i: 0, stamps: [] };
  $('syncBar').hidden = false;
  renderLines();
  audio.currentTime = 0;
  play();
});
// и текст тоже, иначе авторазметка вернёт слова при следующем запуске песни
$('syncClear').addEventListener('click',()=>{resetLyrics(cur);$('syncDlg').hidden=true;toast('Текст сброшен');});
$('syncCancel').addEventListener('click', () => { $('syncDlg').hidden = true; });
$('syncTap').addEventListener('click', () => sync && syncTap());
$('syncUndo').addEventListener('click', () => sync && syncUndo());
$('syncStop').addEventListener('click', () => sync && syncDone(false));




// ==================== поиск: YouTube прямо в Linea ====================
// официальный YouTube Data API с ключом пользователя; 1 поиск = 100 единиц из 10 000 в день, поэтому ищем по Enter и кешируем
const decode = (t) => new DOMParser().parseFromString(String(t || ''), 'text/html').documentElement.textContent;
const sCache = new Map(store.get('ln.sCache', []));
async function ytSearch(q, n) {
  const key = (settings.ytKey || '').trim();
  if (!key) throw new Error('Нужен ключ YouTube: Настройки → Поиск');
  const ck = 'music|' + n + '|' + q.toLowerCase();
  if (sCache.size > 60) sCache.delete(sCache.keys().next().value);
  if (sCache.has(ck)) return sCache.get(ck);
  const u = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=' + n + '&q=' + encodeURIComponent(q) + '&key=' + encodeURIComponent(key);
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  let r,j;try{r=await fetch(u,{signal:controller.signal});j=await r.json().catch(()=>({}));}finally{clearTimeout(timeout);}
  if (!r.ok) {
    const why = j && j.error && (j.error.errors || [])[0] && j.error.errors[0].reason;
    throw new Error(why === 'quotaExceeded' ? 'Лимит поиска YouTube на сегодня исчерпан' : why === 'keyInvalid' || r.status === 400 ? 'Ключ YouTube не подходит, проверь его в настройках' : `YouTube ответил ${r.status}`);
  }
  const items = (j.items || []).filter((x) => x.id && x.id.videoId).map((x) => ({ vid: x.id.videoId, title: decode(x.snippet.title), artist: decode(x.snippet.channelTitle) }));
  sCache.set(ck, items);
  store.set('ln.sCache', [...sCache].slice(-60));
  return items;
}
async function ytResolve(song) {
  try {
    const [it] = await ytSearch(song.q || `${song.artist} ${song.name}`, 1);
    if (!it) return false;
    song.vid = it.vid;
    song.cover = await netCover({ kind: 'yt', vid: it.vid });
    delete song.imgPromise; delete song.img; delete song.imgUrl;
    saveSong(song);
    return true;
  } catch (e) { toast(e.message); return false; }
}
function searchOpen() {
  $('searchDlg').hidden = false;
  $('sIn').focus(); $('sIn').select();
  $('sNote').textContent = 'Глобальный каталог MusicBrainz. Для воспроизведения — YouTube или ссылка из музыкального сервиса.';
}
function browseMusic() {
  if (!window.lnApp?.browse) { $('sNote').textContent = 'Открой YouTube Music в браузере и скопируй ссылку на песню.'; return; }
  if (window.lnApp.tauriPreview) {
    window.lnApp.browse('music', $('sIn').value.trim()).then(() => { $('sNote').textContent = 'YouTube Music открыт в браузере. Скопируй ссылку на песню и вставь в Linea.'; }).catch(() => { $('sNote').textContent = 'Не удалось открыть браузер.'; });
    return;
  }
  window.lnApp.browse('music', $('sIn').value.trim());
  $('sNote').textContent = window.lnApp.mobile ? 'В YouTube Music выбери «Поделиться → Linea» или скопируй ссылку.' : 'На странице песни нажми «В Linea» или скопируй ссылку.';
}
$('sMusic').addEventListener('click', browseMusic);
let searchGeneration = 0;
async function searchYouTube() {
  const q = $('sIn').value.trim();
  if (!q) return;
  if (!settings.ytKey) { browseMusic(); return; }
  const generation = ++searchGeneration;
  $('sNote').textContent = 'Ищу…';
  $('sRes').textContent = '';
  let items;
  try { items = await ytSearch(q, 15); } catch (e) { if (generation === searchGeneration) $('sNote').textContent = e.message; return; }
  if (generation !== searchGeneration) return;
  $('sNote').textContent = items.length ? '' : 'Ничего не нашлось.';
  found.length = 0;
  for (const it of items) {
    const have = songs.find((x) => x.id === 'yt' + it.vid);
    const s = have || Object.assign({ id: 'yt' + it.vid, kind: 'yt', vid: it.vid, duration: 0, added: Date.now(), feed: true }, splitTitle(it.title, it.artist));
    found.push(s);
    const el = document.createElement('div');
    el.className = 'sItem'; el.tabIndex = 0;
    el.innerHTML = '<img alt=""><span><b></b><small></small></span><button class="mini" title="В Мои песни">+</button>';
    el.querySelector('b').textContent = it.title;
    el.querySelector('small').textContent = it.artist;
    const add = el.querySelector('.mini');
    const mark = () => { add.classList.toggle('on', !s.feed); add.textContent = s.feed ? '+' : '✓'; };
    mark();
    add.addEventListener('click', (e) => { e.stopPropagation(); if (s.feed) like(s); mark(); });
    const go = () => { ctx = 'search'; pushHist(); load(s, true); $('searchDlg').hidden = true; };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    $('sRes').appendChild(el);
    // превью и обложка: картинка с YouTube через приложение (страница сама в интернет не ходит)
    (s.cover ? Promise.resolve(s.cover) : netCover({ kind: 'yt', vid: it.vid }).then((b) => { if (b && !s.cover) s.cover = b; return b; }))
      .then((b) => { if (b) el.querySelector('img').src = URL.createObjectURL(b); });
  }
}
// Global metadata catalog. Requests are serialized, cached and limited to one per second.
let catType='recording',catPage=null,catPrevious=[],catTail=Promise.resolve(),catLast=0;
let catRows=[];
const catCache=new Map();
function catRequest(url){
  if(!url||!catalogAllowed(url))return Promise.reject(new Error('Неверный запрос каталога'));
  if(catCache.has(url))return catCache.get(url);
  const job=catTail.then(async()=>{
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,1100-(Date.now()-catLast))));
    catLast=Date.now();
    if(!window.lnApp?.catalogJson)throw new Error('Каталог недоступен в этой сборке');
    return window.lnApp.catalogJson(url);
  });
  catTail=job.catch(()=>{});
  catCache.set(url,job);
  job.catch(()=>{if(catCache.get(url)===job)catCache.delete(url);});
  if(catCache.size>60)catCache.delete(catCache.keys().next().value);
  return job;
}
const catLiteral=q=>String(q||'').replace(/[+\-!(){}\[\]^"~*?:\\/]|&&|\|\|/g,' ').replace(/\s+/g,' ').trim().slice(0,180);
function catSelect(type){
  catType=type;
  document.querySelectorAll('[data-cat]').forEach(b=>{b.classList.toggle('on',b.dataset.cat===type);b.setAttribute('aria-pressed',String(b.dataset.cat===type));});
}
function catButton(text,action){
  const b=document.createElement('button');b.type='button';b.textContent=text;
  b.addEventListener('click',async()=>{b.disabled=true;try{await action();}catch(e){$('sNote').textContent=e.message||'Ошибка каталога';}finally{b.disabled=false;}});return b;
}
async function catPlay(row,save=false){
  const q=[row.artist,row.title].filter(Boolean).join(' ');
  if(!settings.ytKey){
    $('sNote').textContent='Каталог нашёл запись. Для игры внутри Linea нужен ключ YouTube API; пока открываю поиск в YouTube Music.';
    if(window.lnApp?.browse)await window.lnApp.browse('music',q);
    return;
  }
  const [it]=await ytSearch(q,1);
  if(!it){$('sNote').textContent='Не найдено доступное музыкальное видео для этой записи.';return;}
  const existing=songs.find(s=>s.id==='yt'+it.vid);
  const song=existing||{id:'yt'+it.vid,kind:'yt',vid:it.vid,name:row.title,artist:row.artist,duration:row.duration,added:Date.now(),feed:true,mbid:row.id};
  if(!song.cover)song.cover=await netCover({kind:'yt',vid:it.vid});
  if(save){if(song.feed)like(song);else toast('Уже в Моих песнях');return;}
  if(!found.includes(song))found.push(song);
  ctx='search';pushHist();load(song,true);$('searchDlg').hidden=true;
}
function catRender(rows,append=false){
  if(!append){$('sRes').replaceChildren();catRows=[];}
  const have=new Set(catRows.map(x=>x.id));rows=rows.filter(x=>!have.has(x.id));catRows.push(...rows);
  $('sPlayAll').hidden=!catRows.some(x=>x.kind==='recording');
  const frag=document.createDocumentFragment();
  for(const row of rows){
    const el=document.createElement('div');el.className='catalogRow';
    const icon=document.createElement('span');icon.className='catIcon';icon.textContent=row.kind==='artist'?'♙':row.kind==='release-group'?'▣':'♪';
    const labels=document.createElement('span'),title=document.createElement('b'),sub=document.createElement('small');
    title.textContent=row.title;sub.textContent=[row.artist,row.album,row.detail,row.duration?fmtDur(row.duration):''].filter(Boolean).join(' · ');
    labels.append(title,sub);const actions=document.createElement('div');actions.className='catActions';
    if(row.kind==='artist'){
      actions.append(catButton('Песни',()=>catNavigate('recording','arid:'+row.id,row.title+' — песни')),catButton('Альбомы',()=>catNavigate('release-group','arid:'+row.id,row.title+' — альбомы')),catButton('Радио',()=>catRadio(row.id,row.title)));
    }else if(row.kind==='release-group'){
      actions.append(catButton('Треки',()=>catNavigate('recording','rgid:'+row.id,row.title+' — треки')));
    }else{
      actions.append(catButton('Слушать',()=>catPlay(row)),catButton('+',()=>catPlay(row,true)));
      if(row.artistId)actions.append(catButton('Похожие',()=>catRadio(row.artistId,row.artist)));
    }
    el.append(icon,labels,actions);frag.append(el);
  }
  $('sRes').append(frag);
}
async function catLoad(kind,query,label,offset=0,append=false){
  const gen=++searchGeneration;
  $('sNote').textContent='Ищу в MusicBrainz…';$('sMore').hidden=true;$('sPlayAll').hidden=true;
  if(!append)$('sRes').replaceChildren();
  try{
    const data=await catRequest(catalogUrl(kind,query,offset));
    if(gen!==searchGeneration||$('searchDlg').hidden)return;
    const rows=catalogParse(kind,data);catRender(rows,append);
    catPage={kind,query,label,offset};catSelect(kind);
    $('sNote').textContent=rows.length?label+' · MusicBrainz':'Ничего не найдено.';
    $('sMore').hidden=rows.length<25||offset>=500||offset+25>=Number(data?.count||Infinity);
    $('sBack').hidden=!catPrevious.length;
  }catch(e){if(gen===searchGeneration)$('sNote').textContent='Каталог недоступен: '+(e.message||'ошибка сети');}
}
async function catNavigate(kind,query,label){
  if(catPage)catPrevious.push(catPage);
  await catLoad(kind,query,label);
}
async function catRadio(id,name){
  const gen=++searchGeneration;
  if(catPage)catPrevious.push(catPage);
  catPage=null;catRows=[];$('sPlayAll').hidden=true;$('sMore').hidden=true;$('sBack').hidden=!catPrevious.length;$('sRes').replaceChildren();
  $('sNote').textContent='Подбираю похожую музыку…';
  try{
    const ids=catalogRadioIds(await catRequest(catalogRadioUrl(id)),id);
    if(gen!==searchGeneration||$('searchDlg').hidden)return;
    if(!ids.length){$('sNote').textContent='У ListenBrainz пока нет похожих записей для этого артиста.';return;}
    const data=await catRequest(catalogUrl('recording',ids.map(x=>'rid:'+x).join(' OR ')));
    if(gen!==searchGeneration||$('searchDlg').hidden)return;
    catSelect('recording');catRender(catalogParse('recording',data));$('sNote').textContent='Похожие на '+name+' · ListenBrainz / MusicBrainz';
  }catch(e){if(gen===searchGeneration)$('sNote').textContent='Радио недоступно: '+(e.message||'ошибка сети');}
}
async function catRadioName(name){
  name=String(name||'').trim();if(!name){$('sNote').textContent='Введи имя исполнителя.';return;}
  const gen=++searchGeneration;$('sNote').textContent='Ищу исполнителя…';
  try{
    const rows=catalogParse('artist',await catRequest(catalogUrl('artist',catLiteral(name))));
    if(gen!==searchGeneration||$('searchDlg').hidden)return;
    const artist=rows.find(x=>recArtist(x.title)===recArtist(name))||rows[0];
    if(!artist){$('sNote').textContent='Исполнитель не найден. Попробуй другое написание.';return;}
    await catRadio(artist.id,artist.title);
  }catch(e){if(gen===searchGeneration)$('sNote').textContent='Радио недоступно: '+(e.message||'ошибка сети');}
}
function catTaste(){
  const artists=[...new Set(songs.map(s=>s.artist).filter(Boolean))].sort((a,b)=>recScore('a:'+recArtist(b))-recScore('a:'+recArtist(a)));
  if(!artists.length){$('sNote').textContent='Добавь песни с указанными исполнителями или введи имя артиста.';return;}
  const name=artists[Math.floor(Math.random()*Math.min(4,artists.length))];$('sIn').value=name;return catRadioName(name);
}
async function searchGo(){
  if(catType==='youtube'){$('sPlayAll').hidden=true;$('sMore').hidden=true;$('sBack').hidden=true;return searchYouTube();}
  const q=catLiteral($('sIn').value);
  if(!q)return;
  catPrevious=[];catPage=null;$('sBack').hidden=true;
  return catLoad(catType,q,'Результаты поиска');
}
document.querySelectorAll('[data-cat]').forEach(b=>b.addEventListener('click',()=>{catSelect(b.dataset.cat);if($('sIn').value.trim())searchGo();}));
$('sMore').addEventListener('click',()=>{if(catPage)catLoad(catPage.kind,catPage.query,catPage.label,catPage.offset+25,true);});
$('sBack').addEventListener('click',()=>{const page=catPrevious.pop();if(page)catLoad(page.kind,page.query,page.label);});
$('sRadio').addEventListener('click',()=>catRadioName($('sIn').value.trim()||cur?.artist));
$('sTaste').addEventListener('click',catTaste);
$('sPlayAll').addEventListener('click',()=>{
  if(!settings.ytKey||!window.lnApp?.bridgeUrl){$('sNote').textContent='Для непрерывного радио в Linea нужен ключ YouTube API и доступный онлайн-плеер.';return;}
  const keys=new Set(),batch=[];
  for(const row of catRows){
    if(row.kind!=='recording')continue;
    const k=recArtist(row.artist)+'|'+recArtist(row.title);
    if(keys.has(k))continue;keys.add(k);
    const existing=songs.find(s=>(s.mbid===row.id||(!s.kind&&recArtist(s.artist)===recArtist(row.artist)&&recArtist(s.name)===recArtist(row.title)))&&(s.kind!=='yt'||s.vid));
    batch.push(existing||{id:'mb'+row.id,mbid:row.id,kind:'yt',q:[row.artist,row.title].filter(Boolean).join(' '),name:row.title,artist:row.artist,duration:row.duration,added:Date.now(),feed:true,recSource:'catalog'});
    if(batch.length>=25)break;
  }
  if(!batch.length)return;
  searchGeneration++;radioSongs.splice(0,radioSongs.length,...batch);radioIndex=0;radioFailures=0;
  ctx='radio';$('searchDlg').hidden=true;pushHist();load(batch[0],true);
  toast('Радио: '+plural(batch.length));
});
$('feedCatalog').addEventListener('click',()=>{searchOpen();catTaste();});
$('searchBtn').addEventListener('click', searchOpen);
$('sGo').addEventListener('click', searchGo);
$('sIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') searchGo(); if (e.key === 'Escape') $('searchDlg').hidden = true; });
$('sClose').addEventListener('click', () => { searchGeneration++; $('searchDlg').hidden = true; });
$('ytKey').addEventListener('change', () => { settings.ytKey = $('ytKey').value.trim(); saveSettings(); });
$('dcId').addEventListener('change', () => { settings.dcId = $('dcId').value.replace(/\D/g, ''); $('dcId').value = settings.dcId; saveSettings(); dcPush(); });
$('ytKeyChk').addEventListener('click', async () => {
  settings.ytKey = $('ytKey').value.trim(); saveSettings();
  try { await ytSearch('test ' + Date.now(), 1); toast('Ключ работает, поиск включён'); } catch (e) { toast(e.message); }
});
// плейлист из списка названий: песни ищутся по одной, когда до них доходит очередь
$('listOpen').addEventListener('click', () => { $('urlDlg').hidden = true; $('listDlg').hidden = false; $('listText').focus(); });
$('listCancel').addEventListener('click', () => { $('listDlg').hidden = true; });
$('listGo').addEventListener('click', async () => {
  const lines = $('listText').value.split(/\r?\n/).map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).slice(0, 1000);
  if (!lines.length) { toast('Список пустой'); return; }
  const pl = { id: 'p' + Date.now().toString(36), name: ($('listName').value.trim() || 'Из списка').slice(0, 60), ids: [] };
  for (const l of lines) {
    const id = 'q' + hashStr(l.toLowerCase()).toString(36);
    let s = songs.find((x) => x.id === id);
    if (!s) {
      const m = l.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      s = { id, kind: 'yt', q: l, name: m ? m[2] : l, artist: m ? m[1] : '', duration: 0, added: Date.now() };
      songs.push(s);
      await DB.put(s);
    }
    if (!pl.ids.includes(id)) pl.ids.push(id);
  }
  playlists.push(pl);
  view = pl.id;
  savePls(); renderPls(); renderSongs();
  $('listDlg').hidden = true; $('listText').value = ''; $('listName').value = '';
  toast(`Плейлист «${pl.name}»: ${pl.ids.length} песен. Найдутся, когда заиграют`);
});

// ==================== таймер сна ====================
let sleepAt = 0, sleepEnd = false;
// Keep settings and playback independent: opening the selector never arms a timer.
document.body.insertAdjacentHTML('beforeend', `
<div class="over" id="sleepDlg" hidden>
  <div class="card" role="dialog" aria-modal="true" aria-labelledby="sleepTitle">
    <h3 id="sleepTitle">Таймер сна</h3>
    <p id="sleepStatus" class="small" role="status">Таймер выключен</p>
    <div class="acts" id="sleepChoices" aria-label="Время до остановки">
      <button type="button" data-sleep-minutes="15">15 мин</button>
      <button type="button" data-sleep-minutes="30">30 мин</button>
      <button type="button" data-sleep-minutes="45">45 мин</button>
      <button type="button" data-sleep-minutes="60">60 мин</button>
      <button type="button" data-sleep-minutes="90">90 мин</button>
      <button type="button" data-sleep-minutes="-1">До конца трека</button>
    </div>
    <div class="acts">
      <label for="sleepCustom" class="small">Свое время, мин.</label>
      <input class="find" id="sleepCustom" type="number" inputmode="numeric" min="1" max="720" step="1" value="120" style="width:105px">
      <button type="button" id="sleepCustomSet">Запустить</button>
    </div>
    <div class="acts">
      <button type="button" id="sleepOff">Выключить таймер</button>
      <button type="button" id="sleepClose">Закрыть</button>
    </div>
  </div>
</div>`);
const sleepDlg = $('sleepDlg'), sleepButton = $('sleep');
sleepButton.setAttribute('aria-haspopup', 'dialog');
sleepButton.setAttribute('aria-controls', 'sleepDlg');
sleepButton.setAttribute('aria-expanded', 'false');
function sleepShow() {
  const active = !!(sleepAt || sleepEnd);
  const minutes = Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000));
  sleepButton.classList.toggle('on', active);
  sleepButton.textContent = sleepEnd ? 'СОН: КОНЕЦ' : sleepAt ? `СОН ${minutes} мин` : 'СОН';
  sleepButton.title = sleepEnd ? 'Таймер сна: до конца трека' : sleepAt ? `Таймер сна: осталось ${minutes} мин` : 'Таймер сна';
  const status = sleepEnd ? 'Остановлю воспроизведение в конце текущего трека' : sleepAt ? `Осталось: ${minutes} мин` : 'Таймер выключен';
  if ($('sleepStatus').textContent !== status) $('sleepStatus').textContent = status;
  $('sleepOff').disabled = !active;
}
function sleepOpen() {
  sleepShow();
  sleepDlg.hidden = false;
  sleepButton.setAttribute('aria-expanded', 'true');
  $('sleepClose').focus({preventScroll:true});
}
function sleepClose() {
  sleepDlg.hidden = true;
  sleepButton.setAttribute('aria-expanded', 'false');
  sleepButton.focus({preventScroll:true});
}
function sleepSet(m) {
  if (m !== -1 && (!Number.isInteger(m) || m < 1 || m > 720)) return;
  if (m === -1 && !cur) { toast('Сначала выбери трек'); return; }
  sleepEnd = m === -1;
  sleepAt = m > 0 ? Date.now() + m * 60000 : 0;
  sleepShow();
  toast(m === -1 ? 'Остановлю в конце этой песни' : `Остановлю через ${m} мин`);
}
sleepButton.addEventListener('click', sleepOpen);
$('sleepChoices').addEventListener('click', e => {
  const choice = e.target.closest('[data-sleep-minutes]');
  if (choice) sleepSet(Number(choice.dataset.sleepMinutes));
});
function sleepCustomSet() {
  const input = $('sleepCustom');
  if (!input.checkValidity() || !input.value) {
    toast('Укажи целое число от 1 до 720 минут'); input.focus(); return;
  }
  sleepSet(Number(input.value));
}
$('sleepCustomSet').addEventListener('click', sleepCustomSet);
$('sleepCustom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sleepCustomSet(); } });
$('sleepOff').addEventListener('click', () => {
  sleepAt = 0; sleepEnd = false; sleepShow(); toast('Таймер сна выключен');
});
$('sleepClose').addEventListener('click', sleepClose);
sleepDlg.addEventListener('click', e => { if (e.target === sleepDlg) sleepClose(); });
sleepDlg.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const controls = [...sleepDlg.querySelectorAll('button:not([disabled]),input:not([disabled])')];
  const first = controls[0], last = controls.at(-1);
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
function sleepStop() { sleepAt = 0; sleepEnd = false; audio.pause(); sleepShow(); toast('Спокойной ночи'); }
setInterval(() => { if (sleepAt) { if (Date.now() >= sleepAt) sleepStop(); else sleepShow(); } }, 1000);

// ==================== волна, скорость, режимы, сдвиг слов ====================
let waveDirty = true, wavePx = -1, waveQ = Promise.resolve();
// песни разбираем по одной и только текущую: быстрое листание не должно запускать десяток декодеров сразу
const loudAttempted = new WeakMap(), retiredAnalysis = new WeakSet();
function waveOf(song) {
  const generation = loadGeneration, blob = song.blob;
  const active = () => song===cur && generation===loadGeneration && song.blob===blob && songs.includes(song) && !retiredAnalysis.has(song);
  waveQ = waveQ.then(() => active() && analyze(song, blob, active)).catch(() => {});
}
// Use a known duration and compressed-size ceiling before decoding full PCM;
// on larger/unknown-duration or multichannel sources retain legacy RMS gain.
function loudV2Rate(song) {
  const ms=Number(song.duration);
  if (!decodable(song) || !Number.isFinite(ms) || ms<=0 || ms>480000 ||
      song.blob.size>32*1024*1024) return 0;
  return ms<=240000 ? 48000 : 24000;
}
async function measureSongLoudness(song, blob, rate, active) {
  if (!active()) return null;
  const encoded=await blob.arrayBuffer().catch(()=>null);
  if (!encoded || !active()) return null;
  const buf=await new OfflineAudioContext(1,1,rate).decodeAudioData(encoded).catch(()=>null);
  if (!buf || !active() || buf.numberOfChannels<1 || buf.numberOfChannels>2 ||
      !Number.isFinite(buf.length) || buf.length*buf.numberOfChannels*4>100*1024*1024) return null;
  const meter=createLoudnessMeter(buf.sampleRate,buf.numberOfChannels);
  if (!meter) return null;
  const channels=Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i));
  const chunk=Math.round(buf.sampleRate*2);
  for (let i=0;i<buf.length;i+=chunk) {
    if (!active() || !meter.push(channels,i,Math.min(i+chunk,buf.length))) return null;
    // Yield between small PCM chunks so the playback UI remains responsive.
    if (i+chunk<buf.length) await new Promise(r=>setTimeout(r,0));
  }
  const measured=meter.finish();
  return measured && active() ? {...measured,bytes:blob.size} : null;
}
async function analyze(song, blob, active) {
  if (!decodable(song) || !active()) return;
  const auto=autoNeed(song);
  const oldNeeded=!song.wave || !song.loud || auto;
  let changed=false, made=false;
  if (oldNeeded) {
    // Preserve the existing waveform and lyric alignment analysis at 8 kHz.
    const buf=await new OfflineAudioContext(1,1,8000).decodeAudioData(await blob.arrayBuffer()).catch(()=>null);
    if (!active()) return;
    if (buf) {
      const ch=buf.getChannelData(0), ch2=buf.numberOfChannels>1 ? buf.getChannelData(1) : null;
      if (!song.wave) { song.wave=peaks(ch,200); changed=true; }
      if (!song.loud) { song.loud=loudness(ch,ch2,8000); changed=true; }
      if (auto && autoNeed(song)) {
        const lines=autoLyrics(voiceEnv(ch,ch2,8000),song.plain);
        if (lines.length) { Object.assign(song,{lyrics:lines,lyrOff:0,lyrAuto:true}); changed=true; made=true; }
      }
    }
    if (changed && active()) {
      saveSong(song); waveDirty=true; soundFx(); window.scDesktopRender?.();
      if (made) { renderLines(); renderSongs(); }
    }
  }
  const rate=loudV2Rate(song);
  if (settings.norm===false || !rate || loudV2Valid(song) || loudAttempted.get(song)===blob || !active()) return;
  // Recheck selection after each await, so a deleted/replaced/retired track
  // cannot overwrite cached data or adjust the gains of another deck.
  const measured=await measureSongLoudness(song,blob,rate,active).catch(()=>null);
  if (!active()) return;
  loudAttempted.set(song,blob); // avoid repeatedly decoding an unsupported file in this session
  if (!measured) return;
  song.loudV2=measured;
  saveSong(song); soundFx(.35);
}

// полоса перемотки: сыгранная часть — живая волна (как загрузка в Google Play), по ней бежит котокролик;
// под мышкой полоса плавно «вырастает» в столбики битов
let waveMorph = 0, waveHover = false, waveAmp = 0, waveLast = performance.now(), wavePhase = 0;
const isMobileVisual=()=>document.documentElement.classList.contains("mobile");
// котокролик — та самая фотка, вырезанная из фона; на бегу подпрыгивает и чуть сплющивается при приземлении
const crImg = new Image();
crImg.src = 'cr.png';
window.addEventListener('ln-cat-ready',()=>{waveDirty=true;});
function mascotImage(id){return window.LNCats?.image(id)||(crImg.complete&&crImg.naturalWidth?crImg:null);}
// Draw the mascot separately so only its pixels feather at the timeline edges.
let catWaveLayer=null;
function drawCatRabbit(x, cx, gy, t, run, width, height) {
  const cat=window.LNCats?.choose(settings.mascotChoice||'mix',cur?.id||'linea'),img=mascotImage(cat?.id);
  if(!img||!(width>0&&height>0))return;
  const H=30,W=(H*img.naturalWidth)/img.naturalHeight;
  const ph=(t*3.2)%1,hop=run?Math.sin(ph*Math.PI):0;
  const squash=run?1-.12*Math.max(0,1-hop*4):1;
  const dpr=Math.min(1.5,Math.max(1,x.getTransform().a));
  const ww=Math.round(width*dpr),hh=Math.round(height*dpr);
  if(!catWaveLayer)catWaveLayer=document.createElement('canvas');
  if(catWaveLayer.width!==ww||catWaveLayer.height!==hh){catWaveLayer.width=ww;catWaveLayer.height=hh;}
  const g=catWaveLayer.getContext('2d');
  g.setTransform(dpr,0,0,dpr,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;
  g.clearRect(0,0,width,height);
  g.save();g.translate(cx,gy-hop*7);g.rotate(run?(hop-.5)*-.12:0);g.scale(1/squash,squash);
  g.drawImage(img,-W/2,-H,W,H);g.restore();
  // A smooth per-pixel alpha gradient, with an independently feathered upper edge.
  function feather(horizontal,depth){
    const length=horizontal?width:height,edge=Math.min(.47,depth/length);
    if(!(edge>0))return;
    const gradient=horizontal?g.createLinearGradient(0,0,width,0):g.createLinearGradient(0,0,0,height);
    gradient.addColorStop(0,'rgba(0,0,0,0)');gradient.addColorStop(edge*.25,'rgba(0,0,0,.16)');
    gradient.addColorStop(edge*.66,'rgba(0,0,0,.74)');gradient.addColorStop(edge,'#000');
    gradient.addColorStop(1-edge,'#000');gradient.addColorStop(1-edge*.66,'rgba(0,0,0,.74)');
    gradient.addColorStop(1-edge*.25,'rgba(0,0,0,.16)');gradient.addColorStop(1,'rgba(0,0,0,0)');
    g.globalCompositeOperation='destination-in';g.fillStyle=gradient;g.fillRect(0,0,width,height);
  }
  feather(true,Math.max(18,W*.65));feather(false,9);
  g.globalCompositeOperation='source-over';
  x.drawImage(catWaveLayer,0,0,width,height);
}
function drawWave() {
  if(window.scDesktopWave?.())return;
  const cv = $('waveCv'), w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, isMobileVisual()?1:1.5);
  if (!w) return;
  const now = performance.now(), dt = Math.min(0.05, (now - waveLast) / 1000);
  waveLast = now;
  const v = cur && audio.duration ? (seeking ? $('seek').value / 1000 : audio.currentTime / audio.duration) : 0;
  const px = Math.max(0,Math.min(w,Math.round(v * w))), playing = !!cur && !audio.paused;
  const target = settings.waveStyle === 'bars' ? 1 : settings.waveStyle === 'line' ? 0 : waveHover || seeking ? 1 : 0;
  const still = reducedMotion();
  waveMorph += (target - waveMorph) * (still ? 1 : Math.min(1, dt * 10));
  waveAmp += (((playing && !still && settings.waveStyle === 'wave') ? 1 : 0) - waveAmp) * (still ? 1 : Math.min(1, dt * 4)); // на паузе волна плавно выпрямляется
  wavePhase += dt * 6 * waveAmp;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const x = cv.getContext('2d'), wave = cur && cur.wave, step = 5, n = Math.floor(w / step), m = waveMorph * waveMorph * (3 - 2 * waveMorph);
  const a1 = getComputedStyle(document.documentElement).getPropertyValue('--a1').trim() || '#fff';
  const line = 4, mid = h / 2 + 8, rest = `rgba(${fgRGB()},.22)`;
  const A = 3.2 * waveAmp * (1 - m), L = 26;
  // Smoothstep envelope: both ends meet the baseline with zero slope.
  const taper = u => { u=Math.max(0,Math.min(1,u)); return u*u*(3-2*u); };
  const wy = xx => mid + A * taper(xx/14) * taper((px-xx)/18) * Math.sin((xx/L)*6.283-wavePhase);
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, w, h);
  let ground = mid;
  if (m < 0.03) {
    // A continuous thin rail across the whole track, with the played wave above it.
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle=rest; x.lineWidth=2;
    x.beginPath(); x.moveTo(1,mid); x.lineTo(Math.max(1,w-1),mid); x.stroke();
    if(px>0){
      x.strokeStyle=a1; x.lineWidth=line;
      x.beginPath(); x.moveTo(Math.min(px,2),mid);
      for(let xx=2;xx<px;xx+=2)x.lineTo(xx,wy(xx));
      x.lineTo(px,mid); // exact endpoint, even for an odd pixel
      x.stroke();
    }
    ground=mid-line/2;
  } else {
    const bw = step - 2 * m;
    for (let k = 0; k < n; k++) {
      const amp = wave ? wave[Math.floor((k / n) * wave.length)] : 0.3;
      const bh = line + (Math.max(3, amp * (h - 34)) - line) * m, bx = k * step;
      x.fillStyle = bx + bw / 2 <= px ? a1 : rest;
      x.beginPath(); x.roundRect(bx, mid - bh / 2, bw + 0.5 * (1 - m), bh, m > 0.2 ? 1.5 : 0); x.fill();
      if (bx <= px && px < bx + step) ground = mid - bh / 2;
    }
  }
  if(cur){
    const markerX=Math.max(2,Math.min(w-2,px)), markerH=m<.03?10:Math.max(10,mid-ground+4);
    x.strokeStyle=a1;x.lineWidth=3;x.lineCap='round';
    x.beginPath();x.moveTo(markerX,mid-markerH/2);x.lineTo(markerX,mid+markerH/2);x.stroke();
    if(settings.mascot!==false)drawCatRabbit(x,px,Math.min(ground,mid-markerH/2),now/1000,playing&&!still,w,h);
  }
}
$('seek').parentElement.addEventListener('pointerenter', () => { waveHover = true; waveDirty = true; });
$('seek').parentElement.addEventListener('pointerleave', () => { waveHover = false; waveDirty = true; });
addEventListener('resize', () => { waveDirty = true; });

// скорость: обычная, sped up, slowed
const SPEEDS = [[1, 'Обычная'], [1.25, 'Sped up'], [0.8, 'Slowed']];
function showModes() {
  const sp = SPEEDS[settings.speed || 0];
  $('spd').textContent = sp[1];
  $('spd').classList.toggle('on', sp[0] !== 1);
  $('shuf').ariaPressed = String(!!settings.shuffle);
  $('spd').hidden = !!(cur && cur.kind); // скорость — только для своих файлов
  $('rep').ariaPressed = String(!!settings.repeat);
}
$('spd').addEventListener('click', () => {
  settings.speed = ((settings.speed || 0) + 1) % SPEEDS.length;
  decks.forEach((d) => { d.defaultPlaybackRate = d.playbackRate = SPEEDS[settings.speed][0]; });
  saveSettings(); showModes();
});
$('shuf').addEventListener('click', () => { settings.shuffle = !settings.shuffle; saveSettings(); showModes(); upText(); });
$('rep').addEventListener('click', () => { settings.repeat = !settings.repeat; saveSettings(); showModes(); });

// свайп пальцем по обложке или словам: вверх или влево — следующая, вниз или вправо — предыдущая
let swipe = null;
$('stage').addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch'&&!e.target.closest('#coverFlow')) swipe = { x: e.clientX, y: e.clientY, t: performance.now() }; });
$('stage').addEventListener('pointerup', (e) => {
  if (!swipe || e.pointerType !== 'touch'||e.target.closest('#coverFlow')) {swipe=null;return;}
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, fast = performance.now() - swipe.t < 600;
  swipe = null;
  const d = Math.abs(dy) > Math.abs(dx) ? dy : dx;
  if (!fast || Math.abs(d) < 60 || sync) return;
  e.preventDefault();
  slideDir = d < 0 ? 1 : -1;
  if (d < 0) step(1); else step(-1);
});
$('stage').addEventListener('pointercancel', () => { swipe = null; });
// колесо мыши по обложке листает треки, как свайп в телефоне
let wheelAcc = 0, wheelAt = 0;
document.querySelector('.cover').addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = performance.now();
  if (now - wheelAt < 550) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) < 60) return;
  step(wheelAcc > 0 ? 1 : -1);
  wheelAcc = 0; wheelAt = now;
}, { passive: false });

// слова спешат или опаздывают — двигаем на 0.1 с
function shiftLyrics(d) {
  if (!cur || !lyricsOf(cur)) return;
  cur.lyrOff = Math.max(-10000, Math.min(10000, (cur.lyrOff || 0) + d));
  saveSong(cur);
  $('offV').textContent = offText();
  lineIdx = -2;
}
function offText() { const v = ((cur && cur.lyrOff) || 0) / 1000; return (v >= 0 ? '+' : '') + v.toFixed(1) + ' с'; }
$('offM').addEventListener('click', () => shiftLyrics(-100));
$('offP').addEventListener('click', () => shiftLyrics(100));
showModes();


// ==================== стрелки везде, оверлей со словами ====================
async function setGlobalKeys(on, quiet) {
  settings.globalKeys = on;
  saveSettings();
  if (!window.lnApp || !window.lnApp.globalKeys) return;
  const ok = await window.lnApp.globalKeys(on);
  if (on && !ok && !quiet) toast('Стрелки уже заняты другой программой');
}
if (window.lnApp && window.lnApp.onStep) window.lnApp.onStep((d) => (document.body.classList.contains("ln-colonized")?undefined:d === 'trayTold' ? (settings.trayTold = true, saveSettings()) : d === 'already' ? toast('Linea уже открыта — вот она') : d === 'play' ? play() : d === 'pause' ? audio.pause() : d === 'toggle' ? toggle() : String(d).startsWith('seek:') ? (audio.currentTime = Number(String(d).slice(5)) / 1000) : step(d)));

let ovMove = false, ovLast = '';
function ovApply() { if (window.lnApp && window.lnApp.overlay) window.lnApp.overlay({ on: !!settings.overlay, move: ovMove }); }
// раз в 80 мс шлём оверлею строку: таймер работает, даже когда окно плеера свёрнуто
setInterval(() => {
  if (!settings.overlay || !window.lnApp || !window.lnApp.overlayState) return;
  const L = lyricsOf(cur);
  let st = { i: -1, text: '' };
  if (L && !audio.paused) {
    const lt = audio.currentTime * 1000 - (cur.lyrOff || 0), i = lineAt(L, lt);
    if (i >= 0) {
      const l = L[i], nx = L.slice(i + 1).find((x) => x.text);
      st = { i, text: l.text, next: nx ? nx.text : '', color: (cur.pal || [])[0] };
      if (settings.lyricTiming!=='line'&&!cur.lyrAuto&&!l.estimatedWords&&l.words?.length) { st.words = l.words.map((w) => w.text); st.sung = l.words.filter((w) => w.t <= lt).length; }
      else if(settings.lyricTiming==='estimate') { const end = i + 1 < L.length ? L[i + 1].t : l.t + 4000; st.p = Math.min(1, (lt - l.t) / Math.max(400, Math.min(end - l.t, 7000) * 0.85)); } else st.p=1;
    }
  }
  const key = JSON.stringify(st);
  if (key !== ovLast) { ovLast = key; window.lnApp.overlayState(st); }
}, 80);

// ==================== частицы: независимый от аудио цикл ====================
const fxCv = $('fx'), fxG = fxCv.getContext('2d');
const FX_MODES = ['off','snow','dust','rain','stars','embers','bubbles','petals','confetti',...(window.LNCats?.fallModes||['cabbitfall'])];
const isCatFx=mode=>window.LNCats?.isFallMode(mode)??mode==='cabbitfall';
const fxCatChoice=mode=>window.LNCats?.fallChoice(mode)||'mix';
if(window.LNCats?.migrateFallMode(settings))saveSettings();
const currentFxMode=()=>document.body.classList.contains('ln-colonized')?'catfall-folk':settings.fx;
function syncCatFxLayer(mode=currentFxMode()){const active=isCatFx(mode)&&(document.documentElement.dataset.uiStyle==='soundcloud'||document.body.classList.contains('ln-colonized'));if(active){if(fxCv.parentElement!==document.body)document.body.append(fxCv);if(!fxCv.classList.contains('ln-cat-overlay'))fxCv.classList.add('ln-cat-overlay');}else{if(fxCv.parentElement!==$('backdrop'))$('backdrop').append(fxCv);if(fxCv.classList.contains('ln-cat-overlay'))fxCv.classList.remove('ln-cat-overlay');}}
const FX_RANGES = {fxDensity:'%',fxSpeed:'%',fxSize:'%',fxOpacity:'%',fxWind:'%'};
let fxParts = [], fxW = 0, fxH = 0, fxLast = 0, fxCleared = false, fxPaletteAt = -Infinity, fxAccent = '#ffffff', fxFg = '#ffffff';
const fxLimit=(v,lo,hi,d)=>Number.isFinite(Number(v))?Math.max(lo,Math.min(hi,Number(v))):d;
function renderFxControls(){
  $('fxSel').value=FX_MODES.includes(settings.fx)?settings.fx:'off';
  $('fxSize').max=isCatFx(settings.fx)?1000:250;
  for(const [id,suffix] of Object.entries(FX_RANGES)){const value=id==='fxSize'&&isCatFx(settings.fx)?settings.fxCatSize:settings[id];$(id).value=value;$(id+'V').textContent=value+suffix;}
  $('fxBeat').checked=settings.fxBeat!==false;
  $('fxColorMode').value=settings.fxColorMode;
  $('fxColor').value=settings.fxColor;
  $('fxColor').disabled=settings.fxColorMode!=='custom'||isCatFx(settings.fx);
  $('fxColorMode').disabled=isCatFx(settings.fx);
  $('fxRate').value=settings.fxRate;
}
function fxMargin(mode){return isCatFx(mode)?Math.ceil(80*fxLimit(settings.fxCatSize,50,1000,100)/100):20;}
function fxNew(anywhere,mode=currentFxMode()){
  const z=Math.random(),r=.8+z*2.6,margin=fxMargin(mode);
  return {x:Math.random()*fxW,y:anywhere?Math.random()*fxH:(mode==='dust'||mode==='embers'||mode==='bubbles'?fxH+margin:-margin),z,r,vy:14+z*46,ph:Math.random()*6.283,sw:8+Math.random()*22,a:.25+z*.6,rot:Math.random()*6.283,hue:Math.floor(Math.random()*360),cat:isCatFx(mode)?window.LNCats?.choose(fxCatChoice(mode))?.id:null};
}
function fxResize(){
  const dpr=Math.min(devicePixelRatio||1,isMobileVisual()?.75:lite?1:1.25);
  fxW=innerWidth;fxH=innerHeight;
  const w=Math.round(fxW*dpr),h=Math.round(fxH*dpr);
  if(fxCv.width!==w||fxCv.height!==h){fxCv.width=w;fxCv.height=h;}
  fxG.setTransform(dpr,0,0,dpr,0,0);
  const density=fxLimit(settings.fxDensity,20,250,100)/100;
  const mode=currentFxMode();syncCatFxLayer(mode);
  const cats=isCatFx(mode);
  const catScale=fxLimit(settings.fxCatSize,50,1000,100)/100;
  const catBudget=Math.max(2,Math.floor((isMobileVisual()?8:lite?16:40)/Math.max(1,catScale*catScale/8)));
  const n=lite>1||mode==='off'?0:Math.max(1,Math.round(Math.min(cats?catBudget:(isMobileVisual()?40:lite?90:260),fxW*fxH/(cats?45000:9000)*density/(lite?2:1))));
  fxParts=Array.from({length:n},()=>fxNew(true));
  fxCleared=false;fxLast=0;fxPaletteAt=-Infinity;
}
const mobileCatTextures=new WeakMap();
function fxCatTexture(img){
  if(!isMobileVisual()||Math.max(img.naturalWidth,img.naturalHeight)<=512)return img;
  if(mobileCatTextures.has(img))return mobileCatTextures.get(img);
  const c=document.createElement('canvas'),scale=512/Math.max(img.naturalWidth,img.naturalHeight);
  c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);mobileCatTextures.set(img,c);return c;
}
function fxFrame(now){
  const mode=reducedMotion()||lite>1?'off':currentFxMode();
  syncCatFxLayer(mode);
  if(mode==='off'||!FX_MODES.includes(mode)||!fxParts.length){
    if(!fxCleared){fxG.clearRect(0,0,fxW,fxH);fxCleared=true;}
    fxLast=0;return;
  }
  const fps=isMobileVisual()?20:lite||settings.fxRate==='30'?30:60;
  const elapsed=fxLast?now-fxLast:1000/fps;
  if(fxLast&&elapsed<1000/fps-1)return;
  // Real elapsed time, not the audio UI's 10 Hz idle clock.
  const dt=Math.max(0,Math.min(.075,elapsed/1000));fxLast=now;fxCleared=false;
  if(now-fxPaletteAt>250){
    const style=getComputedStyle(document.documentElement);
    fxAccent=style.getPropertyValue('--a1').trim()||'#fff';
    fxFg=themeNow()==='light'?'rgb('+fgRGB()+')':'#fff';fxPaletteAt=now;
  }
  const speed=fxLimit(settings.fxSpeed,20,250,100)/100,size=fxLimit(settings.fxSize,50,250,100)/100,opacity=fxLimit(settings.fxOpacity,10,100,75)/100,wind=fxLimit(settings.fxWind,-100,100,0)*.35;
  const pulse=settings.fxBeat!==false?Math.max(0,Math.min(1,kick)):0;
  const boost=1+pulse*.8;
  const defaultColor=mode==='embers'?'#ffb25d':mode==='petals'?'#f8aecf':mode==='dust'||mode==='bubbles'?fxAccent:fxFg;
  const col=settings.fxColorMode==='custom'?settings.fxColor:settings.fxColorMode==='accent'?fxAccent:defaultColor;
  fxG.clearRect(0,0,fxW,fxH);
  fxG.lineCap='round';
  const margin=fxMargin(mode);
  const catObstacles=isCatFx(mode)?window.LNVisualUX?.catObstacles(now):null;
  for(const p of fxParts){
    p.ph+=dt*.8*speed;
    const sway=Math.sin(p.ph)*p.sw, move=dt*speed*boost;
    const rising=mode==='dust'||mode==='embers'||mode==='bubbles';
    const vertical=mode==='rain'?3.2:mode==='stars'?.06:mode==='petals'?.6:mode==='confetti'?.8:isCatFx(mode)?1.1:rising?-.35:1;
    p.y+=p.vy*move*vertical;
    p.x+=(sway*(mode==='rain'?.08:mode==='stars'?.08:1)+wind)*dt*speed;
    if(p.y>fxH+margin||p.y<-margin){Object.assign(p,fxNew(false,mode));}
    if(p.x<-margin)p.x=fxW+margin;else if(p.x>fxW+margin)p.x=-margin;
    const edgeFade=isMobileVisual()?Math.max(0,Math.min(1,Math.min(p.x,fxW-p.x,p.y,fxH-p.y)/Math.max(18,Math.min(fxW,fxH)*.06))):1;
    if(isCatFx(mode)){
      // Reuse the existing transparent mascot asset; no per-particle canvases or images.
      const catId=document.body.classList.contains('ln-colonized')?'folk':p.cat;
      const img=window.LNCats?window.LNCats.image(catId):mascotImage(catId);
      if(img){
        const hh=(16+p.z*18)*fxLimit(settings.fxCatSize,50,1000,100)/100,ww=hh*img.naturalWidth/img.naturalHeight;
        const safeFade=catObstacles?window.LNVisualUX.catVisibility(p.x,p.y,ww,hh,catObstacles):1;
        if(safeFade<=0)continue;
        fxG.globalAlpha=Math.min(1,(.5+p.z*.5)*opacity)*edgeFade*safeFade;
        fxG.save();
        fxG.translate(p.x,p.y);fxG.rotate(Math.sin(p.ph+p.rot)*.38);
        fxG.drawImage(fxCatTexture(img),-ww/2,-hh/2,ww,hh);
        fxG.restore();
      }
      continue;
    }
    const r=p.r*size;
    const twinkle=mode==='stars'||mode==='dust'||mode==='embers'?.6+.4*Math.sin(p.ph*3):1;
    fxG.globalAlpha=Math.min(1,p.a*opacity*twinkle*(1+pulse*.2))*edgeFade;
    const paint=mode==='confetti'&&settings.fxColorMode==='auto'?'hsl('+p.hue+' 75% 65%)':col;
    fxG.fillStyle=paint;fxG.strokeStyle=paint;
    fxG.beginPath();
    if(mode==='rain'){fxG.lineWidth=Math.max(.6,r*.4);fxG.moveTo(p.x,p.y);fxG.lineTo(p.x+wind*.12,p.y+r*5+5);fxG.stroke();}
    else if(mode==='bubbles'){fxG.lineWidth=Math.max(.7,r*.22);fxG.arc(p.x,p.y,r*1.6,0,6.283);fxG.stroke();}
    else if(mode==='stars'){fxG.moveTo(p.x-r*1.4,p.y);fxG.lineTo(p.x+r*1.4,p.y);fxG.moveTo(p.x,p.y-r*1.4);fxG.lineTo(p.x,p.y+r*1.4);fxG.lineWidth=Math.max(.7,r*.4);fxG.stroke();}
    else if(mode==='petals'||mode==='confetti'){fxG.ellipse(p.x,p.y,r*1.5,Math.max(.5,r*(.35+.4*Math.abs(Math.sin(p.ph)))),p.ph*.8+p.rot,0,6.283);fxG.fill();}
    else{fxG.arc(p.x,p.y,r*(mode==='embers'?.7:1),0,6.283);fxG.fill();}
  }
  fxG.globalAlpha=1;
}
addEventListener('resize',fxResize);
fxResize();
$('vidBg').addEventListener('change',()=>{settings.videoBg=$('vidBg').checked;saveSettings();applyBg();});
$('fxSel').addEventListener('change',()=>{settings.fx=$('fxSel').value;saveSettings();renderFxControls();fxResize();});
for(const [id,suffix] of Object.entries(FX_RANGES)){
  $(id).addEventListener('input',()=>{$(id+'V').textContent=$(id).value+suffix;});
  $(id).addEventListener('change',()=>{settings[id==='fxSize'&&isCatFx(settings.fx)?'fxCatSize':id]=Number($(id).value);saveSettings();if(id==='fxDensity'||id==='fxSize'&&isCatFx(settings.fx))fxResize();});
}
for(const id of ['fxRate','fxColorMode','fxColor']){
  $(id).addEventListener('change',()=>{settings[id]=$(id).value;saveSettings();renderFxControls();fxPaletteAt=-Infinity;});
}
$('fxBeat').addEventListener('change',()=>{settings.fxBeat=$('fxBeat').checked;saveSettings();});
$('fxReset').addEventListener('click',()=>{Object.assign(settings,FX_DEFAULTS);saveSettings();renderFxControls();fxResize();});

// ==================== mp4 как песня: звук играет плеер, видео — размытый фон ====================
const isVideoFile = (f) => !!f && (/^video\//.test(f.type || '') || /\.(mp4|webm|mov|mkv)$/i.test(f.name || ''));
// кадр из видео — обложка песни
function videoFrame(file) {
  return new Promise((res) => {
    const v = document.createElement('video'), u = URL.createObjectURL(file);
    const done = (b) => { clearTimeout(to); URL.revokeObjectURL(u); res(b || null); };
    const to = setTimeout(() => done(null), 8000);
    v.muted = true; v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.min((v.duration || 0) * 0.15, 20); };
    v.onseeked = () => {
      const c = document.createElement('canvas'), s = Math.min(v.videoWidth, v.videoHeight);
      if (!s) { done(null); return; }
      c.width = c.height = 512;
      c.getContext('2d').drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, 512, 512);
      c.toBlob((b) => done(b), 'image/jpeg', 0.85);
    };
    v.onerror = () => done(null);
    v.src = u;
  });
}
let vUrl = '';
function bgVideo() {
  const v = $('bgV'), on = BG.mode !== 'solid' && !!cur && isVideoFile(cur.blob) && settings.videoBg !== false && lite < 2;
  v.classList.toggle('show', on);
  if (!on) { v.pause(); if (vUrl) { URL.revokeObjectURL(vUrl); vUrl = ''; v.removeAttribute('src'); v.dataset.id = ''; } return false; }
  if (v.dataset.id !== cur.id) { if (vUrl) URL.revokeObjectURL(vUrl); vUrl = URL.createObjectURL(cur.blob); v.src = vUrl; v.dataset.id = cur.id; }
  vSync(true);
  return true;
}
// видео идёт за звуком: та же скорость, то же место, пауза вместе
function vSync(force) {
  const v = $('bgV');
  if (!v.classList.contains('show')) return;
  if (document.hidden) { v.pause(); return; }
  v.playbackRate = audio.playbackRate;
  if (force || Math.abs(v.currentTime - audio.currentTime) > 0.3) { try { v.currentTime = audio.currentTime; } catch { /* ещё не загрузилось */ } }
  if (audio.paused) v.pause(); else v.play().catch(() => {});
}
setInterval(() => vSync(false), 1000);

// ==================== вид: иконка, свой цвет, размер слов, трей ====================
function applyLook() {
  const ic = `icons/${settings.icon || 'grey'}.png`;
  document.querySelector('.brandBtn img').src = 'sc-brand.png';
  $('aboutIco').src = 'sc-brand.png';
  if (!cur) $('coverImg').src = ic;
  document.documentElement.style.setProperty('--lyr-scale', settings.lyrScale || 1);
  if (window.lnApp && window.lnApp.prefs) window.lnApp.prefs({ icon: settings.icon || 'grey', tray: settings.tray !== false, trayTold: !!settings.trayTold });
}
document.querySelectorAll('.icoB').forEach((b) => b.addEventListener('click', () => { settings.icon = b.dataset.ico; saveSettings(); applyLook(); renderBgDlg(); }));
$('accAuto').addEventListener('click', () => { settings.accent = null; saveSettings(); if (cur) applyPalette(cur); waveDirty = true; renderBgDlg(); });
$('accCol').addEventListener('input', () => { settings.accent = $('accCol').value; saveSettings(); if (cur) applyPalette(cur); else document.documentElement.style.setProperty('--a1', settings.accent); waveDirty = true; $('accAuto').classList.remove('on'); });
$('lyrSize').addEventListener('input', () => { settings.lyrScale = Number($('lyrSize').value); saveSettings(); $('lyrSizeV').textContent = Math.round(settings.lyrScale * 100) + '%'; applyLook(); lineIdx = -2; });
$('trayOn').addEventListener('change', () => { settings.tray = $('trayOn').checked; saveSettings(); applyLook(); });
applyLook();

// ==================== стиль текста: перелив градиентом ====================
function txColors() {
  if (settings.tx === 'own') return [settings.tx1 || '#c6ff4a', settings.tx2 || '#1f7a18'];
  const p = (cur && cur.pal) || ['#d4d4da', '#8b8b95'];
  return [p[0], p[1]];
}
function applyTx() {
  const on = (settings.tx || 'plain') !== 'plain', r = document.documentElement;
  r.classList.toggle('txg', on);
  if (on) { const [a, b] = txColors(); r.style.setProperty('--t1', a); r.style.setProperty('--t2', b); }
}
document.querySelectorAll('#txMode button').forEach((b) => b.addEventListener('click', () => { settings.tx = b.dataset.t; saveSettings(); applyTx(); renderBgDlg(); }));
for (const id of ['tx1', 'tx2']) $(id).addEventListener('input', () => { settings[id] = $(id).value; saveSettings(); applyTx(); });
applyTx();

// ==================== тема и прозрачность списка ====================
const sysLight = matchMedia('(prefers-color-scheme: light)');
const themeNow = () => (settings.theme === 'auto' ? (sysLight.matches ? 'light' : 'dark') : settings.theme || 'dark');
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
function reducedMotion() { return settings.motion === 'reduced' || systemMotion.matches; }
const APPEARANCE_SELECTS = ['uiStyle','playerLayout','lyricAlign','waveStyle','motion','uiDensity','uiFont','lyricFont','lyricMotion','lyricColor','lyricTiming','mascotChoice','dancingCatChoice'];
const APPEARANCE_RANGES = { coverAngle: '°', coverScale: '%', coverRound: ' px', lyricBlur: ' px', lyricDim: '%', libraryWidth: ' px' };
const APPEARANCE_CHECKS = ['mascot','coverPulse','liquidGlass','vinylCovers','vinyl3d','motionCraft','dancingCat'];
function renderAppearanceControls() {
  APPEARANCE_SELECTS.forEach(id => { $(id).value = settings[id]; });
  Object.entries(APPEARANCE_RANGES).forEach(([id, suffix]) => { $(id).value = settings[id]; $(id+'V').textContent = settings[id]+suffix; });
  APPEARANCE_CHECKS.forEach(id => { $(id).checked = (id==='liquidGlass'||id==='dancingCat')?!!settings[id]:settings[id] !== false; });
  document.querySelectorAll('[data-style-choice]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.styleChoice === settings.uiStyle)));
}
function applyAppearance() {
  const root = document.documentElement;
  root.dataset.uiStyle = settings.uiStyle;
  root.dataset.liquidGlass = String(!!settings.liquidGlass);
  root.dataset.vinylCovers = String(settings.vinylCovers !== false);
  root.dataset.vinyl3d = String(settings.vinyl3d !== false);
  root.dataset.playerLayout = settings.playerLayout;
  $('coverFlowToggle').setAttribute('aria-pressed',String(settings.playerLayout==='coverflow'));
  root.dataset.density = settings.uiDensity;
  root.dataset.lyricAlign = settings.lyricAlign;
  root.dataset.uiFont = ['rounded','neo','system','onest','classic','custom'].includes(settings.uiFont) ? settings.uiFont : 'rounded';
  root.dataset.lyricFont = ['rounded','code','rotonda','codeblack','vag','neo','onest','system','serif','bold','custom'].includes(settings.lyricFont) ? settings.lyricFont : 'rounded';
  root.dataset.lyricMotion = settings.lyricMotion === 'quiet' ? 'quiet' : 'flow';
  root.dataset.lyricColor = ['accent','gradient','plain'].includes(settings.lyricColor)?settings.lyricColor:'accent';
  root.dataset.lyricTiming = ['auto','line','estimate'].includes(settings.lyricTiming)?settings.lyricTiming:'auto';
  root.dataset.motion = reducedMotion() ? 'reduced' : 'full';
  root.dataset.motionCraft=String(settings.motionCraft!==false);
  danceCat?.configure({enabled:settings.dancingCat===true,id:settings.dancingCatChoice,reduced:reducedMotion(),lite});
  window.LNMotionCraft?.sync(document);
  window.LNClearGlass?.sync(document);
  const ranges = { '--cover-angle': settings.coverAngle+'deg', '--cover-scale': settings.coverScale/100, '--cover-radius': settings.coverRound+'px', '--lyric-blur': settings.lyricBlur+'px', '--lyric-dim': settings.lyricDim/100, '--library-width': settings.libraryWidth+'px' };
  for (const [k,v] of Object.entries(ranges)) root.style.setProperty(k,v);
  const base = cur || { id: 'linea', pal: ['#b3a5e8','#8b8b95','#b9b9c2'] };
  if (cur || settings.accent || settings.uiStyle === 'md3') applyPalette(base);
  else { root.style.removeProperty('--a1'); root.style.removeProperty('--on-a1'); }
  document.querySelectorAll('[data-style-choice]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.styleChoice === settings.uiStyle)));
  waveDirty = true; lineIdx = -2;
  window.scDesktopApply?.();
  refreshCoverFlow();
  syncCatFxLayer();
}
$('coverFlowToggle').addEventListener('click',()=>{
  if(settings.playerLayout==='coverflow')settings.playerLayout=settings.previousPlayerLayout==='classic'?'classic':'split';
  else {settings.previousPlayerLayout=settings.playerLayout;settings.playerLayout='coverflow';libOpen(false);}
  saveSettings();applyAppearance();renderAppearanceControls();
});
for (const id of APPEARANCE_SELECTS) $(id).addEventListener('change', () => { settings[id] = $(id).value; saveSettings(); applyAppearance(); if(id==='lyricTiming')renderLines();if(id==='mascotChoice')waveDirty=true; });
document.querySelectorAll('[data-style-choice]').forEach(b => b.addEventListener('click', () => {
  settings.uiStyle = b.dataset.styleChoice;
  $('uiStyle').value = settings.uiStyle;
  saveSettings(); applyAppearance();
}));
for (const [id,suffix] of Object.entries(APPEARANCE_RANGES)) {
  $(id).addEventListener('input', () => { $(id+'V').textContent = $(id).value+suffix; });
  $(id).addEventListener('change', () => { settings[id] = Number($(id).value); saveSettings(); applyAppearance(); });
}
for (const id of APPEARANCE_CHECKS) $(id).addEventListener('change', () => { settings[id] = $(id).checked; saveSettings(); applyAppearance(); });
$('appearanceReset').addEventListener('click', () => { Object.assign(settings, APPEARANCE_DEFAULTS); saveSettings(); applyAppearance(); renderAppearanceControls(); renderLines();fxResize(); });

const localFontSlots = {
  ui:{family:'Linea Local UI',setting:'uiFont',input:'localUiFile',pick:'pickUiFont',clear:'clearUiFont',fallback:'rounded',weight:'400'},
  lyric:{family:'Linea Local Lyrics',setting:'lyricFont',input:'localLyricFile',pick:'pickLyricFont',clear:'clearLyricFont',fallback:'rounded',weight:'700'}
};
const localFontFaces = {};
const localFontNames = {};
const fontOps = {ui:0,lyric:0};
function localFontStatus(extra='') {
  $('localFontStatus').textContent = 'Интерфейс: '+(localFontNames.ui||'стандартный')+' · Слова: '+(localFontNames.lyric||'стандартный')+(extra?' · '+extra:'')+'. Только на этом устройстве.';
}
async function installLocalFont(slot, bytes, name, generation) {
  const spec = localFontSlots[slot];
  const face = new FontFace(spec.family, bytes, {weight:spec.weight});
  await face.load();
  if (generation !== fontOps[slot]) return false;
  if (localFontFaces[slot]) document.fonts.delete(localFontFaces[slot]);
  document.fonts.add(face);
  localFontFaces[slot] = face;
  localFontNames[slot] = String(name).slice(0,120);
  return true;
}
for (const [slot,spec] of Object.entries(localFontSlots)) {
  const key = 'ln.localfont.'+slot;
  $(spec.pick).addEventListener('click',()=>$(spec.input).click());
  $(spec.input).addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const generation=++fontOps[slot];
    if(file.size>1024*1024 || !/\.(ttf|otf|woff2?)$/i.test(file.name)){localFontStatus('Файл должен быть шрифтом до 1 МБ');return;}
    try {
      const bytes=await file.arrayBuffer();
      if(!await installLocalFont(slot,bytes,file.name,generation))return;
      settings[spec.setting]='custom';saveSettings();applyAppearance();renderAppearanceControls();
      try {
        const u=new Uint8Array(bytes);let raw='';
        for(let i=0;i<u.length;i+=16384)raw+=String.fromCharCode(...u.subarray(i,i+16384));
        localStorage.setItem(key,JSON.stringify({name:file.name,data:btoa(raw)}));
        localFontStatus();
      } catch {
        try{localStorage.removeItem(key);}catch{}
        localFontStatus('Не удалось сохранить файл, шрифт действует до перезапуска');
      }
    } catch { if(generation===fontOps[slot])localFontStatus('Не удалось открыть шрифт'); }
  });
  $(spec.clear).addEventListener('click',()=>{
    ++fontOps[slot];
    if(localFontFaces[slot])document.fonts.delete(localFontFaces[slot]);
    delete localFontFaces[slot];delete localFontNames[slot];
    try{localStorage.removeItem(key);}catch{}
    settings[spec.setting]=spec.fallback;saveSettings();applyAppearance();renderAppearanceControls();localFontStatus();
  });
  const saved=store.get(key,null);
  if(saved&&typeof saved.data==='string'&&saved.data.length<1500000){
    const generation=++fontOps[slot];
    Promise.resolve().then(()=>Uint8Array.from(atob(saved.data),c=>c.charCodeAt(0)).buffer)
      .then(bytes=>installLocalFont(slot,bytes,saved.name,generation))
      .then(ok=>{if(ok){applyAppearance();localFontStatus();}}).catch(()=>{if(generation===fontOps[slot])localFontStatus('Сохранённый шрифт не загрузился');});
  }
}
localFontStatus();


const fontPack = {
  neo:{file:'14541.ttf',name:'Neo Sans Pro Medium',family:'Linea Neo',imported:'Linea Imported Neo',weight:'400 800',test:500},
  code:{file:'9583.otf',name:'Code Pro Bold',family:'Linea Code',imported:'Linea Imported Code',weight:'400 800',test:700},
  rotonda:{file:'9756.ttf',name:'Rotonda Bold',family:'Linea Rotonda',imported:'Linea Imported Rotonda',weight:'400 800',test:700},
  codeblack:{file:'9584.otf',name:'Code Pro Black',family:'Linea Code Black',imported:'Linea Imported Code Black',weight:'400 900',test:800},
  vag:{file:'9887.otf',name:'VAG World Bold',family:'Linea VAG',imported:'Linea Imported VAG',weight:'400 800',test:700}
};
const packFaces = new Map(), packReady = new Set(), packGenerations = new Map();
let packCheckVersion=0;
const packStorage = key=>'ln.fontpack.v1.'+key;
function matchPackFile(name){
  const n=String(name).toLowerCase(), bare=n.replace(/\.[^.]+$/,'').replace(/[^a-z0-9]/g,'');
  return Object.keys(fontPack).find(k=>fontPack[k].file===n||fontPack[k].name.toLowerCase().replace(/[^a-z0-9]/g,'')===bare);
}
function nextPackGeneration(key){const n=(packGenerations.get(key)||0)+1;packGenerations.set(key,n);return n;}
async function installPackFace(key,buffer,generation){
  const spec=fontPack[key], face=new FontFace(spec.imported,buffer,{weight:spec.weight});
  await face.load();
  if(packGenerations.get(key)!==generation)return false;
  if(packFaces.has(key))document.fonts.delete(packFaces.get(key));
  document.fonts.add(face);packFaces.set(key,face);packReady.add(key);
  return true;
}
async function refreshPackStatus(extra=''){
  const version=++packCheckVersion;
  await Promise.all(Object.entries(fontPack).map(async ([key,spec])=>{
    if(packFaces.has(key)){packReady.add(key);return;}
    try{
      const faces=await document.fonts.load(spec.test+' 20px "'+spec.family+'"','Музыка Music');
      if(faces.some(face=>face.status==='loaded'))packReady.add(key);
      else if(!packFaces.has(key))packReady.delete(key);
    }catch{if(!packFaces.has(key))packReady.delete(key);}
  }));
  if(version!==packCheckVersion)return;
  const missing=Object.entries(fontPack).filter(([k])=>!packReady.has(k)).map(([,v])=>v.name);
  for(const id of ['uiFont','lyricFont'])for(const option of $(id).options){
    const spec=fontPack[option.value];if(!spec)continue;
    option.textContent=spec.name+(packReady.has(option.value)?'':' · нужен файл');
  }
  $('fontPackStatus').textContent='Nunito, Onest и классические шрифты уже встроены. Дополнительный набор: '+packReady.size+' из 5. '+(missing.length?'Не найдено: '+missing.join(', ')+'. Без исходных файлов используется Onest. Загрузи свои файлы кнопкой выше.':'Все пять дополнительных шрифтов доступны.')+(extra?' '+extra:'');
}
function encodePackBytes(bytes){
  const u=new Uint8Array(bytes);let raw='';
  for(let i=0;i<u.length;i+=16384)raw+=String.fromCharCode(...u.subarray(i,i+16384));
  return btoa(raw);
}
$('importFontPack').addEventListener('click',()=>$('fontPackFiles').click());
$('fontPackFiles').addEventListener('change',async e=>{
  const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length)return;
  const loaded=[], rejected=[];let volatile=false;
  for(const file of files){
    const key=matchPackFile(file.name);
    if(!key||file.size>1024*1024){rejected.push(file.name);continue;}
    const generation=nextPackGeneration(key);
    try{
      const bytes=await file.arrayBuffer();
      if(!await installPackFace(key,bytes,generation))continue;
      loaded.push(key);
      try{localStorage.setItem(packStorage(key),encodePackBytes(bytes));}
      catch{volatile=true;}
    }catch{rejected.push(file.name);}
  }
  if(loaded.includes('neo'))settings.uiFont='neo';
  const lyric=['code','rotonda','codeblack','vag','neo'].find(key=>loaded.includes(key));
  if(lyric)settings.lyricFont=lyric;
  if(loaded.length){saveSettings();applyAppearance();renderAppearanceControls();}
  const extra=(volatile?'Часть файлов не сохранилась и действует до перезапуска. ':'')+
    (rejected.length?'Пропущены: '+rejected.join(', ')+'.':'');
  refreshPackStatus(extra);
});
Promise.all(Object.keys(fontPack).map(async key=>{
  let saved;try{saved=localStorage.getItem(packStorage(key));}catch{return;}
  if(!saved||saved.length>1500000)return;
  const generation=nextPackGeneration(key);
  try{
    await installPackFace(key,Uint8Array.from(atob(saved),c=>c.charCodeAt(0)).buffer,generation);
  }catch{try{localStorage.removeItem(packStorage(key));}catch{}}
})).then(()=>{applyAppearance();refreshPackStatus();});

systemMotion.addEventListener('change', applyAppearance);
function syncMotionVisibility(){document.documentElement.dataset.motionHidden=String(document.hidden);if(document.hidden)window.LNMotionCraft?.sync(document);window.LNClearGlass?.sync(document);}
document.addEventListener('visibilitychange',syncMotionVisibility);syncMotionVisibility();
const fgRGB = () => getComputedStyle(document.documentElement).getPropertyValue('--fg-rgb').trim() || '246,245,250';
function applyTheme() {
  document.documentElement.dataset.theme = themeNow();
  document.documentElement.style.setProperty('--side-a', settings.sideA || 0.55);
  applyAppearance();
}
sysLight.addEventListener('change', applyTheme);
document.querySelectorAll('#themeSeg button').forEach((b) => b.addEventListener('click', () => { settings.theme = b.dataset.th; saveSettings(); applyTheme(); renderBgDlg(); }));
$('sideA').addEventListener('input', () => { settings.sideA = Number($('sideA').value); saveSettings(); $('sideAV').textContent = Math.round((1 - settings.sideA) * 100) + '%'; applyTheme(); });
applyTheme();

// ==================== обновления по воздуху ====================
let updOperation = '', updRefreshSeq = 0, updShownVersion = null, updRustVersionLabel = '';
const updCheckLabel = $('updChk').textContent, updGoLabel = $('updGo').textContent;
function updSetMessage(message, kind = '') {
  const el = $('updStatus');
  el.textContent = message; el.dataset.kind = kind; el.hidden = !message;
}
function updSetPhase(phase) {
  updOperation = phase;
  const busy = !!phase, checking = phase === 'checking';
  const chk = $('updChk'), go = $('updGo');
  chk.disabled = busy; go.disabled = busy; $('updLater').disabled = busy;
  chk.textContent = checking ? 'Проверяем…' : busy ? 'Обновление…' : updCheckLabel;
  go.textContent = phase === 'verifying' ? 'Проверяем…' : phase === 'downloading' ? 'Загрузка…' : phase === 'restarting' ? 'Перезапуск…' : updGoLabel;
  chk.setAttribute('aria-busy', String(checking));
  go.setAttribute('aria-busy', String(busy && !checking));
}
function updClearRustReady() {
  updShownVersion = null; $('updBar').hidden = true;
  if (updRustVersionLabel) $('verTxt').textContent = updRustVersionLabel;
}
function updRenderState(st) {
  if (!st || typeof st !== 'object') throw new Error('Update state unavailable');
  if (window.lnApp.tauriPreview) {
    const version = String(st.version || '');
    const displayVersion = version.includes(' - Rust') ? version : version + ' - Rust' + (st.can ? '' : ' (подпись ещё не настроена)');
    updRustVersionLabel = 'Версия ' + displayVersion;
    $('verTxt').textContent = updRustVersionLabel + (st.ready ? ' - доступна ' + st.ready : '');
    if (!st.ready) updClearRustReady();
  } else {
    $('verTxt').textContent = 'Версия ' + st.version + (st.ready ? ' · скачана ' + st.ready : '');
  }
  $('updChk').hidden = !st.can;
  if (st.ready) updShow(st.ready);
}
function updReportFailure(e, stage) {
  updClearRustReady();
  const raw = String(e?.message || e);
  if (raw === 'No newer signed Rust version available') {
    const message = 'У вас уже последняя версия Linea.';
    updSetMessage(message, 'success'); toast(message); return;
  }
  let message;
  if (raw === 'Check and approve a signed version first') message = 'Проверка версии устарела. Проверьте обновления и повторите действие.';
  else if (/^Update HTTP \d{3}$/.test(raw)) message = 'Сервер обновлений недоступен (' + raw.replace('Update ', '') + '). Повторите позже.';
  else if (/network error|response interrupted|timed out|timeout|failed to fetch/i.test(raw)) message = 'Не удалось связаться с сервером обновлений. Проверьте соединение и повторите.';
  else if (/signature|digest|signed release|portable artifact|trust|oversized|redirect/i.test(raw)) message = 'Проверка безопасности обновления не пройдена. Установка отменена, повторите проверку позже.';
  else message = stage === 'install' ? 'Не удалось установить обновление. Проверьте обновления и попробуйте снова.' : 'Не удалось проверить обновления. Попробуйте снова.';
  updSetMessage(message, 'error'); toast(message);
}
async function updRefresh() {
  if (!window.lnApp || !window.lnApp.updState) { $('verTxt').textContent = 'Версия: браузерная'; $('updChk').hidden = true; return; }
  const isRust = !!window.lnApp.tauriPreview;
  // Opening About while a request is pending must not erase a visible phase
  // or repaint an older result after a new check/install has started.
  if (isRust && updOperation) return;
  const seq = ++updRefreshSeq;
  try {
    const st = await window.lnApp.updState();
    if (isRust && (updOperation || seq !== updRefreshSeq)) return;
    updRenderState(st);
  } catch (e) {
    if (isRust && !updOperation && seq === updRefreshSeq && !$('updStatus').textContent) {
      updSetMessage('Не удалось получить статус обновления. Проверьте ещё раз.', 'error');
    }
  }
}
function updShow(v) {
  if (window.lnApp?.tauriPreview) updShownVersion = String(v);
  $('updTxt').textContent = 'Вышло обновление Linea ' + v; $('updBar').hidden = false;
}
if (window.lnApp && window.lnApp.onUpd) window.lnApp.onUpd(updShow);
$('updGo').addEventListener('click', async () => {
  if (!window.lnApp?.updInstall) return;
  if (!window.lnApp.tauriPreview) { window.lnApp.updInstall(); return; }
  if (updOperation || !updShownVersion || $('updBar').hidden) return;
  // User approved exactly the version shown on the banner. Native install
  // consumes its checked token, so a stale banner cannot authorize a later
  // installation. Refresh the signed approval before installing. Never
  // install a changed version without another explicit click.
  const approvedVersion = updShownVersion;
  ++updRefreshSeq; updSetPhase('verifying');
  const verifying = 'Проверяем подпись Linea ' + approvedVersion + '…';
  $('updTxt').textContent = verifying; updSetMessage(verifying, 'busy');
  let restart = false;
  try {
    const st = await window.lnApp.updCheck();
    updRenderState(st);
    if (!st.ready) {
      const message = st.can ? 'У вас уже последняя версия Linea.' : 'Подписанные обновления не настроены.';
      updSetMessage(message, st.can ? 'success' : 'error'); toast(message); return;
    }
    if (String(st.ready) !== approvedVersion) {
      const message = 'Доступна новая версия ' + st.ready + '. Нажмите «Обновить» ещё раз, чтобы подтвердить.';
      updSetMessage(message, 'success'); toast(message); return;
    }
    updSetPhase('downloading');
    const downloading = 'Загружаем и проверяем Linea ' + approvedVersion + '…';
    $('updTxt').textContent = downloading; updSetMessage(downloading, 'busy');
    trayPosition(); saveSettings();
    await window.lnApp.updInstall();
    // Native success spawns the verified installer then exits the app.
    // Keep controls locked until this process closes.
    restart = true; updSetPhase('restarting');
    const message = 'Обновление проверено. Перезапускаем Linea…';
    $('updTxt').textContent = message; updSetMessage(message, 'busy');
  } catch (e) { updReportFailure(e, 'install'); }
  finally { if (!restart) updSetPhase(''); }
});
$('updLater').addEventListener('click', () => {
  if (window.lnApp?.tauriPreview && updOperation) return;
  $('updBar').hidden = true;
  toast(window.lnApp?.tauriPreview ? 'Обновление отложено' : 'Обновление будет установлено при выходе');
});
$('updChk').addEventListener('click', async () => {
  if (window.lnApp?.tauriPreview) {
    if (updOperation) return;
    ++updRefreshSeq; updClearRustReady(); updSetPhase('checking');
    updSetMessage('Проверяем наличие подписанных обновлений…', 'busy');
    try {
      const st = await window.lnApp.updCheck(); updRenderState(st);
      updSetMessage(st.ready ? 'Найдена подписанная версия ' + st.ready + '. Готова к загрузке.' :
        st.can ? 'У вас уже последняя версия Linea.' : 'Подписанные обновления не настроены.', st.can ? 'success' : 'error');
    } catch (e) { updReportFailure(e, 'check'); }
    finally { updSetPhase(''); }
  } else { await window.lnApp?.updCheck?.().catch(() => {}); setTimeout(updRefresh, 4000); }
});
updRefresh();

// ==================== о Linea ====================
// ссылка DonationAlerts для кнопки «Поддержать»; пусто — кнопки нет
const DONATE = '';
const GH = 'https://github.com/Airi-Drun-System/Linea';
for (const [id, url] of [['aboutTg', 'https://t.me/HopHopStudio'], ['aboutGh', GH], ['aboutDon', DONATE]]) {
  $(id).hidden = !url;
  $(id).addEventListener('click', () => window.open(url, '_blank'));
}
// версия и устройство сразу в тексте бага — иначе первым вопросом будет «а какая у тебя версия?»
$('aboutBug').addEventListener('click', () => window.open(`${GH}/issues/new?body=` + encodeURIComponent(`${$('verTxt').textContent}, ${window.lnApp && window.lnApp.mobile ? 'Android' : 'ПК'}\n\nЧто случилось:\n`), '_blank'));
// ==================== кадр: перемотка, бас, строка ====================
// автокачество: кадры не успевают — 1: обычное стекло и вдвое меньше частиц, 2: без частиц, градиент стоит,
// видео-фон заменяет обложка. Меряем, только когда Linea в фокусе (игра рядом не в счёт), и не в первые секунды запуска.
// Музыку это не трогает: звук играет отдельно от картинки
const fpsW = { t: 0, n: 0, s: 0, bad: 0 };
let frameLast = 0, visualLast = 0, kickS = '', lastSeekValue = -1, lastSeekPos = '';
function liteSet(v) {
  lite = v; store.set('ln.lite', v); document.body.dataset.lite = v;
  window.LNMotionCraft?.sync(document);
  window.LNClearGlass?.sync(document);
  fxResize(); applyBg();
}
function frame(now) {
  requestAnimationFrame(frame);
  now = now || performance.now();
  recTick(now);
  const dt = now - frameLast;
  frameLast = now;
  if (document.hidden) { fpsW.t = fpsW.n = fpsW.s = fpsW.bad = 0; fxLast=0; return; }
  const settingsOpen=!$('bgDlg').hidden; if(settingsOpen){fpsW.t=fpsW.n=fpsW.s=fpsW.bad=0;fxLast=0;}
  if (!settingsOpen && lite < 2 && now > 8000 && document.hasFocus() && fpsSlow(fpsW, dt)) { liteSet(lite + 1); toast('Упрощаю эффекты, чтобы не тормозило'); }
  const scStatic = !!window.scDesktopActive?.() || (document.documentElement.classList.contains('mobile') && settings.uiStyle==='soundcloud');
  if((!scStatic||isCatFx(currentFxMode())||fxCv.classList.contains('ln-cat-overlay'))&&!settingsOpen)fxFrame(now); // independent cadence even while the music is paused
  const interval = audio.paused && !seeking && !waveHover ? 100 : isMobileVisual()&&!seeking&&!waveHover?45:(lite > 0 || scStatic || settingsOpen ? 33 : 1000 / 60);
  if (now - visualLast < interval - 1) return;
  visualLast = now;
  const t = audio.currentTime * 1000;
  if (!seeking && cur) {
    const v = audio.duration ? audio.currentTime / audio.duration : 0;
    const value = Math.round(v * 1000), pos = (v * 100).toFixed(2) + '%';
    if (value !== lastSeekValue) { $('seek').value = value; lastSeekValue = value; }
    if (pos !== lastSeekPos) { $('seek').style.setProperty('--pos', pos); lastSeekPos = pos; }
    const c = fmtDur(t);
    if (c !== lastCur) $('cur').textContent = lastCur = c;
  }
  // обложка подпрыгивает на ударах: бас сравниваем с недавним средним, а не с порогом
  if (!scStatic && analyser && !audio.paused && !reducedMotion() && (BG.react || settings.coverPulse !== false || (settings.fx !== 'off' && settings.fxBeat !== false) || danceCat?.needsBeat())) {
    analyser.getByteFrequencyData(freq);
    const b = (freq[0] + freq[1] + freq[2]) / 765;
    bassAvg += (b - bassAvg) * 0.04;
    kick = Math.max(Math.min(1, (b - bassAvg) * 5), kick * 0.86);
  } else kick *= 0.86;
  // бас — только обложке и фону: переменная на всём документе пересчитывала бы стили всей страницы каждый кадр
  const k = kick.toFixed(3);
  if (k !== kickS) { kickS = k; $('backdrop').style.setProperty('--kick', k); }
  if(danceCat&&settings.dancingCat===true)danceCat.tick(now,{playing:!!cur&&!audio.paused&&!audio.ended,hasTrack:!!cur,kick});
  const coverKick = settings.coverPulse !== false && !reducedMotion() ? k : '0';
  const cover = document.querySelector('.cover'); if (cover.style.getPropertyValue('--kick') !== coverKick) cover.style.setProperty('--kick', coverKick);

  if (waveDirty || !audio.paused || seeking || waveHover || (!scStatic && (waveAmp > .01 || Math.abs(waveMorph - (settings.waveStyle === 'bars' ? 1 : 0)) > .01))) { drawWave(); waveDirty = false; }
  const L = lyricsOf(cur), els = $('lines').children;
  const lyricTime=seeking&&Number.isFinite(audio.duration)&&audio.duration>0?Number($('seek').value)/1000*audio.duration*1000:t;
  const lt = lyricTime - ((cur && cur.lyrOff) || 0); // слова со сдвигом
  if (editing || !els.length || (!sync && (!L || !lyricsVisible(cur)))) return;
  const i = sync ? sync.i : lineAt(L, lt);
  const previousLine=lineIdx,changed=i!==lineIdx;
  if (changed) {
    lineIdx = i;
    sungN = -1;lyricFillCache=[];
    for (let k=0;k<els.length;k++){
      const active=k===i&&!sync;
      els[k].classList.toggle('past',k<i);
      els[k].classList.toggle('ln-near',Math.abs(k-i)<=2);
      els[k].classList.toggle('on',active);
      els[k].classList.toggle('next',!!sync&&k===i);
      if(!active&&els[k].classList.contains('wl')){
        for(const sp of els[k].children){sp.classList.remove('sung','current');sp.style.removeProperty('--word-fill');}
      }
    }
  }
  if(changed||lyricLayoutDirty){
    const box=$('lines'),el=els[Math.max(0,Math.min(els.length-1,i))];
    const jump=lyricLayoutDirty||seeking||previousLine<0||Math.abs(i-previousLine)>1||i<previousLine;
    if(jump)box.classList.add('ln-lyric-jump');
    box.style.transform = `translateY(${-(el.offsetTop + el.offsetHeight / 2)}px)`;
    if(jump)requestAnimationFrame(()=>requestAnimationFrame(()=>box.classList.remove('ln-lyric-jump')));
    lyricLayoutDirty=false;
  }
  if (!sync && i >= 0 && els[i]?.classList.contains('timed') && L[i].words?.length) {
    // слово загорается в момент, когда его поют
    const W = L[i].words;
    let n = 0;
    while (n < W.length && W[n].t <= lt) n++;
    if (n !== sungN) { sungN = n; [...els[i].children].forEach((sp, k) => { sp.classList.toggle('sung', k < n); sp.classList.toggle('current', k === n - 1); }); }
  } else if (!sync && i >= 0 && els[i]?.classList.contains('estimated') && els[i].lyricWeights) {
    // Fill each word in reading order, including across wrapped visual rows.
    const end=i+1<L.length?L[i+1].t:L[i].t+4000;
    const progress=(lt-L[i].t)/Math.max(1,end-L[i].t);
    const fills=lyricWordProgress(els[i].lyricWeights,progress);
    for(let k=0;k<fills.length;k++){
      const value=Math.round(fills[k]*100);
      if(lyricFillCache[k]!==value){els[i].children[k].style.setProperty('--word-fill',value+'%');lyricFillCache[k]=value;}
    }
  }
}

// ==================== управление ====================
$('play').addEventListener('click', toggle);
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
$('vol').addEventListener('input', () => setVolume(Number($('vol').value)));
$('seek').addEventListener('input', () => {
  seeking = true; waveDirty = true;
  const v = $('seek').value / 1000;
  $('seek').style.setProperty('--pos', v * 100 + '%');
  if (audio.duration) $('cur').textContent = fmtDur(v * audio.duration * 1000);
});
$('seek').addEventListener('change', () => { if (audio.duration) audio.currentTime = $('seek').value / 1000 * audio.duration; seeking = false; waveDirty = true; lastSeekValue = -1; lastSeekPos = ''; });
// список песен выезжает слева поверх плеера
const libOpen = (on) => document.body.classList.toggle('lib', on);
const wide = () => matchMedia('(min-width:1200px)').matches;
// в широком окне список закреплён, кнопка его прячет и показывает; в узком — выдвигает поверх
$('libBtn').addEventListener('click', () => { if(settings.playerLayout==='coverflow'){$('coverFlowToggle').click();return;} if (wide()) { settings.libHide = document.body.classList.toggle('libHide'); saveSettings(); } else libOpen(!document.body.classList.contains('lib')); });
document.body.classList.toggle('libHide', !!settings.libHide);
$('libClose').addEventListener('click', () => libOpen(false));
$('scrim').addEventListener('click', () => libOpen(false));
$('songs').addEventListener('click', (e) => { if (e.target.closest('.song') && !e.target.closest('.del')) libOpen(false); });
document.querySelectorAll('[data-win]').forEach((b) => b.addEventListener('click', () => window.lnApp && window.lnApp.win && window.lnApp.win(b.dataset.win)));
if (!(window.lnApp && window.lnApp.win)) document.querySelector('.winBtns').hidden = true;
$('lyrBtn').addEventListener('click',()=>{
  if(!cur)return;
  settings.lyricsEnabled=settings.lyricsEnabled===false;saveSettings();
  renderLines();
});
// кнопка, нажатая мышью, не держит фокус: пробел остаётся паузой
addEventListener('mouseup', (e) => { const b = e.target.closest && e.target.closest('button,input[type=range]'); if (b) b.blur(); });
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if (e.target.isContentEditable) return;
  if (!sleepDlg.hidden) { if (e.code === 'Escape') { e.preventDefault(); sleepClose(); } return; }
  if (!$('menu').hidden && e.code === 'Escape') { hideMenu(); return; }
  if (document.body.classList.contains('lib') && e.code === 'Escape') { libOpen(false); return; }
  if (!$('lyricsToolsDlg').hidden) { if (e.code === 'Escape') $('lyricsToolsDlg').hidden = true; return; }
  if (!$('nameDlg').hidden) return;
  if (!$('bgDlg').hidden) { if (e.code === 'Escape') $('bgDlg').hidden = true; return; }
  if (!$('queueDlg').hidden) { if (e.code === 'Escape') $('queueDlg').hidden = true; return; }
  if (!$('findDlg').hidden) { if (e.code === 'Escape') $('findDlg').hidden = true; return; }
  if (!$('urlDlg').hidden) { if (e.code === 'Escape') $('urlDlg').hidden = true; return; }
  if (!$('searchDlg').hidden) { if (e.code === 'Escape') $('searchDlg').hidden = true; return; }
  if (!$('listDlg').hidden) { if (e.code === 'Escape') $('listDlg').hidden = true; return; }
  if ((e.ctrlKey && e.code === 'KeyF') || (e.key === '/' && tag !== 'INPUT')) { e.preventDefault(); searchOpen(); return; }
  if (!$('syncDlg').hidden || tag === 'TEXTAREA' || (tag === 'INPUT' && e.target.type !== 'range')) {
    if (e.code === 'Escape') { $('syncDlg').hidden = true; e.target.blur(); }
    return;
  }
  if (sync) {
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) syncTap(); }
    else if (e.code === 'Backspace') { e.preventDefault(); syncUndo(); }
    else if (e.code === 'Escape') syncDone(false);
    return;
  }
  if (e.code === 'Space' && tag === 'BUTTON') return; // кнопку с фокусом клавиатуры пробел нажмёт сам
  const act = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), Space: toggle, PageDown: () => play(), PageUp: () => audio.pause(), ArrowUp: () => setVolume(settings.volume + 0.05), ArrowDown: () => setVolume(settings.volume - 0.05) }[e.code];
  if (!act) return;
  e.preventDefault();
  if (!e.repeat || e.code === 'ArrowUp' || e.code === 'ArrowDown') act();
});

// ==================== перенос: библиотека одним файлом .linea ====================
// первая строка — JSON с песнями, плейлистами и своими источниками ленты; дальше подряд сырые байты обложек, картинок
// и (по галочке) своих файлов. Без base64 файл не раздувается, а при открытии режется на куски без копий в памяти
const LIB_BLOBS = ['cover', 'bg', 'blob'];
const ownBytes = () => songs.reduce((n, s) => n + (!s.kind && s.blob ? s.blob.size : 0), 0);
const fmtBytes = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' ГБ' : Math.max(1, Math.round(b / 1e6)) + ' МБ');
function libExport(files) {
  const parts = [], recs = [];
  let at = 0;
  for (const s of songs) {
    const { img, imgUrl, imgPromise, bgUrl, vox, inst, wave, ...rec } = s;
    for (const k of LIB_BLOBS) {
      const b = rec[k];
      if (!(b instanceof Blob)) continue;
      if (!s.kind && !files) { delete rec[k]; continue; } // свои без файла: только слова и плейлисты — вдруг там тот же файл
      parts.push(b); rec[k] = { at, n: b.size, type: b.type }; at += b.size;
    }
    recs.push(rec);
  }
  return new Blob([JSON.stringify({ linea: 1, songs: recs, playlists, feedOwn: settings.feedOwn }), '\n', ...parts]);
}
async function libSave() {
  const name = `Linea-${new Date().toLocaleDateString('sv')}.linea`, blob = libExport($('expFiles').checked);
  if (!window.lnApp || !window.lnApp.saveFile) { // ПК: обычное «Сохранить как»
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 600000);
    return;
  }
  try {
    if (await window.lnApp.saveFile(name, blob, (p) => showLoading('Сохраняю библиотеку', name, p))) toast('Библиотека сохранена');
  } catch { toast('Не сохранилось'); } finally { $('loading').hidden = true; }
}
async function libImport(file) {
  let head = null, base = 0;
  try {
    for (let n = 1 << 20; ; n *= 4) { // заголовок — до первого перевода строки (в JSON их нет)
      const b = new Uint8Array(await file.slice(0, n).arrayBuffer()), i = b.indexOf(10);
      if (i < 0 && n < file.size) continue;
      head = JSON.parse(new TextDecoder().decode(i < 0 ? b : b.subarray(0, i)));
      base = i + 1;
      break;
    }
  } catch { head = null; }
  if (!head || head.linea !== 1 || !Array.isArray(head.songs)) { toast('Это не файл Linea'); return; }
  const ids = new Map(); // id в файле → id здесь
  let added = 0, lyr = 0, skip = 0;
  try {
    for (const [k, r] of head.songs.entries()) {
      if (!r || typeof r.id !== 'string' || typeof r.name !== 'string' || !netOk(r)) continue;
      if (!Array.isArray(r.lyrics)) delete r.lyrics;
      if (typeof r.plain !== 'string') delete r.plain;
      showLoading('Переношу библиотеку', r.name, k / head.songs.length);
      const have = songs.find((s) => sameSong(s, r));
      if (have) {
        ids.set(r.id, have.id);
        if (!lyricsOf(have) && !have.plain && (lyricsOf(r) || r.plain)) { for (const f of ['lyrics', 'plain', 'lyrOff', 'lyrAuto']) have[f] = r[f]; saveSong(have); lyr++; }
        continue;
      }
      for (const f of LIB_BLOBS) {
        const d = r[f];
        if (d && d.n >= 0 && d.at >= 0) r[f] = file.slice(base + d.at, base + d.at + d.n, String(d.type || '')); else delete r[f];
      }
      if (!r.kind && !r.blob) { skip++; continue; } // свой без файла: играть нечему
      r.added = Number(r.added) || Date.now();
      if (!(await DB.put(r))) { toast('Не сохранилось в базу'); break; }
      songs.push(r); ids.set(r.id, r.id); added++;
    }
  } finally { $('loading').hidden = true; }
  for (const p of Array.isArray(head.playlists) ? head.playlists : []) {
    if (!p || !Array.isArray(p.ids)) continue;
    const list = p.ids.map((i) => ids.get(i)).filter(Boolean), mine = playlists.find((x) => x.id === p.id || x.name === p.name);
    if (mine) { for (const i of list) if (!mine.ids.includes(i)) mine.ids.push(i); } else if (list.length) playlists.push({ id: String(p.id), name: String(p.name || 'Плейлист').slice(0, 60), ids: [...new Set(list)] });
  }
  for (const o of Array.isArray(head.feedOwn) ? head.feedOwn : []) {
    if (o && /^https:\/\//.test(o.url) && !settings.feedOwn.some((x) => x.url === o.url)) settings.feedOwn.push({ id: String(o.id), name: String(o.name || '').slice(0, 30), url: o.url });
  }
  songs.sort((a, b) => b.added - a.added);
  savePls(); saveSettings(); renderPls(); renderSongs(); renderFeedSrc(); renderBgDlg();
  const said = [added && `Добавлено: ${plural(added)}`, lyr && `Слова дописаны: ${lyr}`, skip && `Свои без файла пропущены: ${skip}`].filter(Boolean);
  toast(!said.length ? 'Всё это здесь уже есть' : added || lyr ? said.join('. ') : said[0] + '. Сохрани с галочкой «Вместе со своими файлами»');
}
$('expBtn').addEventListener('click', libSave);
$('impBtn').addEventListener('click', () => $('impFile').click());
$('impFile').addEventListener('change', (e) => { if (e.target.files[0]) libImport(e.target.files[0]); e.target.value = ''; });
if (window.lnApp && window.lnApp.mobile) $('impFile').removeAttribute('accept'); // Android не знает тип .linea и не показал бы файл

// ==================== Last.fm: отмечать прослушанное ====================
// ключ и секрет — свои, с last.fm/api/account/create, хранятся только здесь. Что не ушло (нет сети) — ждёт в очереди
const FM = 'https://ws.audioscrobbler.com/2.0/';
const fmQ = store.get('ln.fmq', []);
let fmT = null, fmBusy = false;
async function fmCall(method, params, post) {
  const p = { ...params, method, api_key: settings.fmKey };
  if (post) p.sk = settings.fmSk;
  p.api_sig = fmSig(p, settings.fmSecret);
  const body = new URLSearchParams({ ...p, format: 'json' });
  const r = await fetch(post ? FM : `${FM}?${body}`, post ? { method: 'POST', body } : undefined);
  const j = await r.json().catch(() => null);
  if (!j || j.error) throw Object.assign(new Error((j && j.message) || 'Last.fm не ответил'), { code: j && j.error });
  return j;
}
function fmRender() {
  $('fmKey').value = settings.fmKey || ''; $('fmSecret').value = settings.fmSecret || '';
  $('fmIn').hidden = !!settings.fmSk;
  $('fmState').textContent = settings.fmSk ? `Подключено: ${settings.fmUser}` : '';
  $('fmBtn').textContent = settings.fmSk ? 'Выйти' : 'Войти';
}
async function fmLogin() {
  settings.fmKey = $('fmKey').value.trim(); settings.fmSecret = $('fmSecret').value.trim(); saveSettings();
  if (!settings.fmKey || !settings.fmSecret) { toast('Вставь API key и Shared secret'); return; }
  let token = '';
  try { token = (await fmCall('auth.getToken', {})).token; } catch (e) { toast(e.code ? 'Last.fm не принял ключ или секрет' : 'Last.fm не ответил'); return; }
  window.open(`https://www.last.fm/api/auth/?api_key=${encodeURIComponent(settings.fmKey)}&token=${encodeURIComponent(token)}`, '_blank');
  $('fmState').textContent = 'Разреши доступ на странице Last.fm — Linea подождёт';
  for (let k = 0; k < 100; k++) { // до 5 минут
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const { session } = await fmCall('auth.getSession', { token });
      Object.assign(settings, { fmSk: session.key, fmUser: session.name }); saveSettings();
      fmRender(); toast('Last.fm подключён'); fmFlush();
      return;
    } catch (e) { if (e.code !== 14) break; } // 14 — ещё не разрешили
  }
  fmRender();
}
async function fmFlush() {
  if (!settings.fmSk || fmBusy || !fmQ.length) return;
  fmBusy = true;
  try {
    while (fmQ.length) { // по 50 за раз — больше Last.fm не берёт
      const part = fmQ.slice(0, 50), p = {};
      part.forEach((x, i) => Object.assign(p, { [`artist[${i}]`]: x.a, [`track[${i}]`]: x.t, [`timestamp[${i}]`]: x.ts, [`duration[${i}]`]: x.d }));
      await fmCall('track.scrobble', p, true);
      fmQ.splice(0, part.length); store.set('ln.fmq', fmQ);
    }
  } catch (e) {
    if (e.code === 9) { settings.fmSk = ''; saveSettings(); fmRender(); toast('Last.fm: войди заново'); } // доступ отозвали
  } finally { fmBusy = false; }
}
// время слушания копим сами: перемотка вперёд не в счёт
function fmNew(song) { fmT = { s: song, at: -1, got: 0, ts: 0, done: false }; }
const fmDur = () => Math.round(audio.duration > 0 && isFinite(audio.duration) ? audio.duration : (cur.duration || 0) / 1000);
onDeck('timeupdate', () => {
  if (!settings.fmSk || !fmT || fmT.s !== cur || !cur.artist || audio.paused) return;
  const t = audio.currentTime, dur = fmDur();
  if (fmT.done && t < 1 && fmT.at > 5) fmNew(cur); // песня пошла на повтор — новое прослушивание
  if (!fmT.ts) { // начали слушать — «сейчас играет» в профиле
    fmT.ts = Math.round(Date.now() / 1000);
    fmCall('track.updateNowPlaying', { artist: cur.artist, track: cur.name, ...(dur ? { duration: dur } : {}) }, true).catch(() => {});
  }
  if (fmT.at >= 0 && t > fmT.at && t - fmT.at < 2) fmT.got += t - fmT.at;
  fmT.at = t;
  if (fmT.done || fmT.got < fmNeed(dur)) return;
  fmT.done = true;
  fmQ.push({ a: cur.artist, t: cur.name, ts: fmT.ts, d: dur });
  if (fmQ.length > 2000) fmQ.splice(0, fmQ.length - 2000);
  store.set('ln.fmq', fmQ);
  fmFlush();
});
$('fmBtn').addEventListener('click', () => {
  if (!settings.fmSk) { fmLogin(); return; }
  settings.fmSk = settings.fmUser = ''; saveSettings(); fmRender();
});
addEventListener('online', fmFlush);
setTimeout(fmFlush, 15000);


// Rust tray: the original track keeps playing when hidden, but real Exit
// remembers its local track and exact position without autoplay on restart.
const trayPosition=()=>{try{
  if(!window.lnApp?.tauriPreview||!cur||cur.kind||document.body.classList.contains('ln-colonized'))return;
  const t=Number(audio.currentTime);if(Number.isFinite(t)&&t>=0)store.set('ln.trayPosition',{id:cur.id,time:t});
}catch{}};
if(window.lnApp?.tauriPreview){
 let lastSave=0;
 onDeck('timeupdate',()=>{if(performance.now()-lastSave>2000){lastSave=performance.now();trayPosition();}});
 onDeck('seeked',trayPosition);onDeck('pause',trayPosition);
 addEventListener('pagehide',trayPosition);
 window.lnApp.onTrayExit?.(()=>{lnStats.flush();trayPosition();saveSettings();window.lnApp.trayExitReady?.().catch(()=>{});});
}
// Optional 3D view uses the existing playback engine; it never starts a second audio stream.
window.lnCoverFlow=LnCoverFlow.create({
  stage:$('stage'),host:$('coverFlow'),art:songImage,
  canSelect:()=>!sync&&!document.body.classList.contains('ln-colonized'),
  browse:song=>{cfFocus=song;refreshCoverFlow();},
  select:song=>{
    if(!song)return;
    if(song===cur){toggle();return;}
    ctx=window.scDesktopActive?.()?view:($('cfLibrary').value||'all');
    const n=manualQueue.findIndex(s=>s.id===song.id);if(n>=0)manualQueue.splice(n,1);
    pushHist();load(song,true);
  },
  menu:(song,x,y)=>songMenu(song,x,y)
});
$('cfLibrary').addEventListener('change',()=>{settings.cfLibrary=$('cfLibrary').value;saveSettings();cfFocus=null;refreshCoverFlow();});
$('cfFind').addEventListener('input',()=>{cfFocus=null;refreshCoverFlow();});
$('cfAdd').addEventListener('click',()=>$('file').click());
$('cfLink').addEventListener('click',()=>$('urlBtn').click());
refreshCoverFlow();
// ==================== старт ====================
(async () => {
  setVolume(settings.volume);
  decks.forEach((d) => { d.defaultPlaybackRate = d.playbackRate = SPEEDS[settings.speed || 0][0]; });
  if (window.lnApp && window.lnApp.globalKeys) setGlobalKeys(settings.globalKeys !== false, true);
  ovApply();
  bgImgs = (await DB.bgs.all()).sort((a, b) => a.added - b.added).map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }));
  applyBg();
  songs.push(...(await DB.all()).filter(r=>!songs.some(s=>s.id===r.id)).sort((a, b) => b.added - a.added));
  resolveLibraryReady();
  renderPls();
  renderSongs();
  const playable = window.lnApp?.bridgeUrl ? songs : songs.filter((s) => !s.kind);
  const last = playable.find((s) => s.id === store.get('ln.last', '')) || playable[0];
  if (last) {
    const resume=window.lnApp?.tauriPreview?store.get('ln.trayPosition',null):null;
    load(last,false).then(()=>{
      if(!resume||resume.id!==last.id||last.kind||cur!==last||!Number.isFinite(resume.time)||resume.time<=0)return;
      const deck=audio,generation=loadGeneration;
      const restore=()=>{if(cur===last&&audio===deck&&loadGeneration===generation&&Number.isFinite(deck.duration)&&deck.duration>0){deck.currentTime=Math.min(resume.time,Math.max(0,deck.duration-0.15));}};
      if(deck.readyState>=1)restore();else deck.addEventListener('loadedmetadata',restore,{once:true});
    }).catch(console.warn);
  } else showSong();
  requestAnimationFrame(frame);
})();
