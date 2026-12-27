/* Lightweight UI polish: full text on hover, icon labels, and obstacle-safe cats. */
(function(root){
  'use strict';
  function catVisibility(x,y,w,h,rects){
    // Bounding circle includes all orientations of the rotated sprite.
    const r=Math.hypot(w,h)*.5+5;
    let alpha=1;
    for(const rect of rects){
      const dx=Math.max(rect.left-x,0,x-rect.right);
      const dy=Math.max(rect.top-y,0,y-rect.bottom);
      alpha=Math.min(alpha,Math.max(0,Math.min(1,(Math.hypot(dx,dy)-r)/20)));
      if(alpha===0)break;
    }
    return alpha;
  }
  const protectedSelector='.topbar,.side,.stage .cover,.stage .vinyl,.stage .lyr,.stage .lyricsEmpty,#coverFlow,.meta,.seek,.btns,.modes,.up,.syncBar,#scFooter,#scHeroActions,.menu,.over:not([hidden]),.toast,.lnSettingsSelectMenu';
  let cache=[],last=-Infinity;
  function catObstacles(now){
    if(now-last<180)return cache;
    last=now;
    cache=[...document.querySelectorAll(protectedSelector)].map(el=>el.getBoundingClientRect())
      .filter(r=>r.width>1&&r.height>1&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight);
    return cache;
  }
  const textSelector='#title,#artist,.song b,.song small,.queueItem span,.sItem b,.cf-name,.cf-artist,.sc-footer-title,.sc-footer-artist';
  const iconSelector='button[aria-label],input[aria-label],[role="button"][aria-label]';
  const generated=new WeakMap();
  function update(el){
    if(!el||el.nodeType!==1)return;
    if(el.matches(textSelector)){
      const t=el.textContent.trim();
      if(t&&(!el.hasAttribute('title')||generated.get(el)===el.getAttribute('title'))){
        el.title=t;generated.set(el,t);
      }
    }else if(el.matches(iconSelector)){
      const t=el.getAttribute('aria-label')?.trim();
      if(t&&(!el.hasAttribute('title')||generated.get(el)===el.getAttribute('title'))){
        el.title=t;generated.set(el,t);
      }
    }
  }
  function scan(node){
    if(node.nodeType!==1)return;
    update(node);
    node.querySelectorAll(textSelector+','+iconSelector).forEach(update);
  }
  function install(){
    scan(document.body);
    const observer=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='attributes'){update(record.target);continue;}
        const parent=record.target.nodeType===1?record.target:record.target.parentElement;
        update(parent?.closest(textSelector));
        for(const node of record.addedNodes||[])scan(node);
      }
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label']});
    root.addEventListener('resize',()=>{last=-Infinity;});
    document.addEventListener('click',()=>{last=-Infinity;},true);
    document.addEventListener('scroll',()=>{last=-Infinity;},true);
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={catVisibility};
  else{
    root.LNVisualUX={catVisibility,catObstacles};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
  }
})(typeof window!=='undefined'?window:globalThis);
