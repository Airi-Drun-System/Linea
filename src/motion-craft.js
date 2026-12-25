/* Linea micro-motion. Event-driven; no network, timers or continuously running render loop.
   Visual patterns inspired by Glisse, Jitter, Libraries.dev and Magic UI; original implementation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LNMotionCraft=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const ease=t=>1-Math.pow(1-clamp(t,0,1),3);
function allowed(doc,heavy=false){
 const r=doc?.documentElement,b=doc?.body;
 return !!(r&&b&&!doc.hidden&&r.dataset.motionCraft==='true'&&r.dataset.motion!=='reduced'&&
   !doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&
   Number(b.dataset.lite||0)<(heavy?1:2)&&(!heavy||!r.classList.contains('mobile')));
}
function makeCounter({request,cancel,now,paint,canAnimate,duration=500}){
 let frame=null,start=0,from=[],to=[],visible=[],running=false;
 function write(values){visible=values;paint(values);}
 function settle(){if(frame!==null){cancel(frame);frame=null;}running=false;write(to.slice());}
 function tick(t){frame=null;if(!running)return;if(!canAnimate()){settle();return;}
  const p=clamp((t-start)/duration,0,1);write(to.map((n,i)=>p===1?n:Math.round(from[i]+(n-from[i])*ease(p))));
  if(p<1)frame=request(tick);else running=false;
 }
 function show(values,animate,reset=false){
  const next=values.map(n=>Math.max(0,Math.round(Number(n)||0)));
  if(!animate||!canAnimate()){to=next;settle();return;}
  if(running&&next.every((n,i)=>n===to[i])&&!reset)return;
  if(frame!==null)cancel(frame);
  from=reset||visible.length!==next.length?next.map(()=>0):visible.slice();
  to=next;write(from.slice());
  if(from.every((n,i)=>n===to[i])){running=false;frame=null;return;}
  start=now();running=true;frame=request(tick);
 }
 function refresh(values){
  const next=values.map(n=>Math.max(0,Math.round(Number(n)||0)));
  if(!running||!canAnimate()){to=next;settle();return;}
  // The polling ledger may add milliseconds. Keep the same deadline/ease.
  to=next;
 }
 function stop(){if(frame!==null)cancel(frame);frame=null;running=false;}
 return {show,refresh,settle,stop,running:()=>running,value:()=>visible.slice()};
}
const counters=new WeakMap();
const ids=['lnStatsTotal','lnStatsTracks','lnStatsArtists','lnStatsDays'];
function statsPaint(doc,data,period,fmt){
 const v=[data.total,data.trackCount,data.artistCount,data.activeDays];
 let s=counters.get(doc);
 if(!s){
   const w=doc.defaultView;
   if(!w?.requestAnimationFrame||!w?.cancelAnimationFrame)return false;
   s={active:false,period:null,fmt};
   s.counter=makeCounter({request:f=>w.requestAnimationFrame(f),cancel:id=>w.cancelAnimationFrame(id),now:()=>w.performance.now(),canAnimate:()=>allowed(doc)&&!doc.getElementById('bgDlg')?.hidden&&!doc.querySelector('[data-settings-panel="stats"]')?.hidden,paint:values=>{
     for(let i=0;i<ids.length;i++){const el=doc.getElementById(ids[i]);if(!el)continue;const value=i===0?s.fmt(values[i]):String(values[i]);if(el.textContent!==value)el.textContent=value;}
   }});
   counters.set(doc,s);
 }
 s.fmt=fmt;
 const isNew=!s.active, changed=s.period!==Number(period), enter=isNew||changed;
 s.active=true;s.period=Number(period);
 if(enter)s.counter.show(v,true,isNew);else s.counter.refresh(v);
 return enter&&allowed(doc);
}
function statsLeave(doc){const s=counters.get(doc);if(s){s.counter.settle();s.active=false;s.period=null;}}
function statsSettle(doc){const s=counters.get(doc);if(s)s.counter.settle();}
const animations=new WeakMap(), playingAnimations=new Set();
function animate(el,frames,timing,heavy=false){
 if(!el||!allowed(el.ownerDocument,heavy)||typeof el.animate!=='function')return null;
 animations.get(el)?.cancel();
 const a=el.animate(frames,timing);animations.set(el,a);const tracked={el,a};playingAnimations.add(tracked);
 const clear=()=>{playingAnimations.delete(tracked);if(animations.get(el)===a)animations.delete(el);};
 a.addEventListener('finish',clear,{once:true});a.addEventListener('cancel',clear,{once:true});
 return a;
}
function menuOpen(menu,x,y){
 if(!menu)return;
 const rect=menu.getBoundingClientRect();
 menu.style.transformOrigin=clamp(x-rect.left,12,Math.max(12,rect.width-12))+'px '+clamp(y-rect.top,10,Math.max(10,rect.height-10))+'px';
 animate(menu,[{transform:'scale(.94) translateY(-4px)',opacity:0},{transform:'scale(1.009) translateY(0)',opacity:1,offset:.76},{transform:'scale(1)',opacity:1}],{duration:250,easing:'cubic-bezier(.2,.82,.25,1)'});
}
function toastExit(el){return animate(el,[{transform:'translate(-50%,0) scale(1)',opacity:1},{transform:'translate(-50%,8px) scale(.97)',opacity:0}],{duration:190,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});}
function panelEnter(panel){
 return animate(panel,[{opacity:.45,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function playIcon(button){
 const svg=button?.querySelector('svg');
 return animate(svg,[{transform:'scale(.64)',opacity:.45},{transform:'scale(1.09)',opacity:1,offset:.76},{transform:'scale(1)',opacity:1}],{duration:200,easing:'cubic-bezier(.15,.82,.25,1)'});
}
function setText(el,text,swap=false){
 if(!el)return;const value=String(text??'');if(el.textContent===value)return;el.textContent=value;
 if(!swap)return;const heavy=allowed(el.ownerDocument,true);
 animate(el,[{opacity:0,transform:'translateY(4px)',...(heavy?{filter:'blur(2px)'}:{})},{opacity:1,transform:'translateY(0)',...(heavy?{filter:'blur(0)'}:{})}],{duration:240,easing:'cubic-bezier(.2,.72,.2,1)'});
}
const bound=new WeakSet(),resets=new WeakMap();
function bindCardScene(scene){
 if(!scene||bound.has(scene))return;bound.add(scene);
 const doc=scene.ownerDocument,w=doc.defaultView;if(!w?.requestAnimationFrame)return;
 let active=null,box=null,pending=null,frame=null;
 function reset(){if(frame!==null)w.cancelAnimationFrame(frame);frame=null;pending=null;
  if(active){active.classList.remove('ln-cf-tilt');for(const p of ['--cf-hover-rx','--cf-hover-ry','--cf-glare-x','--cf-glare-y'])active.style.removeProperty(p);}
  active=null;box=null;
 }
 function tick(){frame=null;if(!active||!pending||!allowed(doc,true)||active.getAttribute('aria-current')!=='true'||!active.isConnected){reset();return;}
   const [x,y]=pending;pending=null;
   active.style.setProperty('--cf-hover-rx',(-y*5).toFixed(2)+'deg');active.style.setProperty('--cf-hover-ry',(x*7).toFixed(2)+'deg');
   active.style.setProperty('--cf-glare-x',((x+1)*50).toFixed(1)+'%');active.style.setProperty('--cf-glare-y',((y+1)*50).toFixed(1)+'%');
 }
 scene.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse'||e.buttons||!allowed(doc,true)){reset();return;}
   const card=e.target.closest?.('.cf-card[aria-current="true"]');
   if(!card||!scene.contains(card)){reset();return;}
   if(card!==active){reset();active=card;box=card.getBoundingClientRect();card.classList.add('ln-cf-tilt');}
   if(!box.width||!box.height)return;
   pending=[clamp((e.clientX-box.left)/box.width*2-1,-1,1),clamp((e.clientY-box.top)/box.height*2-1,-1,1)];
   if(frame===null)frame=w.requestAnimationFrame(tick);
 },{passive:true});
 for(const e of ['pointerleave','pointerdown','pointercancel'])scene.addEventListener(e,reset,{passive:true});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)reset();});
 w.addEventListener('blur',reset);resets.set(doc,reset);
}
function resetCard(doc){resets.get(doc)?.();}
function sync(doc){statsSettle(doc);resetCard(doc);if(!allowed(doc)){for(const item of playingAnimations){if(item.el.ownerDocument===doc)item.a.cancel();}}}
return {ease,allowed,makeCounter,statsPaint,statsLeave,statsSettle,menuOpen,toastExit,panelEnter,playIcon,setText,bindCardScene,resetCard,sync};
});
