/* Clear glass optics: original static rounded-rectangle displacement texture.
   Only the narrow bevel refracts the live backdrop. No blur, no extra capture,
   no animation loop; cache by surface geometry and regenerate only after resize. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LNClearGlass=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const SVG='http://www.w3.org/2000/svg',SCALE=40,MAX_CACHE=24;
const TARGETS='.topbar,.seek,.btns,.modes,#scFooter,.side,.menu,.card,.glass,.pill,.scm-player';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function lensVector(x,y,w,h,radii){
 // Screen-space signed distance to the actual rounded rectangle; select each corner.
 const X=x-w/2,Y=y-h/2,corner=Y<0?(X<0?0:1):(X<0?3:2);
 const r=clamp(Number(radii[corner]||0),0,Math.min(w,h)/2);
 const qx=Math.abs(X)-(w/2-r),qy=Math.abs(Y)-(h/2-r);
 const ox=Math.max(qx,0),oy=Math.max(qy,0),norm=Math.hypot(ox,oy);
 const depth=r-(norm+Math.min(Math.max(qx,qy),0));
 // A strictly flat centre, bounded lens bevel in CSS pixels. The short inner
 // falloff makes a convincing bending line without defocusing the content.
 const band=Math.min(18,Math.min(w,h)*.32);
 if(depth>=band||band<=0)return [0,0];
 const s=1-clamp(depth/band,0,1);
 const shift=Math.min(15,band*.83)*s*s*(3-2*s);
 let gx,gy;
 if(norm>1e-5){gx=ox/norm*Math.sign(X);gy=oy/norm*Math.sign(Y);}
 else if(qx>qy){gx=Math.sign(X);gy=0;}else{gx=0;gy=Math.sign(Y);}
 // Inward sample direction keeps border pixels inside the captured surface.
 return [-gx*shift,-gy*shift];
}
function mapPixels(w,h,radii,mw,mh){
 const out=new Uint8ClampedArray(mw*mh*4);
 for(let j=0;j<mh;j++)for(let i=0;i<mw;i++){
  const [dx,dy]=lensVector((i+.5)*w/mw,(j+.5)*h/mh,w,h,radii),k=(j*mw+i)*4;
  out[k]=Math.round(127.5+dx/SCALE*255);
  out[k+1]=Math.round(127.5+dy/SCALE*255);
  out[k+2]=128;out[k+3]=255;
 }
 return out;
}
function makeSpec(w,h,radii){
 const w2=Math.max(2,Math.round(w/2)*2),h2=Math.max(2,Math.round(h/2)*2);
 const rs=radii.map(r=>Math.round(clamp(r,0,Math.min(w2,h2)/2)));
 const scale=Math.min(1,768/w2,480/h2);
 const mw=Math.max(2,Math.round(w2*scale)),mh=Math.max(2,Math.round(h2*scale));
 return {w:w2,h:h2,radii:rs,mw,mh,key:[w2,h2,...rs].join(':')};
}
function eligible(doc){
 const r=doc?.documentElement,b=doc?.body,w=doc?.defaultView;
 return !!(r&&b&&w&&!doc.hidden&&r.dataset.liquidGlass==='true'&&!r.classList.contains('mobile')&&
   Number(b.dataset.lite||0)===0&&w.CSS?.supports?.('backdrop-filter','url("#lnClearGlass")')&&w.ResizeObserver);
}
function radius(v,w,h){const s=String(v||'0').split(' ')[0];return clamp((parseFloat(s)||0)*(s.endsWith('%')?Math.min(w,h)/100:1),0,Math.min(w,h)/2);}
const states=new WeakMap();
function create(doc){
 const view=doc.defaultView,svg=doc.createElementNS(SVG,'svg'),defs=doc.createElementNS(SVG,'defs');
 svg.setAttribute('width','0');svg.setAttribute('height','0');svg.setAttribute('aria-hidden','true');
 svg.style.cssText='position:fixed;width:0;height:0;pointer-events:none;overflow:hidden';svg.append(defs);doc.body.append(svg);
 const st={doc,view,svg,defs,cache:new Map(),targets:new Set(),bound:new Map(),serial:0,timer:null,ro:null};
 st.ro=new view.ResizeObserver(()=>schedule(st));states.set(doc,st);return st;
}
function scan(st){
 const set=new Set(st.doc.querySelectorAll(TARGETS));
 for(const el of st.targets)if(!set.has(el)){st.ro.unobserve(el);el.style.removeProperty('--lnlg-filter');st.bound.delete(el);}
 for(const el of set)if(!st.targets.has(el))st.ro.observe(el);
 st.targets=set;
}
function schedule(st){if(st.timer!==null)return;st.timer=st.view.setTimeout(()=>{st.timer=null;update(st);},75);}
function texture(st,spec){
 let entry=st.cache.get(spec.key);
 if(entry){st.cache.delete(spec.key);st.cache.set(spec.key,entry);return entry;}
 const doc=st.doc,canvas=doc.createElement('canvas');canvas.width=spec.mw;canvas.height=spec.mh;
 const ctx=canvas.getContext('2d');if(!ctx)return null;
 const image=ctx.createImageData(spec.mw,spec.mh);image.data.set(mapPixels(spec.w,spec.h,spec.radii,spec.mw,spec.mh));ctx.putImageData(image,0,0);
 const filter=doc.createElementNS(SVG,'filter'),id='lnClearGlass'+(++st.serial);
 for(const [k,v] of Object.entries({id,filterUnits:'userSpaceOnUse',primitiveUnits:'userSpaceOnUse',x:'0',y:'0',width:String(spec.w),height:String(spec.h),'color-interpolation-filters':'sRGB'}))filter.setAttribute(k,v);
 const map=doc.createElementNS(SVG,'feImage');
 for(const [k,v] of Object.entries({href:canvas.toDataURL('image/png'),x:'0',y:'0',width:String(spec.w),height:String(spec.h),preserveAspectRatio:'none',result:'lens'}))map.setAttribute(k,v);
 const disp=doc.createElementNS(SVG,'feDisplacementMap');
 for(const [k,v] of Object.entries({in:'SourceGraphic',in2:'lens',scale:String(SCALE),xChannelSelector:'R',yChannelSelector:'G'}))disp.setAttribute(k,v);
 filter.append(map,disp);st.defs.append(filter);entry={filter,id};st.cache.set(spec.key,entry);return entry;
}
function update(st){
 if(!eligible(st.doc)){dispose(st);return;}
 const used=new Set();
 for(const el of st.targets){
   // SC transport elements share their fixed footer and must not layer two filters.
   const sc=st.doc.documentElement.classList.contains('sc-desktop')&&el.matches('.btns,.modes,.seek')&&el.closest('.center,#scFooter');
   const w=el.offsetWidth,h=el.offsetHeight;
   if(sc||!el.isConnected||w<2||h<2){
     if(st.bound.has(el)){el.style.removeProperty('--lnlg-filter');st.bound.delete(el);}continue;
   }
   const css=st.view.getComputedStyle(el);
   // SoundCloud library refraction belongs to a separate pseudo-element; its
   // siblings and viewport-fixed playlist children never inherit a filter context.
   const sheet=st.doc.documentElement.classList.contains('sc-desktop')&&el.matches('.side')
     ?st.view.getComputedStyle(el,'::before'):css;
   if(css.visibility==='hidden'||css.display==='none')continue;
   const rs=['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(n=>radius(sheet[n],w,h));
   const spec=makeSpec(w,h,rs);used.add(spec.key);if(st.bound.get(el)===spec.key)continue;
   const e=texture(st,spec);if(!e)continue;
   el.style.setProperty('--lnlg-filter','url("#'+e.id+'")');st.bound.set(el,spec.key);
 }
 // Bound memory during interactive resize. Keep maps referenced by currently
 // visible surfaces; reuse recent unreferenced geometries until reaching cap.
 const boundKeys=new Set(st.bound.values());for(const key of [...st.cache.keys()]){if(st.cache.size<=MAX_CACHE)break;if(!used.has(key)&&!boundKeys.has(key)){st.cache.get(key).filter.remove();st.cache.delete(key);}}
}
function dispose(st){
 if(st.timer!==null)st.view.clearTimeout(st.timer);st.ro.disconnect();
 for(const el of st.targets)el.style.removeProperty('--lnlg-filter');st.svg.remove();states.delete(st.doc);
}
function sync(doc){
 if(!eligible(doc)){const st=states.get(doc);if(st)dispose(st);return;}
 const st=states.get(doc)||create(doc);scan(st);schedule(st);
}
return {SCALE,lensVector,mapPixels,makeSpec,eligible,sync};
});
