'use strict';
const assert=require('node:assert/strict');
const R=require('../src/reverb.js');
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e, a+' != '+b);
assert.deepEqual(R.gains(false,100),{dry:1,wet:0});
assert.deepEqual(R.gains(true,0),{dry:1,wet:0});
near(R.gains(true,50).dry,.85);near(R.gains(true,50).wet,.34);
assert.equal(R.clamp(1000),100);assert.equal(R.clamp(-5),0);assert.equal(R.clamp(NaN),35);
for(const sampleRate of [24000,44100,48000,96000]){
  const [l,r]=R.impulse(sampleRate);
  assert.equal(l.length,Math.ceil(sampleRate*R.DECAY));assert.equal(l.length,r.length);
  let le=0,re=0,cross=0,tail=0,last=0;
  for(let i=0;i<l.length;i++){
    assert.ok(Number.isFinite(l[i])&&Number.isFinite(r[i]));
    if(i<Math.floor(sampleRate*.017))assert.equal(l[i],0),assert.equal(r[i],0);
    le+=l[i]*l[i];re+=r[i]*r[i];cross+=l[i]*r[i];
    if(i>sampleRate*.14)tail+=l[i]*l[i]+r[i]*r[i];
    if(i>sampleRate*2)last+=l[i]*l[i]+r[i]*r[i];
  }
  near(le,.93**2);near(re,.93**2);assert.ok(Math.abs(cross/Math.sqrt(le*re))<.35);
  assert.ok(tail>.08,'Audible reverberant tail');assert.ok(last<1e-5,'Smoothly decayed tail');
  assert.equal(l.at(-1),0);assert.equal(r.at(-1),0);
}
const source=require('fs').readFileSync(require('path').join(__dirname,'../src/app.js'),'utf8');
assert.ok(source.includes('reverbFx=LNReverb.create(actx,bassGuard.input)'));
assert.ok(source.includes('...f, bass, n, g, reverbFx.input'));
assert.ok(source.includes('settings.reverbEnabled===true&&settings.volume>0&&!!cur&&!cur.kind'));
assert.ok(source.includes('refreshReverbGraph(.025)'));
assert.ok(source.includes("if (audio === net) { net.play(); return; }"));
assert.ok(source.includes('settings.speed = ((settings.speed || 0) + 1) % SPEEDS.length'));
console.log('Stereo reverb: dry bypass, original deterministic room IR, decay, stereo decorrelation, graph order, online-only bypass, independent speed PASS');
