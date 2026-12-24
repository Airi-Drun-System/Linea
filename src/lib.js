'use strict';
// чистые помощники без DOM: их же проверяет test/lib.test.js
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const fmtDur = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const cleanName = (n) => n.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim() || 'Без названия';

// слова в формате .lrc: [мм:сс.сс] строка; несколько меток на строке и [offset:] тоже понимаем
function parseLRC(textIn) {
  const source=String(textIn||''), lines=[];
  const offsets=[...source.matchAll(/^\s*\[offset:\s*([+-]?\d+)\]/gim)];
  const offset=offsets.length?Number(offsets.at(-1)[1]):0;
  const ms=m=>(Number(m[1])*60+Number(m[2]))*1000+(m[3]?Number(m[3])*1000/Math.pow(10,m[3].length):0);
  for(const raw of source.split(/\r?\n/)){
    const tags=[...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if(!tags.length)continue;
    const body=raw.replace(/\[[^\]]*\]/g,'');
    const text=body.replace(/<[^>]*>/g,'').trim();
    const inline=[...body.matchAll(/<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g)];
    let words=[];
    if(inline.length){
      const prefix=body.slice(0,inline[0].index).replace(/<[^>]*>/g,'').trim();
      if(prefix)words.push({t:ms(tags[0]),text:prefix});
      inline.forEach((m,i)=>{const chunk=body.slice(m.index+m[0].length,i+1<inline.length?inline[i+1].index:body.length).replace(/<[^>]*>/g,'').trim();if(chunk)words.push({t:ms(m),text:chunk});});
      if(!words.length||words.some((w,i)=>w.t<ms(tags[0])||(i>0&&w.t<words[i-1].t)))words=[];
    }
    for(const m of tags){
      const t=ms(m)-offset, line={t,text};
      if(words.length)line.words=words.map(w=>({text:w.text,t:w.t+ms(m)-ms(tags[0])-offset}));
      lines.push(line);
    }
  }
  return lines.sort((a,b)=>a.t-b.t);
}
function lineAt(lines,t){
  let lo=0,hi=lines.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(lines[mid].t<=t)lo=mid+1;else hi=mid;}
  return lo-1;
}
// Estimated karaoke progress for line-only LRC: consume text in reading order,
 // independently of visual wrapping. Real word timings remain separate.
function lyricWordProgress(weights, progress) {
  const lengths=weights.map(w=>Math.max(1,Number(w)||1));
  const total=lengths.reduce((sum,w)=>sum+w,0);
  let remaining=Math.max(0,Math.min(1,Number(progress)||0))*total;
  return lengths.map(w=>{const fill=Math.max(0,Math.min(1,remaining/w));remaining-=w;return fill;});
}
// правка текста строки: новые слова раскладываются по времени старых, между ними — плавно
function retextLine(line, text, endT) {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  const old = (line.words && line.words.length ? line.words : [{ t: line.t }]).map((w) => w.t);
  const ends = [...old, Math.max(old[old.length - 1] + 300, endT || old[old.length - 1] + 3000)];
  const words = parts.map((p, k) => {
    const x = (k * old.length) / parts.length, i = Math.floor(x);
    return { t: Math.round(ends[i] + (ends[i + 1] - ends[i]) * (x - i)), text: p };
  });
  return { t: line.t, text: parts.join(' '), words, ...(line.estimatedWords || !line.words?.length || line.words.length!==parts.length ? {estimatedWords:true} : {}) };
}
// волна для полосы перемотки: n столбиков по громкости, 0..1
function peaks(data, n) {
  const out = new Array(n).fill(0), step = data.length / n;
  for (let k = 0; k < n; k++) {
    let s = 0, c = 0;
    for (let i = Math.floor(k * step), e = Math.min(data.length, Math.floor((k + 1) * step)); i < e; i += 4) { s += data[i] * data[i]; c++; }
    out[k] = c ? Math.sqrt(s / c) : 0;
  }
  const max = Math.max(...out) || 1;
  return out.map((v) => Math.round((v / max) * 100) / 100);
}
// авторазметка, шаг 1: огибающая голоса кадрами по 50 мс в полосе 300–3400 Гц. Берём среднее L·R, а не громкость:
// голос обычно посередине, а широкие гитары, подклады и хвосты эха в каналах разные и в произведении гасятся
function voiceEnv(L, R, rate) {
  const band = (x) => {
    const y = new Float32Array(x);
    for (const [f0, hp] of [[300, 1], [300, 1], [3400, 0]]) {
      const w = (2 * Math.PI * f0) / rate, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2;
      const k = (hp ? 1 + c : 1 - c) / 2 / (1 + al), b1 = hp ? -2 * k : 2 * k, a1 = (-2 * c) / (1 + al), a2 = (1 - al) / (1 + al);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < y.length; i++) { const v = k * (y[i] + x2) + b1 * x1 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = y[i] = v; }
    }
    return y;
  };
  const a = band(L), b = R ? band(R) : a, n = Math.round(rate / 20), env = new Float32Array(Math.floor(a.length / n));
  for (let f = 0; f < env.length; f++) {
    let s = 0;
    for (let i = f * n; i < (f + 1) * n; i++) s += a[i] * b[i];
    env[f] = Math.sqrt(Math.max(0, s / n));
  }
  return env;
}
// шаг 2: строки текста встают туда, где поют. Время без голоса (вступление, паузы) выкидываем, остальное делим
// между строками: длина строки — по числу слогов, начало — лучше сразу после паузы. Лучшую раскладку ищем перебором
// с запоминанием (для каждой строки и каждого возможного начала — цена лучшей раскладки всего, что до неё)
function autoLyrics(env, plain) {
  const lines = String(plain || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !/^\[.*\]$/.test(x)); // [Припев] не поют
  const n = lines.length, F = env.length;
  if (!n) return [];
  const db = Array.from(env, (v) => 20 * Math.log10(v + 1e-6)), q = [...db].sort((x, y) => x - y);
  // фраза — громче середины между тихим и громким. В паузах L·R бывает почти нулём, поэтому «тихое» — не ниже
  // громкого минус 30 дБ, иначе порог упадёт и пением станет любой шорох. Провалы между слогами короче 250 мс не пауза
  const hi = q[Math.floor(F * 0.8)], lo = Math.max(q[Math.floor(F * 0.2)], hi - 30);
  let seg = [];
  if (hi - lo > 3) {
    for (let f = 0; f < F; f++) {
      if (db[f] <= (lo + hi) / 2) continue;
      const s = seg[seg.length - 1];
      if (s && f - s[1] < 5) s[1] = f + 1; else seg.push([f, f + 1]);
    }
  }
  seg = seg.filter(([a, b]) => b - a >= 5);
  if (!seg.length) seg = [[0, F]]; // громкость ровная — пауз не найти, тогда поровну на всю песню
  // возможные начала строк — каждые полсекунды внутри фраз: поющее время u (паузы выкинуты), кадр, сразу ли после паузы
  const u = [], fr = [], on = [], g = Math.max(1, Math.min(10, Math.floor(F / n)));
  let U = 0;
  for (const [a, b] of seg) { for (let f = a; f < b; f += g) { u.push(U + f - a); fr.push(f); on.push(f === a ? 0 : 1); } U += b - a; }
  const syl = lines.map((x) => (x.match(/[aeiouyæøåäöüÿéèêëáàâíìîïóòôõúùûаеёиоуыэюяіїє]+/gi) || []).length || x.replace(/\s/g, '').length);
  const all = syl.reduce((s, x) => s + x, 0), C = u.length;
  // цена длины: квадрат ошибки в долях ожидаемой; если строка намного длиннее, дальше проигрыш — это дешевле
  const len = (x, e, avg) => { const r = (x - e) / e; return r < 0 ? r * r : Math.min(r * r, 1 + (0.1 * (x - e)) / avg); };
  let best = null;
  // часть «поющего» времени может оказаться гитарой, поэтому темп пробуем и чуть быстрее
  for (const k of [1, 0.85, 0.7]) {
    const avg = (U * k) / n, back = [];
    let cost = Float64Array.from(u, (x, c) => on[c] + (0.2 * x) / avg); // первая строка может пропустить вступление
    for (let i = 1; i < n; i++) {
      const e = (syl[i - 1] / all) * U * k, nc = new Float64Array(C), bk = new Int32Array(C);
      // начала дальше 3e: там цена растёт с длиной линейно, лучшее из них — бегущий минимум, без перебора
      let j = 0, fm = Infinity, fp = 0;
      for (let c = 0; c < C; c++) {
        for (; j < c && u[c] - u[j] > Math.max(3 * e, g); j++) { const v = cost[j] - (0.1 * u[j]) / avg; if (v < fm) { fm = v; fp = j; } }
        let m = fm + 1 + (0.1 * (u[c] - e)) / avg, b = fp;
        for (let p = j; p < c; p++) { const x = u[c] - u[p], v = x < g ? Infinity : cost[p] + len(x, e, avg); if (v < m) { m = v; b = p; } }
        nc[c] = m + on[c];
        bk[c] = b;
      }
      back.push(bk);
      cost = nc;
    }
    let c = 0, v = Infinity;
    cost.forEach((x, j) => { const y = x + len(U - u[j], (syl[n - 1] / all) * U * k, avg); if (y < v) { v = y; c = j; } });
    if (v < Infinity && (!best || v < best.v)) { const idx = [c]; for (let i = n - 2; i >= 0; i--) idx.unshift(back[i][idx[0]]); best = { v, idx }; }
  }
  // строк больше, чем полсекунд с голосом, — просто поровну
  const at = best ? best.idx.map((c) => fr[c]) : lines.map((_, i) => (i * F) / n);
  return lines.map((text, i) => ({ t: Math.max(0, Math.round(at[i] * 50 - 100)), text })); // чуть раньше голоса, как при разметке пробелом
}
// громкость песни для выравнивания, [rms, пик] в дБ: средняя по блокам 0.4 с без тишины и тихих мест
// (вступления, затухания) — как в стандарте EBU R128, только без частотной поправки
function loudness(L, R, rate) {
  const n = Math.round(rate * 0.4), ms = [], db = (x) => 10 * Math.log10(x);
  let peak = 0;
  for (let i = 0; i + n <= L.length; i += n) {
    let s = 0;
    for (let k = i; k < i + n; k++) { const a = L[k], b = R ? R[k] : a; s += a * a + b * b; peak = Math.max(peak, Math.abs(a), Math.abs(b)); }
    ms.push(s / (2 * n));
  }
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const loud = ms.filter((x) => db(x) > -70), gated = loud.filter((x) => db(x) > db(mean(loud)) - 10);
  return [gated.length ? Math.round(db(mean(gated)) * 10) / 10 : -70, Math.round(20 * Math.log10(peak || 1e-9) * 10) / 10];
}
// сколько дБ добавить песне: тянем к −14 дБ; тише чем на 12 дБ не делаем, а громче — только пока пики не упрутся
// в потолок (пик меряем на 8 кГц, он чуть занижен — отсюда запас 2 дБ)
const normDb = (rms, peak) => Math.max(-12, Math.min(-14 - rms, 6, Math.max(0, -2 - peak)));

// Per-track K-weighted integrated loudness, using BS.1770's two biquads,
// 400 ms blocks / 100 ms hops and -70 LUFS / relative -10 LU gating.
// Decoded/resampled PCM sample peak only (not a certified true-peak meter).
const LOUDNESS_VERSION = 2;
function createLoudnessMeter(rate, channelCount) {
  if (!Number.isFinite(rate) || rate < 16000 || rate > 192000 ||
      !Number.isInteger(channelCount) || channelCount < 1 || channelCount > 2) return null;
  // De Man coefficients reproduce the published 48 kHz K-weighting response
  // and adapt its shelf/high-pass for a different analysis sample rate.
  const shelfK = Math.tan(Math.PI * 1681.974450955533 / rate), shelfQ = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  const sa = 1 + shelfK / shelfQ + shelfK * shelfK;
  const shelf = [(vh + vb * shelfK / shelfQ + shelfK*shelfK) / sa,
    2 * (shelfK*shelfK - vh) / sa,
    (vh - vb * shelfK / shelfQ + shelfK*shelfK) / sa,
    2 * (shelfK*shelfK - 1) / sa, (1 - shelfK / shelfQ + shelfK*shelfK) / sa];
  const hpK = Math.tan(Math.PI * 38.13547087602444 / rate), hpQ = 0.5003270373238773;
  const ha = 1 + hpK / hpQ + hpK*hpK;
  const hp = [1, -2, 1, 2 * (hpK*hpK - 1) / ha, (1 - hpK / hpQ + hpK*hpK) / ha];
  // Transposed direct form II: persistent filter state across yielded chunks.
  const filter = ([b0,b1,b2,a1,a2]) => {
    let z1 = 0, z2 = 0;
    return (x) => { const y = b0*x + z1; z1 = b1*x - a1*y + z2; z2 = b2*x - a2*y; return y; };
  };
  const stages = Array.from({length: channelCount}, () => [filter(shelf), filter(hp)]);
  const hop = Math.round(rate * .1), ring = new Float64Array(4), blocks = [];
  let peak = 0, hopE = 0, hopN = 0, ringAt = 0, hops = 0, totalE = 0, frames = 0, invalid = false;
  const db = e => e > 0 ? -0.691 + 10*Math.log10(e) : -Infinity;
  return {
    push(channels, start = 0, end = channels?.[0]?.length) {
      if (invalid || !Array.isArray(channels) || channels.length !== channelCount ||
          !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start ||
          channels.some(c => !c || end > c.length)) { invalid = true; return false; }
      for (let i=start; i<end; i++) {
        let energy = 0;
        for (let c=0; c<channelCount; c++) {
          const x = channels[c][i];
          if (!Number.isFinite(x)) { invalid = true; return false; }
          peak = Math.max(peak, Math.abs(x));
          const y = stages[c][1](stages[c][0](x));
          energy += y*y;
        }
        if (!Number.isFinite(energy)) { invalid = true; return false; }
        totalE += energy; frames++; hopE += energy;
        if (++hopN === hop) {
          ring[ringAt] = hopE; ringAt = (ringAt + 1) % 4; hops++;
          if (hops >= 4) blocks.push((ring[0]+ring[1]+ring[2]+ring[3])/(4*hop));
          hopE = 0; hopN = 0;
        }
      }
      return true;
    },
    finish() {
      if (invalid || !frames || !Number.isFinite(totalE)) return null;
      const all = blocks.length ? blocks : [totalE/frames]; // sub-400 ms clip approximation
      const absolute = all.filter(e => db(e) >= -70);
      const mean = a => a.reduce((sum,e) => sum+e,0)/a.length;
      const relative = absolute.length ? db(mean(absolute)) - 10 : -Infinity;
      const gated = absolute.filter(e => db(e) >= relative);
      return {v:LOUDNESS_VERSION, rate,
        lufs:gated.length ? Math.round(db(mean(gated))*100)/100 : null,
        // Round UP, not nearest, because this is a safety ceiling estimate.
        peakDb:peak > 0 ? Math.max(-240,Math.ceil(20*Math.log10(peak)*100)/100) : null};
    },
  };
}
function loudV2Valid(song) {
  const m=song?.loudV2;
  return !!(m && m.v===LOUDNESS_VERSION && Number.isFinite(m.rate) && m.rate>=16000 && m.rate<=192000 &&
    (m.lufs===null || Number.isFinite(m.lufs) && m.lufs>=-70.01 && m.lufs<=24) &&
    (m.peakDb===null || Number.isFinite(m.peakDb) && m.peakDb>=-240 && m.peakDb<=24) &&
    (m.lufs===null || m.peakDb!==null) &&
    Number.isFinite(m.bytes) && m.bytes>0 && m.bytes===song.blob?.size);
}
function songPeakDb(song) {
  if (!song || song.kind) return null;
  if (loudV2Valid(song)) return song.loudV2.peakDb;
  const peak=song.loud?.[1];
  return Number.isFinite(peak) && peak>-179 && peak<=24 ? peak : null;
}
function songNormDb(song, enabled=true) {
  if (!enabled || !song || song.kind) return 0;
  if (loudV2Valid(song)) {
    const {lufs,peakDb}=song.loudV2;
    if (lufs===null) return peakDb===null ? 0 : Math.min(0,-2-peakDb);
    // Preserve dynamics; never boost silence, and allow at most 6 dB gain.
    // The 2 dB sample-peak margin is conservative but not true-peak limiting.
    return Math.min(Math.max(-24,Math.min(6,-14-lufs)), -2-peakDb);
  }
  // Older cache is an unweighted low-rate RMS estimate only. Keep previous
  // playback until the selected song has been remeasured, without reimporting.
  const old=song.loud;
  if (!Array.isArray(old) || !Number.isFinite(old[0]) || !Number.isFinite(old[1]) ||
      old[0]<=-70 || old[0]>24 || old[1]<=-179 || old[1]>24) return 0;
  return Math.min(normDb(...old),-2-old[1]);
}

// ссылка → что это: видео/плейлист YouTube, трек/плейлист SoundCloud или прямая ссылка на файл
function parseNetUrl(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.replace(/^(www\.|m\.|music\.)/, ''), seg = u.pathname.split('/').filter(Boolean);
  if (h === 'youtu.be' || h === 'youtube.com') {
    const v = h === 'youtu.be' ? seg[0] : u.searchParams.get('v') || (/^(shorts|embed|live)$/.test(seg[0] || '') ? seg[1] : '');
    const list = u.searchParams.get('list');
    if (list && (!v || u.pathname === '/playlist')) return { kind: 'yt', list };
    return /^[\w-]{11}$/.test(v || '') ? { kind: 'yt', vid: v } : null;
  }
  if (h === 'on.soundcloud.com') return { kind: 'sc', short: true, url: u.href };
  if (h === 'soundcloud.com' && seg.length) {
    const url = `https://soundcloud.com/${seg.join('/')}`;
    const list = seg.length === 1 || ['sets', 'likes', 'tracks', 'albums', 'reposts', 'popular-tracks'].includes(seg[1]);
    return list ? { kind: 'sc', list: true, url } : { kind: 'sc', url };
  }
  if (/\.(mp3|ogg|wav|flac|m4a|opus|aac|mp4|webm)$/i.test(u.pathname)) return { kind: 'file', url: u.href };
  return null;
}
// «Исполнитель - Песня (Official Video)» → { name, artist }; без тире исполнитель — автор канала
function splitTitle(title, author) {
  const junk = /\s*[([](official\s*)?(music\s*|lyrics?\s*|audio\s*|hd\s*|4k\s*|mv\s*|video\s*|visuali[sz]er\s*|клип\s*|премьера\s*)+[)\]]/gi;
  let t = String(title || '').replace(junk, '').trim();
  let a = String(author || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').replace(/\s*official$/i, '').trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) { a = m[1].trim(); t = m[2].trim(); } else if (a && t.endsWith(' by ' + a)) t = t.slice(0, -(' by ' + a).length);
  return { name: t || 'Без названия', artist: a };
}
// слова с таймингами из lrclib.net; getJson(url) → объект или null (404). Общая для ПК и телефона
// Query only public search pages, never scrape third-party lyric pages.
function lyricsSearchUrl(site, query) {
  const targets = { all: '', genius: 'site:genius.com', musixmatch: 'site:musixmatch.com', azlyrics: 'site:azlyrics.com', ru: 'текст песни', lrc: 'LRC' };
  if (!Object.hasOwn(targets, site)) return null;
  const q = String(query || '').trim().slice(0,400);
  if (!q) return null;
  return 'https://www.google.com/search?q=' + encodeURIComponent([q, site === 'ru' ? '' : 'lyrics', targets[site]].filter(Boolean).join(' '));
}
function lyricsClean(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function lyricsTitle(s) {
  return String(s || '').replace(/\.(mp3|flac|wav|m4a|ogg|opus|mp4)$/i,'')
    .replace(/[_]+/g,' ')
    .replace(/\s*[([](?:official(?: music)? video|official audio|lyrics?|lyric video|sped up|slowed(?:\s*\+\s*reverb)?|remaster(?:ed)?(?:\s*\d{4})?|audio|hq|hd)[)\]]/gi,' ')
    .replace(/\s+(?:official music video|official audio|lyrics video|sped up|slowed reverb)$/i,'').replace(/\s+/g,' ').trim();
}
async function lrclibFind(getJson,q){
  q=q||{};
  const raw=String(q.title||'').slice(0,200).trim(),artist=String(q.artist||'').slice(0,200).trim();
  const duration=Math.max(0,Math.round(Number(q.duration)||0)),title=lyricsTitle(raw)||raw;
  if(!title||(!artist&&!q.loose))return null;
  const enc=encodeURIComponent,fetchSafe=async url=>{try{return await getJson(url);}catch{return null;}};
  const titleKey=lyricsClean(title),artistKey=lyricsClean(artist);
  const version=s=>(String(s||'').toLowerCase().match(/slowed|sped[ -]?up|nightcore|remix|live|acoustic|instrumental|karaoke|remaster/g)||[]).sort().join('|');
  const match=x=>x&&x.trackName&&x.artistName&&lyricsClean(lyricsTitle(x.trackName))===titleKey&&(!artistKey||lyricsClean(x.artistName)===artistKey);
  const near=x=>duration>0&&Number(x.duration)>0&&Math.abs(Number(x.duration)-duration)<=5;
  const synced=x=>x.syncedLyrics&&near(x)&&version(raw)===version(x.trackName);
  const dist=x=>duration?Math.abs(Number(x.duration||0)-duration):Infinity;
  let rows=[];
  if(artist){
    const exact=await fetchSafe('https://lrclib.net/api/get?track_name='+enc(title)+'&artist_name='+enc(artist)+(duration?'&duration='+duration:''));
    if(match(exact)&&synced(exact))return {synced:exact.syncedLyrics};
    if(match(exact))rows.push(exact);
  }
  const queries=[artist?'track_name='+enc(title)+'&artist_name='+enc(artist):'q='+enc(title),'q='+enc([artist,title].filter(Boolean).join(' '))];
  for(const query of [...new Set(queries)]){
    const list=await fetchSafe('https://lrclib.net/api/search?'+query);
    if(Array.isArray(list))rows.push(...list.filter(match));
  }
  if(!artistKey&&new Set(rows.map(x=>lyricsClean(x.artistName))).size!==1)return null;
  rows.sort((a,b)=>dist(a)-dist(b));
  const best=rows.find(synced);
  if(best)return {synced:best.syncedLyrics};
  if(q.loose&&artistKey){const plain=rows.find(x=>x.plainLyrics);if(plain)return {plain:plain.plainLyrics};}
  return null;
}
// слабые устройства: кадры копим окнами по 2 с; если в двух окнах подряд больше половины кадров дольше 22 мс
// (меньше 45 в секунду) — пора упрощать картинку. Половина, а не среднее: одна заминка (декодируем файл) — не тормоза.
// Промежутки от секунды (окно свёрнуто, телефон спит) не считаем вовсе
function fpsSlow(w, dt) {
  if (!(dt > 0 && dt < 1000)) return false;
  w.t += dt; w.n++;
  if (dt > 22.2) w.s++;
  if (w.t < 2000) return false;
  w.bad = w.s * 2 > w.n ? w.bad + 1 : 0;
  w.t = w.n = w.s = 0;
  if (w.bad < 2) return false;
  w.bad = 0;
  return true;
}
// MD5 для подписи запросов Last.fm (в браузере своего нет): строка в UTF-8 → 32 hex-символа
function md5(str) {
  const b = new TextEncoder().encode(str), n = ((b.length + 8) >> 6) + 1, w = new Uint32Array(n * 16);
  for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << ((i % 4) * 8);
  w[b.length >> 2] |= 0x80 << ((b.length % 4) * 8);
  w[n * 16 - 2] = b.length * 8;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < w.length; o += 16) {
    let [A, B, C, D] = h;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const F = r === 0 ? (B & C) | (~B & D) : r === 1 ? (D & B) | (~D & C) : r === 2 ? B ^ C ^ D : C ^ (B | ~D);
      const g = r === 0 ? i : r === 1 ? (5 * i + 1) % 16 : r === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const s = S[r * 4 + (i % 4)], x = (A + F + K[i] + w[o + g]) | 0;
      [A, D, C] = [D, C, B];
      B = (B + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
  }
  return h.map((v) => [0, 8, 16, 24].map((k) => ((v >>> k) & 255).toString(16).padStart(2, '0')).join('')).join('');
}
// подпись Last.fm: параметры по алфавиту «имязначение» подряд, в конце секрет (format в подпись не входит)
const fmSig = (p, secret) => md5(Object.keys(p).sort().map((k) => k + p[k]).join('') + secret);
// когда отмечать прослушанное (правило Last.fm): треки длиннее 30 с — после половины или 4 минут, что раньше
const fmNeed = (dur) => (dur > 30 ? Math.min(dur / 2, 240) : Infinity);
// перенос .linea: свой файл на другом устройстве получает другой id (в нём дата файла), поэтому дубль узнаём
// и по названию, исполнителю и длине; песни по ссылке пускаем только с настоящим адресом YouTube или SoundCloud
const sameSong = (a, b) => a.id === b.id || (!a.kind && !b.kind && a.name === b.name && (a.artist || '') === (b.artist || '') && Math.abs((a.duration || 0) - (b.duration || 0)) < 1500);
const netOk = (r) => (r.kind === 'yt' ? /^[\w-]{11}$/.test(r.vid) : r.kind === 'sc' ? /^https:\/\/([a-z0-9-]+\.)?soundcloud\.com\//.test(r.url) : !r.kind);

const catalogUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s||''));
function catalogUrl(kind,query,offset=0){
  if(!['recording','artist','release-group'].includes(kind))return null;
  query=String(query||'').trim().slice(0,1800);
  if(!query)return null;
  const u=new URL('https://musicbrainz.org/ws/2/'+kind);
  u.searchParams.set('query',query);u.searchParams.set('fmt','json');u.searchParams.set('limit','25');
  u.searchParams.set('offset',String(Math.max(0,Math.min(500,Math.floor(Number(offset)||0)))));
  return u.href;
}
function catalogRadioUrl(id){
  if(!catalogUuid(id))return null;
  return 'https://api.listenbrainz.org/1/lb-radio/artist/'+id+'?mode=medium&max_similar_artists=8&max_recordings_per_artist=2&pop_begin=0&pop_end=100';
}
function catalogAllowed(raw){
  try{
    if(typeof raw!=='string'||raw.length>5000)return false;
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return false;
    if(u.hostname==='musicbrainz.org')return /^\/ws\/2\/(recording|artist|release-group)$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>['query','fmt','limit','offset'].includes(k))&&u.searchParams.get('fmt')==='json'&&Number(u.searchParams.get('limit'))<=25&&Number(u.searchParams.get('offset'))<=500;
    if(u.hostname==='api.listenbrainz.org')return u.pathname.startsWith('/1/lb-radio/artist/')&&catalogUuid(u.pathname.slice('/1/lb-radio/artist/'.length))&&u.search==='?mode=medium&max_similar_artists=8&max_recordings_per_artist=2&pop_begin=0&pop_end=100';
    return false;
  }catch{return false;}
}
function catalogParse(kind,data){
  const key={recording:'recordings',artist:'artists','release-group':'release-groups'}[kind],rows=Array.isArray(data?.[key])?data[key]:[];
  const result=[],ids=new Set();
  for(const x of rows){
    if(!catalogUuid(x?.id)||ids.has(x.id))continue;
    const title=String(x.title||x.name||'').slice(0,300);
    if(!title)continue;
    const credits=Array.isArray(x['artist-credit'])?x['artist-credit']:[];
    const artist=credits.map(a=>String(a.name||a.artist?.name||'')+String(a.joinphrase||'')).join('').slice(0,300);
    result.push({id:x.id,kind,title,artist,artistId:catalogUuid(credits[0]?.artist?.id)?credits[0].artist.id:null,album:String(x.releases?.[0]?.title||'').slice(0,200),detail:String(x.disambiguation||x['primary-type']||x.type||'').slice(0,150),duration:Number(x.length)||0});
    ids.add(x.id);
  }
  return result;
}
function catalogRadioIds(data,seed){
  if(!data||typeof data!=='object'||Array.isArray(data))return [];
  const ids=new Set();
  for(const [artist,rows] of Object.entries(data))if(artist!==seed&&Array.isArray(rows)){
    for(const row of rows)if(catalogUuid(row?.recording_mbid))ids.add(row.recording_mbid);
  }
  return [...ids].slice(0,16);
}

// Extract restrained colors from actual artwork, including grayscale covers.
function artworkPalette(data){
  const hex=v=>'#'+v.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('');
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const bins=Array.from({length:24},()=>({w:0,sum:[0,0,0]}));
  let sum=[0,0,0],count=0;
  for(let i=0;i+3<data.length;i+=4){
    if(data[i+3]<128)continue;
    const c=[data[i],data[i+1],data[i+2]],max=Math.max(...c),min=Math.min(...c),delta=max-min;
    sum=sum.map((v,j)=>v+c[j]);count++;
    if(delta<22||max<35)continue;
    let h=max===c[0]?(c[1]-c[2])/delta:max===c[1]?(c[2]-c[0])/delta+2:(c[0]-c[1])/delta+4;
    h=(h*60+360)%360;
    const b=bins[Math.floor(h/15)],w=delta/255*(.45+.55*max/255);
    b.w+=w;b.sum=b.sum.map((v,j)=>v+c[j]*w);
  }
  if(!count)return null;
  const avg=sum.map(v=>v/count),rank=bins.slice().sort((a,b)=>b.w-a.w),top=rank[0];
  const neutral=[114,114,122],gray=top.w/count<.025;
  const primary=gray?mix(avg,neutral,.2):top.sum.map(v=>v/top.w);
  const other=rank[1].w>top.w*.22&&!gray?rank[1].sum.map(v=>v/rank[1].w):primary;
  const accent=mix(primary,[220,220,224],.34);
  return [hex(accent),hex(mix(other,primary,.4)),hex(mix(primary,[18,20,27],.58)),hex(mix(avg,[30,33,40],.45))];
}
if (typeof module !== 'undefined') module.exports = { artworkPalette, lyricWordProgress, catalogUrl, catalogRadioUrl, catalogAllowed, catalogParse, catalogRadioIds, lyricsSearchUrl, lyricsTitle, lrclibFind, hashStr, rng, fmtDur, cleanName, parseLRC, lineAt, retextLine, peaks, voiceEnv, autoLyrics, loudness, normDb, createLoudnessMeter, loudV2Valid, songNormDb, songPeakDb, fpsSlow, md5, fmSig, fmNeed, sameSong, netOk, parseNetUrl, splitTitle };
