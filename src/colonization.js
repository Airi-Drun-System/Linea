/* Reversible, session-only meme mode. No library writes, no remote audio. */
(() => {
 'use strict';
 const q=id=>document.getElementById(id),root=document.documentElement,body=document.body;
 let active=false,busy=false,previous=null,anthem=null,url=null,oldInert=[];
 const panel=document.createElement('section');panel.id='lnColonizedPanel';panel.hidden=true;
 panel.innerHTML='<img src="cat-pack/folk.png" alt=""><div><b>Linea колонизирована.</b><small id="lnColonizedStatus" role="status">God Save the King</small></div><button type="button" id="lnColonizedPlay" aria-label="Пауза гимна">Пауза</button><button type="button" id="lnColonizedExit">Деколонизировать</button>';
 body.append(panel);
 const status=s=>{q('lnColonizedStatus').textContent=s;};
 const db=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('ln-private-anthem',1);r.onupgradeneeded=()=>r.result.createObjectStore('track');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function getSaved(){try{const d=await db();return await new Promise((resolve,reject)=>{const t=d.transaction('track','readonly'),r=t.objectStore('track').get('anthem');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);t.oncomplete=()=>d.close();});}catch{return null;}}
 async function saveFile(blob){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('track','readwrite');t.objectStore('track').put(blob,'anthem');t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{d.close();}}
 function valid(blob){return blob instanceof Blob&&blob.size>0&&blob.size<=32*1024*1024&&/^(audio|video)\//.test(blob.type);}
 async function track(){
   const saved=await getSaved();if(valid(saved))return saved;
   if(window.lnApp?.colonizationTrack){
     try{const r=await window.lnApp.colonizationTrack();if(r?.bytes){const b=new Blob([r.bytes],{type:r.type||'video/mp4'});if(valid(b))return b;}}catch{}
   }
   return null;
 }
 function refreshFx(){try{fxResize();waveDirty=true;}catch{}}
 async function enter(){
   if(active||busy)return;busy=true;
   try{
     const blob=await track();if(active)return;
     previous={song:cur,deck:audio,position:Number(audio.currentTime)||0,playing:!audio.paused&&!!cur};
     // Keep original renderer/player state untouched apart from pausing it.
     audio.pause();active=true;q('bgDlg').hidden=true;
     await new Promise(requestAnimationFrame);
     oldInert=Array.from(document.querySelectorAll('.app,.side,#scFooter')).map(e=>[e,!!e.inert]);oldInert.forEach(([e])=>e.inert=true);
     body.classList.add('ln-colonized');panel.hidden=false;refreshFx();
     q('lnColonizedExit').focus();
     if(!blob){status('Гимн не выбран. Вернись в настройки, чтобы добавить файл.');q('lnColonizedPlay').disabled=true;return;}
     url=URL.createObjectURL(blob);anthem=new Audio(url);anthem.loop=true;anthem.volume=Math.max(0,Math.min(1,Number(settings.volume)||0));
     q('lnColonizedPlay').disabled=false;anthem.addEventListener('play',()=>q('lnColonizedPlay').textContent='Пауза');
     anthem.addEventListener('pause',()=>q('lnColonizedPlay').textContent='Играть');
     anthem.addEventListener('error',()=>status('Не удалось воспроизвести этот файл.'));
     const current=anthem;current.play().then(()=>{if(active&&anthem===current)status('God Save the King');}).catch(()=>{if(active&&anthem===current){q('lnColonizedPlay').textContent='Играть';status('Нажми «Играть», чтобы запустить гимн.');}});
   }finally{busy=false;}
 }
 async function exit(){
   if(!active||busy)return;busy=true;active=false;
   try{
     if(anthem){anthem.pause();anthem.removeAttribute('src');anthem.load();anthem=null;}if(url){URL.revokeObjectURL(url);url=null;}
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
 q('lnColonizedPlay').addEventListener('click',async()=>{if(!anthem)return;if(anthem.paused){try{await anthem.play();}catch{status('Не удалось запустить гимн.');}}else anthem.pause();});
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
