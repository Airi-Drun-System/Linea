'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// окну плеера доступно только это: поиск слов, оверлей, клавиши и статус в Discord
contextBridge.exposeInMainWorld('lnApp', {
  voiceStatus:()=>ipcRenderer.invoke('voice:status'),
  voiceArm:()=>navigator.userActivation?.isActive===true?ipcRenderer.invoke('voice:arm'):Promise.resolve({ok:false,code:'gesture'}),
  voiceSeal:t=>typeof t==='string'&&t.length===36?ipcRenderer.invoke('voice:seal',t):Promise.resolve({ok:false,code:'lease'}),
  voiceCancel:t=>ipcRenderer.invoke('voice:cancel',typeof t==='string'&&t.length===36?t:null),
  voiceTranscribe:(t,b)=>typeof t==='string'&&t.length===36&&ArrayBuffer.isView(b)&&b.byteLength<=192044?ipcRenderer.invoke('voice:transcribe',t,b):Promise.resolve({ok:false,code:'size'}),

  trackReveal:process.platform==='win32'?Object.freeze({
    begin:meta=>ipcRenderer.invoke('track-reveal:begin',meta),
    chunk:(id,offset,bytes)=>ipcRenderer.invoke('track-reveal:chunk',id,offset,bytes),
    finish:id=>ipcRenderer.invoke('track-reveal:finish',id),
    cancel:id=>ipcRenderer.invoke('track-reveal:cancel',id)
  }):undefined,
  catalogJson: (url) => ipcRenderer.invoke('catalog:json', url),
  findLyrics: (q) => ipcRenderer.invoke('lyrics:find', q),
  colonizationTrack: () => ipcRenderer.invoke('colonization:track'),
  openLyricsSearch: (site,q) => ipcRenderer.invoke('lyrics:open',site,q),
  log: (m) => ipcRenderer.send('log', m),
  win: (a) => ipcRenderer.send('win:act', a),
  prefs: (q) => ipcRenderer.send('app:prefs', q),
  updState: () => ipcRenderer.invoke('upd:state'),
  updCheck: () => ipcRenderer.invoke('upd:check'),
  updInstall: () => ipcRenderer.send('upd:install'),
  onUpd: (fn) => ipcRenderer.on('upd:ready', (_e, v) => fn(v)),
  globalKeys: (on) => ipcRenderer.invoke('keys:global', on),
  onStep: (fn) => ipcRenderer.on('keys:step', (_e, d) => fn(d)),
  overlay: (q) => ipcRenderer.invoke('overlay:set', q),
  overlayState: (st) => ipcRenderer.send('overlay:state', st),
  discord: (id, act) => ipcRenderer.send('discord:set', id, act),
  bridgeUrl: () => ipcRenderer.invoke('net:port').then((p) => `http://127.0.0.1:${p}/player.html`),
  oembed: (kind, url) => ipcRenderer.invoke('net:oembed', kind, url),
  netImg: (url) => ipcRenderer.invoke('net:img', url),
  netFile: (url) => ipcRenderer.invoke('net:file', url),
  netFinal: (url) => ipcRenderer.invoke('net:final', url),
  browse: (site, query) => ipcRenderer.send('browse:open', site, query),
  onNetAdd: (fn) => ipcRenderer.on('net:add', (_e, url) => fn(url)),
  onBrowseClosed: (fn) => ipcRenderer.on('browse:closed', () => fn()),
});
