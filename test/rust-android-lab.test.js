'use strict';
const {readFileSync}=require('fs'),vm=require('vm'),assert=require('assert/strict');
const src=readFileSync('src/mobile.js','utf8');
const lib=readFileSync('src/lib.js','utf8');
const peaks=vm.runInNewContext(lib.match(/function peaks\(data, n\) \{[\s\S]*?\n\}/)[0]+';peaks');
async function test(){
  let calls=0, opened=0;
  const plugin={systemBars:async()=>({}),rustWaveform:async ({b64})=>{
    calls++;
    const buf=Buffer.from(b64,'base64');let at=0;
    const out=[];
    for(let bin=0;bin<200;bin++){const n=buf.readUInt32LE(at);at+=4;let rms=0;for(let i=0;i<n;i++,at+=4)rms+=buf.readFloatLE(at)**2;out.push(n?Math.sqrt(rms/n):0);}
    assert.equal(at,buf.length);
    const max=Math.max(...out)||1;
    return {peaks:out.map(v=>Math.round(v/max*100)/100)};
  }};
  class Reader{async readAsDataURL(blob){this.result='data:application/octet-stream;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}}
  const setup=preview=>{
    const window={LN_PREVIEW:preview,LN_BUILD:1,Capacitor:{isNativePlatform:()=>true,registerPlugin:()=>plugin},addEventListener(){},open(){opened++;}};
    const ctx={window,document:{documentElement:{dataset:{},classList:{add(){}},style:{}},addEventListener(){}},MutationObserver:class{observe(){}},Float32Array,ArrayBuffer,DataView,Blob,FileReader:Reader,setInterval(){},setTimeout(){}};
    vm.runInNewContext(src,ctx);
    return window.lnApp;
  };
  const app=setup(true);
  for(const length of [0,149,1000,80000,960001]){
    const pcm=Float32Array.from({length},(_,i)=>Math.sin(i/13)*((i%177)/177));
    assert.deepEqual(Array.from(await app.rustWaveform(pcm)),Array.from(peaks(pcm,200)));
  }
  assert.equal(calls,5);
  assert.equal(await app.rustWaveform(new Float32Array(2200000)),null);assert.equal(calls,5);
  plugin.rustWaveform=async()=>({peaks:[1]});assert.equal(await app.rustWaveform(new Float32Array(200)),null);
  plugin.rustWaveform=async()=>{throw Error('JNI missing');};assert.equal(await app.rustWaveform(new Float32Array(200)),null);
  app.updInstall();assert.equal(opened,0);
  assert.equal((await app.updState()).can,false);
  assert.equal(await setup(false).rustWaveform(new Float32Array(200)),null);
  console.log('Android Rust lab JS bridge: 5 wire-format comparisons, bounded payload, fallback, preview update isolation PASS');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
