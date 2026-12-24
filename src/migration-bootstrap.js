'use strict';
(async()=>{
 const startup=document.createElement('div');startup.style.cssText='position:fixed;z-index:99999;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:20px;background:#151515;color:#eee;font:16px system-ui';
 if(window.lnApp?.migration?.open){startup.textContent='Проверка переноса медиатеки Linea...';document.body.append(startup);}
 try{window.lnMigrationResult=await window.lnMigration.importPending();}catch(e){
   window.lnMigrationResult={status:'error',message:String(e.message||e)};console.error('Migration stopped; source retained:',e);
   startup.textContent='Перенос прерван. Исходная медиатека сохранена.';
   const retry=document.createElement('button');retry.textContent='Повторить';retry.onclick=()=>location.reload();startup.append(retry);
   return; // Do not initialize default preferences after a partial import.
 }
 startup.remove();
 for(const src of ["app.js", "soundcloud-desktop.js", "soundcloud-mobile.js", "winter-snow.js", "settings-preview.js", "vinyl3d.js", "colonization.js", "colonization-visual.js", "voice-command.js", "voice-command-ui.js"]){
   await new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(Error('Failed to load '+src));document.body.appendChild(s);});
 }
 if(window.lnApp?.updateStartupReady&&['already','complete'].includes(window.lnMigrationResult?.status)){
   if(typeof libraryReady!=='undefined')await libraryReady;
   await window.lnApp.updateStartupReady().catch(e=>console.warn('Update startup acknowledgement:',e));
 }
})().catch(console.error);
