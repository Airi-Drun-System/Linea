/* Small local photo sprites; no network requests or per-particle images. */
(() => {
  'use strict';
  const entries=Object.freeze([
    {id:'cabbit',name:'Котокролик',src:'cr.png'},
    {id:'komaru',name:'Комару',src:'cat-pack/komaru.png'},
    {id:'cocoa',name:'Кокоа',src:'cat-pack/cocoa.png'},
    {id:'komugi',name:'Комуги',src:'cat-pack/komugi.png'},
    {id:'winky',name:'Винки',src:'cat-pack/winky.png'},
    {id:'folk',name:'Серость',src:'cat-pack/folk.png'},
    {id:'boykisser',name:'Boykisser',src:'cat-pack/boykisser.png',optional:true},
    {id:'ginger',name:'Рыжесть',src:'cat-pack/ginger.png'},
    {id:'contented',name:'Довольность',src:'cat-pack/contented.png'},
    {id:'kotost',name:'Котость',src:'cat-pack/kotost.png'},
    {id:'rigby',name:'Ригби',src:'cat-pack/rigby.png'},
    {id:'luna',name:'Luna',src:'cat-pack/luna.png'},
    {id:'surprise',name:'Удивлённость',src:'cat-pack/surprise.png'},
    {id:'drool',name:'Слюнявость',src:'cat-pack/drool.png'}
  ]);
  const mixEntries=Object.freeze(entries.filter(cat=>!cat.optional));
  // Effect names are separate from the progress-bar mascot choice.
  const fallModes=Object.freeze(['cabbitfall',...entries.map(cat=>'catfall-'+cat.id)]);
  const isFallMode=mode=>fallModes.includes(mode);
  const fallChoice=mode=>isFallMode(mode)&&mode!=='cabbitfall'?mode.slice('catfall-'.length):'mix';
  function migrateFallMode(prefs){
    if(prefs.fxCatModesV1===true)return false;
    // In earlier versions the one falling-cat effect followed mascotChoice.
    // Preserve an existing user's appearance, then allow independent selection.
    if(prefs.fx==='cabbitfall'&&entries.some(cat=>cat.id===prefs.mascotChoice))prefs.fx='catfall-'+prefs.mascotChoice;
    prefs.fxCatModesV1=true;
    return true;
  }
  const cache=new Map();
  function choose(mode='mix',seed=null){
    if(document.body.classList.contains('ln-colonized'))return entries.find(cat=>cat.id==='folk');
    return entries.find(x=>x.id===mode)||mixEntries[seed==null?Math.floor(Math.random()*mixEntries.length):(hashStr(String(seed))%mixEntries.length)];
  }
  function image(id){
    const e=entries.find(x=>x.id===id)||entries[0];
    if(!cache.has(e.id)){
      const img=new Image();img.onload=()=>window.dispatchEvent(new Event('ln-cat-ready'));img.src=e.src;cache.set(e.id,img);
    }
    const img=cache.get(e.id);return img.complete&&img.naturalWidth?img:null;
  }
  window.LNCats=Object.freeze({entries,mixEntries,choose,image,fallModes,isFallMode,fallChoice,migrateFallMode,byPath:path=>entries.find(x=>x.src===path)});
})();
