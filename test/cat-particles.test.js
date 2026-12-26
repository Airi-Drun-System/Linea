'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),vm=require('vm');
let colonized=false;
const sandbox={document:{body:{classList:{contains:id=>id==='ln-colonized'&&colonized}}},window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/cat-pack.js'),'utf8'),sandbox);
const c=sandbox.window.LNCats;
const ids=['cabbit','komaru','cocoa','komugi','winky','folk','boykisser','ginger','contented','kotost','rigby','luna','surprise','drool'];
assert.equal(c.entries.length,14);
assert.equal(c.entries[5].name,'Серость');
assert.equal(c.fallModes.length,15);
for(const id of ids){
 const mode='catfall-'+id;assert(c.isFallMode(mode));assert.equal(c.fallChoice(mode),id);
 assert.equal(c.choose(c.fallChoice(mode)).id,id);
 assert(fs.existsSync(path.join(__dirname,'../src',c.choose(id).src)));
 const old={fx:'cabbitfall',mascotChoice:id,fxCatSize:300,fxSize:100};
 assert(c.migrateFallMode(old));assert.equal(old.fx,mode);assert.equal(old.fxCatSize,300);assert.equal(old.fxSize,100);
 assert.equal(old.mascotChoice,id);old.fx='cabbitfall';assert.equal(c.migrateFallMode(old),false);assert.equal(old.fx,'cabbitfall');
}
assert.equal(c.fallChoice('cabbitfall'),'mix');
assert(c.isFallMode('cabbitfall'));assert(!c.isFallMode('snow'));assert(!c.isFallMode('catfall-invalid'));
const mixed={fx:'cabbitfall',mascotChoice:'mix'};assert(c.migrateFallMode(mixed));assert.equal(mixed.fx,'cabbitfall');
const snow={fx:'snow',mascotChoice:'folk'};assert(c.migrateFallMode(snow));assert.equal(snow.fx,'snow');
assert.equal(c.mixEntries.length,13);assert(!c.mixEntries.some(e=>e.id==='boykisser'));
for(let i=0;i<200;i++)assert.notEqual(c.choose('mix').id,'boykisser');
assert.equal(c.choose('boykisser').id,'boykisser');assert(c.mixEntries.some(e=>e.id==='ginger'));assert.equal(c.choose('ginger').id,'ginger');
colonized=true;for(const id of ids)assert.equal(c.choose(id).id,'folk');
console.log('Cat particles: 14 individual modes, legacy migration, random, assets, colonization PASS');