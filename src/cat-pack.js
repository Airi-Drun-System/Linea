/* Small local photo sprites; no network requests or per-particle images. */
(() => {
  'use strict';
  const entries=Object.freeze([
    {id:'cabbit',name:'Котокролик',src:'cr.png'},
    {id:'komaru',name:'Комару',src:'cat-pack/komaru.png'},
    {id:'cocoa',name:'Кокоа',src:'cat-pack/cocoa.png'},
    {id:'komugi',name:'Комуги',src:'cat-pack/komugi.png'},
    {id:'winky',name:'Винки',src:'cat-pack/winky.png'},
    {id:'folk',name:'Folk Cat',src:'cat-pack/folk.png'}
  ]);
  const cache=new Map();
  function choose(mode='mix',seed=null){
    if(document.body.classList.contains('ln-colonized'))return entries[5];
    return entries.find(x=>x.id===mode)||entries[seed==null?Math.floor(Math.random()*entries.length):(hashStr(String(seed))%entries.length)];
  }
  function image(id){
    const e=entries.find(x=>x.id===id)||entries[0];
    if(!cache.has(e.id)){
      const img=new Image();img.onload=()=>window.dispatchEvent(new Event('ln-cat-ready'));img.src=e.src;cache.set(e.id,img);
    }
    const img=cache.get(e.id);return img.complete&&img.naturalWidth?img:null;
  }
  window.LNCats=Object.freeze({entries,choose,image,byPath:path=>entries.find(x=>x.src===path)});
})();
