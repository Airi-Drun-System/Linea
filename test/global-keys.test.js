'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
(async()=>{
  const actualBridge=fs.readFileSync(require('path').join(__dirname,'../src/tauri-preview.js'),'utf8');
  let listener,resolveListener,releaseRegister;
  const called=[],actions=[];
  let first=true;
  const window={__TAURI__:{
    core:{invoke:(name,args)=>{
      assert.strictEqual(name,'global_keys_set');
      called.push(args.enabled);
      if(first){first=false;return new Promise(resolve=>{releaseRegister=resolve;});}
      return Promise.resolve(true);
    }},
    event:{listen:(name,fn)=>{
      assert.strictEqual(name,'ln-global-step');
      listener=fn;
      return new Promise(resolve=>{resolveListener=resolve;});
    }}
  }};
  const context={window,document:{documentElement:{dataset:{}},readyState:'complete',querySelector:()=>null,createElement:()=>({})},console};
  vm.runInNewContext(actualBridge,context);
  const api=window.lnApp;
  assert.strictEqual(window.lnApp.tauriPreview,true);
  assert.strictEqual(await api.globalKeys(true),false,'Do not claim native registration without an event listener');
  api.onStep(x=>actions.push(x));
  const on=api.globalKeys(true);
  await Promise.resolve();await Promise.resolve();
  assert.deepStrictEqual(called,[],'Wait for event subscription before claiming global keys');
  resolveListener(()=>{});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepStrictEqual(called,[true]);
  listener({payload:-1});listener({payload:1});listener({payload:'play'});listener({payload:'pause'});listener({payload:'bad'});listener({payload:'2'});listener({payload:0});
  assert.deepStrictEqual(actions,[-1,1,'play','pause'],'Allow only four playback actions');
  const off=api.globalKeys(false);
  listener({payload:1});
  assert.strictEqual(actions.length,4,'No event after disabling, even when native command is still queued');
  assert.deepStrictEqual(called,[true]);
  releaseRegister(true);
  assert.strictEqual(await on,true);
  assert.strictEqual(await off,true);
  assert.deepStrictEqual(called,[true,false],'Toggle changes serialize');
  assert.strictEqual(await api.globalKeys(true),true);
  listener({payload:1});
  assert.deepStrictEqual(actions,[-1,1,'play','pause',1]);
  const app=fs.readFileSync(require('path').join(__dirname,'../src/app.js'),'utf8');
  assert(app.includes("const supportedRustKeys=!!api?.tauriPreview&&typeof api.globalKeys==='function'&&!!el.querySelector('#keysG');"));
  assert(app.includes('!supportedRustTray&&!supportedRustKeys'));
  assert(app.includes('setGlobalKeys(settings.globalKeys !== false, true)'));
  console.log('Global keys bridge: event subscription, four actions, sequential switch, disable and settings visibility PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
