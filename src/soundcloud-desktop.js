
/* Desktop SoundCloud theme uses real app state and controls; never generates pretend peaks. */
(() => {
  'use strict';
  const root = document.documentElement;
  if(root.classList.contains('mobile'))return;
  const q = id => document.getElementById(id);
  const desktop = () => !root.classList.contains('mobile') && settings.uiStyle==='soundcloud' && innerWidth>=920 && innerHeight>=620;
  const nav=document.createElement('div'); nav.id='scNav';nav.className='sc-only';
  nav.innerHTML='<button type="button" data-sc-view="home">Медиатека</button><button type="button" data-sc-view="discover">Рекомендации</button>';
  const search=document.createElement('input');search.className='sc-only sc-top-find';search.type='search';search.placeholder='Поиск по медиатеке';search.ariaLabel='Поиск по медиатеке';
  const head=document.querySelector('.topbar'),brand=q('libBtn'),grow=head.querySelector('.grow');
  head.insertBefore(nav,head.querySelector('.topContext'));head.insertBefore(search,grow);
  const link=document.createElement('button');link.type='button';link.className='sc-only sc-action';link.textContent='Добавить по ссылке';head.insertBefore(link,q('searchBtn'));
  const imp=document.createElement('button');imp.id='scImport';imp.type='button';imp.className='sc-only sc-action';imp.textContent='Добавить';head.insertBefore(imp,q('searchBtn'));
  link.onclick=()=>q('urlBtn').click();imp.onclick=()=>q('file').click();
  nav.querySelector('[data-sc-view=home]').onclick=()=>{q('libraryHome').click();search.value=q('find').value;};
  nav.querySelector('[data-sc-view=discover]').onclick=()=>{q('libraryDiscover').click();search.value=q('find').value;};
  search.addEventListener('input',()=>{q('find').value=search.value;q('find').dispatchEvent(new Event('input',{bubbles:true}));});
  const play=document.createElement('button');play.id='scHeroPlay';play.className='sc-only';play.type='button';play.ariaLabel='Играть';
  play.innerHTML=lnIcon('play');
  play.onclick=()=>q('play').click();document.querySelector('.center').appendChild(play);
  const actions=document.createElement('div');actions.id='scHeroActions';actions.className='sc-only';
  const action=(label,run)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{if(cur)run(b)};actions.appendChild(b);return b;};
  action('В плейлист',b=>{const r=b.getBoundingClientRect(),s=cur;if(s.feed){like(s);}showMenu([...playlists.map(p=>({text:p.name,act:()=>addToPl(p,s.id)})),{text:'+ Новый плейлист',act:()=>newPl(s)}],r.left,r.bottom);});
  action('В очередь',()=>enqueue(cur,false));
  action('Ещё',b=>{const r=b.getBoundingClientRect();songMenu(cur,r.left,r.bottom)});
  action('Текст песни',()=>q('lyrTools').click());
  document.querySelector('.center').appendChild(actions);
  const caption=document.createElement('div');caption.id='scLowerHeading';caption.className='sc-only';caption.innerHTML='Слова <small>Синхронно · LRC</small>';document.querySelector('.center').appendChild(caption);
  const footer=document.createElement('div');footer.id='scFooter';footer.className='sc-only';footer.innerHTML='<span id="scFooterCur" class="sc-footer-time">0:00</span><input type="range" id="scFooterSeek" min="0" max="1000" value="0" aria-label="Перемотка воспроизведения"><span id="scFooterDur" class="sc-footer-time">0:00</span>';
  document.body.appendChild(footer);
  const transport=document.querySelector(".center>.btns"), modes=document.querySelector(".center>.modes");
  const transportHome=document.createComment("transport-home"),modesHome=document.createComment("modes-home");
  const coverFlow=q("coverFlow"),coverHome=document.createComment("coverflow-home");
  coverFlow.before(coverHome);
  transport.before(transportHome);modes.before(modesHome);
  brand.addEventListener("click",e=>{if(desktop()){e.stopImmediatePropagation();q("libraryHome").click();}},true);
  const seek=q('scFooterSeek');
  seek.addEventListener('input',()=>{q('seek').value=seek.value;q('seek').dispatchEvent(new Event('input',{bubbles:true}));});
  seek.addEventListener('change',()=>{q('seek').dispatchEvent(new Event('change',{bubbles:true}));});
  let lastState=false,heroCache=null,prevTime=-1,prevPlaying=null,prevCur=null;
  const cachedPaths=new WeakMap();
  function magnitude(w,i,n){const at=i*(w.length-1)/Math.max(1,n-1),p=Math.floor(at),v=Number(w[p])||0,next=Number(w[Math.min(p+1,w.length-1)])||0;return Math.min(1,Math.max(0,Math.abs(v+(next-v)*(at-p))));}
  function miniPath(w,width){
    if(!Array.isArray(w)||!w.length)return 'M0 16 H'+width;
    const cached=cachedPaths.get(w);if(cached?.width===width)return cached.path;
    let d='',n=Math.max(12,Math.floor(width/3.5));
    for(let i=0;i<n;i++){
      const x=(i+.5)*width/n,h=Math.max(.4,Math.pow(magnitude(w,i,n),1.35)*15);
      d+='M'+x.toFixed(1)+' '+(16-h).toFixed(1)+'V'+(16+h*.45).toFixed(1);
    }
    cachedPaths.set(w,{width,path:d});return d;
  }
  function renderRows(){
    if(!desktop())return;
    if(settings.playerLayout==='coverflow'){nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.scView==='discover'?view==='feed':view!=='feed'));return;}
    const rows=q('songs').querySelectorAll('.song');
    rows.forEach((el,i)=>{
      const song=songRows[i];if(!song)return;
      let mini=el.querySelector('.sc-mini'),badge=el.querySelector('.sc-row-play'),duration=el.querySelector('.sc-row-time');
      if(!mini){
        mini=document.createElementNS('http://www.w3.org/2000/svg','svg');mini.setAttribute('class','sc-mini');mini.setAttribute('viewBox','0 0 200 32');mini.setAttribute('preserveAspectRatio','none');mini.setAttribute('aria-hidden','true');
        const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.35');p.setAttribute('vector-effect','non-scaling-stroke');p.setAttribute('fill','none');mini.appendChild(p);el.appendChild(mini);
        badge=document.createElement('span');badge.className='sc-row-play';badge.ariaHidden='true';el.appendChild(badge);
        duration=document.createElement('span');duration.className='sc-row-time';duration.ariaHidden='true';el.appendChild(duration);
      }
      const width=Math.max(32,Math.round(mini.clientWidth/16)*16);
      if(mini._wave!==song.wave||mini._width!==width||!mini.firstElementChild.hasAttribute('d')){mini._wave=song.wave;mini._width=width;mini.setAttribute('viewBox','0 0 '+width+' 32');mini.firstElementChild.setAttribute('d',miniPath(song.wave,width));}
      badge.textContent=el.classList.contains('on')&&!audio.paused?'Ⅱ':'▶';
      duration.textContent=song.duration?fmtDur(song.duration):'—';
    });
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.scView==='discover'?view==='feed':view!=='feed'));
  }
  function uiSync(force=false){
    if(!desktop())return;
    const playing=!!cur&&!audio.paused;
    if(force||cur!==prevCur)for(const b of actions.children)b.disabled=!cur;
    if(force||playing!==prevPlaying||cur!==prevCur){
      play.querySelector('path').setAttribute('d',playing?LN_ICON_PATHS.pause:LN_ICON_PATHS.play);play.ariaLabel=playing?'Пауза':'Играть';
      renderRows();prevPlaying=playing;prevCur=cur;
    }
    if(force||document.activeElement!==seek)seek.value=q('seek').value;
    const now=q('cur').textContent;
    if(now!==prevTime||force){q('scFooterCur').textContent=now;prevTime=now;}
    q('scFooterDur').textContent=q('dur').textContent;
  }
  function apply(){
    const active=desktop();
    root.classList.toggle('sc-desktop',active);
    const cards=active&&settings.playerLayout==='coverflow';
    if(cards&&coverFlow.parentElement!==q('side'))q('songs').before(coverFlow);
    else if(!cards&&coverFlow.parentElement!==coverHome.parentElement)coverHome.after(coverFlow);
    if(active!==lastState){
      if(active){footer.prepend(transport);footer.appendChild(modes);}else{transportHome.after(transport);modesHome.after(modes); }
      heroCache=null;
      if(active){search.value=q('find').value;renderRows();uiSync(true);}
      lastState=active;
    }
    if(active){renderRows();uiSync(true);}
    refreshCoverFlow();
    waveDirty=true;
  }
  function heroWave(){
    if(!desktop())return false;
    const cv=q('waveCv'),width=cv.clientWidth,height=cv.clientHeight;if(!width||!height)return true;
    const dpr=Math.min(devicePixelRatio||1,1.5),W=Math.round(width*dpr),H=Math.round(height*dpr);
    if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;heroCache=null;}
    const wave=cur?.wave;
    if(!heroCache||heroCache.wave!==wave||heroCache.w!==W||heroCache.h!==H){
      const p=new Path2D(),y=height*.55;
      if(Array.isArray(wave)&&wave.length){
        const n=Math.max(1,Math.floor(width/3.6));
        const dx=width/n;
        for(let i=0;i<n;i++){
          const a=Math.pow(magnitude(wave,i,n),1.35),h=Math.max(1,a*height*.40),x=i*dx;
          p.rect(x,y-h,Math.max(1,dx-1.35),h);
          p.rect(x,y+2,Math.max(1,dx-1.35),h*.42);
        }
      }else p.rect(0,y,width,1.5);
      heroCache={wave,w:W,h:H,path:p};
    }
    const x=cv.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,width,height);
    x.fillStyle='#aaa';x.fill(heroCache.path);
    const progress=cur&&audio.duration?Math.max(0,Math.min(1,seeking?Number(q('seek').value)/1000:audio.currentTime/audio.duration)):0;
    if(progress>0){x.save();x.beginPath();x.rect(0,0,width*progress,height);x.clip();x.fillStyle='#ff5500';x.fill(heroCache.path);x.restore();}
    if(cur&&settings.mascot!==false)drawCatRabbit(x,width*progress,Math.max(30,height*.24),performance.now()/1000,!audio.paused&&!reducedMotion(),width,height);
    uiSync();return true;
  }
  let waveJob=false;const triedWave=new WeakSet();
  function tryVisibleWave(){
    if(!desktop() || settings.playerLayout==='coverflow' || !audio.paused || lite>0 || waveJob || document.hidden)return;
    const box=q('songs'),bounds=box.getBoundingClientRect();
    const candidate=Array.from(box.querySelectorAll('.song')).find((el,i)=>{
      const r=el.getBoundingClientRect(),s=songRows[i];
      return r.bottom>bounds.top&&r.top<bounds.bottom&&s&&!s.wave&&!triedWave.has(s)&&!s.kind&&s.blob&&s.blob.size<=12000000&&s.duration<=210000;
    });
    if(!candidate)return;
    const row=Array.from(box.querySelectorAll('.song')).indexOf(candidate),s=songRows[row];
    if(!s)return;triedWave.add(s);waveJob=true;
    const run=()=>{if(!desktop()||!audio.paused){waveJob=false;triedWave.delete(s);return;}analyze(s).catch(()=>{}).finally(()=>{waveJob=false;renderRows();});};
    if(window.requestIdleCallback)requestIdleCallback(run,{timeout:2500});else setTimeout(run,50);
  }
  setInterval(tryVisibleWave,1600);
  for(const ev of ['play','pause','ended','loadedmetadata'])onDeck(ev,()=>{waveDirty=true;uiSync(true);});
  window.scDesktopActive=desktop;window.scDesktopApply=apply;window.scDesktopRender=renderRows;window.scDesktopWave=heroWave;
  let resizeFrame=0;window.addEventListener('resize',()=>{cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(apply);},{passive:true});
  apply();
})();
