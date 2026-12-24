'use strict';
// Optional pinned Whisper.cpp CPU preview (Windows x64). No audio file ever written.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process'),{fileURLToPath}=require('node:url');
const {matches}=require('./src/voice-command');
const VERSION='v1.7.6',MAX_SECONDS=6,SAMPLE_RATE=16000,MAX_WAV=44+MAX_SECONDS*SAMPLE_RATE*2,MIN_WAV=44+Math.ceil(.25*SAMPLE_RATE)*2;
const MODEL='ggml-base.bin',MODEL_SIZE=147951465,MODEL_SHA='60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
const HASHES=Object.freeze({
 'whisper-cli.exe':'b7c6dc2e999a80bc2d23cd4c76701211f392ae55d5cabdf0d45eb2ca4faf09af',
 'ggml-base.dll':'e912e19071c32d673a81de4aab058d36328cc6b0c59c75889a0ba4c65fd6a4e6',
 'ggml-cpu.dll':'341ed96e2520ef9b44509f18b5ac4f60d171e47a6c55ab390d704ea7b06ae617',
 'ggml.dll':'f91ef57cfd6d2f07a5fc33e5dca114b3dc3abe8495f47b46dfbe178d6d775c37',
 'whisper.dll':'bbeceed370799687a363244edc583bac3dc5d472f5bd14691a26f22c7e710bb8',
 'SDL2.dll':'de23db1694a3c7a4a735e7ecd3d214b2023cc2267922c6c35d30c7fc7370d677'
});
function hashFile(file){return new Promise((resolve,reject)=>{const h=crypto.createHash('sha256'),rs=fs.createReadStream(file);rs.on('data',x=>h.update(x));rs.on('end',()=>resolve(h.digest('hex')));rs.on('error',reject);});}
const err=code=>({ok:false,code});
function bytes(data){
  if(ArrayBuffer.isView(data)){if(data.byteLength>MAX_WAV)return null;return Buffer.from(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));}
  if(data instanceof ArrayBuffer){if(data.byteLength>MAX_WAV)return null;return Buffer.from(new Uint8Array(data));}
  return null;
}
function validateWav(b){
  if(!Buffer.isBuffer(b)||b.length<MIN_WAV||b.length>MAX_WAV||b.length%2)return 'size';
  if(b.toString('ascii',0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||b.toString('ascii',8,16)!=='WAVEfmt '||
    b.readUInt32LE(16)!==16||b.readUInt16LE(20)!==1||b.readUInt16LE(22)!==1||b.readUInt32LE(24)!==SAMPLE_RATE||
    b.readUInt32LE(28)!==SAMPLE_RATE*2||b.readUInt16LE(32)!==2||b.readUInt16LE(34)!==16||
    b.toString('ascii',36,40)!=='data'||b.readUInt32LE(40)!==b.length-44)return 'format';
  // Energy gate only; do not let quiet/silent recordings trigger a hallucinated command.
  let windowSum=0,windowCount=0,active=0,peak=0;
  for(let off=44;off<b.length;off+=2){const a=Math.abs(b.readInt16LE(off))/32768;peak=Math.max(peak,a);windowSum+=a*a;windowCount++;
    if(windowCount===320){if(Math.sqrt(windowSum/320)>.009)active++;windowCount=0;windowSum=0;}}
  if(peak<.025||active<8)return 'silence';
  return null;
}
function pathIsFile(url,expected){
  try{const u=new URL(url);if(u.protocol!=='file:'||u.search||u.hash)return false;return path.resolve(fileURLToPath(u)).toLowerCase()===path.resolve(expected).toLowerCase();}catch{return false;}
}
function createWhisperBridge({ipcMain,app,getWindow,appPath,runtimeRoot,platform=process.platform,arch=process.arch}){
  const base=path.resolve(runtimeRoot||path.join(app.getPath('userData'),'voice-runtime'),VERSION),exeDir=path.join(base,'Release'),exe=path.join(exeDir,'whisper-cli.exe'),model=path.join(base,MODEL),page=path.join(appPath,'src','index.html');
  let lease=null,job=null,arming=false,armEpoch=0,checkedAt=0,checking=null,cached=null;
  const readyWindow=()=>{const w=getWindow();return w&&!w.isDestroyed()&&w.isVisible()&&w.isFocused()&&!w.webContents.isDestroyed()&&pathIsFile(w.webContents.getURL(),page);};
  function mainPage(wc){const w=getWindow();return !!(w&&!w.isDestroyed()&&wc===w.webContents&&!wc.isDestroyed()&&pathIsFile(wc.getURL(),page));}
  function valid(e){return !!(e&&mainPage(e.sender)&&e.senderFrame&&e.senderFrame===e.sender.mainFrame&&pathIsFile(e.senderFrame.url,page));}
  const gate=()=>lease&&!lease.sealed&&Date.now()<=lease.gateUntil&&readyWindow();
  function allowRequest(wc,details){return !!(gate()&&mainPage(wc)&&details?.isMainFrame===true&&pathIsFile(details.requestingUrl,page)&&Array.isArray(details.mediaTypes)&&details.mediaTypes.length===1&&details.mediaTypes[0]==='audio');}
  function allowCheck(wc,details){return !!(gate()&&mainPage(wc)&&details?.isMainFrame===true&&pathIsFile(details.requestingUrl,page)&&details.mediaType==='audio');}
  function sameToken(t){return typeof t==='string'&&t.length===36&&lease?.token===t;}
  function cancel(){armEpoch++;lease=null;if(job){try{job.kill('SIGKILL');}catch{} }}
  async function regular(file,size){const s=await fsp.lstat(file);if(!s.isFile()||s.isSymbolicLink()||(size&&s.size!==size))throw Error('bad runtime');return s;}
  async function inspect(force=false){
    if(platform!=='win32'||arch!=='x64')return err('unsupported');
    if(!force&&cached&&Date.now()-checkedAt<2500)return cached;
    if(checking)return checking;
    checking=(async()=>{
      try{
        await regular(model,MODEL_SIZE);
        const allowedDll=new Set(Object.keys(HASHES).filter(k=>k.endsWith('.dll')).map(k=>k.toLowerCase()));
        const contents=await fsp.readdir(exeDir);if(contents.some(x=>x.toLowerCase().endsWith('.dll')&&!allowedDll.has(x.toLowerCase())))return err('integrity');
        for(const [name,digest] of Object.entries(HASHES)){const file=path.join(exeDir,name);await regular(file);if(await hashFile(file)!==digest)return err('integrity');}
        if(await hashFile(model)!==MODEL_SHA)return err('integrity');
        return {ok:true,version:VERSION,model:'base-multilingual',modelBytes:MODEL_SIZE};
      }catch(e){return err(e?.code==='ENOENT'?'missing':'integrity');}
    })().then(r=>{cached=r;checkedAt=Date.now();return r;}).finally(()=>{checking=null;});
    return checking;
  }
  function recognize(wav){
    return new Promise(resolve=>{
      let child,done=false,timedOut=false,tooLarge=false,stdout=[],n=0,timer;
      const finish=result=>{if(done)return;done=true;clearTimeout(timer);wav.fill(0);for(const x of stdout)x.fill(0);stdout=[];if(job===child)job=null;resolve(result);};
      try{
        // Fixed args only. Official v1.7.6 read_audio_data reads '-f -' in binary mode on Windows.
        // No prompt biases, no transcript file, no network, no shell, stderr discarded.
        child=spawn(exe,['-m',model,'-f','-','-l','ru','-t','4','-ng','-np','-nt','-nf','-sns','-d','6000'],{cwd:exeDir,windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']});
        job=child;
        timer=setTimeout(()=>{timedOut=true;try{child.kill('SIGKILL');}catch{}setTimeout(()=>finish(err('timeout')),500).unref?.();},25000);
        child.stdout.on('data',chunk=>{n+=chunk.length;if(n>8192){tooLarge=true;chunk.fill(0);try{child.kill('SIGKILL');}catch{}return;}stdout.push(chunk);});
        child.stdin.on('error',()=>{});child.on('error',()=>finish(err('engine')));
        child.on('close',code=>{
          if(timedOut)return finish(err('timeout'));if(tooLarge||code!==0)return finish(err('engine'));
          const joined=Buffer.concat(stdout,n);const matched=matches(joined.toString('utf8'));joined.fill(0);
          finish({ok:true,matched});
        });
        child.stdin.end(wav,()=>wav.fill(0));
      }catch{finish(err('engine'));}
    });
  }
  ipcMain.handle('voice:status',async e=>valid(e)?inspect():err('sender'));
  ipcMain.handle('voice:arm',async e=>{
    if(!valid(e)||!readyWindow())return err('sender');if(job||lease||arming)return err('busy');
    arming=true;const epoch=++armEpoch;try{
      const status=await inspect(true);if(!status.ok)return status;
      if(epoch!==armEpoch)return err('lease');if(!valid(e)||!readyWindow())return err('sender');
      const token=crypto.randomUUID(),now=Date.now();lease={token,gateUntil:now+10000,expires:now+18000,sealed:false};
      const tokenAt=token;const timer=setTimeout(()=>{if(lease?.token===tokenAt)lease=null;},18500);timer.unref?.();
      return {ok:true,token,maxSeconds:MAX_SECONDS};
    }finally{arming=false;}
  });
  ipcMain.handle('voice:seal',(e,token)=>{
    if(!valid(e)||!sameToken(token)||!gate())return err('lease');lease.sealed=true;return {ok:true};
  });
  ipcMain.handle('voice:cancel',(e,token)=>{
    if(!valid(e))return err('sender');if(token===null||sameToken(token)||job)cancel();return {ok:true};
  });
  ipcMain.handle('voice:transcribe',async(e,token,data)=>{
    if(!valid(e)||!readyWindow())return err('sender');
    if(!sameToken(token)||!lease.sealed||Date.now()>lease.expires)return err('lease');
    lease=null;if(job)return err('busy');
    const wav=bytes(data);if(!wav)return err('size');const reason=validateWav(wav);if(reason){wav.fill(0);return err(reason);}
    // Files were verified during the just-issued, single-use 18-second lease.
    return recognize(wav);
  });
  app.on('before-quit',cancel);
  return Object.freeze({allowRequest,allowCheck,cancel,inspect});
}
module.exports={createWhisperBridge,validateWav,pathIsFile,bytes,MAX_WAV,MIN_WAV,VERSION,HASHES,MODEL_SHA,MODEL_SIZE};
