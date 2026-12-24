/* Cinematic presentation only. The original colonization controller owns
   the player, session state and exit. No music or media API calls here. */
(() => {
  'use strict';
  const body=document.body,root=document.documentElement;
  if(document.getElementById('lnColonialIntro'))return;
  const intro=document.createElement('section');intro.id='lnColonialIntro';intro.hidden=true;intro.setAttribute('aria-hidden','true');intro.inert=true;
  intro.innerHTML='<div class="lc-flag lc-intro-flag"></div><div class="lc-veil"></div><div class="lc-frame"><span class="lc-tick lc-tick-a"></span><span class="lc-tick lc-tick-b"></span><span class="lc-tick lc-tick-c"></span><span class="lc-tick lc-tick-d"></span></div><div class="lc-intro-content"><div class="lc-kicker"><span></span> LINEA / ROYAL BROADCAST <span></span></div><div class="lc-crest"><div class="lc-orbit"></div><img src="cat-pack/folk.png" alt=""><i></i></div><h1>LINEA<br><strong>\u041a\u041e\u041b\u041e\u041d\u0418\u0417\u0418\u0420\u041e\u0412\u0410\u041d\u0410</strong></h1><div class="lc-rule"></div><p>THE BRITISH COLONIZER</p></div><div class="lc-rail" aria-hidden="true"><span>ROYAL ADMINISTRATION</span><span>GOD SAVE THE KING</span></div><div class="lc-sparks"></div>';
  for(let i=0;i<10;i++){const spark=document.createElement('i');spark.style.setProperty('--i',i);spark.style.setProperty('--lc-top',(13+(i*23)%70)+'%');intro.querySelector('.lc-sparks').append(spark)}
  body.append(intro);
  const seal=document.createElement('span');seal.className='lc-seal';seal.setAttribute('aria-hidden','true');seal.innerHTML='<i class="lc-flag"></i><span>ROYAL EDITION</span>';
  const brand=q=>document.querySelector(q);brand('.topbar .brandBtn')?.after(seal);
  const panel=()=>document.getElementById('lnColonizedPanel');
  let shown=false,timer=0;
  const limited=()=>root.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches||body.dataset.lite==='2';
  function finish(){clearTimeout(timer);timer=0;intro.hidden=true;intro.classList.remove('lc-running','lc-limited');body.classList.remove('lc-intro-active')}
  function sync(){
    const active=body.classList.contains('ln-colonized');
    if(!active){if(shown)finish();shown=false;return;}
    if(shown)return;shown=true;
    // The existing exit button remains above this pointer-transparent intro.
    const p=panel();if(p&&!p.querySelector('.lc-panel-mark')){const mark=document.createElement('i');mark.className='lc-panel-mark lc-flag';mark.setAttribute('aria-hidden','true');p.prepend(mark)}
    intro.hidden=false;intro.classList.toggle('lc-limited',limited());intro.classList.add('lc-running');body.classList.add('lc-intro-active');
    timer=setTimeout(finish,limited()?950:2650);
  }
  new MutationObserver(sync).observe(body,{attributes:true,attributeFilter:['class']});
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',()=>{if(shown&&limited()&&!intro.hidden)finish()});
  sync();
})();
