'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../src/index.html'),'utf8');
const start=app.indexOf('let updOperation =');
const end=app.indexOf('\nupdRefresh();',start)+'\nupdRefresh();'.length;
assert.ok(start>=0&&end>start);
assert.match(html,/id="updStatus" role="status" aria-live="polite"/);
assert.match(html,/ln-update-spin/);
const section=app.slice(start,end);
const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
const state=(ready=null,can=true)=>({version:'0.2.70',can,ready,available:ready});
function harness(options={}){
  const nodes={};
  for(const [id,label,hidden] of [['updChk','Проверить обновления',false],['updGo','Обновить',false],['updLater','×',false],['verTxt','Версия',false],['updTxt','Вышло обновление Linea',false],['updBar','',true],['updStatus','',true]]){
    nodes[id]={textContent:label,hidden,disabled:false,dataset:{},attrs:{},addEventListener(event,fn){this[event]=fn;},setAttribute(k,v){this.attrs[k]=v;}};
  }
  const count={state:0,check:0,install:0,save:0,tray:0},toasts=[],timers=[];
  const bridge=options.noBridge?undefined:{
    tauriPreview:!options.mobile,
    updState:()=>{count.state++;return options.state?options.state():Promise.resolve(state());},
    updCheck:()=>{count.check++;return options.check?options.check():Promise.resolve(state('0.2.71'));},
    updInstall:()=>{count.install++;return options.install?options.install():Promise.resolve();},
  };
  const ctx={window:{lnApp:bridge},$:id=>nodes[id],toast:m=>toasts.push(m),trayPosition:()=>count.tray++,saveSettings:()=>count.save++,setTimeout:(fn,n)=>timers.push([fn,n])};
  vm.createContext(ctx);vm.runInContext(section,ctx);
  return {nodes,count,toasts,timers,refresh:()=>vm.runInContext('updRefresh()',ctx),click:id=>nodes[id].click()};
}
const initial=async(options)=>{const h=harness(options);await tick();return h;};
let passed=0;
(async()=>{
  // Immediate press acknowledgement, lock all conflicting operations and
  // retain status when About is reopened while a request is pending.
  let req=deferred(),h=await initial({check:()=>req.promise});
  let p=h.click('updChk');
  assert.equal(h.nodes.updChk.textContent,'Проверяем…');
  assert.equal(h.nodes.updChk.attrs['aria-busy'],'true');
  assert.ok(h.nodes.updChk.disabled&&h.nodes.updGo.disabled&&h.nodes.updLater.disabled);
  assert.match(h.nodes.updStatus.textContent,/Проверяем/);
  assert.equal(h.nodes.updStatus.dataset.kind,'busy');
  await h.click('updChk');await h.click('updGo');await h.refresh();
  assert.deepEqual([h.count.check,h.count.install,h.count.state],[1,0,1]);
  req.resolve(state('0.2.71'));await p;
  assert.equal(h.nodes.updChk.textContent,'Проверить обновления');assert.equal(h.nodes.updChk.disabled,false);
  assert.equal(h.nodes.updBar.hidden,false);assert.match(h.nodes.updTxt.textContent,/0\.2\.71/);
  assert.match(h.nodes.updStatus.textContent,/Готова к загрузке/);passed++;

  // Stale approval banner: token is absent; a *fresh signed check* is
  // mandatory before install. No native install until it resolves.
  req=deferred();const download=deferred();let token=false;
  h=await initial({state:()=>Promise.resolve(state('0.2.71')),check:()=>req.promise.then(v=>{token=true;return v;}),install:()=>{assert.ok(token,'Native signed token missing');token=false;return download.promise;}});
  p=h.click('updGo');
  assert.equal(h.nodes.updGo.textContent,'Проверяем…');assert.equal(h.count.install,0);
  assert.equal(h.nodes.updGo.attrs['aria-busy'],'true');assert.match(h.nodes.updTxt.textContent,/Проверяем подпись/);
  await h.click('updGo');await h.click('updChk');await h.click('updLater');await h.refresh();
  assert.equal(h.count.check,1);assert.equal(h.nodes.updBar.hidden,false);
  req.resolve(state('0.2.71'));await tick();
  assert.equal(h.count.install,1);assert.equal(h.nodes.updGo.textContent,'Загрузка…');
  assert.match(h.nodes.updTxt.textContent,/Загружаем и проверяем/);
  assert.equal(h.count.save,1);assert.equal(h.count.tray,1);
  await h.click('updGo');await h.click('updChk');assert.equal(h.count.install,1);
  download.resolve();await p;
  assert.equal(h.nodes.updGo.textContent,'Перезапуск…');assert.ok(h.nodes.updGo.disabled);
  await h.click('updGo');assert.equal(h.count.install,1);passed++;

  // If the signed feed changes since user approval, show the new version
  // and require another explicit click. Do not install an unapproved release.
  h=await initial({state:()=>Promise.resolve(state('0.2.71')),check:()=>Promise.resolve(state('0.2.72'))});
  await h.click('updGo');
  assert.equal(h.count.install,0);assert.equal(h.nodes.updGo.disabled,false);
  assert.match(h.nodes.updTxt.textContent,/0\.2\.72/);
  assert.match(h.nodes.updStatus.textContent,/ещё раз/);
  await h.click('updGo');assert.equal(h.count.install,1);passed++;

  // Native token unexpectedly unavailable after check: no stale banner,
  // clear Russian error, restored buttons, subsequent check allowed.
  let checkVersion='0.2.71';h=await initial({state:()=>Promise.resolve(state('0.2.71')),check:()=>Promise.resolve(state(checkVersion)),install:()=>Promise.reject('Check and approve a signed version first')});
  await h.click('updGo');
  assert.equal(h.nodes.updBar.hidden,true);assert.equal(h.nodes.updGo.disabled,false);assert.equal(h.nodes.updChk.disabled,false);
  assert.equal(h.nodes.updStatus.dataset.kind,'error');assert.match(h.nodes.updStatus.textContent,/устарела/);
  assert.doesNotMatch(h.nodes.updStatus.textContent,/Check and approve/);
  await h.click('updChk');assert.equal(h.nodes.updBar.hidden,false);assert.equal(h.count.check,2);passed++;

  // Native signed "not newer" result is success, not an error toast.
  h=await initial({state:()=>Promise.resolve(state('0.2.71')),check:()=>Promise.reject('No newer signed Rust version available')});
  await h.click('updChk');
  assert.equal(h.nodes.updStatus.dataset.kind,'success');assert.match(h.nodes.updStatus.textContent,/последняя версия/);
  assert.ok(h.nodes.updBar.hidden&&!h.nodes.updChk.disabled);passed++;

  // Check failures show persistent localized diagnostic and clear old ready.
  for(const [message,expect] of [['Update HTTP 404',/HTTP 404/],['Update network error',/соединение/],['Signature verification failed',/безопасности/],['unclassified',/Попробуйте снова/]]){
    h=await initial({state:()=>Promise.resolve(state('0.2.71')),check:()=>Promise.reject(new Error(message))});
    await h.click('updChk');
    assert.ok(h.nodes.updBar.hidden&&!h.nodes.updChk.disabled&&!h.nodes.updGo.disabled);
    assert.match(h.nodes.updStatus.textContent,expect);
    assert.equal(h.nodes.updStatus.dataset.kind,'error');passed++;
  }

  // Refresh must clear ready banner if native token was consumed externally.
  let ready='0.2.71';
  h=await initial({state:()=>Promise.resolve(state(ready))});
  assert.equal(h.nodes.updBar.hidden,false);ready=null;await h.refresh();
  assert.equal(h.nodes.updBar.hidden,true);await h.click('updGo');assert.equal(h.count.install,0);passed++;

  // An older out-of-order native state response cannot overwrite fresh check.
  const old=deferred();h=harness({state:()=>old.promise,check:()=>Promise.resolve(state('0.2.71'))});
  await h.click('updChk');old.resolve(state());await tick();
  assert.equal(h.nodes.updBar.hidden,false);assert.match(h.nodes.updTxt.textContent,/0\.2\.71/);passed++;

  // An unsigned build must never expose install; settings reopening does not
  // overwrite error/no-update state in the accessible status field.
  h=await initial({state:()=>Promise.resolve(state(null,false))});
  assert.ok(h.nodes.updChk.hidden&&h.nodes.updBar.hidden);await h.click('updGo');assert.equal(h.count.install,0);passed++;

  // Browser and legacy Mobile/Electron pathways remain available, native
  // confirmation logic is Rust-only.
  h=await initial({noBridge:true});assert.equal(h.nodes.updChk.hidden,true);
  h=await initial({mobile:true,state:()=>Promise.resolve(state('0.2.71'))});
  await h.click('updGo');assert.equal(h.count.install,1);assert.equal(h.count.check,0);
  await h.click('updChk');assert.equal(h.count.check,1);assert.match(h.nodes.updStatus.textContent,/Скачана версия/); assert.equal(h.nodes.updChk.disabled,false);passed++;
  console.log('Updater feedback / stale signed approval simulated entry scenarios: '+passed+' PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
