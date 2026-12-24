
'use strict';
/* Mobile companion to the common SoundCloud style. Keep user audio/library untouched:
   draw only peaks already stored by Linea's existing analyzer. No new audio decoding. */
(() => {
  const root = document.documentElement;
  if (!root.classList.contains('mobile')) return;
  const active = () => root.dataset.uiStyle === 'soundcloud';
  const oldDraw = drawWave, oldRender = renderSongs, oldAppearance = applyAppearance, oldAnalyze = analyze, oldShow = showSong;
  let scWaveCache = null, scRows = null;
  const svgCache = new WeakMap(), visibleRows = new WeakMap();
  const scColor = '#ff5500';
  const isPeaks = wave => Array.isArray(wave) || ArrayBuffer.isView(wave);
  function values(wave, count){
    if (!isPeaks(wave) || !wave.length) return [];
    return Array.from({length:count},(_,i) => Math.max(0,Math.min(1,Number(wave[Math.min(wave.length-1,Math.floor(i*wave.length/count))])||0)));
  }
  function miniURL(wave, current){
    const key = isPeaks(wave)&&wave.length ? wave : null, color = current?scColor:'#999';
    if (key) { const cached=svgCache.get(key); if(cached && cached[current?1:0])return cached[current?1:0]; }
    const a=values(wave,54);
    const path=a.length?a.map((v,i)=>{const x=1+i*2.75,h=Math.max(1,v*7);return 'M'+x.toFixed(2)+' '+(10-h).toFixed(2)+'v'+(h*2).toFixed(2)}).join(' '):'M0 10H150';
    const url='url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 20" preserveAspectRatio="none"><path d="'+path+'" stroke="'+color+'" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-opacity=".82" fill="none"/></svg>')+'")';
    if(key){const rec=svgCache.get(key)||[];rec[current?1:0]=url;svgCache.set(key,rec);}
    return url;
  }
  function paintMini(el,s){ if(!el.isConnected||!active())return;el.style.backgroundImage=miniURL(s.wave,s===cur); }
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const e of entries){if(!e.isIntersecting)continue;observer.unobserve(e.target);const s=visibleRows.get(e.target); if(s)paintMini(e.target,s);}
  },{root:$('songs'),rootMargin:'100px'}):null;
  function syncMini(force=false){
    if(!active())return;
    const box=$('songs');
    if(force||scRows!==songRows){
      scRows=songRows;
      if(observer)observer.disconnect();
      for(let i=0;i<songRows.length;i++){
        const row=box.children[i],s=songRows[i]; if(!row?.classList.contains('song'))continue;
        let el=row.querySelector('.scm-wave');
        if(!el){el=document.createElement('span');el.className='scm-wave';el.setAttribute('aria-hidden','true');row.append(el);}
        el.style.backgroundImage='';visibleRows.set(el,s);
        if(observer)observer.observe(el);else paintMini(el,s);
      }
    }
    // Recolor only the active and previous active rows when the selection changes.
    const last=syncMini.last; syncMini.last=cur;
    for(const song of [last,cur]){
      if(!song)continue; const i=songRows.indexOf(song); if(i<0)continue;
      const el=box.children[i]?.querySelector('.scm-wave'); if(el)paintMini(el,song);
    }
  }
  function makePlayer(){
    const side=$('side'); if(!side || $('scmPlayer'))return;
    const dock=document.createElement('div');dock.className='scm-player';dock.id='scmPlayer';dock.hidden=true;
    dock.innerHTML='<button class="scm-main" type="button" aria-label="Сейчас играет"><img alt="" src="logo.png"><b>Linea</b><small></small></button><button class="scm-toggle" type="button" aria-label="Играть"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>';
    dock.querySelector('.scm-main').addEventListener('click',()=>{if(document.body.classList.contains('lib'))libOpen(false);else $('libBtn').click();});
    dock.querySelector('.scm-toggle').addEventListener('click',()=>toggle());
    side.append(dock);
  }
  function syncPlayer(){
    const p=$('scmPlayer');if(!p)return;
    p.hidden=!active()||!cur;
    p.dataset.video=String(!!cur&&(cur.kind==='yt'||isVideoFile(cur.blob)));
    if(p.hidden)return;
    p.querySelector('b').textContent=cur.name||'Linea';
    p.querySelector('small').textContent=cur.artist||'Неизвестный исполнитель';
    const imgSrc=cur.imgUrl||'logo.png',img=p.querySelector('img');
    if(img.getAttribute('src')!==imgSrc)img.src=imgSrc;
    const btn=p.querySelector('.scm-toggle'),paused=audio.paused;
    btn.setAttribute('aria-label',paused?'Играть':'Пауза');
    btn.querySelector('path').setAttribute('d',paused?'M8 5v14l11-7z':'M7 5h4v14H7zm6 0h4v14h-4z');
  }
  function drawSC(){
    const cv=$('waveCv'),w=Math.round(cv.clientWidth),h=Math.round(cv.clientHeight);
    if(!w||!h)return;
    const wave=cur?.wave,ratio=cur&&audio.duration?(seeking?Number($('seek').value)/1000:audio.currentTime/audio.duration):0;
    const px=Math.max(0,Math.min(w,Math.round((Number(ratio)||0)*w)));
    const dpr=Math.min(devicePixelRatio||1,1.25);
    let c=scWaveCache;
    if(!c||c.w!==w||c.h!==h||c.dpr!==dpr||c.wave!==wave||c.song!==cur){
      const a=values(wave,Math.max(8,Math.min(160,Math.floor(w/3.1))));
      const path=new Path2D(), mid=h*.55;
      if(a.length){
        for(let i=0;i<a.length;i++){const xx=w*(i+.5)/a.length,v=Math.max(1,a[i]*h*.43);path.moveTo(xx,mid-v);path.lineTo(xx,mid+v*.65);}
      }else{path.moveTo(1,mid);path.lineTo(Math.max(1,w-1),mid);}
      c=scWaveCache={w,h,dpr,wave,song:cur,path,px:-1};
      cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
    }
    // The shape is static and cached; draw only if the progress crosses a CSS pixel.
    if(c.px===px&&!waveDirty)return;
    c.px=px;const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
    x.lineWidth=1.6;x.strokeStyle=root.dataset.theme==='light'?'#8b8b8b':'#9e9e9e';x.stroke(c.path);
    if(px>0){x.save();x.beginPath();x.rect(0,0,px,h);x.clip();x.strokeStyle=scColor;x.stroke(c.path);x.restore();}
    // Disable the classic animated wave envelope while this theme is active.
    waveAmp=0;waveMorph=settings.waveStyle==='bars'?1:0;
  }
  drawWave=function(){if(active()){drawSC();return;}scWaveCache=null;return oldDraw();};
  renderSongs=function(...args){const r=oldRender.apply(this,args);syncMini();syncPlayer();return r;};
  analyze=async function(song,...args){const result=await oldAnalyze.call(this,song,...args);if(active()&&song?.wave){const i=songRows.indexOf(song),el=$('songs').children[i]?.querySelector('.scm-wave');if(el)paintMini(el,song);}return result;};
  showSong=function(...args){const r=oldShow.apply(this,args);syncPlayer();return r;};
  applyAppearance=function(...args){const r=oldAppearance.apply(this,args);root.dataset.liquidGlass=String(settings.liquidGlass===true);scWaveCache=null;if(active())syncMini(true);else if(observer)observer.disconnect();syncPlayer();return r;};
  makePlayer();
  const brand=document.createElement('img');brand.className='scm-brand';brand.hidden=true;brand.alt='';
  // The same intentionally tiny user attachment as desktop, when supplied. No fallback substitute image.
  brand.addEventListener('load',()=>{brand.hidden=false;});brand.addEventListener('error',()=>{brand.hidden=true;});
  brand.src='sc-brand.png';$('libBtn').append(brand);
  for(const ev of ['play','pause','ended','loadedmetadata'])onDeck(ev,syncPlayer);
  new MutationObserver(syncPlayer).observe($('coverImg'),{attributes:true,attributeFilter:['src']});
  root.dataset.liquidGlass=String(settings.liquidGlass===true);syncMini(true);syncPlayer();waveDirty=true;
})();
