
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
  nav.querySelector('[data-sc-view=home]').onclick=()=>q('libraryHome').click();
  nav.querySelector('[data-sc-view=discover]').onclick=()=>q('libraryDiscover').click();
  search.addEventListener('input',()=>{q('find').value=search.value;q('find').dispatchEvent(new Event('input',{bubbles:true}));});
  const play=document.createElement('button');play.id='scHeroPlay';play.className='sc-only';play.type='button';play.ariaLabel='Играть';
  play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  play.onclick=()=>q('play').click();document.querySelector('.center').appendChild(play);
  const caption=document.createElement('div');caption.id='scLowerHeading';caption.className='sc-only';caption.innerHTML='Слова <small>Синхронно · LRC</small>';document.querySelector('.center').appendChild(caption);
  const footer=document.createElement('div');footer.id='scFooter';footer.className='sc-only';footer.innerHTML='<span id="scFooterCur" class="sc-footer-time">0:00</span><input type="range" id="scFooterSeek" min="0" max="1000" value="0" aria-label="Перемотка воспроизведения"><span id="scFooterDur" class="sc-footer-time">0:00</span>';
  document.body.appendChild(footer);
  const transport=document.querySelector(".center>.btns"), modes=document.querySelector(".center>.modes");
  const transportHome=document.createComment("transport-home"),modesHome=document.createComment("modes-home");
  transport.before(transportHome);modes.before(modesHome);
  brand.addEventListener("click",e=>{if(desktop()){e.stopImmediatePropagation();q("libraryHome").click();}},true);
  const seek=q('scFooterSeek');
  seek.addEventListener('input',()=>{q('seek').value=seek.value;q('seek').dispatchEvent(new Event('input',{bubbles:true}));});
  seek.addEventListener('change',()=>{q('seek').dispatchEvent(new Event('change',{bubbles:true}));});
  const lens=document.createElementNS('http://www.w3.org/2000/svg','svg');lens.setAttribute('width','0');lens.setAttribute('height','0');lens.style.cssText='position:fixed;left:-20px;top:-20px;pointer-events:none';
  lens.innerHTML='<defs><filter id="lnLiquidLens" x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.045" numOctaves="1" seed="11" result="lens"/><feDisplacementMap in="SourceGraphic" in2="lens" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter></defs>';
  document.body.appendChild(lens);
  const defaultLogo=brand.querySelector('img').getAttribute('src');
  const testLogo=new Image();let logoReady=false;
  testLogo.onload=()=>{logoReady=true;if(desktop())brand.querySelector('img').src='sc-brand.png';};
  testLogo.src='sc-brand.png';
  let lastState=false,heroCache=null,prevTime=-1,prevPlaying=null,prevCur=null;
  const cachedPaths=new WeakMap();
  function magnitude(w,i,n){const p=Math.min(w.length-1,Math.floor(i*w.length/n));const v=Number(w[p]);return Number.isFinite(v)?Math.min(1,Math.max(0,Math.abs(v))):0;}
  function miniPath(w){
    if(!Array.isArray(w)||!w.length)return 'M0 16 H200';
    if(cachedPaths.has(w))return cachedPaths.get(w);
    let d='',n=86;
    for(let i=0;i<n;i++){
      const x=(i+.5)*200/n,h=Math.max(.4,magnitude(w,i,n)*15);
      d+='M'+x.toFixed(1)+' '+(16-h).toFixed(1)+'V'+(16+h*.45).toFixed(1);
    }
    cachedPaths.set(w,d);return d;
  }
  function renderRows(){
    if(!desktop())return;
    const rows=q('songs').querySelectorAll('.song');
    rows.forEach((el,i)=>{
      const song=songRows[i];if(!song)return;
      let mini=el.querySelector('.sc-mini'),badge=el.querySelector('.sc-row-play'),duration=el.querySelector('.sc-row-time');
      if(!mini){
        mini=document.createElementNS('http://www.w3.org/2000/svg','svg');mini.setAttribute('class','sc-mini');mini.setAttribute('viewBox','0 0 200 32');mini.setAttribute('preserveAspectRatio','none');mini.setAttribute('aria-hidden','true');
        const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.15');p.setAttribute('fill','none');mini.appendChild(p);el.appendChild(mini);
        badge=document.createElement('span');badge.className='sc-row-play';badge.ariaHidden='true';el.appendChild(badge);
        duration=document.createElement('span');duration.className='sc-row-time';duration.ariaHidden='true';el.appendChild(duration);
      }
      if(mini._wave!==song.wave){mini._wave=song.wave;mini.firstElementChild.setAttribute('d',miniPath(song.wave));}
      if(!mini.firstElementChild.hasAttribute('d'))mini.firstElementChild.setAttribute('d',miniPath(song.wave));
      badge.textContent=el.classList.contains('on')&&!audio.paused?'Ⅱ':'▶';
      duration.textContent=song.duration?fmtDur(song.duration):'—';
    });
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.scView==='discover'?view==='feed':view!=='feed'));
  }
  function uiSync(force=false){
    if(!desktop())return;
    const playing=!!cur&&!audio.paused;
    if(force||playing!==prevPlaying||cur!==prevCur){
      play.querySelector('path').setAttribute('d',playing?'M7 5h4v14H7zm6 0h4v14h-4z':'M8 5v14l11-7z');play.ariaLabel=playing?'Пауза':'Играть';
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
    if(active!==lastState){
      if(active){footer.prepend(transport);footer.appendChild(modes);}else{transportHome.after(transport);modesHome.after(modes); }
      brand.querySelector('img').src=active&&logoReady?'sc-brand.png':defaultLogo;
      heroCache=null;
      if(active){search.value=q('find').value;renderRows();uiSync(true);}
      lastState=active;
    }
    if(active){renderRows();uiSync(true);}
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
        const n=Math.max(1,Math.min(wave.length,Math.floor(width/3.4)));
        const dx=width/n;
        for(let i=0;i<n;i++){
          const a=magnitude(wave,i,n),h=Math.max(1,a*height*.40),x=i*dx;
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
    uiSync();return true;
  }
  let waveJob=false;const triedWave=new WeakSet();
  function tryVisibleWave(){
    if(!desktop() || !audio.paused || lite>0 || waveJob || document.hidden)return;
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
  window.scDesktopActive=desktop;window.scDesktopApply=apply;window.scDesktopRender=renderRows;window.scDesktopWave=heroWave;
  window.addEventListener('resize',apply,{passive:true});
  apply();
})();
