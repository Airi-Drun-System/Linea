'use strict';
const assert=require('node:assert/strict');
const bass=require('../src/bass-fx.js');
let n=0;const near=(a,b,e=1e-9)=>{assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);n++};
for(const v of [undefined,null,NaN,Infinity,-3,'bad',{},true])near(bass.clampDb(v),0);
near(bass.clampDb('8'),8);near(bass.clampDb(99),12);near(bass.clampDb(5.6),6);
assert.equal(bass.label(12),'+12 дБ');assert.equal(bass.label(undefined),'0 дБ');
assert.equal(bass.peakOf({loud:[-14,-3]}),-3);
assert.equal(bass.peakOf({loudV2:{peakDb:-7},loud:[-14,-3]}),-7);
assert.equal(bass.peakOf({}),null);
for(const eq of [[0,0,0,0],[6,0,1,-4],[-3,4,1,-2],[-6,1,-4,0]]) {
 for(const peak of [null,-30,-4,-1,0,3])for(const base of [-24,-10,-2,0,6]) {
  near(bass.headroomDb(0,eq,base,peak),0);
  let prev=0;
  for(let boost=1;boost<=12;boost++){
   const reserve=bass.headroomDb(boost,eq,base,peak),actualLow=boost+reserve;
   assert.ok(reserve<=0 && reserve>=-0.65*boost-1e-9);
   assert.ok(actualLow>=0.35*boost-1e-9 && actualLow>=prev-1e-9);
   prev=actualLow;n+=2;
  }
 }
}
near(bass.headroomDb(12,[0,0,0,0],0,-30),0);
near(bass.headroomDb(12,[0,0,0,0],0,null),-7.8);
let previous=0;
for(let i=0;i<=5000;i++){
 const x=i/1000,y=bass.softCeiling(x);
 assert.ok(y>=previous-1e-9 && y<=bass.CEILING && y>=0);
 near(bass.softCeiling(-x),-y);
 if(x<=bass.KNEE)near(y,x);
 previous=y;n++;
}
const curve=bass.softCurve();
assert.equal(curve.length,8193);
near(curve[4096],0);
assert.ok(curve[0]>=-0.960001 && curve.at(-1)<=0.960001);
for(let i=1;i<curve.length;i++){assert.ok(curve[i]>=curve[i-1]);n++}
const source=require('fs').readFileSync(require('path').join(__dirname,'../src/app.js'),'utf8');
assert.ok(source.includes('...f, bass, n, g, bassGuard.input'));
assert.ok(source.includes('const bass = new BiquadFilterNode'));
assert.ok(source.includes('settings.bassBoost = LNBassFx.clampDb'));
assert.ok(source.includes('deckFx.set(d, { f, bass, n })'));
assert.ok(source.includes('if (audio === net) { net.play(); return; }'));
console.log('Bass DSP numeric/graph integration assertions:',n+14,'PASS');
