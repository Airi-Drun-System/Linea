'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// окну плеера доступно только это: поиск слов, оверлей, клавиши и статус в Discord
contextBridge.exposeInMainWorld('lnApp', {
  catalogJson: (url) => ipcRenderer.invoke('catalog:json', url),
  findLyrics: (q) => ipcRenderer.invoke('lyrics:find', q),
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
