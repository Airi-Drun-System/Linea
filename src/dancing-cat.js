/* One optional dance companion. Uses the existing player's visual tick; never owns an animation loop. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.lnApp?.mobile&&!root.document?.documentElement.classList.contains("mobile"))root.LNDancingCat=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rect=r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom});
const overlap=(a,b,p=0)=>a.left<b.right+p&&a.right>b.left-p&&a.top<b.bottom+p&&a.bottom>b.top-p;
function place(area,obstacles,viewport){
 if(!area||viewport.width<900||viewport.height<620)return null;
 const width=area.right-area.left,height=area.bottom-area.top;
 if(width<550||height<440)return null;
 const left=Math.ceil(area.left+18),bottom=area.bottom-18;
 const max=Math.min(240,Math.round(width*.16),Math.round(height*.24));
 // Keep the dancer in the left/bottom quarter, never underneath a control.
 for(let size=max;size>=100;size-=12){
  for(let y=Math.floor(bottom-size);y>=Math.max(area.top+height*.52,area.top+110);y-=16){
   const box={left,top:y,right:left+size,bottom:y+size};
   if(box.right>area.left+width*.33||box.left<0||box.bottom>viewport.height)continue;
   if(obstacles.some(r=>overlap(box,r,10)))continue;
   return {left,top:y,size};
  }
 }
 return null;
}
function normalizeChoice(id,entries){
 return entries.find(e=>e.id===id)||entries.find(e=>e.id==='komaru')||entries[0]||null;
}
function makeController(doc,entries){
 const host=doc.getElementById('lnDanceCat'),img=host?.querySelector('img'),root=doc.documentElement,body=doc.body,w=doc.defaultView;
 if(!host||!img)return null;
 let opts={enabled:false,id:'komaru',reduced:false,lite:0},playing=false,track=false,dirty=true,lastPlan=-Infinity,lastPulse=-Infinity,pulse='0',box=null;
 const valid=()=>opts.enabled&&track&&!doc.hidden&&Number(body.dataset.lite||opts.lite)<2&&!root.classList.contains('mobile')&&w.innerWidth>=900&&w.innerHeight>=620&&root.dataset.uiStyle!=='soundcloud'&&!doc.querySelector('.over:not([hidden])');
 function visible(el){
  if(!el||el.hidden)return false;
  const style=w.getComputedStyle(el),r=el.getBoundingClientRect();
  return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>.01&&r.width>2&&r.height>2&&r.right>0&&r.bottom>0&&r.left<w.innerWidth&&r.top<w.innerHeight;
 }
 function plan(){
  if(!valid())return null;
  const a=doc.querySelector('.app');
  if(!a)return null;
  const ar=rect(a.getBoundingClientRect());
  ar.left=Math.max(0,ar.left);ar.top=Math.max(0,ar.top);ar.right=Math.min(w.innerWidth,ar.right);ar.bottom=Math.min(w.innerHeight,ar.bottom);
  const side=doc.getElementById('side');if(visible(side))ar.left=Math.max(ar.left,side.getBoundingClientRect().right);
  const obstacles=[];
  for(const el of doc.querySelectorAll('.topbar,.stage .cover,.stage .lyr,.stage .lyricsEmpty,#coverFlow,.meta,.seek,.btns,.modes,.up,.syncBar,#scFooter')){
   if(visible(el))obstacles.push(rect(el.getBoundingClientRect()));
  }
  return place(ar,obstacles,{width:w.innerWidth,height:w.innerHeight});
 }
 function setPulse(v){const next=String(Math.round(clamp(Number(v)||0,0,1)*10)/10);if(next!==pulse){host.style.setProperty('--ln-dance-pulse',next);pulse=next;}}
 function syncPose(){
  const run=!host.hidden&&playing&&!opts.reduced&&!doc.hidden;
  if(host.dataset.playing!==String(run))host.dataset.playing=String(run);
  if(host.dataset.reduced!==String(opts.reduced))host.dataset.reduced=String(opts.reduced);
  // Preserve the exact animated pose on pause; clear beat only when hidden or reduced.
  if(host.hidden||opts.reduced)setPulse(0);
 }
 function hide(){box=null;host.hidden=true;syncPose();}
 function render(now,force=false){
  if(!valid()){hide();return;}
  if(force||dirty||(playing&&now-lastPlan>500)){
   dirty=false;lastPlan=now;const next=plan();
   if(!next){hide();return;}
   if(!box||box.left!==next.left||box.top!==next.top||box.size!==next.size){
    host.style.left=next.left+'px';host.style.top=next.top+'px';host.style.width=host.style.height=next.size+'px';box=next;
   }
   host.hidden=false;
  }
  syncPose();
 }
 function configure(next){
  const old=opts;opts={enabled:next.enabled===true,id:next.id,reduced:next.reduced===true,lite:Number(next.lite)||0};
  const cat=normalizeChoice(opts.id,entries);
  if(!cat)opts.enabled=false;
  if(cat&&opts.enabled&&img.getAttribute('src')!==cat.src){img.src=cat.src;host.dataset.cat=cat.id;dirty=true;}
  if(old.enabled!==opts.enabled||old.lite!==opts.lite||old.reduced!==opts.reduced||old.id!==opts.id)dirty=true;
  render(w.performance.now(),true);
 }
 function tick(now,next){
  const was=playing,wasTrack=track;playing=next.playing===true;track=next.hasTrack===true;
  if(wasTrack!==track||was!==playing)dirty=true;
  if(!opts.enabled){if(!host.hidden)hide();return;}
  render(now);
  if(!host.hidden&&playing&&!opts.reduced&&now-lastPulse>=75){lastPulse=now;setPulse(next.kick);}
 }
 function setPlaying(value){
  playing=value===true;dirty=true;render(w.performance.now(),true);
 }
 const change=()=>{dirty=true;render(w.performance.now(),true);};
 doc.addEventListener('visibilitychange',change);
 w.addEventListener('resize',change,{passive:true});
 const mo=new w.MutationObserver(change);
 // Respond to navigation/modal/lyric/cover layout changes without polling paused media.
 mo.observe(root,{attributes:true,attributeFilter:['class','data-ui-style','data-player-layout','data-motion']});
 mo.observe(body,{attributes:true,attributeFilter:['class','data-lite']});
 for(const el of doc.querySelectorAll('.over,#stage,#coverFlow,#side,#scFooter'))mo.observe(el,{attributes:true,attributeFilter:['class','hidden']});
 return Object.freeze({configure,tick,setPlaying,refresh:change,needsBeat:()=>valid()&&!host.hidden&&playing&&!opts.reduced});
}
return Object.freeze({place,normalizeChoice,makeController});
});
