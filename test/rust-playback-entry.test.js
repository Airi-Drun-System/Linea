'use strict';
const {readFileSync}=require('fs'),vm=require('vm'),assert=require('assert/strict');
const src=readFileSync('src/mobile.js','utf8'), appSrc=readFileSync('src/app.js','utf8');
function setup({preview=true,version='0.0.3-rustlab',available=true,prepared=true,failed=false}={}){
  const counters={opens:0,prepares:0,media:0,updates:0},listeners={},domEvents={};
  const make=()=>({children:[],events:{},append(...x){this.children.push(...x)},addEventListener(n,f){this.events[n]=f},textContent:'',disabled:false});
  const identity=make();
  const plugin={systemBars:async()=>({}),rustStatus:async()=>({available:true}),rustPlaybackState:async()=>({available,active:false}),
    addListener(n,f){listeners[n]=f},
    openRustPlayback:async()=>{counters.opens++;if(failed)throw Error('Native launch failed')},
    playing:async()=>{counters.media++},
  };
  const window={LN_PREVIEW:preview,LN_VERSION:version,LN_BUILD:2,Capacitor:{isNativePlatform:()=>true,registerPlugin:()=>plugin},addEventListener(){},open(){counters.updates++},
    lnPrepareRustPlaybackLab(){counters.prepares++;assert.equal(window.lnRustPlaybackActive,true);return prepared;}};
  const document={documentElement:{dataset:{},classList:{add(){}},style:{}},getElementById:n=>n==='verTxt'?{parentElement:identity}:null,createElement:make,addEventListener(n,f){domEvents[n]=f},hidden:false};
  vm.runInNewContext(src,{window,document,MutationObserver:class{observe(){}},Float32Array,ArrayBuffer,DataView,Blob,setInterval(){},setTimeout(){}});
  return {get btn(){return identity.children.find(x=>x.id==='rustPlaybackLab')},window,document,counters,listeners,domEvents,identity};
}
async function main(){
  assert.equal(setup({preview:false}).btn,undefined);
  assert.equal(setup({version:'0.0.1-rustlab'}).btn,undefined);
  assert(setup({version:'0.0.2-rustlab'}).btn);
  const missing=setup({available:false});await new Promise(setImmediate);assert.equal(missing.btn.disabled,true);
  const good=setup();await new Promise(setImmediate);assert.equal(good.btn.disabled,false);
  await good.btn.events.click();assert.equal(good.window.lnRustPlaybackActive,true);assert.equal(good.counters.prepares,1);assert.equal(good.counters.opens,1);
  await good.btn.events.click();assert.equal(good.counters.opens,1);
  await good.window.lnApp.media({});assert.equal(good.counters.media,0);
  good.listeners.rustPlaybackClosed();assert.equal(good.window.lnRustPlaybackActive,false);assert.equal(good.btn.disabled,false);
  await good.window.lnApp.media({});assert.equal(good.counters.media,1);
  await good.btn.events.click();good.domEvents.visibilitychange();await new Promise(setImmediate);assert.equal(good.window.lnRustPlaybackActive,false);
  const refused=setup({prepared:false});await new Promise(setImmediate);await refused.btn.events.click();assert.equal(refused.window.lnRustPlaybackActive,false);assert.equal(refused.counters.opens,0);
  const error=setup({failed:true});await new Promise(setImmediate);await error.btn.events.click();assert.equal(error.window.lnRustPlaybackActive,false);assert.equal(error.btn.disabled,false);
  good.window.lnApp.updInstall();assert.equal(good.counters.updates,0);
  const entry=appSrc.match(/window\.lnPrepareRustPlaybackLab = \(\) => \{[\s\S]*?\n\};/)[0];
  const net={}, deck={n:0,pause(){this.n++}}, deck2={...deck}, win={lnApp:{mobile:true}};
  const context={window:win,net,audio:deck,decks:[deck,deck2],localPlayRequested:true,document:{body:{classList:{contains:()=>false}}}};
  vm.runInNewContext(entry,context);assert.equal(win.lnPrepareRustPlaybackLab(),true);assert.equal(deck.n,1);assert.equal(deck2.n,1);assert.equal(context.localPlayRequested,false);
  context.audio=net;assert.equal(win.lnPrepareRustPlaybackLab(),false);
  for(const f of ['function play(fadeIn) {','async function load(song, autoplay) {','function step(d) {'])assert(appSrc.includes(f+'\n  if(window.lnRustPlaybackActive)return;'));
  console.log('Native playback entry: real mobile.js event flow, preview isolation, launch failure rollback, single open, pause old decks, service gate and close/resume PASS');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
