/* One optional dance companion. Uses the existing player's visual tick; never owns an animation loop. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.lnApp?.mobile&&!root.document?.documentElement.classList.contains("mobile"))root.LNDancingCat=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rect=r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom});
const overlap=(a,b,p=0)=>a.left<b.right+p&&a.right>b.left-p&&a.top<b.bottom+p&&a.bottom>b.top-p;
/* Keep the lower source edge outside the actual viewport, even at maximum deformation.
   The visible rectangle alone is used for collision checks. */
function place(area,obstacles,viewport){
 if(!area||viewport.width<900||viewport.height<620)return null;
 const width=area.right-area.left,height=area.bottom-area.top;
 if(width<550||height<440||area.bottom<viewport.height-16)return null;
 const left=Math.ceil(area.left+18),max=Math.min(240,Math.round(width*.16),Math.round(height*.24));
 for(let size=max;size>=100;size-=12){
  const top=Math.ceil(viewport.height-size*.88);
  for(let x=left;x+size<=area.left+width*.33;x+=14){
   const box={left:x,top,right:x+size,bottom:viewport.height};
   if(box.left<0||box.right>viewport.width||box.top<area.top||obstacles.some(r=>overlap(box,r,10)))continue;
   return {left:x,top,size};
  }
 }
 return null;
}
const ease=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x);};
const bell=(x,y,cx,cy,rx,ry)=>Math.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2));
/* Spring bones: chest, head/neck, muzzle, and independently lagging ears.
   An onset launches the springs; without audio energy they decay to rest. */
function makeBeatRig(){
 const joints=Array.from({length:5},()=>({x:0,v:0}));
 const omega=[16,22,27,23,20],damp=[.67,.52,.62,.56,.57];
 let time=0,lastBeat=-Infinity,previous=0,noise=0,side=1,count=0;
 function step(milliseconds,energy){
  const ms=clamp(Number(milliseconds)||0,0,100);time+=ms;
  const kick=clamp(Number(energy)||0,0,1),rise=kick-previous;
  const threshold=Math.max(.038,noise*2.6);
  if(ms>0&&time-lastBeat>=155&&kick>=.13&&rise>threshold){
   lastBeat=time;side=-side;count++;
   const strength=clamp(.36+kick*.6+rise*.3,.4,1.15);
   const impulses=[side*.12,.14*side,.17,-.13*side,.15*side];
   joints.forEach((joint,i)=>joint.v+=strength*impulses[i]*omega[i]*2.35);
  }
  noise+=(Math.max(0,rise)-noise)*Math.min(.35,ms/350);
  previous=kick;
  let left=ms/1000;
  while(left>0){const dt=Math.min(left,1/120);left-=dt;
   joints.forEach((joint,i)=>{const w=omega[i];joint.v+=(-w*w*joint.x-2*damp[i]*w*joint.v)*dt;joint.x+=joint.v*dt;
    if(Math.abs(joint.x)<.00015&&Math.abs(joint.v)<.002){joint.x=0;joint.v=0;}});
  }
  return pose();
 }
 function pose(){return {chest:joints[0].x,head:joints[1].x,muzzle:joints[2].x,leftEar:joints[3].x,rightEar:joints[4].x};}
 return {step,pose,resetInput:()=>{previous=0;noise=0;},count:()=>count,active:()=>joints.some(j=>j.x!==0||j.v!==0)};
}
/* Dense 2D linear blend skinning. The chest/root stays pinned, the neck turns the
   head, and the local muzzle / ear bones deform only their anatomical region. */
function skinPoint(x,y,p){
 const pin=1-ease(.77,1,y),h=1-ease(.54,.91,y);
 const chest=bell(x,y,.5,.78,.55,.27),dx=x-.5,dy=y-.74;
 const angle=clamp(p.head||0,-.22,.22),c=Math.cos(angle),s=Math.sin(angle);
 const chestTilt=clamp(p.chest||0,-.19,.19),squish=clamp(p.muzzle||0,-.20,.20);
 let X=x+(dx*c-dy*s-dx)*h+chestTilt*chest*.30;
 let Y=y+(dx*s+dy*c-dy)*h-chestTilt*chest*.08;
 const face=bell(x,y,.5,.55,.46,.36);
 X+=dx*squish*face*1.48; Y-= (y-.55)*squish*face*1.5+squish*face*.21;
 const l=bell(x,y,.12,.16,.29,.32),r=bell(x,y,.88,.16,.29,.32);
 const le=clamp(p.leftEar||0,-.22,.22),re=clamp(p.rightEar||0,-.22,.22);
 X+=le*l*(.48-y*.3)+re*r*(.48-y*.3);
 Y+=le*l*.33-re*r*.33;
 // Smoothly pin all influences at the lower edge; the cut can never lift.
 return [x+(X-x)*pin,y+(Y-y)*pin];
}
/* Full-body cartoon variant: bend the torso while feet stay pinned; ears and cheeks lag the bass. */
function skinBoykisserPoint(x,y,p){
 const pin=1-ease(.78,1,y),head=bell(x,y,.51,.31,.58,.43);
 const belly=bell(x,y,.50,.74,.55,.34),dx=x-.5,dy=y-.49;
 const a=clamp(p.head||0,-.22,.22)*.8,c=Math.cos(a),s=Math.sin(a);
 const swing=clamp(p.chest||0,-.19,.19),squish=clamp(p.muzzle||0,-.2,.2);
 let X=x+(dx*c-dy*s-dx)*head+swing*belly*.36+dx*squish*belly*.78;
 let Y=y+(dx*s+dy*c-dy)*head-(y-.72)*squish*belly*.8+squish*belly*.045;
 const l=bell(x,y,.35,.12,.22,.29),r=bell(x,y,.72,.12,.22,.29);
 const le=clamp(p.leftEar||0,-.22,.22),re=clamp(p.rightEar||0,-.22,.22);
 X+=le*l*.5+re*r*.5; Y+=le*l*.2-re*r*.2;
 return [x+(X-x)*pin,y+(Y-y)*pin];
}
const MESH_X=18,MESH_Y=20;
function makeMesh(){
 const data=new Float32Array((MESH_X+1)*(MESH_Y+1)*4),indices=new Uint16Array(MESH_X*MESH_Y*6);let k=0;
 for(let y=0;y<=MESH_Y;y++)for(let x=0;x<=MESH_X;x++){
  data[k++]=0;data[k++]=0;data[k++]=x/MESH_X;data[k++]=y/MESH_Y;
 }
 k=0;for(let y=0;y<MESH_Y;y++)for(let x=0;x<MESH_X;x++){
  const a=y*(MESH_X+1)+x,b=a+1,c=a+MESH_X+1,d=c+1;
  indices.set([a,c,b,b,c,d],k);k+=6;
 }
 return {data,indices};
}
function makeRenderer(doc,host,img){
 const canvas=doc.createElement('canvas');canvas.className='ln-dance-mesh';canvas.width=canvas.height=320;
 canvas.setAttribute('aria-hidden','true');
 let gl;
 try{gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});}catch{}
 if(!gl)return null;
 const compile=(type,source)=>{const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;};
 try{
  const vertex=compile(gl.VERTEX_SHADER,'attribute vec2 position;attribute vec2 uv;varying vec2 tex;void main(){gl_Position=vec4(position,0.,1.);tex=uv;}');
  const fragment=compile(gl.FRAGMENT_SHADER,'precision mediump float;varying vec2 tex;uniform sampler2D cat;void main(){gl_FragColor=texture2D(cat,tex);}');
  const program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  gl.deleteShader(vertex);gl.deleteShader(fragment);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const {data,indices}=makeMesh(),vbo=gl.createBuffer(),ibo=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
  const pos=gl.getAttribLocation(program,'position'),uv=gl.getAttribLocation(program,'uv');
  gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,16,0);gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,16,8);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.uniform1i(gl.getUniformLocation(program,'cat'),0); gl.clearColor(0,0,0,0);
  let ready=false,aspect=1,lost=false;
  img.after(canvas);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;delete host.dataset.mesh;});
  canvas.addEventListener('webglcontextrestored',()=>{canvas.remove();delete host.dataset.mesh;});
  function upload(){
   if(lost||!img.complete||!img.naturalWidth)return false;
   aspect=img.naturalWidth/img.naturalHeight;gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);ready=true;host.dataset.mesh='true';return true;
  }
  function draw(p){
   if(lost||!ready)return false;
   const fullBody=['boykisser','kotost','contented','luna'].includes(host.dataset.cat),cartoon=['boykisser','kotost','contented'].includes(host.dataset.cat),sx=Math.min(.84,(fullBody?.83:.96)*aspect),sy=sx/aspect,top=(fullBody?.875:1.035)-sy;
   for(let k=0;k<data.length;k+=4){
    const [x,y]=(cartoon?skinBoykisserPoint:skinPoint)(data[k+2],data[k+3],p);
    data[k]=2*(.5+(x-.5)*sx)-1;data[k+1]=1-2*(top+y*sy);
   }
   gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
   gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
   return true;
  }
  return {upload,draw,ready:()=>ready&&!lost};
 }catch{canvas.remove();return null;}
}
function normalizeChoice(id,entries){
 return entries.find(e=>e.id===id)||entries.find(e=>e.id==='komaru')||entries[0]||null;
}
function makeController(doc,entries){
 const host=doc.getElementById('lnDanceCat'),img=host?.querySelector('img'),root=doc.documentElement,body=doc.body,w=doc.defaultView;
 if(!host||!img)return null;
 let opts={enabled:false,id:'komaru',reduced:false,lite:0},playing=false,track=false,dirty=true,lastPlan=-Infinity,lastTick=null,lastDraw=-Infinity,box=null,renderer=null,attempted=false,rig=makeBeatRig(),needsDraw=true;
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
 function ensureRenderer(){
  if(!attempted){attempted=true;renderer=makeRenderer(doc,host,img);}
  if(renderer?.upload())needsDraw=true;
 }
 img.addEventListener('load',()=>{if(opts.enabled){ensureRenderer();if(!host.hidden)paint(true);}});
 img.addEventListener('error',()=>{delete host.dataset.mesh;});
 function paint(force=false){
  if(!renderer?.ready())return;
  if(force||needsDraw){renderer.draw(opts.reduced?{chest:0,head:0,muzzle:0,leftEar:0,rightEar:0}:rig.pose());needsDraw=false;}
 }
 function syncPose(){
  const run=!host.hidden&&playing&&!opts.reduced&&!doc.hidden;
  if(host.dataset.playing!==String(run))host.dataset.playing=String(run);
  if(host.dataset.reduced!==String(opts.reduced))host.dataset.reduced=String(opts.reduced);
  if(!run)lastTick=null;
 }
 function hide(){box=null;host.hidden=true;lastTick=null;syncPose();}
 function render(now,force=false){
  if(!valid()){hide();return;}
  if(force||dirty||(playing&&now-lastPlan>500)){
   dirty=false;lastPlan=now;const next=plan();
   if(!next){hide();return;}
   const wasHidden=host.hidden,changed=!box||box.left!==next.left||box.top!==next.top||box.size!==next.size;
   if(changed){
    host.style.left=next.left+'px';host.style.top=next.top+'px';host.style.width=host.style.height=next.size+'px';box=next;
   }
   host.hidden=false;if(wasHidden||changed||(opts.reduced&&needsDraw))paint(true);
  }
  syncPose();
 }
 function configure(next){
  const old=opts;opts={enabled:next.enabled===true,id:next.id,reduced:next.reduced===true,lite:Number(next.lite)||0};
  const cat=normalizeChoice(opts.id,entries);
  if(!cat)opts.enabled=false;
  if(cat&&opts.enabled&&img.getAttribute('src')!==cat.src){delete host.dataset.mesh;img.src=cat.src;host.dataset.cat=cat.id;dirty=true;rig=makeBeatRig();needsDraw=true;if(img.complete&&img.naturalWidth)ensureRenderer();}
  if(old.enabled!==opts.enabled||old.lite!==opts.lite||old.reduced!==opts.reduced||old.id!==opts.id){dirty=true;needsDraw=true;lastTick=null;if(old.reduced!==opts.reduced)rig=makeBeatRig();}
  render(w.performance.now(),true);
 }
 function tick(now,next){
  const was=playing,wasTrack=track;playing=next.playing===true;track=next.hasTrack===true;
  if(wasTrack!==track||was!==playing)dirty=true;
  if(!opts.enabled){if(!host.hidden)hide();return;}
  render(now);
  if(!host.hidden&&playing&&!opts.reduced){
   if(lastTick===null){lastTick=now;rig.resetInput();}
   const moving=rig.active();rig.step(now-lastTick,next.kick);lastTick=now;
   if(moving||rig.active())needsDraw=true;
   if(needsDraw&&now-lastDraw>=32){lastDraw=now;paint();}
  }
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
return Object.freeze({place,normalizeChoice,makeController,makeBeatRig,skinPoint,skinBoykisserPoint,makeMesh});
});
