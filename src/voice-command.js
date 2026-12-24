/* One command only; not a substring trigger. Shared by renderer and main. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.lnVoiceCommand=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const phrases=new Set(['линеа колонизировать','линеа коланизировать']);
  function normalize(value){
    if(typeof value!=='string'||value.length>180)return '';
    return value.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/[\p{P}]+/gu,' ').replace(/\s+/gu,' ').trim();
  }
  const matches=text=>phrases.has(normalize(text));
  return Object.freeze({normalize,matches});
});
