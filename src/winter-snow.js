/* Optional interactive winter simulation. No audio/media access or app-state dependencies. */
(() => {
  'use strict';
  const root=document.documentElement, KEY='ln.winterSnow';
  const boot=()=>{
    if(document.getElementById('lnWinterCanvas'))return;
    const panel=document.querySelector('[data-settings-panel="appearance"]');
    if(!panel)return;
    const group=document.createElement('div');
    group.className='settingsGroup ln-winter-settings';
    group.innerHTML='<h4>Зимний режим</h4><label class="chk"><input id="lnWinterSnow" type="checkbox"><span></span>Физический снег и снежки</label><p class="small">Снег оседает на кнопках и краях окна. Потяни за сугроб, чтобы собрать снежок, и покатай его по снегу. Нажатия кнопок остаются обычными. При экономии ресурсов эффект отключается.</p><button class="chipB" id="lnWinterClear" type="button">Убрать весь снег</button>';
    const first=panel.querySelector('.settingsGroup');if(first)first.after(group);else panel.append(group);
    const checkbox=group.querySelector('#lnWinterSnow'),clear=group.querySelector('#lnWinterClear');
    const cv=document.createElement('canvas');cv.id='lnWinterCanvas';cv.setAttribute('aria-hidden','true');cv.hidden=true;
    document.body.append(cv);
    const ctx=cv.getContext('2d',{alpha:true});
    if(!ctx){checkbox.disabled=true;return;}
    const touch=matchMedia('(pointer:coarse)'),motion=matchMedia('(prefers-reduced-motion:reduce)');
    const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
    const random=(a,b)=>a+(b-a)*Math.random();
    const saved=()=>{try{return localStorage.getItem(KEY)==='1';}catch{return false;}};
    let enabled=saved(),running=false,frame=0,last=0,lastScan=0,acc=0,W=0,H=0,dirty=true,drag=null;
    let flakes=[],balls=[],surfaces=[],bottom=null,snowByElement=new WeakMap(),clickBlock=null;
    const BIN=9, LIMIT=5;
    const modal=()=>[...document.querySelectorAll('.over:not([hidden])')].some(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none');
    const allowed=()=>enabled&&!document.hidden&&!motion.matches&&root.dataset.motion!=='reduced'&&document.body.dataset.lite!=='2'&&!modal();
    const isControl=t=>t?.closest?.('button,input,select,textarea,a,[role="button"]');
    const height=(s,i)=>s.mass[i]||0;
    const surface=(el,l,r,y,mass)=>{
      const count=Math.max(1,Math.ceil((r-l)/BIN)),old=mass||[];
      const next=new Float32Array(count);
      for(let i=0;i<count;i++)next[i]=old[Math.min(i,old.length-1)]||0;
      return {el,l,r,y,mass:next};
    };
    function resize(){
      W=innerWidth;H=innerHeight;
      const dpr=Math.min(devicePixelRatio||1,touch.matches?1.15:1.5);
      cv.width=Math.max(1,Math.round(W*dpr));cv.height=Math.max(1,Math.round(H*dpr));
      ctx.setTransform(dpr,0,0,dpr,0,0);
      bottom=surface(null,0,W,H-1,bottom?.mass);
      dirty=true;
      balls.forEach(b=>{b.x=clamp(b.x,b.r,W-b.r);b.y=clamp(b.y,b.r,H-b.r);});
    }
    function scan(){
      dirty=false;
      const next=[];
      // Rects collected only on this low-rate pass, never inside the per-flake loop.
      for(const el of document.querySelectorAll('button:not([disabled]),.pl,.song')){
        if(next.length>=66)break;
        const r=el.getBoundingClientRect();
        if(r.width<18||r.height<13||r.height>100||r.top<3||r.top>=H-8||r.right<4||r.left>W-4)continue;
        const x=clamp(r.left+r.width*.5,1,W-1),y=clamp(r.top+Math.min(6,r.height*.4),1,H-1);
        const hit=document.elementFromPoint(x,y);
        if(!hit||!(el===hit||el.contains(hit)))continue;
        const l=Math.max(0,r.left+2),rr=Math.min(W,r.right-2);
        if(rr-l<14)continue;
        const old=snowByElement.get(el);
        const s=surface(el,l,rr,r.top,old?.mass);
        snowByElement.set(el,s); next.push(s);
      }
      surfaces=next.sort((a,b)=>a.y-b.y);
      if(bottom)surfaces.push(bottom);
      lastScan=performance.now();
    }
    function index(s,x){return clamp(Math.floor((x-s.l)/BIN),0,s.mass.length-1);}
    function deposit(s,x,amount){
      const i=index(s,x); s.mass[i]=Math.min(s===bottom?24:10,s.mass[i]+amount);
      if(s.mass[i]>4){
        for(const j of [i-1,i+1])if(j>=0&&j<s.mass.length&&s.mass[j]+2<s.mass[i]){
          const slide=Math.min(.35,(s.mass[i]-s.mass[j])*.15);
          s.mass[i]-=slide;s.mass[j]+=slide;
        }
      }
    }
    function spawn(seed=false){
      const r=random(.7,2.15);
      flakes.push({x:random(0,W),y:seed?random(0,H):random(-18,-3),r,vx:random(-15,15),vy:random(50,115),phase:random(0,6.283),alpha:random(.5,.94)});
    }
    function reset(){
      flakes=[];balls=[];drag=null;snowByElement=new WeakMap();bottom=surface(null,0,W,H-1);
      surfaces=[];dirty=true;ctx.clearRect(0,0,W,H);
    }
    function initFlakes(){
      if(!flakes.length)for(let i=0;i<(touch.matches?40:75);i++)spawn(true);
    }
    function stop(){
      running=false;cancelAnimationFrame(frame);frame=0;last=0;cv.hidden=true;
      if(drag){drag.ball.held=false;drag=null;}
    }
    function sync(){
      clear.disabled=!enabled;root.dataset.winterSnow=enabled?'on':'off';
      if(!allowed()){if(running)stop();return;}
      if(!running){if(W!==innerWidth||H!==innerHeight)resize();dirty=true;initFlakes();running=true;cv.hidden=false;last=0;frame=requestAnimationFrame(tick);}
    }
    function toggle(v){
      enabled=checkbox.checked=!!v;
      try{localStorage.setItem(KEY,enabled?'1':'0');}catch{}
      if(!enabled){stop();reset();}
      sync();
    }
    checkbox.checked=enabled;checkbox.addEventListener('change',()=>toggle(checkbox.checked));
    clear.addEventListener('click',()=>{reset();initFlakes();});
    function snowAt(x,y,r=12,need=.4){
      let best=null,bestD=Infinity;
      for(const s of surfaces){
        if(x<s.l-r||x>s.r+r)continue;
        const i=index(s,x),h=height(s,i);if(h<need)continue;
        const top=s.y-h,d=Math.abs(y-top);
        if(d<=r&&d<bestD){best={s,i};bestD=d;}
      }
      return best;
    }
    function harvest(b){
      let got=0;
      for(const s of surfaces){
        if(b.x+b.r<s.l||b.x-b.r>s.r||Math.abs(b.y+b.r-s.y)>b.r+25)continue;
        let i0=index(s,b.x-b.r),i1=index(s,b.x+b.r);
        if(i0>i1)[i0,i1]=[i1,i0];
        for(let i=i0;i<=i1;i++){
          const h=s.mass[i],x=s.l+(i+.5)*BIN;
          if(h<.05||Math.hypot(x-b.x,s.y-h-b.y)>b.r+7)continue;
          const used=Math.min(h,.78);s.mass[i]-=used;got+=used;
        }
      }
      if(got){b.mass+=got*.72;b.r=Math.min(50,Math.sqrt(b.base*b.base+b.mass*3.7));}
    }
    function simulate(dt){
      const cap=touch.matches?92:176;
      acc+=dt*(touch.matches?13:27);
      while(acc>=1){acc--;if(flakes.length<cap)spawn();}
      let j=0;
      for(const f of flakes){
        const old=f.y;f.phase+=dt;f.x+=(f.vx+Math.sin(f.phase*2.2)*12)*dt;f.y+=f.vy*dt;
        if(f.x<-5)f.x=W+5;if(f.x>W+5)f.x=-5;
        let hit=false;
        for(const s of surfaces){
          if(f.x<s.l||f.x>s.r)continue;
          const y=s.y-height(s,index(s,f.x));if(old+f.r<=y&&f.y+f.r>=y){
            deposit(s,f.x,.7+f.r*.8);hit=true;break;
          }
        }
        if(!hit&&f.y<H+8)flakes[j++]=f;
      }
      flakes.length=j;
      for(const b of balls){
        if(b.held){harvest(b);continue;}
        const ox=b.x,old=b.y;
        b.vy+=680*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;
        if(b.x-b.r<0){b.x=b.r;b.vx=Math.abs(b.vx)*.4;}
        if(b.x+b.r>W){b.x=W-b.r;b.vx=-Math.abs(b.vx)*.4;}
        let grounded=false;
        if(b.vy>=0){
          for(const s of surfaces){
            if(b.x<s.l||b.x>s.r)continue;
            const y=s.y-height(s,index(s,b.x));
            if(old+b.r<=y+Math.max(4,b.r*.14)&&b.y+b.r>=y){
              b.y=y-b.r;b.vy=b.vy>93?-b.vy*.24:0;
              b.vx*=Math.pow(.22,dt);grounded=true;break;
            }
          }
        }
        if(b.y+b.r>H){b.y=H-b.r;b.vy=0;grounded=true;b.vx*=Math.pow(.12,dt);}
        if(b.y-b.r<0){b.y=b.r;b.vy=Math.max(0,b.vy);}
        if(grounded&&Math.abs(b.vx)<2)b.vx=0;
        b.angle+=(b.x-ox)/Math.max(1,b.r);harvest(b);
      }
    }
    function drawPile(s){
      const bins=s.mass;let i=0;
      while(i<bins.length){
        while(i<bins.length&&bins[i]<.18)i++;
        if(i>=bins.length)break;
        const start=i;
        while(i<bins.length&&bins[i]>=.18)i++;
        const end=i;
        let x=s.l+start*BIN, endX=Math.min(s.r,s.l+end*BIN);
        ctx.beginPath();ctx.moveTo(x,s.y+.8);
        for(let k=start;k<end;k++){
          x=Math.min(s.r,s.l+(k+.5)*BIN);
          const y=s.y-bins[k];
          if(k===start)ctx.quadraticCurveTo(x-BIN*.35,y+.8,x,y);
          else{const prevY=s.y-bins[k-1];ctx.quadraticCurveTo(x-BIN*.5,prevY,x,y);}
        }
        ctx.quadraticCurveTo(endX,s.y-bins[end-1]*.5,endX,s.y+.8);
        ctx.closePath();ctx.fillStyle='#dfedf8';ctx.fill();
        ctx.strokeStyle='rgba(255,255,255,.68)';ctx.lineWidth=.65;ctx.stroke();
      }
    }
    const dots=Array.from({length:30},()=>({x:random(-1,1),y:random(-1,1),r:random(.4,1.15)})).filter(p=>p.x*p.x+p.y*p.y<.82);
    function draw(){
      ctx.clearRect(0,0,W,H);
      for(const s of surfaces)drawPile(s);
      for(const f of flakes){
        ctx.fillStyle='rgba(242,249,255,'+f.alpha.toFixed(2)+')';
        ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill();
      }
      for(const b of balls){
        ctx.save();
        ctx.translate(b.x,b.y);
        ctx.fillStyle='rgba(10,27,46,.25)';ctx.beginPath();ctx.ellipse(1,b.r*.85,b.r*.94,b.r*.24,0,0,Math.PI*2);ctx.fill();
        const g=ctx.createRadialGradient(-b.r*.38,-b.r*.42,b.r*.06,0,0,b.r);
        g.addColorStop(0,'#fff');g.addColorStop(.55,'#e6eff6');g.addColorStop(1,'#849ab0');
        ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,b.r,0,Math.PI*2);ctx.fill();
        ctx.rotate(b.angle);
        for(const p of dots){
          ctx.fillStyle=p.r>.8?'rgba(115,145,169,.25)':'rgba(255,255,255,.8)';
          ctx.beginPath();ctx.arc(p.x*b.r,p.y*b.r,p.r,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();
      }
    }
    function tick(now){
      if(!running)return;
      frame=requestAnimationFrame(tick);
      if(last&&now-last<32)return;
      const dt=last?Math.min(.05,(now-last)/1000):.033;last=now;
      if(dirty||now-lastScan>850)scan();
      simulate(dt);draw();
    }
    function down(e){
      if(!running||drag||e.button!==0)return;
      if(e.target.closest?.('.over'))return;
      const x=e.clientX,y=e.clientY;
      let b=[...balls].reverse().find(v=>Math.hypot(v.x-x,v.y-y)<v.r+3);
      // Existing controls still receive a normal tap. Starting a snowball from a cap
      // requires hitting the snow ABOVE the control, not its clickable face.
      if(!b&&!isControl(e.target)){
        const p=snowAt(x,y,e.pointerType==='touch'?19:12);
        if(p&&balls.length<LIMIT){
          const initial=Math.min(2.5,p.s.mass[p.i]);p.s.mass[p.i]-=initial;
          const r=8+Math.sqrt(initial);
          b={x,y:y-r*.65,r,base:r,mass:0,vx:0,vy:0,held:false,angle:0};balls.push(b);
        }
      }
      if(!b)return;
      // No event cancellation unless a real drag is underway.
      drag={ball:b,id:e.pointerId,x,y,lastX:x,lastY:y,time:performance.now(),moved:false,dx:b.x-x,dy:b.y-y};
      b.held=true;b.vx=0;b.vy=0;
    }
    function move(e){
      if(!drag||drag.id!==e.pointerId)return;
      const d=drag,x=e.clientX,y=e.clientY;
      if(!d.moved&&Math.hypot(x-d.x,y-d.y)>5)d.moved=true;
      if(!d.moved)return;
      if(e.cancelable)e.preventDefault();
      const b=d.ball,now=performance.now(),dt=Math.max(.016,(now-d.time)/1000),ox=b.x;
      b.x=clamp(x+d.dx,b.r,W-b.r);b.y=clamp(y+d.dy,b.r,H-b.r);
      b.vx=clamp((x-d.lastX)/dt,-900,900);b.vy=clamp((y-d.lastY)/dt,-750,750);
      b.angle+=(b.x-ox)/b.r;d.lastX=x;d.lastY=y;d.time=now;
    }
    function up(e){
      if(!drag||drag.id!==e.pointerId)return;
      const d=drag;drag=null;d.ball.held=false;
      if(d.moved){clickBlock={x:e.clientX,y:e.clientY,at:performance.now()};if(performance.now()-d.time>100){d.ball.vx=0;d.ball.vy=0;}}
      if(e.type==='pointercancel'){d.ball.vx=0;d.ball.vy=0;}
    }
    addEventListener('pointerdown',down,true);
    addEventListener('pointermove',move,{capture:true,passive:false});
    addEventListener('pointerup',up,true);addEventListener('pointercancel',up,true);
    addEventListener('click',e=>{if(clickBlock&&performance.now()-clickBlock.at<350&&Math.hypot(e.clientX-clickBlock.x,e.clientY-clickBlock.y)<24){clickBlock=null;e.stopImmediatePropagation();e.preventDefault();}},true);
    addEventListener('resize',()=>{if(enabled)resize();},{passive:true});
    addEventListener('scroll',()=>{dirty=true;},{capture:true,passive:true});
    document.addEventListener('visibilitychange',sync);
    motion.addEventListener?.('change',sync);
    new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-motion']});
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-lite']});
    // Dialog visibility changes stop the effect; the observer watches only its few
    // existing modal nodes, not the changing timeline or library subtree.
    const obs=new MutationObserver(sync);
    for(const e of document.querySelectorAll('.over'))obs.observe(e,{attributes:true,attributeFilter:['hidden','class','style']});
    // Small, read-only diagnostics make isolated regression testing possible.
    Object.defineProperty(window,'lnWinterStats',{configurable:true,value:()=>({enabled,running,flakes:flakes.length,balls:balls.map(b=>({x:b.x,y:b.y,r:b.r,angle:b.angle,held:b.held})),surfaces:surfaces.length,deposit:surfaces.reduce((n,s)=>n+s.mass.reduce((a,b)=>a+b,0),0),piles:surfaces.filter(s=>s.mass.some(m=>m>.4)).map(s=>{const i=s.mass.findIndex(m=>m>.4);return {x:s.l+(i+.5)*BIN,y:s.y-s.mass[i]-.75,button:!!s.el}})})});
    sync();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
