/* A single, dependency-free WebGL vinyl mesh. The original CSS disc is the fallback. */
(() => {
  'use strict';
  const root=document.documentElement,stage=document.getElementById('stage'),host=stage?.querySelector('.cover'),art=document.getElementById('coverImg');
  if(!host||!art)return;
  const canvas=document.createElement('canvas');canvas.className='ln-vinyl3d';canvas.setAttribute('aria-hidden','true');
  let gl=null,res=null,failed=false,raf=0,angle=0,last=0,drawAt=0,textureSrc='',textureReady=false,texAspect=[1,1],renderCount=0;
  const reducedQuery=matchMedia('(prefers-reduced-motion: reduce)');
  let pointerX=0,pointerY=0,tiltX=0,tiltY=0;
  const vertex=`
  attribute vec3 aP; attribute vec3 aN; attribute float aM;
  uniform float uY; uniform float uX;
  varying vec3 vP; varying vec3 vN; varying float vM;
  vec3 tilt(vec3 p){float c=cos(uY),s=sin(uY),cx=cos(uX),sx=sin(uX);vec3 q=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);return vec3(q.x,cx*q.y-sx*q.z,sx*q.y+cx*q.z);}
  void main(){vec3 p=tilt(aP);vP=aP;vN=tilt(aN);vM=aM;gl_Position=vec4(p.x*3.91,p.y*3.91,-p.z*1.4,4.5-p.z);}
  `;
  const fragment=`
  precision mediump float;
  varying vec3 vP; varying vec3 vN; varying float vM;
  uniform sampler2D uTex; uniform vec2 uAspect; uniform float uSpin; uniform float uResolution;
  void main(){
   float r=length(vP.xy),th=atan(vP.y,vP.x);
   vec3 n=normalize(vN);float light=max(0.0,dot(n,normalize(vec3(-.5,.75,1.0))));
   if(vM>.4){float glint=pow(max(0.0,dot(n,normalize(vec3(-.6,.65,.8)))),7.0);gl_FragColor=vec4(vec3(.035,.038,.043)+glint*.13,1.);return;}
   if(r<.432){
     float c=cos(uSpin),s=sin(uSpin);vec2 p=mat2(c,-s,s,c)*vP.xy;
     vec2 uv=vec2(.5)+p/(2.*.432)*uAspect;
     vec4 label=texture2D(uTex,clamp(uv,0.,1.));vec3 col=mix(vec3(.075,.08,.085),label.rgb,label.a);
     float paper=.92+light*.10;col*=paper;
     float ink=smoothstep(.416,.432,r);col=mix(col,vec3(.06,.063,.067),ink);
     if(r<.035)col=mix(col,vec3(.12,.12,.13),(1.-smoothstep(.018,.035,r))*.6);
     gl_FragColor=vec4(col,1.);return;
   }
   // Fine radial grooves, run-out rings and stationary anisotropic highlights.
   float sector=pow(max(0.,cos(th-1.15)),18.)+pow(max(0.,cos(th+2.04)),26.);
   float broad=pow(max(0.,cos(th-1.1)),4.)+pow(max(0.,cos(th+2.1)),5.);
   float freq=min(650.,max(85.,uResolution*.78));
   float wave=sin(r*freq+sin(r*26.)*.28);
   float alias=clamp(uResolution/390.,.32,1.);
   float grooves=(wave*.010+sin(r*freq*.5)*.006)*alias;
   float grooveBand=.008*sin(r*70.)+.006*cos(r*39.);
   float base=.027+.025*light+.056*broad+.08*sector+grooves+grooveBand;
   float rim=smoothstep(.969,.988,r);float deadwax=1.-smoothstep(.445,.49,r);
   base=mix(base,.04+.040*broad+grooves*.2,deadwax*.7);
   base=mix(base,.025+.042*sector,rim);
   gl_FragColor=vec4(vec3(base*.95,base*.985,base*1.035),1.);
  }`;
  function mesh(){
    const arr=[],N=144,TAU=Math.PI*2;
    function pt(r,z,t,nr,nz,m){return [r*Math.cos(t),r*Math.sin(t),z,nr*Math.cos(t),nr*Math.sin(t),nz,m];}
    function ring(r1,z1,r2,z2,nr,nz,m){
      for(let i=0;i<N;i++){let t=i*TAU/N,u=(i+1)*TAU/N,a=pt(r1,z1,t,nr,nz,m),b=pt(r2,z2,t,nr,nz,m),c=pt(r2,z2,u,nr,nz,m),d=pt(r1,z1,u,nr,nz,m);arr.push(...a,...b,...c,...a,...c,...d);}
    }
    ring(.016,.027,.979,.027,0,1,0);
    ring(.979,.027,1,.011,.67,.74,1);
    ring(1,.011,1,-.022,1,0,1);
    ring(1,-.022,.979,-.034,.67,-.74,1);
    ring(.979,-.034,.016,-.034,0,-1,1);
    ring(.016,-.034,.016,.027,-1,0,1);
    return new Float32Array(arr);
  }
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){gl.deleteShader(s);throw Error('Vinyl shader unavailable');}return s;}
  function init(){
    if(res)return true;if(failed)return false;
    try{
      gl=gl||canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:true,powerPreference:root.classList.contains('mobile')?'low-power':'default',preserveDrawingBuffer:false});
      if(!gl)throw Error('No WebGL');
      const vs=shader(gl.VERTEX_SHADER,vertex),fs=shader(gl.FRAGMENT_SHADER,fragment),prog=gl.createProgram();gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);gl.deleteShader(vs);gl.deleteShader(fs);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error('Vinyl program unavailable');
      const data=mesh(),buffer=gl.createBuffer(),tex=gl.createTexture();
      gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      for(const [name,size,off] of [['aP',3,0],['aN',3,12],['aM',1,24]]){const loc=gl.getAttribLocation(prog,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,28,off);}
      gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      const uniforms={};for(const id of ['uY','uX','uSpin','uTex','uAspect','uResolution'])uniforms[id]=gl.getUniformLocation(prog,id);
      res={prog,buffer,tex,uniforms,count:data.length/7};canvas.dataset.triangles=String(res.count/3);return true;
    }catch{failed=true;host.classList.remove('ln-vinyl3d-active');return false;}
  }
  function upload(){
    if(!res||!art.complete||!art.naturalWidth||!art.naturalHeight)return false;
    const src=art.currentSrc||art.src;
    if(textureReady&&src===textureSrc)return true;
    try{
      gl.bindTexture(gl.TEXTURE_2D,res.tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      // Bound texture memory: scale existing cover locally and preserve its center crop.
      const w=art.naturalWidth,h=art.naturalHeight,max=Math.min(512,gl.getParameter(gl.MAX_TEXTURE_SIZE)),f=Math.min(1,max/Math.max(w,h));
      const tex=document.createElement('canvas');tex.width=Math.max(1,Math.round(w*f));tex.height=Math.max(1,Math.round(h*f));tex.getContext('2d').drawImage(art,0,0,tex.width,tex.height);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tex);
      if(gl.getError()!==gl.NO_ERROR)throw Error('Texture unavailable');
      texAspect=[Math.min(1,h/w),Math.min(1,w/h)];textureSrc=src;textureReady=true;return true;
    }catch{textureReady=false;return false;}
  }
  function enabled(){
    return root.dataset.vinylCovers==='true'&&root.dataset.vinyl3d!=='false'&&root.dataset.uiStyle!=='soundcloud'&&!stage.classList.contains('yt')&&!stage.classList.contains('local-video')&&document.body.dataset.lite!=='2'&&!document.body.classList.contains('ln-colonized');
  }
  function spinning(){return root.dataset.vinylPlaying==='true'&&root.dataset.motion!=='reduced'&&!reducedQuery.matches;}
  function schedule(){if(!raf&&!document.hidden)raf=requestAnimationFrame(draw);}
  function draw(now){
    raf=0;
    if(!enabled()||document.hidden){last=0;host.classList.remove('ln-vinyl3d-active');return;}
    if(host.offsetWidth<2||host.offsetHeight<2||Number(getComputedStyle(host).opacity)<.01){last=0;return;}
    if(!canvas.isConnected)host.append(canvas);
    if(!init()||!upload()){host.classList.remove('ln-vinyl3d-active');last=0;return;}
    const spin=spinning(),mobile=root.classList.contains('mobile'),period=mobile?1000/30:1000/60;
    if(spin&&last&&now-drawAt<period-1){schedule();return;}
    if(spin&&last)angle=(angle+Math.min(100,now-last)*Math.PI*2/1800)%(Math.PI*2);
    last=spin?now:0;drawAt=now;
    const dpr=Math.min(mobile?1.3:1.6,Math.max(1,devicePixelRatio||1)),size=Math.min(mobile?640:1100,Math.max(16,Math.round(Math.min(host.offsetWidth,host.offsetHeight)*dpr)));
    if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size;gl.viewport(0,0,size,size);}
    const tilt=Math.max(-30,Math.min(30,parseFloat(getComputedStyle(root).getPropertyValue('--cover-angle'))||0))*Math.PI/180;
    const split=root.dataset.playerLayout==='split'&&stage.clientWidth>=680&&(stage.classList.contains('lyrOn')||stage.classList.contains('noLyrics'));
    const parallax=root.dataset.motion!=='reduced'&&!reducedQuery.matches&&!mobile;
    const targetX=parallax?pointerX:0,targetY=parallax?pointerY:0;
    tiltX+=(targetX-tiltX)*.21;tiltY+=(targetY-tiltY)*.21;
    const u=res.uniforms;gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(res.prog);
    gl.uniform1f(u.uY,(split?tilt:tilt*.40)+tiltX);gl.uniform1f(u.uX,(split?-.055:-.085)+tiltY);gl.uniform1f(u.uSpin,angle);gl.uniform2f(u.uAspect,...texAspect);gl.uniform1f(u.uResolution,size);gl.uniform1i(u.uTex,0);
    gl.drawArrays(gl.TRIANGLES,0,res.count);
    host.classList.add('ln-vinyl3d-active');canvas.dataset.angle=angle.toFixed(4);canvas.dataset.frames=String(++renderCount);
    if(spin||Math.abs(targetX-tiltX)>.002||Math.abs(targetY-tiltY)>.002)schedule();
  }
  function refresh(){if(!enabled()){if(raf)cancelAnimationFrame(raf);raf=0;last=0;host.classList.remove('ln-vinyl3d-active');return;}schedule();}
  host.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||!enabled()||root.dataset.motion==='reduced')return;
    const r=host.getBoundingClientRect();if(r.width<1||r.height<1)return;
    pointerX=Math.max(-1,Math.min(1,(e.clientX-r.left)/r.width*2-1))*.19;
    pointerY=Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height*2-1))*.15;
    refresh();
  },{passive:true});
  host.addEventListener('pointerleave',()=>{pointerX=pointerY=0;refresh();},{passive:true});
  reducedQuery.addEventListener?.('change',refresh);
  art.addEventListener('load',()=>{textureReady=false;refresh();});
  new MutationObserver(refresh).observe(art,{attributes:true,attributeFilter:['src']});
  new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-vinyl-covers','data-vinyl3d','data-ui-style','data-vinyl-playing','data-motion','data-player-layout','style']});
  new MutationObserver(refresh).observe(stage,{attributes:true,attributeFilter:['class']});
  new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['data-lite','class']});
  new ResizeObserver(refresh).observe(host);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0;}else refresh();});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();res=null;textureReady=false;failed=true;host.classList.remove('ln-vinyl3d-active');if(raf)cancelAnimationFrame(raf);raf=0;last=0;});
  canvas.addEventListener('webglcontextrestored',()=>{failed=false;textureReady=false;res=null;refresh();});
  refresh();
})();
