'use strict';
(() => {
  const CHUNK=512*1024,MAX_HEADER=16*1024*1024,keys=['ln.settings','ln.playlists','ln.last','ln.lite','ln.recPrefs','ln.seen','ln.localfont.ui','ln.localfont.lyric'];
  const secretKeys=new Set(['ytKey','fmSk','fmSecret','fmKey']);
  const open=()=>new Promise((resolve,reject)=>{const req=indexedDB.open('linea',2);req.onupgradeneeded=()=>{for(const n of ['songs','bgs'])if(!req.result.objectStoreNames.contains(n))req.result.createObjectStore(n,{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const tx=(db,name,mode,fn)=>new Promise((resolve,reject)=>{const t=db.transaction(name,mode),r=fn(t.objectStore(name));t.oncomplete=()=>resolve(r.result);t.onerror=t.onabort=()=>reject(t.error||r.error||Error('Migration DB failed'));});
  const all=(db,n)=>tx(db,n,'readonly',s=>s.getAll());
  const put=(db,n,r)=>tx(db,n,'readwrite',s=>s.put(r));
  const parse=(k,f)=>{try{const raw=localStorage.getItem(k);return raw===null?f:JSON.parse(raw);}catch{return f;}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const asBytes=b=>b instanceof ArrayBuffer?new Uint8Array(b):ArrayBuffer.isView(b)?new Uint8Array(b.buffer,b.byteOffset,b.byteLength):Uint8Array.from(b);
  async function exportSnapshot(opts={}){
    const progress=info=>{try{opts.onProgress?.(info);}catch{}};
    const m=window.lnApp?.migration;if(!m?.begin)throw Error('Electron migration writer unavailable');
    if(typeof libraryReady!=='undefined')await libraryReady;
    const db=await open();let records,bgs;try{[records,bgs]=await Promise.all([all(db,'songs'),all(db,'bgs')]);}finally{db.close();}
    const storage={};for(const k of keys){const v=parse(k,null);if(v!==null)storage[k]=v;}
    if(storage['ln.settings'])for(const k of secretKeys)delete storage['ln.settings'][k];
    let offset=0;const parts=[];
    function record(raw){const r={};for(const [k,v] of Object.entries(raw)){if(['img','imgUrl','imgPromise','bgUrl','vox','inst','wave','url'].includes(k)&&!(k==='url'&&raw.kind==='sc'))continue;if(v instanceof Blob){r[k]={migrationBlob:true,at:offset,n:v.size,type:v.type,newSha:null};offset+=v.size;parts.push(v);}else if(v!==undefined)r[k]=v;}return r;}
    const header={lineaMigration:1,storage,songs:records.map(record),bgs:bgs.map(record)};
    const h=new Blob([JSON.stringify(header),'\n']);if(h.size>MAX_HEADER)throw Error('Migration metadata too large');
    const snapshot=new Blob([h,...parts]);progress({stage:'select',total:snapshot.size});const id=await m.begin(snapshot.size);
    try{for(let at=0;at<snapshot.size;at+=CHUNK){const written=await m.chunk(id,await snapshot.slice(at,at+CHUNK).arrayBuffer());progress({stage:'write',written,total:snapshot.size});}progress({stage:'verify',total:snapshot.size});return await m.finish(id);}catch(e){try{await m.abort(id);}catch{}throw e;}
  }
  async function readHeader(m,manifest){
    let chunks=[],size=0;for(let at=0;at<manifest.size&&at<MAX_HEADER;){
      const b=asBytes(await m.read(manifest.id,at,Math.min(CHUNK,manifest.size-at,MAX_HEADER-at)));if(!b.length)throw Error('Short migration header');
      const nl=b.indexOf(10);if(nl>=0){chunks.push(b.slice(0,nl));size+=nl;const text=await new Blob(chunks).text();return{header:JSON.parse(text),base:size+1};}
      chunks.push(b);size+=b.length;at+=b.length;
    }throw Error('Missing migration metadata');
  }
  function validID(s){return typeof s==='string'&&s.length>0&&s.length<=300;}
  function validate(header,base,manifest){
    if(header?.lineaMigration!==1||!Array.isArray(header.songs)||!Array.isArray(header.bgs)||header.songs.length+header.bgs.length>200000||!header.storage||typeof header.storage!=='object')throw Error('Unsupported migration metadata');
    for(const r of [...header.songs,...header.bgs]){
      if(!r||!validID(r.id))throw Error('Invalid record ID');
      if(r.kind&&!['sc','yt'].includes(r.kind))throw Error('Unsupported track source');
      for(const [k,d] of Object.entries(r))if(d?.migrationBlob===true){if(!['cover','bg','blob'].includes(k)||!Number.isSafeInteger(d.at)||!Number.isSafeInteger(d.n)||d.at<0||d.n<0||base+d.at+d.n>manifest.size)throw Error('Invalid blob range');}
    }
  }
  async function getBlob(m,manifest,base,d){
    const chunks=[];for(let at=0;at<d.n;at+=CHUNK){const len=Math.min(CHUNK,d.n-at),b=asBytes(await m.read(manifest.id,base+d.at+at,len));if(b.length!==len)throw Error('Short migration blob');chunks.push(b);}
    return new Blob(chunks,{type:String(d.type||'')});
  }
  async function digest(blob){if(!blob||!crypto.subtle)return null;const bytes=await blob.arrayBuffer(),hash=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');}
  async function importPending(opts={}){
    const m=window.lnApp?.migration;if(!m?.open)return{status:'unavailable'};
    const probe=await m.probe?.();if(!probe)return{status:'none'};
    const marker='ln.migration.v1.'+probe.id;if(parse(marker,false)){const receipt=await m.receipt?.(probe.id);if(receipt?.verified)return{status:'already',id:probe.id,receipt};}
    const manifest=await m.open();if(!manifest||manifest.id!==probe.id)throw Error('Migration changed; retry');
    try{
    if(manifest.schema!==1||!validID(manifest.id)||!Number.isSafeInteger(manifest.size)||manifest.size<1)throw Error('Unsupported manifest');

    const {header,base}=await readHeader(m,manifest);validate(header,base,manifest);
    const db=await open();let added=0,reused=0,processed=0;const ids=new Map(),bgIds=new Map();
    try{
      for(const [name,records,map] of [['songs',header.songs,ids],['bgs',header.bgs,bgIds]]){
        const known=new Map((await all(db,name)).map(r=>[r.id,r]));
        for(const raw of records){
          const r={};for(const [k,v] of Object.entries(raw))r[k]=v?.migrationBlob===true?await getBlob(m,manifest,base,v):v;
          if(name==='songs'&&!r.kind&&!(r.blob instanceof Blob))throw Error('Missing song bytes');
          if(name==='bgs'&&!(r.blob instanceof Blob))throw Error('Missing background bytes');
          const original=r.id;let existing=known.get(original);
          if(existing){
            const sameOrigin=existing.migrationSource===manifest.id&&existing.migrationOriginal===original;
            let sameBytes=false;
            if(!sameOrigin&&existing.blob instanceof Blob&&r.blob instanceof Blob&&existing.blob.size===r.blob.size){
              const a=await digest(existing.blob),b=await digest(r.blob);sameBytes=!!a&&a===b;
            }
            if(sameOrigin||sameBytes||(r.kind&&r.kind===existing.kind&&(r.url||r.vid)===(existing.url||existing.vid))){
              // When a track already exists, preserve every existing value, adding only missing artwork/lyrics.
              if(!sameOrigin){let changed=false;for(const f of ['cover','bg','lyrics','plain','artist','lyrOff','lyrAuto'])if((existing[f]==null||existing[f]===''||(Array.isArray(existing[f])&&!existing[f].length))&&r[f]!=null){existing[f]=r[f];changed=true;}if(changed)await put(db,name,existing);}
              map.set(original,existing.id);reused++;continue;
            }
            r.id=original+'-m-'+manifest.id.slice(0,12);
            existing=known.get(r.id);if(existing&&existing.migrationSource===manifest.id){map.set(original,r.id);reused++;continue;}
            if(existing)throw Error('Migration ID collision');
          }
          r.migrationSource=manifest.id;r.migrationOriginal=original;await put(db,name,r);known.set(r.id,r);map.set(original,r.id);added++;processed++;
          if(opts.interruptAfter&&processed>=opts.interruptAfter)throw Error('QA simulated interrupted import');
        }
      }
    }finally{db.close();}
    const incoming=header.storage['ln.settings'],existing=parse('ln.settings',{});
    if(incoming&&typeof incoming==='object'&&!Array.isArray(incoming)){
      const merged={...incoming,...existing};for(const key of secretKeys){if(!(key in existing))delete merged[key];}
      // Existing explicit values always win; no overwrite of user settings.
      save('ln.settings',merged);
    }
    const pl=parse('ln.playlists',[]);for(const p of (Array.isArray(header.storage['ln.playlists'])?header.storage['ln.playlists']:[])){
      if(!p||!validID(p.id)||!Array.isArray(p.ids))continue;
      const names=p.ids.map(i=>ids.get(i)).filter(Boolean),mine=pl.find(x=>x.id===p.id||x.name===p.name);
      if(mine)mine.ids=[...new Set([...(mine.ids||[]),...names])];else pl.push({id:p.id,name:String(p.name||'Playlist').slice(0,100),ids:[...new Set(names)]});
    }save('ln.playlists',pl);
    for(const k of ['ln.last','ln.lite','ln.recPrefs','ln.seen','ln.localfont.ui','ln.localfont.lyric'])if(localStorage.getItem(k)===null&&header.storage[k]!==undefined)save(k,k==='ln.last'?(ids.get(header.storage[k])||header.storage[k]):header.storage[k]);
    // Persisted target verification for the owner-authorized shortcut transition.
// Verify original track/background bytes only, preserving an existing user's metadata.
let verifiedSongs=0,verifiedBgs=0,verifiedBytes=0;
const checked=await open();
try{
  for(const [name,records,map] of [['songs',header.songs,ids],['bgs',header.bgs,bgIds]]){
    for(const raw of records){
      const target=await tx(checked,name,'readonly',s=>s.get(map.get(raw.id)));
      if(!target)throw Error('Restored record missing after database commit');
      const desc=raw.blob;
      if(desc?.migrationBlob){
        if(!(target.blob instanceof Blob)||target.blob.size!==desc.n)throw Error('Restored local file length differs');
        const source=await getBlob(m,manifest,base,desc);
        const sourceHash=await digest(source),targetHash=await digest(target.blob);
        if(!sourceHash||sourceHash!==targetHash)throw Error('Restored local file SHA-256 differs');
        verifiedBytes+=desc.n;
      }else if(name==='songs' && (!raw.kind||raw.kind!==target.kind||(raw.url||raw.vid)!==(target.url||target.vid)))throw Error('Restored track identity differs');
      if(name==='songs')verifiedSongs++;else verifiedBgs++;
    }
  }
}finally{checked.close();}
for(const p of (Array.isArray(header.storage['ln.playlists'])?header.storage['ln.playlists']:[])){
  if(!p||!validID(p.id)||!Array.isArray(p.ids))continue;
  const names=p.ids.map(i=>ids.get(i)).filter(Boolean);if(!names.length)continue;
  const target=pl.find(x=>x.id===p.id||x.name===p.name);
  if(!target||names.some(i=>!target.ids.includes(i)))throw Error('Restored playlist membership differs');
}
const receipt=await m.confirm(manifest.id,verifiedSongs,verifiedBgs,verifiedBytes);
if(!receipt?.verified)throw Error('No verified target import receipt');
save(marker,{completed:Date.now(),added,reused});return{status:'complete',id:manifest.id,added,reused,songs:header.songs.length,bgs:header.bgs.length,receipt};
    }finally{await m.close?.();}
  }
  window.lnMigration=Object.freeze({exportSnapshot,importPending});
})();
