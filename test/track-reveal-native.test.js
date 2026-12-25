'use strict';
const {createTrackReveal}=require('../track-reveal-native.js'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'linea-reveal-fixture-'));
try{
 let shown;const api=createTrackReveal({root:()=>root,reveal:p=>{shown=p;}}),data=Buffer.from('RIFF0000WAVE fixture');
 const metadata={id:'f123',name:'Трек & ../../NUL',ext:'wav',mime:'audio/wav',size:data.length};
 const run=()=>{api.begin(metadata);assert.throws(()=>api.chunk('wrong',0,data));assert.throws(()=>api.chunk('f123',1,data));api.chunk('f123',0,data);return api.finish('f123');};
 assert.deepEqual(run(),{reused:false});const first=shown;assert.equal(fs.readFileSync(first).toString(),data.toString());assert(shown.includes('Трек &'));assert.deepEqual(run(),{reused:true});assert.equal(shown,first);
 fs.writeFileSync(first,'edited');assert.deepEqual(run(),{reused:false});assert.notEqual(shown,first);assert.equal(fs.readFileSync(first,'utf8'),'edited');
 const second=shown;fs.unlinkSync(second);assert.deepEqual(run(),{reused:false});assert.equal(shown,second);
 assert.throws(()=>api.begin({...metadata,id:'../outside'}));assert.throws(()=>api.begin({...metadata,ext:'exe'}));assert.throws(()=>api.begin({...metadata,mime:'text/html'}));
 api.begin(metadata);assert.throws(()=>api.finish('f123'));assert(!fs.readdirSync(path.dirname(shown)).some(f=>f.endsWith('.part')));
 console.log('native track export exact copy/reuse/Cyrillic/injection/missing/no-clobber PASS');
}finally{fs.rmSync(root,{recursive:true,force:true});}
