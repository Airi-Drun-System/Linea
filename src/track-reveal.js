/* One selected local track; native desktop destination only. Never inspect a source path. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LineaTrackReveal=api;
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  'use strict';
  const CHUNK=256*1024,MAX_BYTES=1024*1024*1024;
  const kinds=Object.freeze({'audio/mpeg':['mp3'],'audio/mp3':['mp3'],'audio/wav':['wav'],'audio/x-wav':['wav'],'audio/wave':['wav'],'audio/vnd.wave':['wav'],'audio/ogg':['ogg','opus'],'application/ogg':['ogg','opus'],'audio/opus':['opus'],'audio/flac':['flac'],'audio/x-flac':['flac'],'audio/mp4':['m4a','mp4'],'audio/x-m4a':['m4a','mp4'],'audio/aac':['aac'],'audio/x-aac':['aac'],'video/mp4':['mp4'],'audio/webm':['webm'],'video/webm':['webm'],'video/quicktime':['mov'],'audio/x-matroska':['mkv'],'video/x-matroska':['mkv']});
  const extensions=new Set(Object.values(kinds).flat());
  function identify(record){
    if(!record||record.kind||typeof record.id!=='string'||!/^[A-Za-z0-9_-]{1,96}$/.test(record.id)||!(record.blob instanceof Blob)||!record.blob.size||record.blob.size>MAX_BYTES)throw new Error('Местный файл отсутствует или слишком большой.');
    const source=String(record.blob.name||'');
    const maybe=(source.match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase();
    const mime=String(record.blob.type||'').split(';')[0].toLowerCase().trim();
    const allowed=Object.hasOwn(kinds,mime)?kinds[mime]:mime===''||mime==='application/octet-stream'?[...extensions]:[];
    const ext=allowed.includes(maybe)?maybe:allowed.length===1?allowed[0]:allowed.length>1&&mime&&mime!=='application/octet-stream'?allowed[0]:null;
    if(!ext)throw new Error('Не удалось определить формат сохранённого файла.');
    const name=source&&maybe?source.slice(0,-(maybe.length+1)):String(record.name||'Track');
    return {id:record.id,name:name.slice(0,256),ext,mime,size:record.blob.size};
  }
  async function run(record,bridge){
    const meta=identify(record);
    await bridge.begin(meta);
    try{
      for(let offset=0;offset<meta.size;offset+=CHUNK){
        const bytes=new Uint8Array(await record.blob.slice(offset,offset+CHUNK).arrayBuffer());
        await bridge.chunk(meta.id,offset,bytes);
      }
      return await bridge.finish(meta.id);
    }catch(e){await bridge.cancel(meta.id).catch(()=>{});throw e;}
  }
  return {identify,run,CHUNK};
});
