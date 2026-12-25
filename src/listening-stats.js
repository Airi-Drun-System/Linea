/* Local listening ledger. No network, no media files, no library mutations. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LNListeningStats=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const KEY='ln.listeningStats.v1', MAX_DAYS=365, MAX_ROWS=3500, MAX_HISTORY=100, MAX_PENDING=1500;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const text=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const ms=x=>Number.isFinite(x)&&x>0?Math.min(864000000000,Math.floor(x)):0;
const time=x=>Number.isFinite(x)&&x>=0&&x<8640000000000000?x:0;
function dayKey(t){const d=new Date(t);return String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function daysAgo(t,n){const d=new Date(t);d.setDate(d.getDate()-n);return dayKey(d.getTime());}
function meta(x){const id=text(x&&x.id,200);if(!id)return null;return {id,name:text(x.name,120)||'Без названия',artist:text(x.artist,100)};}
function blank(){return {v:1,clearedAt:0,days:[],rows:[],recent:[],limited:false};}
function parse(raw){try{
 const v=JSON.parse(raw);if(!v||v.v!==1)return blank();
 const goodDay=d=>typeof d==='string'&&DAY.test(d);
 const days=(Array.isArray(v.days)?v.days.slice(-MAX_DAYS):[]).filter(x=>x&&goodDay(x.d)&&ms(x.ms)).map(x=>({d:x.d,ms:ms(x.ms)}));
 const rows=[];for(const x of Array.isArray(v.rows)?v.rows.slice(-MAX_ROWS):[]){const m=meta(x);if(m&&goodDay(x.d)&&ms(x.ms))rows.push({...m,d:x.d,ms:ms(x.ms)});}
 const recent=[];for(const x of Array.isArray(v.recent)?v.recent.slice(-MAX_HISTORY):[]){const m=meta(x),session=text(x&&x.session,100);if(m&&session&&time(x.start)&&time(x.last)&&x.last>=x.start&&ms(x.ms))recent.push({...m,session,start:x.start,last:x.last,ms:ms(x.ms)});}
 return {v:1,clearedAt:time(v.clearedAt),days,rows,recent,limited:!!v.limited};
}catch{return blank();}}
function splitDays(start,end,credit,fn){
 // Credit at most the measured interval. Split by local midnight (DST aware).
 if(!(end>start&&credit>0))return;
 let t=start,left=credit;for(let i=0;i<3&&t<end&&left>0;i++){
  const d=new Date(t);d.setHours(24,0,0,0);const stop=Math.min(end,d.getTime());
  if(!(stop>t))break;
  const part=stop===end?left:Math.min(left,Math.round(credit*(stop-t)/(end-start)));
  if(part>0)fn(dayKey(t),part);
  left-=part;t=stop;
 }
}
function apply(state,events,now){
 const from=daysAgo(now,MAX_DAYS-1),today=dayKey(now);
 const allowed=d=>d>=from&&d<=today;
 const days=new Map(),rows=new Map(),recent=new Map();
 for(const x of state.days)if(allowed(x.d))days.set(x.d,x);
 for(const x of state.rows)if(allowed(x.d))rows.set(x.d+'\0'+x.id,x);
 for(const x of state.recent)if(allowed(dayKey(x.last))&&x.last>=state.clearedAt)recent.set(x.session,x);
 for(const e of events){
  if(e.end<=state.clearedAt||e.end>now+5000)continue;
  const start=Math.max(e.start,state.clearedAt),credit=Math.min(e.ms,Math.floor(e.end-start));if(credit<=0)continue;
  splitDays(start,e.end,credit,(d,part)=>{
   if(!allowed(d))return;
   const prior=days.get(d);days.set(d,{d,ms:ms((prior?.ms||0)+part)});
   const key=d+'\0'+e.id,prev=rows.get(key);
   rows.delete(key);rows.set(key,{d,id:e.id,name:e.name,artist:e.artist,ms:ms((prev?.ms||0)+part)});
  });
  if(!allowed(dayKey(e.end)))continue;
  const old=recent.get(e.session);
  recent.delete(e.session);recent.set(e.session,{session:e.session,id:e.id,name:e.name,artist:e.artist,start:old?Math.min(old.start,start):start,last:e.end,ms:ms((old?.ms||0)+credit)});
 }
 const allRows=[...rows.values()].sort((a,b)=>a.d.localeCompare(b.d));
 return {v:1,clearedAt:state.clearedAt,days:[...days.values()].sort((a,b)=>a.d.localeCompare(b.d)),rows:allRows.slice(-MAX_ROWS),recent:[...recent.values()].sort((a,b)=>a.last-b.last).slice(-MAX_HISTORY),limited:state.limited||allRows.length>MAX_ROWS};
}
function summary(state,period,now=Date.now()){
 const n=[7,30,365].includes(Number(period))?Number(period):30;
 const from=daysAgo(now,n-1),today=dayKey(now),inRange=d=>d>=from&&d<=today;
 const daily=state.days.filter(x=>inRange(x.d)),tracks=new Map(),artists=new Map();
 for(const row of state.rows){if(!inRange(row.d))continue;const old=tracks.get(row.id);tracks.set(row.id,{id:row.id,name:row.name,artist:row.artist,ms:(old?.ms||0)+row.ms});
   if(row.artist){const key=row.artist.toLocaleLowerCase(),a=artists.get(key);artists.set(key,{name:row.artist,ms:(a?.ms||0)+row.ms});}
 }
 const rank=m=>[...m.values()].sort((a,b)=>b.ms-a.ms||a.name.localeCompare(b.name));
 const chart=Array.from({length:Math.min(n,30)},(_,i)=>{const d=daysAgo(now,Math.min(n,30)-1-i);return {d,ms:daily.find(x=>x.d===d)?.ms||0};});
 return {total:daily.reduce((s,x)=>s+x.ms,0),trackCount:tracks.size,artistCount:artists.size,activeDays:daily.length,tracks:rank(tracks).slice(0,5),artists:rank(artists).slice(0,5),chart,recent:state.recent.filter(x=>inRange(dayKey(x.last))).slice(-20).reverse(),limited:state.limited};
}
function create(storage,clock=Date.now){
 let prior=null,pending=[],lastFlush=clock(),writeFailed=false;
 const read=()=>{try{return parse(storage.getItem(KEY));}catch{writeFailed=true;return blank();}};
 const save=v=>{try{storage.setItem(KEY,JSON.stringify(v));writeFailed=false;return true;}catch{writeFailed=true;return false;}};
 function flush(){
   if(!pending.length)return !writeFailed;
   const t=clock(),state=apply(read(),pending,t);
   if(!save(state))return false;
   pending=[];lastFlush=t;return true;
 }
 function invalidate(){prior=null;}
 function sample(s){
   const m=meta(s&&s.track),sid=text(s&&s.session,100),wall=time(s&&s.wall),at=s&&s.at,pos=s&&s.position,rate=s&&s.rate;
   if(!m||!sid||!s.active||!wall||!Number.isFinite(at)||!Number.isFinite(pos)||pos<0||!Number.isFinite(rate)||rate<.25||rate>4){invalidate();return 0;}
   const next={sid,id:m.id,wall,at,pos,rate};const p=prior;
   if(!p||p.sid!==sid||p.id!==m.id||p.rate!==rate){prior=next;return 0;}
   const dt=at-p.at;
   if(dt<0){prior=next;return 0;}if(dt<200)return 0;
   prior=next;
   const dp=pos-p.pos,elapsed=wall-p.wall;
   if(dt>5500||elapsed<=0||Math.abs(elapsed-dt)>1000||dp<=0||dp>dt/1000*rate+.30)return 0;
   const credit=Math.floor(Math.min(dt,elapsed,1000*dp/rate));
   if(credit<20)return 0;
   pending.push({...m,session:sid,start:wall-credit,end:wall,ms:credit});
   if(pending.length>MAX_PENDING){pending=pending.slice(-MAX_PENDING);writeFailed=true;}
   if(wall-lastFlush>=5000)flush();
   return credit;
 }
 function snapshot(){return apply(read(),pending,clock());}
 function clear(){const v=blank();v.clearedAt=clock();if(!save(v))return false;pending=[];prior=null;lastFlush=v.clearedAt;return true;}
 return {sample,invalidate,flush,snapshot,clear,failed:()=>writeFailed};
}
function fmt(t){const sec=Math.round(Math.max(0,t)/1000),h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;return h?h+' ч '+m+' мин':m?m+' мин '+s+' с':s+' с';}
const shortDay=d=>d.slice(8,10)+'.'+d.slice(5,7);
function render(doc,stats,period){
 const el=id=>doc.getElementById(id),data=summary(stats.snapshot(),period);
 const add=(parent,tag,cls,value)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=String(value);parent.appendChild(n);return n;};
 const motion=globalThis.LNMotionCraft&&doc.defaultView?.requestAnimationFrame?globalThis.LNMotionCraft:null;
 const entrance=motion?motion.statsPaint(doc,data,period,fmt):false;
 if(!motion){el('lnStatsTotal').textContent=fmt(data.total);el('lnStatsTracks').textContent=String(data.trackCount);el('lnStatsArtists').textContent=String(data.artistCount);el('lnStatsDays').textContent=String(data.activeDays);}
 el('lnStatsChartLabel').textContent=Number(period)===365?'Последние 30 дней':'Дни выбранного периода';
 const chart=el('lnStatsChart'),chartKey=data.chart.map(x=>x.d+':'+x.ms).join('|');
 if(entrance||chart.dataset.chartKey!==chartKey){chart.dataset.chartKey=chartKey;chart.dataset.motionEnter=String(entrance);chart.replaceChildren();
 const max=Math.max(1,...data.chart.map(x=>x.ms));
 for(const [i,row] of data.chart.entries()){
   const col=add(chart,'div','lnStatsDay'),bar=add(col,'div','lnStatsDayBar');
   bar.style.height=(row.ms?Math.max(4,100*row.ms/max):2)+'%';if(entrance)bar.style.setProperty('--ln-chart-delay',Math.min(150,18*i)+'ms');col.title=shortDay(row.d)+' — '+fmt(row.ms);col.setAttribute('aria-label',col.title);
   if(data.chart.length===7||i===0||i===data.chart.length-1||(i%7===0&&i<data.chart.length-3))add(col,'small','lnStatsDayDate',shortDay(row.d));
 }}
 const makeRank=(id,rows,track)=>{const list=el(id);list.replaceChildren();if(!rows.length){add(list,'p','small','Пока нет данных');return;}
   for(const [i,row] of rows.entries()){
     const item=add(list,'li','lnStatsRank');add(item,'span','lnStatsRankN',i+1);
     const info=add(item,'div','lnStatsRankInfo');add(info,'b','',row.name);if(track&&row.artist)add(info,'small','',row.artist);
     add(item,'span','lnStatsMetric',fmt(row.ms));
   }
 };
 makeRank('lnStatsTopTracks',data.tracks,true);makeRank('lnStatsTopArtists',data.artists,false);
 const history=el('lnStatsRecent');history.replaceChildren();
 if(!data.recent.length)add(history,'p','small','История появится после первого прослушивания.');
 for(const row of data.recent){const item=add(history,'li','lnStatsRank');const info=add(item,'div','lnStatsRankInfo');add(info,'b','',row.name);add(info,'small','',[row.artist,new Date(row.last).toLocaleString('ru-RU',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · '));add(item,'span','lnStatsMetric',fmt(row.ms));}
 el('lnStatsNote').textContent=stats.failed()?'Не удалось сохранить историю. Проверьте свободное место.':data.limited?'Детальная история ограничена; время по дням сохранено.':'Данные хранятся на этом устройстве до 365 дней. Сбор начинается с этой версии.';
}
return {KEY,MAX_DAYS,MAX_ROWS,MAX_HISTORY,dayKey,splitDays,parse,apply,summary,create,fmt,render};
});
