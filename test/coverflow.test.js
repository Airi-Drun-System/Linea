'use strict';
const assert=require('node:assert/strict');
const {windowFor}=require('../src/coverflow');
const a=Array.from({length:7},(_,id)=>({id,name:'track '+id}));
const slots=(c,q)=>windowFor(c,q).map(x=>[x.song.id,x.offset]);
assert.deepEqual(slots(a[3],a),[[1,-2],[2,-1],[3,0],[4,1],[5,2]]);
assert.deepEqual(slots(a[0],a),[[5,-2],[6,-1],[0,0],[1,1],[2,2]]);
assert.deepEqual(slots(a[0],[]),[[0,0]]);
assert.deepEqual(slots(a[0],[a[0],a[1]]),[[0,0],[1,1]]);
assert.deepEqual(slots(a[0],[a[0],a[1],a[2]]),[[2,-1],[0,0],[1,1]]);
assert.equal(windowFor(a[6],[a[0],a[1],a[1],null]).filter(s=>s.offset===0)[0].song,a[6]);
assert.equal(windowFor(null,a).length,0);
for(let n=1;n<=100;n++){
 const rows=Array.from({length:n},(_,id)=>({id}));
 for(const current of rows){
  const out=windowFor(current,rows);
  assert(out.length<=5);assert.equal(new Set(out.map(s=>s.song.id)).size,out.length);
  assert.equal(out.find(s=>s.offset===0).song,current);
 }
}
const fs=require('node:fs'),path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../src/coverflow.css'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8');
assert.match(css,/\.cf-scene\{\s*--cf-feather:linear-gradient/);
assert.match(css,/#fx\{\s*mask-image:linear-gradient/);
assert.match(app,/g\.globalCompositeOperation='destination-in';g\.fillStyle=gradient/);
assert.match(app,/x\.drawImage\(catWaveLayer,0,0,width,height\)/);
assert.doesNotMatch(css,/#waveCv\s*\{[^}]*mask-image/);
console.log('Cover Flow: bounded windows, wrap, small queues, deduplication and current track PASS');
