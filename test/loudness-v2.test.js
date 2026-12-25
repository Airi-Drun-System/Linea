'use strict';
// Numeric fixtures only: no files, audio output, network, or actual user data.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {createLoudnessMeter,loudV2Valid,songNormDb,songPeakDb,peaks,loudness}=require('../src/lib');
let assertions=0;
const check=(value,label)=>{assert.ok(value,label);assertions++;};
const equal=(a,b,label)=>{assert.deepEqual(a,b,label);assertions++;};
const near=(a,b,tol,label)=>check(Math.abs(a-b)<=tol,`${label}: ${a} vs ${b}`);
const signal=(rate,f,amp,secs=2)=>Float32Array.from({length:Math.round(rate*secs)},(_,i)=>amp*Math.sin(2*Math.PI*f*i/rate));
const join=(...chunks)=>{const a=new Float32Array(chunks.reduce((sum,c)=>sum+c.length,0));let n=0;for(const c of chunks){a.set(c,n);n+=c.length;}return a;};
function meter(rate,channels,step=channels[0].length){
  const m=createLoudnessMeter(rate,channels.length);assert.ok(m);
  for(let i=0;i<channels[0].length;i+=step) assert.ok(m.push(channels,i,Math.min(i+step,channels[0].length)));
  return m.finish();
}
for(const rate of [24000,48000]){
  const a=signal(rate,1000,.5,3), silence=new Float32Array(rate*4);
  const mono=meter(rate,[a]), stereo=meter(rate,[a,a]);
  near(mono.lufs,-9.02,.08,'K-weighting 1 kHz calibration');
  near(stereo.lufs-mono.lufs,3.01,.02,'stereo channel energy sum');
  near(stereo.peakDb,-6.02,.02,'sample peak');
  near(meter(rate,[a,Float32Array.from(a,x=>-x)]).lufs,stereo.lufs,.01,'antiphase not canceled');
  near(meter(rate,[a,new Float32Array(a.length)]).lufs,mono.lufs,.01,'one silent channel');
  near(meter(rate,[join(a,silence)]).lufs,mono.lufs,.35,'absolute silence gate');
  near(meter(rate,[join(signal(rate,1000,.005,4),a)]).lufs,mono.lufs,.35,'relative gate');
  check(meter(rate,[signal(rate,60,.5)]).lufs < mono.lufs - 1,'K filter de-emphasizes low bass');
  check(meter(rate,[signal(rate,4000,.5)]).lufs > mono.lufs + 2,'K filter emphasizes high-mid');
  equal(meter(rate,[a],1777),mono,'chunk boundaries preserve state');
  const q=meter(rate,[new Float32Array(rate)]);
  equal(q,{v:2,rate,lufs:null,peakDb:null},'silent signal is unmeasurable');
  const short=meter(rate,[signal(rate,1000,.25,.05)]);
  check(Number.isFinite(short.lufs)&&Number.isFinite(short.peakDb),'short clip approximate but finite');
  const bad=createLoudnessMeter(rate,1);equal(bad.push([Float32Array.of(0,NaN,0)]),false,'nonfinite sample rejects');equal(bad.finish(),null,'invalid result not cached');
  const noFrames=createLoudnessMeter(rate,1);equal(noFrames.finish(),null,'empty signal invalid');
  const badChannels=createLoudnessMeter(rate,2);equal(badChannels.push([new Float32Array(5),new Float32Array(3)]),false,'channel length mismatch');
}
equal(createLoudnessMeter(8000,1),null,'low rate unsupported');
equal(createLoudnessMeter(48000,6),null,'unsupported channel layouts do not guess weight');
const song=(lufs,peakDb)=>({blob:{size:32},loudV2:{v:2,rate:48000,lufs,peakDb,bytes:32}});
equal(songNormDb(song(-14,-6)),0,'target');
equal(songNormDb(song(-5,-1)),-9,'loud track attenuation');
equal(songNormDb(song(-22,-12)),6,'quiet track bounded uplift');
equal(songNormDb(song(-22,-.2)),-1.8,'near clipping cannot boost');
equal(songNormDb(song(-69,-35)),6,'very quiet but measurable bounded uplift');
equal(songNormDb(song(null,null)),0,'silence never boosted');
equal(songNormDb(song(-20,-1),false),0,'toggle hard bypasses normalizer');
equal(songNormDb({...song(-20,-6),kind:'yt'}),0,'online source untouched');
equal(songPeakDb(song(-20,-6)),-6,'V2 peak accessor');
equal(loudV2Valid({...song(-20,-6),blob:{size:33}}),false,'stale byte count');
equal(loudV2Valid(song(NaN,-6)),false,'corrupt cache');
equal(loudV2Valid(song(-22,null)),false,'missing peak');
equal(songNormDb({loud:[-20,-8]}),6,'legacy fallback');
equal(songNormDb({loud:[-70,-180]}),0,'legacy silence never boosted');
equal(songNormDb({loud:['-20',-8]}),0,'legacy malformed cache rejected');
equal(songNormDb({loud:[-20,-.2]}),-1.8,'legacy peak conservative');
equal(songPeakDb({loud:[-20,-8]}),-8,'legacy peak accessor');

// Exercise actual app.js analysis entry point with numerically mocked decoder.
// Read only the shipped implementation slice, never the installed profile.
const code=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8');
const start=code.indexOf('const loudAttempted = new WeakMap()'), end=code.indexOf('\n// ',code.indexOf('saveSong(song); soundFx(.35);',start));
assert.ok(start>=0&&end>start);
function fixture({norm=true,duration=120000,legacy=true,rateChannels=2,wait=null,size=1024}={}){
  const sent=[],decoded=[],gains=[],blob={size,arrayBuffer:async()=>new ArrayBuffer(8)};
  const song={id:'fixture',duration,blob,...(legacy?{wave:[1],loud:[-20,-8]}:{})};
  const context=vm.createContext({cur:song,songs:[song],loadGeneration:1,waveQ:Promise.resolve(),
    settings:{norm},waveDirty:false,window:{},WeakMap,WeakSet,Promise,
    songNormDb,loudV2Valid,createLoudnessMeter,peaks,loudness,autoNeed:()=>false,
    decodable:s=>!!s.blob&&!s.kind&&!(s.duration>600000||s.blob.size>1e8),
    saveSong:s=>sent.push({id:s.id,v2:s.loudV2||null,blob:s.blob}),
    soundFx:tc=>gains.push(tc),renderLines(){},renderSongs(){},
    setTimeout,
    OfflineAudioContext:class{constructor(_n,_l,rate){this.rate=rate}async decodeAudioData(){
      decoded.push(this.rate);
      if(wait) await wait;
      const data=signal(this.rate,1000,.25,1);
      return {sampleRate:this.rate,length:data.length,numberOfChannels:rateChannels,getChannelData(){return data;}};
    }}});
  vm.runInContext(code.slice(start,end),context);
  return {song,blob,context,sent,decoded,gains,run:()=>vm.runInContext('waveOf(cur); waveQ',context)};
}
(async()=>{
  const a=fixture();
  await a.run();
  equal(a.decoded,[48000],'old cache lazily remeasured');
  check(loudV2Valid(a.song),'saved V2 cache valid');
  equal(a.sent.length,1,'save once');
  equal(a.sent[0].blob,a.blob,'same source Blob; no file rewrite');
  equal(a.gains,[.35],'smoothed gain update');
  await a.run();equal(a.decoded,[48000],'cache reuse no decode');
  const off=fixture({norm:false});await off.run();equal(off.decoded,[],'disabled skips V2');
  off.context.settings.norm=true;await off.run();equal(off.decoded,[48000],'reenable triggers measurement');
  const long=fixture({duration:360000});await long.run();equal(long.decoded,[24000],'long tracks use bounded 24k');
  const huge=fixture({duration:540000});await huge.run();equal(huge.decoded,[],'very long tracks use legacy cache');
  const oversized=fixture({size:34*1024*1024});await oversized.run();equal(oversized.decoded,[],'oversized source not fully decoded at high rate');
  const multi=fixture({rateChannels:6});await multi.run();await multi.run();equal(multi.decoded,[48000],'multichannel unsupported, no retry loop');equal(multi.sent.length,0,'unsupported source not saved');
  const legacyMissing=fixture({legacy:false});await legacyMissing.run();equal(legacyMissing.decoded,[8000,48000],'legacy waveform and V2 independently analyzed');
  check(legacyMissing.song.wave.length===200&&Array.isArray(legacyMissing.song.loud),'legacy waveform retained');
  let release;
  const stale=fixture({wait:new Promise(res=>{release=res;})});
  const scheduled=stale.run();
  await new Promise(r=>setImmediate(r));
  stale.context.cur={id:'changed'};stale.context.loadGeneration++;
  release();await scheduled;
  equal(stale.sent.length,0,'stale selection cannot write cache');equal(stale.gains.length,0,'stale track cannot adjust active deck');
  let unblock;
  const retired=fixture({wait:new Promise(res=>{unblock=res;})});
  const inFlight=retired.run();
  await new Promise(r=>setImmediate(r));
  vm.runInContext('retiredAnalysis.add(cur)',retired.context);unblock();await inFlight;
  equal(retired.sent.length,0,'deleting track cannot be resurrected by analysis');
  console.log(`Loudness V2: PASS ${assertions} assertions (numeric + actual analysis entry point)`);
})().catch(e=>{console.error(e);process.exitCode=1;});
