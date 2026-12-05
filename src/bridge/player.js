'use strict';
// A playback session owns its player and its callbacks. Never reuse an iframe
// across songs: a late READY/PLAY from an old widget cannot start a new song.
const send=(m,n=0)=>parent.postMessage(Object.assign({linea:1,n},m),'*');
let active=null, latestN=0, vol=.8;
const NO_NET='Нет связи с SoundCloud или YouTube. Проверь интернет.';
const ytApi=new Promise((res,rej)=>{
  if(window.YT&&window.YT.Player)res();else window.onYouTubeIframeAPIReady=res;
  setTimeout(()=>rej(new Error(NO_NET)),20000);
});
ytApi.catch(()=>{});
const YT_ERR={2:'Неправильная ссылка на видео.',5:'YouTube не смог проиграть видео.',100:'Видео удалено или скрыто.',101:'Автор запретил встроенное воспроизведение.',150:'Автор запретил встроенное воспроизведение.'};
const scUrl=url=>'https://w.soundcloud.com/player/?url='+encodeURIComponent(url)+'&auto_play=false&visual=false&show_artwork=false&show_comments=false';
const live=s=>active===s&&!s.closed;
const emit=(s,m)=>{if(live(s))send(m,s.n);};
function dispose(s){
  if(!s)return;
  s.closed=true;clearTimeout(s.timer);
  if(active===s)active=null;
  try{if(s.kind==='sc')s.player?.pause();else s.player?.destroy();}catch{}
  // Removing the actual browsing context stops audio even if pause/destroy is not ready.
  s.frame?.remove();s.host?.replaceChildren();
}
function fail(s,msg){
  if(!live(s))return;
  emit(s,{ev:'error',msg});dispose(s);
}
function command(s,cmd,t){
  if(!live(s))return;
  if(cmd==='play')s.wantPlay=true;
  if(cmd==='pause')s.wantPlay=false;
  if(cmd==='seek'){s.t=Math.max(0,Number(t)||0);s.seek=s.t;}
  if(!s.ready||!s.player)return;
  try{
    if(s.kind==='sc'){
      if(cmd==='play')s.player.play();
      if(cmd==='pause')s.player.pause();
      if(cmd==='seek')s.player.seekTo(s.t*1000);
      if(cmd==='vol')s.player.setVolume(vol*100);
    }else{
      if(cmd==='play')s.player.playVideo();
      if(cmd==='pause')s.player.pauseVideo();
      if(cmd==='seek')s.player.seekTo(s.t,true);
      if(cmd==='vol')s.player.setVolume(vol*100);
    }
  }catch(e){fail(s,String(e.message||e));}
}
function ready(s){
  if(!live(s)||s.ready)return;
  s.ready=true;clearTimeout(s.timer);
  command(s,'vol');
  if(s.seek!==null)command(s,'seek',s.seek);
  command(s,s.wantPlay?'play':'pause');
}
function scOpen(s){
  if(!window.SC)throw Error(NO_NET);
  const f=document.createElement('iframe');s.frame=f;
  f.id='sc-'+s.n;f.title='SoundCloud';f.allow='autoplay';
  f.style.cssText='position:absolute;left:-9999px;top:0;width:400px;height:400px;border:0';
  f.src=scUrl(s.src);document.body.appendChild(f);
  const w=s.player=SC.Widget(f),E=SC.Widget.Events;
  w.bind(E.READY,()=>{
    if(!live(s)||s.ready)return;
    w.getDuration(d=>{if(live(s))s.d=(d||0)/1000;});
    w.getCurrentSound(track=>{if(track)emit(s,{ev:'meta',title:track.title||'',artist:track.user?.username||'',d:(track.duration||0)/1000});});
    ready(s);
  });
  w.bind(E.PLAY,()=>{if(!live(s))return;if(!s.wantPlay){command(s,'pause');return;}emit(s,{ev:'play'});});
  w.bind(E.PAUSE,()=>{if(live(s)&&!s.wantPlay)emit(s,{ev:'pause'});});
  w.bind(E.FINISH,()=>{if(live(s)&&s.wantPlay){s.wantPlay=false;emit(s,{ev:'ended'});}});
  w.bind(E.PLAY_PROGRESS,p=>{if(live(s))s.t=(p?.currentPosition||0)/1000;});
  w.bind(E.ERROR,()=>fail(s,'SoundCloud не смог проиграть этот трек.'));
}
async function ytOpen(s){
  await ytApi;if(!live(s))return;
  const host=document.getElementById('yt');s.host=host;
  const target=document.createElement('div');target.id='yt-'+s.n;host.replaceChildren(target);
  s.player=new YT.Player(target,{
    videoId:s.src,playerVars:{autoplay:0,playsinline:1,rel:0},
    events:{
      onReady:e=>{if(!live(s)){try{e.target.destroy();}catch{}return;}s.player=e.target;ready(s);},
      onStateChange:e=>{
        if(!live(s)||!s.ready)return;
        if(e.data===1){
          if(!s.wantPlay){command(s,'pause');return;}
          emit(s,{ev:'play'});const v=s.player.getVideoData?.()||{};
          emit(s,{ev:'meta',title:v.title||'',artist:v.author||'',d:s.player.getDuration()||0});
        }else if(e.data===2){emit(s,{ev:'pause'});}
        else if(e.data===0&&s.wantPlay){s.wantPlay=false;emit(s,{ev:'ended'});}
      },
      onError:e=>fail(s,YT_ERR[e.data]||'YouTube не смог проиграть видео.')
    }
  });
}
// ---------- плейлисты: отдельный невидимый плеер, чтобы не мешать тому, что играет ----------
const tmp = document.getElementById('tmp');
async function ytList(list) {
  await ytApi;
  const host = document.createElement('div');
  tmp.appendChild(host);
  return new Promise((res) => {
    let done = false, p = null, iv = null;
    const fin = (ids) => { if (done) return; done = true; clearInterval(iv); try { p.destroy(); } catch { /* уже нет */ } host.remove(); res((ids || []).map((id) => ({ vid: id }))); };
    p = new YT.Player(host, {
      playerVars: { listType: 'playlist', list, autoplay: 0 },
      events: {
        onReady: () => { if(done)return; let k = 0; iv = setInterval(() => { const ids = p.getPlaylist && p.getPlaylist(); if ((ids && ids.length) || ++k > 40) { clearInterval(iv); fin(ids); } }, 300); },
        onError: () => fin([]),
      },
    });
    setTimeout(() => fin([]), 20000);
  });
}
function scList(url) {
  if (!window.SC) throw new Error(NO_NET);
  return new Promise((res) => {
    const f = document.createElement('iframe');
    f.src = scUrl(url);
    tmp.appendChild(f);
    const w = SC.Widget(f);
    let done = false;
    const conv = (s) => ({
      url: s.permalink_url || (s.id ? `https://api.soundcloud.com/tracks/${s.id}` : ''),
      title: s.title || '', artist: (s.user && s.user.username) || '', dur: s.duration || 0,
      art: String(s.artwork_url || (s.user && s.user.avatar_url) || '').replace('-large.', '-t500x500.'),
    });
    const fin = (ss) => { if (done) return; done = true; try { w.pause(); } catch {} f.remove(); res((ss || []).filter(Boolean).map(conv).filter((x) => x.url)); };
    // виджет дозагружает данные треков сам: ждём, пока у всех появятся названия
    w.bind(SC.Widget.Events.READY, () => {
      let k = 0;
      const poll = () => { if(done)return; w.getSounds((ss) => { if(done)return; const full = (ss || []).filter((s) => s && s.title).length; if ((ss && ss.length && full === ss.length) || ++k > 25) fin(ss); else setTimeout(poll, 600); }); };
      poll();
    });
    w.bind(SC.Widget.Events.ERROR, () => fin([]));
    setTimeout(() => fin([]), 25000);
  });
}


// ---------- commands ----------
async function handle(m){
  if(m.cmd==='list'){
    const items=m.kind==='yt'?await ytList(m.src):await scList(m.src);
    send({ev:'list',req:m.req,items});return;
  }
  if(m.cmd==='vol'){
    vol=Math.max(0,Math.min(1,Number(m.v)||0));if(active)command(active,'vol');return;
  }
  if(m.cmd==='open'){
    if(!Number.isSafeInteger(m.n)||m.n<latestN)return;
    latestN=m.n;dispose(active);
    const s={n:m.n,kind:m.kind,src:m.src,wantPlay:!!m.play,ready:false,closed:false,t:0,d:0,seek:m.t||null,player:null};
    active=s;s.timer=setTimeout(()=>fail(s,NO_NET),22000);
    try{if(s.kind==='yt')await ytOpen(s);else if(s.kind==='sc')scOpen(s);else fail(s,'Неизвестный источник');}
    catch(e){fail(s,String(e.message||e));}return;
  }
  if(m.cmd==='stop'){
    if(Number.isSafeInteger(m.n)&&m.n>=latestN){latestN=m.n;dispose(active);}return;
  }
  if(active&&m.n===active.n)command(active,m.cmd,m.t);
}
addEventListener('message',e=>{
  if(e.source!==parent||!e.data||!e.data.cmd)return;
  const m=e.data;
  handle(m).catch(err=>{
    if(m.cmd==='list')send({ev:'list',req:m.req,items:[],err:String(err.message||err)});
    else if(active&&m.n===active.n)fail(active,String(err.message||err));
  });
});
setInterval(()=>{
  const s=active;if(!s||!s.ready)return;
  if(s.kind==='yt'){try{emit(s,{ev:'time',t:s.player.getCurrentTime()||0,d:s.player.getDuration()||0});}catch{}}
  else emit(s,{ev:'time',t:s.t,d:s.d});
},250);
send({ev:'hello'});
