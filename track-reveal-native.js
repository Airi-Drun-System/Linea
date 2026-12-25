'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const CHUNK=256*1024,MAX_BYTES=1024*1024*1024;
const kinds=Object.freeze({'audio/mpeg':['mp3'],'audio/mp3':['mp3'],'audio/wav':['wav'],'audio/x-wav':['wav'],'audio/wave':['wav'],'audio/vnd.wave':['wav'],'audio/ogg':['ogg','opus'],'application/ogg':['ogg','opus'],'audio/opus':['opus'],'audio/flac':['flac'],'audio/x-flac':['flac'],'audio/mp4':['m4a','mp4'],'audio/x-m4a':['m4a','mp4'],'audio/aac':['aac'],'audio/x-aac':['aac'],'video/mp4':['mp4'],'audio/webm':['webm'],'video/webm':['webm'],'video/quicktime':['mov'],'audio/x-matroska':['mkv'],'video/x-matroska':['mkv']});
const extensions=new Set(Object.values(kinds).flat());
function validate(meta){
 if(!meta||typeof meta.id!=='string'||!/^[A-Za-z0-9_-]{1,96}$/.test(meta.id)||typeof meta.name!=='string'||meta.name.length>256||typeof meta.mime!=='string'||!extensions.has(meta.ext)||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>MAX_BYTES)throw Error('Unsupported track metadata');
 if(meta.mime!==''&&meta.mime!=='application/octet-stream'&&(!Object.hasOwn(kinds,meta.mime)||!kinds[meta.mime].includes(meta.ext)))throw Error('Unsupported media type');
}
function checkedDir(parent,name){
 const dest=path.join(parent,name);
 try{fs.mkdirSync(dest);}catch(e){if(e.code!=='EEXIST')throw e;}
 const m=fs.lstatSync(dest),real=fs.realpathSync.native(dest);
 if(!m.isDirectory()||m.isSymbolicLink()||path.dirname(real)!==parent)throw Error('Unsafe library directory');
 return real;
}
function checkFile(file,dir,size){
 const m=fs.lstatSync(file),real=fs.realpathSync.native(file);
 if(!m.isFile()||m.isSymbolicLink()||real!==file||path.dirname(real)!==dir||m.size!==size)throw Error('Track file missing or unsafe');
 return real;
}
function digestFile(file,size){
 const m=fs.lstatSync(file);
 if(!m.isFile()||m.isSymbolicLink()||fs.realpathSync.native(file)!==file)throw Error('Unsafe existing file');
 if(m.size!==size)return null;
 const fd=fs.openSync(file,'r'),hash=crypto.createHash('sha256'),b=Buffer.alloc(CHUNK);let total=0;
 try{for(;;){const n=fs.readSync(fd,b,0,b.length,null);if(!n)break;total+=n;if(total>size)return null;hash.update(b.subarray(0,n));}return total===size?hash.digest('hex'):null;}
 finally{fs.closeSync(fd);}
}
function createTrackReveal({root,reveal}){
 let active=null;
 const cancel=id=>{if(!active||(id!==undefined&&active.id!==id))return;const a=active;active=null;if(a.fd!==null)fs.closeSync(a.fd);try{fs.unlinkSync(a.temp);}catch{}};
 return {
  begin(meta){
   if(active)throw Error('Another track is being prepared');validate(meta);
   const r=fs.realpathSync.native(root()),lib=checkedDir(r,'Music files'),dir=checkedDir(lib,'track-'+meta.id);
   const temp=path.join(dir,'export-'+crypto.randomUUID()+'.part');
   const name=Array.from(meta.name.replace(/[\x00-\x1f\x7f]/g,'').replace(/[<>:"/\\|?*]/g,'_')).slice(0,78).join('').trim().replace(/^\.+|\.+$/g,'').trim()||'Track';
   active={...meta,dir,temp,stem:'Track - '+name,fd:fs.openSync(temp,'wx'),written:0,hash:crypto.createHash('sha256')};
  },
  chunk(id,offset,bytes){
   const a=active;
   if(!a||a.id!==id||offset!==a.written||!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>CHUNK||offset+bytes.byteLength>a.size)throw Error('Invalid track chunk');
   const b=Buffer.from(bytes);let i=0;while(i<b.length){const n=fs.writeSync(a.fd,b,i,b.length-i,null);if(!n)throw Error('Short track write');i+=n;}a.hash.update(b);a.written+=b.length;
  },
  finish(id){
   const a=active;if(!a||a.id!==id)throw Error('Track transfer missing');
   try{
    if(a.written!==a.size)throw Error('Local track transfer incomplete');
    fs.fsyncSync(a.fd);fs.closeSync(a.fd);a.fd=null;checkFile(a.temp,a.dir,a.size);
    const hash=a.hash.digest('hex');
    for(let i=0;i<32;i++){
      const target=path.join(a.dir,a.stem+' - '+hash.slice(0,16)+(i?' ('+i+')':'')+'.'+a.ext);
      let exists;try{fs.lstatSync(target);exists=true;}catch(e){if(e.code!=='ENOENT')throw e;exists=false;}
      if(exists){if(digestFile(target,a.size)!==hash)continue;reveal(checkFile(target,a.dir,a.size));return {reused:true};}
      try{fs.linkSync(a.temp,target);}catch(e){if(e.code==='EEXIST')continue;throw e;}
      reveal(checkFile(target,a.dir,a.size));return {reused:false};
    }
    throw Error('Too many edited copies');
   }finally{cancel(id);}
  },cancel
 };
}
module.exports={createTrackReveal};
