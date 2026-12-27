'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('src/app.js','utf8'),icons=fs.readFileSync('src/ui-icons.js','utf8').replace(/\r\n/g,'\n');
function dom(){
 const map=new Map(),doc={activeElement:null};
 class Element{
  constructor(id){this.id=id;this.hidden=false;this.disabled=false;this.listeners={};this.attrs={};this.children=[];this.dataset={};const values=new Set();this.classList={add:v=>values.add(v),remove:v=>values.delete(v),contains:v=>values.has(v),toggle:(v,b)=>b?values.add(v):values.delete(v)};}
  addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
  fire(k,e={}){for(const fn of this.listeners[k]||[])fn({target:this,preventDefault:()=>{},...e});}
  setAttribute(k,v){this.attrs[k]=v;}
  focus(){doc.activeElement=this;}
  append(e){this.children.push(e);if(e.id)map.set(e.id,e);}
  add(e){this.append(e);}
  remove(){map.delete(this.id);}
  querySelector(q){return q==='.settingsBody'?get('settingsBody'):get('customOption');}
  checkValidity(){const i=Number(this.value);return Number.isInteger(i)&&i>=1&&i<=720;}
  insertAdjacentHTML(_,html){for(const [,id]of html.matchAll(/id="([^"]+)"/g))get(id);get('sleepDlg').hidden=true;get('sleepCustom').value='120';}
 }
 function get(id){if(!map.has(id))map.set(id,new Element(id));return map.get(id);}
 doc.body=new Element('body');doc.createElement=()=>new Element('');doc.getElementById=id=>map.get(id)||null;
 return {doc,get,map,Element};
}
{
 const {doc,get,Element}=dom();get('sleep');let now=123456,paused=0,toast=[],tick;
 const ctx={cur:{id:1},document:doc,$:get,Date:{now:()=>now},audio:{pause:()=>paused++},toast:m=>toast.push(m),setInterval:fn=>tick=fn};
 const code=app.slice(app.indexOf('let sleepAt = 0, sleepEnd'),app.indexOf('// ==================== волна,'));
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const state=()=>vm.runInContext('[sleepAt,sleepEnd]',ctx).join(',');
 get('sleep').fire('click');assert.equal(get('sleepDlg').hidden,false);assert.equal(state(),'0,false');assert.equal(get('sleepOff').disabled,true);
 function preset(min){const choice=new Element('preset');choice.dataset.sleepMinutes=String(min);get('sleepChoices').fire('click',{target:{closest:()=>choice}});}
 for(const min of [15,30,45,60,90]){preset(min);assert.equal(state(),(now+min*60000)+',false');assert.match(get('sleepStatus').textContent,new RegExp(String(min)));assert.equal(get('sleepOff').disabled,false);}
 now+=60e3;tick();assert.match(get('sleepStatus').textContent,/89/);
 const active=state();get('sleepClose').fire('click');assert.equal(get('sleepDlg').hidden,true);get('sleep').fire('click');assert.equal(state(),active);
 get('sleepOff').fire('click');assert.equal(state(),'0,false');assert.equal(paused,0);assert.equal(get('sleepOff').disabled,true);
 get('sleepCustom').value='0';get('sleepCustomSet').fire('click');assert.equal(state(),'0,false');
 get('sleepCustom').value='27';get('sleepCustomSet').fire('click');assert.equal(state(),(now+27*60000)+',false');
 now+=27*60000;tick();tick();assert.equal(paused,1);assert.equal(state(),'0,false');
 preset(-1);assert.equal(state(),'0,true');assert.match(get('sleepStatus').textContent,/конце/);
 const ended=app.match(/if \(sleepEnd\) \{ sleepStop\(\); return; \}/)[0];
 vm.runInContext('(function(){'+ended+'})()',ctx);assert.equal(paused,2);assert.equal(state(),'0,false');
 preset(-1);const switchGuard=app.match(/if \(cur !== song && sleepEnd\) \{.*?\}/)[0];
 vm.runInContext("(function(song){"+switchGuard+"})({id:2})",ctx);assert.equal(state(),'0,false');assert.equal(paused,2);
 assert.match(app,/if \(sleepEnd \|\| !settings.xfade/);
 get('sleepDlg').fire('click');assert.equal(get('sleepDlg').hidden,true);
 const key=app.match(/if \(!sleepDlg.hidden\) \{ if \(e.code === 'Escape'\) \{ e.preventDefault\(\); sleepClose\(\); \} return; \}/)[0];
 get('sleep').fire('click');vm.runInContext("(function(e){"+key+"})({code:'Escape',preventDefault:()=>{}})",ctx);assert.equal(get('sleepDlg').hidden,true);
}
function greetingHarness(seen,mode='both'){
 const {doc,get,map}=dom();
 for(const id of ['lnGreetingMode','lnGreetingPhrase','lnGreetingThumb','lnGreetingFace','lnGreetingImageFields','lnGreetingPhraseField','lnGreetingPreview','lnGreetingResetImage','lnGreetingPick','lnGreetingReset','lnGreetingFile','lnGreetingStatus','bgDlg','settingsBody'])get(id);
 const storage=new Map([['ln.greetingPreferences',JSON.stringify({mode,phrase:'test',face:'brand'})]]),session=new Map(seen?[['ln.greetingShown','1']]:[]);
 const api=store=>({getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)});
 let clock=0,next=0,tasks=new Map();
 const setTimeout=(fn,ms)=>{tasks.set(++next,{at:clock+ms,fn});return next;};
 function advance(ms){const end=clock+ms;while(true){const nextTask=[...tasks].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!nextTask)break;const [id,t]=nextTask;tasks.delete(id);clock=t.at;t.fn();}clock=end;}
 const ctx={document:doc,window:{},localStorage:api(storage),sessionStorage:api(session),setTimeout,clearTimeout:id=>tasks.delete(id),requestAnimationFrame:fn=>fn(),console};
 vm.createContext(ctx);vm.runInContext(icons.slice(icons.indexOf('(() => {\n const key="ln.greetingPreferences"')),ctx);
 return {doc,get,map,storage,advance};
}
{
 const h=greetingHarness(true);h.get('bgDlg').hidden=false;h.get('settingsBody').scrollTop=189;h.get('lnGreetingPhrase').value='новая фраза';h.get('lnGreetingPhrase').fire('input');
 assert.equal(JSON.parse(h.storage.get('ln.greetingPreferences')).phrase,'новая фраза');
 h.get('lnGreetingPreview').fire('click');assert.equal(h.get('bgDlg').hidden,true);assert.ok(h.map.has('lnGreeting'));
 h.get('settingsBody').scrollTop=0;h.advance(2450);assert.equal(h.get('bgDlg').hidden,true);h.advance(330);
 assert.equal(h.get('bgDlg').hidden,false);assert.equal(h.get('settingsBody').scrollTop,189);assert.equal(h.doc.activeElement,h.get('lnGreetingPreview'));assert.equal(h.map.has('lnGreeting'),false);
 h.get('lnGreetingMode').value='off';h.get('lnGreetingMode').fire('change');h.get('lnGreetingPreview').fire('click');assert.equal(h.get('bgDlg').hidden,false);
 const run=greetingHarness(false);run.get('bgDlg').hidden=true;run.advance(320);assert.ok(run.map.has('lnGreeting'));run.advance(2780);assert.equal(run.get('bgDlg').hidden,true);
 const race=greetingHarness(false);race.get('bgDlg').hidden=false;race.get('lnGreetingPreview').fire('click');race.advance(2780);assert.equal(race.get('bgDlg').hidden,false);
}
console.log('Sleep timer and greeting preview: source DOM integration PASS');
