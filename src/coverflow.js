/* A bounded, event-driven 3D album carousel. No renderer loop or remote assets. */
(function (root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.LnCoverFlow=api;
})(typeof globalThis!=='undefined'?globalThis:this, function(){
  'use strict';
  function windowFor(current, queue, radius=2) {
    if(!current)return [];
    const byId=new Map([[current.id,current]]);
    const unique=[],ids=new Set();
    for(const song of queue||[]){
      if(!song||song.id==null||ids.has(song.id))continue;
      ids.add(song.id);unique.push(byId.get(song.id)||song);
    }
    let index=unique.findIndex(x=>x.id===current.id);
    if(index<0){unique.unshift(current);index=0;}
    const out=[{song:current,offset:0}],seen=new Set([current.id]),n=unique.length;
    for(let d=1;d<=Math.min(2,Math.max(0,radius));d++){
      for(const offset of [d,-d]){
        const song=unique[(index+offset+n)%n];
        if(!seen.has(song.id)){out.push({song,offset});seen.add(song.id);}
      }
    }
    return out.sort((a,b)=>a.offset-b.offset);
  }
  function create({stage,host,art,select,browse,menu,canSelect}) {
    const scene=host.querySelector('.cf-scene'), track=host.querySelector('.cf-track');
    const name=host.querySelector('.cf-name'), artist=host.querySelector('.cf-artist');
    const count=host.querySelector('.cf-count'), prev=host.querySelector('.cf-prev'), next=host.querySelector('.cf-next');
    globalThis.LNMotionCraft?.bindCardScene(scene);
    const nodes=new Map();let slots=[],enabled=false,current=null,gesture=null,ignoreClick=0,lastWheel=0,serial=0;
    const find=d=>slots.find(s=>s.offset===d)||slots.filter(s=>Math.sign(s.offset)===d).sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset))[0]||(slots.length===2?slots.find(s=>s.offset!==0):null);
    const pick=d=>{if(!enabled||!canSelect())return;const s=find(d);if(s)browse(s.song);};
    function make(song) {
      const button=document.createElement('button');button.type='button';button.className='cf-card';
      const img=document.createElement('img');img.alt='';img.draggable=false;img.decoding='async';button.append(img);
      const entry={button,img,song,revision:0,artKey:''};
      button.addEventListener('click',()=>{if(Date.now()<ignoreClick||!enabled||!canSelect())return;
        select(entry.song);
      });
      button.addEventListener('keydown',e=>{if(enabled&&canSelect()&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){e.preventDefault();const r=button.getBoundingClientRect();menu(entry.song,r.left,r.bottom);document.querySelector('#menu button')?.focus();}});
      button.addEventListener('contextmenu',e=>{e.preventDefault();if(enabled&&canSelect())menu(entry.song,e.clientX,e.clientY);});
      return entry;
    }
    function ensureArt(entry) {
      const song=entry.song,key=song.imgUrl||song.cover||song.customBg||song.id;
      if(entry.artKey===key)return;
      entry.artKey=key;const rev=++entry.revision;
      const set=url=>{if(nodes.get(song.id)===entry&&rev===entry.revision&&url)entry.img.src=url;};
      if(song.imgUrl)set(song.imgUrl);
      else Promise.resolve(art(song)).then(()=>set(song.imgUrl)).catch(()=>{});
    }
    function render(song,queue,on,playing) {
      enabled=!!(on&&song);
      const inLibrary=host.parentElement!==stage;
      stage.classList.toggle('cf-active',enabled&&!inLibrary);host.hidden=!(enabled||(on&&inLibrary));
      host.classList.toggle('cf-empty',!enabled&&on&&inLibrary);
      if(!enabled){globalThis.LNMotionCraft?.resetCard(scene.ownerDocument);for(const entry of nodes.values())entry.button.remove();nodes.clear();slots=[];current=null;return;}
      const activeChanged=current?.id!==song.id;current=song;
      if(activeChanged)globalThis.LNMotionCraft?.resetCard(scene.ownerDocument);
      slots=windowFor(song,queue);
      const keep=new Set(slots.map(s=>s.song.id));
      for(const [id,entry] of nodes)if(!keep.has(id)){entry.button.remove();nodes.delete(id);}
      for(const s of slots){
        let entry=nodes.get(s.song.id);const fresh=!entry;
        if(fresh){entry=make(s.song);nodes.set(s.song.id,entry);track.append(entry.button);}
        entry.song=s.song;
        const d=s.offset;
        entry.button.dataset.offset=String(d);
        // Actual translations on the z-axis and Y rotation; survive successive queue changes.
        entry.button.style.setProperty('--cf-x',String(d));
        entry.button.style.setProperty('--cf-abs',String(Math.abs(d)));
        entry.button.style.setProperty('--cf-turn',String(d===0?0:Math.sign(d)*-37));
        entry.button.style.zIndex=String(10-Math.abs(d));
        entry.button.setAttribute('aria-label',(s.song.id===playing?.id?'Воспроизвести или поставить на паузу: ':'Включить: ')+s.song.name);
        entry.button.setAttribute('aria-current',d===0?'true':'false');
        entry.button.classList.toggle('cf-playing',s.song.id===playing?.id);
        if(d===0)entry.button.setAttribute('title',s.song.name+' — '+(s.song.artist||''));
        else entry.button.title=s.song.name;
        ensureArt(entry);
        if(fresh&&activeChanged&&!document.hidden&&document.documentElement.dataset.motion!=='reduced'&&!matchMedia('(prefers-reduced-motion:reduce)').matches){entry.button.classList.add('cf-enter');const ver=++serial;
          requestAnimationFrame(()=>{if(nodes.get(s.song.id)===entry&&ver<=serial)entry.button.classList.remove('cf-enter');});
        }
      }
      const motion=globalThis.LNMotionCraft;
      if(motion){motion.setText(name,song.name||'Без названия',activeChanged);motion.setText(artist,song.artist||'Неизвестный исполнитель',activeChanged);}else{name.textContent=song.name||'Без названия';artist.textContent=song.artist||'Неизвестный исполнитель';}
      count.textContent=queue.length+' '+(queue.length===1?'песня':'треков')+' · нажми на обложку';
      prev.disabled=!find(-1);next.disabled=!find(1);
    }
    prev.addEventListener('click',()=>pick(-1));next.addEventListener('click',()=>pick(1));
    scene.addEventListener('pointerdown',e=>{if(e.button!==0||!enabled)return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};});
    scene.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture=null;
      if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.3){ignoreClick=Date.now()+300;pick(dx<0?1:-1);}
    });
    scene.addEventListener('pointercancel',()=>gesture=null);
    scene.addEventListener('wheel',e=>{if(!enabled||e.ctrlKey||Math.abs(e.deltaX)+Math.abs(e.deltaY)<8)return;e.preventDefault();const now=Date.now();if(now-lastWheel<340)return;lastWheel=now;pick((Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)>0?1:-1);},{passive:false});
    host.addEventListener('keydown',e=>{if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;e.stopPropagation();e.preventDefault();pick(e.key==='ArrowRight'?1:-1);});
    return {render};
  }
  return {windowFor,create};
});
