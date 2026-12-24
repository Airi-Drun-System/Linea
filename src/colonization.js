/* Reversible, session-only meme mode. No library writes, no remote audio. */
(() => {
 'use strict';
 const q=id=>document.getElementById(id),root=document.documentElement,body=document.body;
 let active=false,busy=false,previous=null,anthem=null,url=null,oldInert=[],resumeAnthem=null,candidates=[];
 const panel=document.createElement('section');panel.id='lnColonizedPanel';panel.hidden=true;
 panel.innerHTML='<img src="cat-pack/folk.png" alt=""><div><b>Linea колонизирована.</b><small id="lnColonizedStatus" role="status">God Save the King</small></div><button type="button" id="lnColonizedPlay" aria-label="Пауза гимна">Пауза</button><button type="button" id="lnColonizedExit">Деколонизировать</button>';
 body.append(panel);
 const status=s=>{q('lnColonizedStatus').textContent=s;};
 const db=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('ln-private-anthem',1);r.onupgradeneeded=()=>r.result.createObjectStore('track');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function getSaved(){try{const d=await db();return await new Promise((resolve,reject)=>{const t=d.transaction('track','readonly'),r=t.objectStore('track').get('anthem');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);t.oncomplete=()=>d.close();});}catch{return null;}}
 async function saveFile(blob){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('track','readwrite');t.objectStore('track').put(blob,'anthem');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{d.close();}}
 function valid(blob){return blob instanceof Blob&&blob.size>0&&blob.size<=32*1024*1024&&/^(audio|video)\//.test(blob.type);}
 async function tracks(){
   const out=[],saved=await getSaved();if(valid(saved))out.push({blob:saved,saved:true});
   // Keep the user's selected file first; compatible local fallback is a second candidate.
   if(window.lnApp?.colonizationTrack){try{
     const r=await window.lnApp.colonizationTrack();let bytes=r?.bytes;
     if(Array.isArray(bytes)&&bytes.length<=32*1024*1024)bytes=Uint8Array.from(bytes);
     if(bytes instanceof ArrayBuffer||ArrayBuffer.isView(bytes)){const blob=new Blob([bytes],{type:r.type||'video/mp4'});if(valid(blob))out.push({blob,saved:false});}
   }catch{}}
   return out;
 }
 function disposeAnthem(){
   const old=anthem;anthem=null;resumeAnthem=null;
   if(old){old.pause();old.removeAttribute('src');old.load();}
   if(url){URL.revokeObjectURL(url);url=null;}
 }
 function startAnthem(index=0){
   const candidate=candidates[index];if(!active||!candidate)return;
   disposeAnthem();url=URL.createObjectURL(candidate.blob);const current=anthem=new Audio(url);
   current.loop=true;current.volume=Math.max(0,Math.min(1,Number(settings.volume)||0));
   const btn=q('lnColonizedPlay');btn.disabled=false;btn.textContent='Пауза';
   let failed=false;
   const isCurrent=()=>active&&anthem===current;
   function onFailure(error){
     if(failed||!isCurrent())return;
     const unsupported=current.error?.code===3||current.error?.code===4||error?.name==='NotSupportedError';
     if(unsupported){
       failed=true;
       if(candidates[index+1]){startAnthem(index+1);return;}
       current.pause();btn.disabled=true;btn.textContent='Играть';status('Этот формат не поддерживается. Выбери MP3 в настройках.');return;
     }
     btn.textContent='Играть';status(error?.name==='NotAllowedError'?'Нажми «Играть», чтобы включить гимн.':'Не удалось запустить гимн. Попробуй ещё раз.');
   }
   current.addEventListener('play',()=>{if(isCurrent())btn.textContent='Пауза';});
   current.addEventListener('pause',()=>{if(isCurrent())btn.textContent='Играть';});
   current.addEventListener('error',()=>onFailure(current.error));
   resumeAnthem=async()=>{
     if(!isCurrent()||failed)return;
     try{await current.play();if(isCurrent()&&!failed)status(current.volume===0?'Громкость 0% — звук выключен.':index>0?'Выбранный файл не поддерживается; играет локальный гимн.':'God Save the King');}
     catch(e){onFailure(e);}
   };
   resumeAnthem();
 }
 function refreshFx(){try{fxResize();waveDirty=true;}catch{}}
 async function enter(){
   if(active||busy)return;busy=true;
   try{
     candidates=await tracks();if(active)return;
     previous={song:cur,deck:audio,position:Number(audio.currentTime)||0,playing:!audio.paused&&!!cur};
     // Keep original renderer/player state untouched apart from pausing it.
     audio.pause();active=true;q('bgDlg').hidden=true;
     await new Promise(requestAnimationFrame);
     oldInert=Array.from(document.querySelectorAll('.app,.side,#scFooter')).map(e=>[e,!!e.inert]);oldInert.forEach(([e])=>e.inert=true);
     body.classList.add('ln-colonized');panel.hidden=false;refreshFx();
     q('lnColonizedExit').focus();
     if(!candidates.length){status('Гимн не выбран. Вернись в настройки, чтобы добавить файл.');q('lnColonizedPlay').disabled=true;return;}
     startAnthem();
   }finally{busy=false;}
 }
 async function exit(){
   if(!active||busy)return;busy=true;active=false;
   try{
     disposeAnthem();candidates=[];
     body.classList.remove('ln-colonized');panel.hidden=true;oldInert.forEach(([e,v])=>e.inert=v);oldInert=[];refreshFx();
     const original=previous;previous=null;
     if(original?.song){
       if(cur!==original.song)await load(original.song,false);
       if(cur===original.song){
         try{audio.currentTime=original.position;}catch{}
         if(original.playing)play();else audio.pause();
       }
     }
   }finally{busy=false;}
 }
 q('lnColonizedPlay').addEventListener('click',()=>{if(!anthem||q('lnColonizedPlay').disabled)return;if(anthem.paused)resumeAnthem?.();else anthem.pause();});
 q('lnColonizedExit').addEventListener('click',exit);
 q('lnColonizeNow').addEventListener('click',enter);
 q('lnColonizePick').addEventListener('click',()=>q('lnColonizeFile').click());
 q('lnColonizeFile').addEventListener('change',async e=>{
   const file=e.target.files[0];e.target.value='';if(!file)return;
   const blob=new Blob([file],{type:file.type||(/\.mp4$/i.test(file.name)?'video/mp4':/\.m4a$/i.test(file.name)?'audio/mp4':'audio/mpeg')});
   if(!valid(blob)){q('lnColonizeInfo').textContent='Выберите аудио или видео до 32 МБ.';return;}
   try{await saveFile(blob);q('lnColonizeInfo').textContent='Файл сохранён локально на этом устройстве.';}catch{q('lnColonizeInfo').textContent='Не удалось сохранить файл. Проверьте место.';}
 });
 const normalize=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я\s]/g,' ').replace(/\s+/g,' ').trim();
 q('lnColonizeCommand').addEventListener('keydown',e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();const t=normalize(e.target.value);if(['линеа колонизировать','линеа коланизировать','linea колонизировать','linea коланизировать'].includes(t)){e.target.value='';enter();}else q('lnColonizeInfo').textContent='Команда: Линеа колонизировать';});
 window.addEventListener('ln-colonize',()=>active?exit():enter());
 window.addEventListener('keydown',e=>{if(!active)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();exit();}else if(e.key===' '&&e.target!==q('lnColonizedExit')&&e.target!==q('lnColonizedPlay')){e.preventDefault();e.stopImmediatePropagation();q('lnColonizedPlay').click();}else if(!panel.contains(e.target)){e.stopImmediatePropagation();}},true);
 window.addEventListener('beforeunload',()=>{if(anthem)anthem.pause();if(url)URL.revokeObjectURL(url);});
})();
