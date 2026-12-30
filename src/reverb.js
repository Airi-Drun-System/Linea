'use strict';
// Original deterministic stereo room impulse: generated from noise and discrete
// reflections, no samples/recordings. Only local media enters this graph.
(function(root){
  const DEFAULT_STRENGTH=35, DECAY=2.25, RT60=1.65;
  function clamp(value){
    if(typeof value!=='number'&&typeof value!=='string')return DEFAULT_STRENGTH;
    const n=Number(value);return Number.isFinite(n)?Math.round(Math.max(0,Math.min(100,n))):DEFAULT_STRENGTH;
  }
  function gains(enabled,strength){
    const wet=enabled?clamp(strength)/100:0;
    return {dry:1-.30*wet,wet:.68*wet};
  }
  function noise(seed){
    let state=seed>>>0;
    return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2147483648-1;};
  }
  function impulse(sampleRate){
    if(!Number.isFinite(sampleRate)||sampleRate<8000||sampleRate>192000)throw Error('Unsupported sample rate');
    const length=Math.ceil(sampleRate*DECAY), start=Math.round(.018*sampleRate), late=Math.round(.055*sampleRate);
    const result=[];
    // Independent but reproducible reflection pattern in each channel, with a darkening tail.
    for(let channel=0;channel<2;channel++){
      const x=new Float32Array(length),rng=noise(channel===0?0x41b37a5d:0xc239d6f1);
      const times=channel===0?[.018,.032,.049,.071,.087,.117]:[.022,.037,.058,.079,.104,.132];
      const amplitudes=[.15,.12,.085,.071,.055,.043];
      times.forEach((sec,i)=>{let at=Math.round(sec*sampleRate);x[at]+=(i%2?-1:1)*amplitudes[i];});
      const k=1-Math.exp(-2*Math.PI*3800/sampleRate);
      let filtered=0,energy=0;
      // A 13 ms buildup avoids a hard edge before diffuse late reflections.
      for(let i=late;i<length;i++){
        const t=(i-late)/sampleRate;
        filtered+=k*(rng()-filtered);
        const attack=Math.min(1,t/.013), decay=10**(-3*t/RT60);
        const exit=Math.min(1,(length-i-1)/(.035*sampleRate));
        const diffuse=filtered*attack*decay*exit;
        x[i]+=diffuse*Math.sqrt(22050/sampleRate)*.032;
      }
      for(let i=start;i<length;i++)energy+=x[i]*x[i];
      const scale=.93/Math.sqrt(Math.max(energy,1e-12));
      for(let i=start;i<length;i++)x[i]*=scale;
      result.push(x);
    }
    return result;
  }
  function makeBuffer(ctx){
    const data=impulse(ctx.sampleRate),buf=ctx.createBuffer(2,data[0].length,ctx.sampleRate);
    buf.copyToChannel(data[0],0);buf.copyToChannel(data[1],1);
    return buf;
  }
  function setParam(param,target,now,seconds){
    if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(now);
    else {const v=param.value;param.cancelScheduledValues(now);param.setValueAtTime(v,now);}
    if(seconds>0)param.linearRampToValueAtTime(target,now+seconds);
    else param.setValueAtTime(target,now);
  }
  function create(ctx,destination){
    const input=ctx.createGain(),dry=ctx.createGain();
    let send=null,wet=null,convolver=null,active=false,wetTarget=0;
    dry.gain.value=1;input.connect(dry);dry.connect(destination);
    function prepare(){
      if(wet)return;
      send=ctx.createGain();send.gain.value=0;
      wet=ctx.createGain();wet.gain.value=0;
      convolver=ctx.createConvolver();convolver.normalize=false;convolver.buffer=makeBuffer(ctx);
      input.connect(send);send.connect(convolver);convolver.connect(wet);wet.connect(destination);
    }
    return {
      input,get active(){return active;},
      setEnabled(enabled,strength,now=ctx.currentTime,seconds=.06){
        const next=gains(enabled,strength),on=next.wet>0;
        if(active===on&&wetTarget===next.wet)return active;
        if(on)prepare();active=on;wetTarget=next.wet;
        setParam(dry.gain,next.dry,now,seconds);
        if(wet){
          setParam(send.gain,on?1:0,now,seconds);
          setParam(wet.gain,next.wet,now,seconds);
        }
        return active;
      }
    };
  }
  const api=Object.freeze({DEFAULT_STRENGTH,DECAY,RT60,clamp,gains,impulse,makeBuffer,create});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.LNReverb=api;
})(typeof window!=='undefined'?window:globalThis);
