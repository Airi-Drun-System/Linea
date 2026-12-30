/* One-time settings navigation. Existing controls are moved, never cloned.
 * No listeners on settings values; search indexes labels, not user data. */
(function(global){
'use strict';
const normalize=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const words=s=>normalize(s).split(' ').filter(Boolean);
const aliases={
 dancingCat:'кот котик котики танцульки танец танцующий пляшет dancer cat',dancingCatChoice:'кот котики танец персонаж dancer cat boykisser бойкиссер рыжесть ginger contented довольность kotost котость rigby ригби luna luna surprise удивлённость drool слюнявость',
 mascot:'кот котики котокролик персонаж маскот mascot cat',mascotChoice:'кот котики персонаж cat',fxSel:'кот котики котокролик падающие коты снег частицы эффект particles boykisser бойкиссер рыжесть ginger contented довольность kotost котость rigby ригби luna luna surprise удивлённость drool слюнявость',
 bassBoost:'бас басы низкие частоты bass boost усиление',reverbOn:'reverb реверберация пространство эхо slowed sped',reverbStrength:'reverb сила насыщенность реверберация пространство',normOn:'нормализация loudness LUFS громкость',eqSeg:'эквалайзер equalizer eq бас звук',
 liquidGlass:'ликвид гласс жидкое стекло liquid glass прозрачность преломление',playerLayout:'3д 3d карусель карточки coverflow медиатека soundcloud',
 lyricFont:'слова текст песни lyrics шрифт',lyricTiming:'слова lyrics караоке lrc синхронизация',lyricMotion:'слова lyrics анимация',
 uiFont:'шрифт интерфейс nunito font',bgMode:'фон обои картинка background',lnGreetingMode:'приветствие запуск заставка',
 updChk:'обновить апдейт версия update',expBtn:'экспорт backup бекап сохранить библиотека',impBtn:'импорт восстановить библиотека',
 lnStatsOn:'статистика приватность история прослушивания',lnStatsClear:'статистика история удалить',keysG:'клавиши горячие глобальные управление',
 ovOn:'слова lyrics оверлей поверх игр',ytKey:'youtube music ютуб поиск ключ api',dcId:'discord дискорд присутствие rpc',fmBtn:'last fm скробблинг',
 trayOn:'трей свернуть крестик закрытие',appearanceReset:'сброс оформление',motionCraft:'микроанимации переходы плавность',
 coverAngle:'наклон пластинки обложки перспектива винил',coverScale:'масштаб пластинки обложки размер винил',coverRound:'скругление углы обложки радиус',coverPulse:'обложка бас пульсация',waveStyle:'волна waveform таймлайн перемотка',lnColonizeNow:'серость кот котики колонизация'
};
const groups={
 appearance:[['layout','Стиль и компоновка','вид плеера карточки обложки 3д'],['theme','Тема и цвета','цвет прозрачность стекло иконка'],['type','Шрифты и слова','шрифт lyrics текст песен'],['cats','Коты и эффекты','кот котики танцульки танцующий частицы снег серость'],['background','Фон','обои изображения картинка градиент'],['motion','Анимации и поведение','плавность производительность трей сброс']],
 audio:[['sound','Обработка звука','бас эквалайзер нормализация переходы'],['controls','Управление','клавиши оверлей']],
 services:[['catalog','YouTube Music','поиск каталог ключ'],['lastfm','Last.fm','скробблинг'],['discord','Discord','дискорд статус']],
 stats:[['overview','Обзор','время прослушивания график'],['ranks','Топ и история','топ треки исполнители история'],['privacy','Приватность','история сбор удалить']]
};
const tokens=(s)=>words(s);
function match(query,hay){const h=normalize(hay);return tokens(query).every(t=>h.includes(t))}
function vinylContext(doc){const root=doc.documentElement,stage=doc.getElementById('stage');return root.dataset.vinylCovers==='true'&&root.dataset.uiStyle!=='soundcloud'&&!!stage&&!stage.matches('.cf-active,.yt,.local-video')}
function init(doc,openTab){
 const shell=doc.querySelector('#bgDlg .settingsShell'),body=shell?.querySelector('.settingsBody');
 if(!shell||!body||shell.dataset.indexed==='1')return null;shell.dataset.indexed='1';
 const id=x=>doc.getElementById(x),panel=n=>body.querySelector('[data-settings-panel="'+n+'"]'),mobile=()=>!!global.lnApp?.mobile||doc.documentElement.classList.contains('mobile');
 const available=e=>!!e&&!e.closest('[data-context-hidden]')&&!(mobile()&&(e.closest('.pcOnly,.ln-dance-settings')||e.id==='liquidGlass'||e.closest('[data-desktop-only]')));
 function node(tag,cls,text){const e=doc.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e}
 const outer=e=>e?.closest('.field,.rng,.chk,.ovRow,.acts')||e;
 const section=(p,key,title,group)=>{const wrap=node('div','lnSettingsSub');wrap.dataset.settingsSub=key;wrap.hidden=false;if(group)wrap.append(group);p.append(wrap);return wrap}
 const makeGroup=(title)=>{const g=node('div','settingsGroup');g.append(node('h4','',title));return g}
 const direct=(g,e)=>{while(e&&e.parentElement!==g)e=e.parentElement;return e}
 const move=(g,from,to)=>{let e=from;while(e&&e!==to){const next=e.nextElementSibling;g.append(e);e=next}}
 const appearance=panel('appearance'),ag=[...appearance.children].filter(x=>x.classList.contains('settingsGroup'));
 const [layout,type,theme,background]=ag;
 const colonize=type.querySelector('.settingsGroup'),particles=background.querySelector('.settingsGroup'),cats=makeGroup('Коты в плеере'),motion=makeGroup('Движение и производительность');
 const dance=type.querySelector('.ln-dance-settings'),mascot=direct(type,id('mascot')),animation=direct(type,id('motion'));
 move(cats,dance||mascot,animation);move(motion,animation,colonize);
 const glass=direct(layout,id('liquidGlass'));if(glass){const explanation=glass.nextElementSibling;glass.dataset.desktopOnly='true';if(explanation)explanation.dataset.desktopOnly='true';theme.insertBefore(glass,theme.children[2]||null);if(explanation)glass.after(explanation)}
 const size=direct(theme,id('lyrSize'));if(size)type.append(size);
 const tray=direct(theme,id('trayOn'));if(tray)motion.append(tray);
 const aw=Object.fromEntries(groups.appearance.map(([k,t])=>[k,section(appearance,k,t,{layout,theme,type,cats,background,motion}[k])]));
 if(particles)aw.cats.append(particles);if(colonize)aw.cats.append(colonize);
 const audio=panel('audio'),sound=audio.querySelector('.settingsGroup'),controls=makeGroup('Клавиши и слова поверх игр');
 const keys=direct(sound,id('keysG')),lite=direct(sound,id('liteRow'));if(keys)move(controls,keys,lite);if(lite)motion.append(lite);
 section(audio,'sound','',sound);section(audio,'controls','',controls);
 const services=panel('services'),sg=[...services.children].filter(x=>x.classList.contains('settingsGroup'));groups.services.forEach(([k,t],i)=>section(services,k,t,sg[i]));
 const stats=panel('stats'),st=[...stats.children].filter(x=>x.classList.contains('settingsGroup'));section(stats,'overview','',st[0]);const rank=section(stats,'ranks');st.slice(1,-1).forEach(e=>rank.append(e));section(stats,'privacy','',st.at(-1));
 const active=new Map();
 function choose(name,key,scroll=true){const p=panel(name);if(!p)return;const subs=[...p.querySelectorAll(':scope > .lnSettingsSub')];if(!subs.length)return;const valid=subs.filter(s=>available(s)&&!(mobile()&&['controls','discord'].includes(s.dataset.settingsSub)));const wanted=valid.find(s=>s.dataset.settingsSub===key)||valid.find(s=>s.dataset.settingsSub===active.get(name))||valid[0];if(!wanted)return;active.set(name,wanted.dataset.settingsSub);
 subs.forEach(s=>s.hidden=s!==wanted);p.querySelectorAll('.lnSettingsSubBtn').forEach(b=>{const on=b.dataset.settingsSubBtn===wanted.dataset.settingsSub;b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on)});if(scroll)body.scrollTop=0;}
 for(const [name,list]of Object.entries(groups)){const p=panel(name),nav=node('nav','lnSettingsSubNav');nav.setAttribute('aria-label','Подразделы');for(const [key,title]of list){const b=node('button','lnSettingsSubBtn',title);b.type='button';b.dataset.settingsSubBtn=key;if(['controls','discord'].includes(key))b.classList.add('pcOnly');b.addEventListener('click',()=>choose(name,key));nav.append(b)}p.querySelector('.settingsTitle').after(nav);choose(name,list[0][0],false)}
 const header=shell.querySelector('.settingsHeader'),searchBox=node('div','lnSettingsSearch'),search=node('input','find');search.type='search';search.id='lnSettingsSearch';search.placeholder='Поиск по настройкам';search.setAttribute('aria-label','Поиск по всем настройкам');search.autocomplete='off';search.spellcheck=false;
 const clear=node('button','lnSettingsClear','×');clear.type='button';clear.setAttribute('aria-label','Очистить поиск');clear.hidden=true;searchBox.append(search,clear);header.insertBefore(searchBox,id('bgClose'));
 const result=node('section','lnSettingsResults');result.hidden=true;result.setAttribute('aria-label','Результаты поиска');const status=node('p','small');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const rows=node('div','lnSettingsResultRows');result.append(node('h3','','Результаты поиска'),status,rows);body.prepend(result);
 const entries=[],indexed=new Set();
 const clean=e=>{const c=e.cloneNode(true);c.querySelectorAll('input,select,button,b[id],.small,[hidden]').forEach(x=>x.remove());return c.textContent.trim().replace(/\s+/g,' ')};
 const names=Object.fromEntries([...shell.querySelectorAll('[data-settings-tab]')].map(e=>[e.dataset.settingsTab,e.textContent.trim()]));
 const add=(e,title,extra='')=>{if(!e||!title||indexed.has(e)||e.matches('[type=file],[type=hidden]')||e.closest('#lnStatsConfirm'))return;const p=e.closest('[data-settings-panel]');if(!p)return;indexed.add(e);const name=p.dataset.settingsPanel,sub=e.closest('.lnSettingsSub')?.dataset.settingsSub,desc=groups[name]?.find(g=>g[0]===sub),heading=e.closest('.settingsGroup')?.querySelector(':scope > h4')?.textContent||'';const crumb=[names[name],desc?.[1],heading].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' › ');entries.push({e,name,sub,title,crumb,direct:[title,extra,aliases[e.id]].join(' '),hay:[title,extra,aliases[e.id],heading,desc?.[1],desc?.[2],names[name]].join(' ')})};
 for(const p of body.querySelectorAll('[data-settings-panel]')){
  for(const e of p.querySelectorAll('input[id],select[id],button[id],.seg[id],.icos[id]')){
   if(e.matches('[type=file],[type=hidden]')||e.id==='lnStatsClearYes'||e.id==='lnStatsClearNo')continue;
   const l=e.closest('label,.field,.rng,.ovRow'),label=e.matches('button')?e.textContent.trim():(e.getAttribute('aria-label')||clean(l||e)||e.getAttribute('placeholder')||e.id);
   const opts=e.matches('select,.seg,.icos')?[...e.querySelectorAll('option,button')].map(x=>x.textContent||x.title).join(' '):'';
   add(e,label,opts);
  }
  for(const e of p.querySelectorAll(':scope > .lnSettingsSub,.settingsGroup')){const h=e.querySelector(':scope > h4')||e.querySelector('.settingsGroup > h4');if(h){h.tabIndex=-1;add(h,h.textContent)}}
 }
 let currentVinyl=null;function syncContext(){const vinyl=vinylContext(doc);if(vinyl===currentVinyl)return;currentVinyl=vinyl;for(const [key,plain,record] of [['coverAngle','Наклон обложки в перспективе','Наклон пластинки'],['coverScale','Масштаб обложки','Масштаб пластинки']]){const label=id(key)?.closest('label'),span=label?.querySelector('span');if(!span)continue;const title=vinyl?record:plain;const t=[...span.childNodes].find(n=>n.nodeType===3);if(t)t.nodeValue=title;const entry=entries.find(x=>x.e.id===key);if(entry){entry.direct=entry.direct.replace(entry.title,title);entry.hay=entry.hay.replace(entry.title,title);entry.title=title;}}const round=id('coverRound')?.closest('label');if(round){round.hidden=vinyl;round.toggleAttribute('data-context-hidden',vinyl)}if(body.classList.contains('lnSearching'))searchNow();doc.dispatchEvent(new Event('lnsettingscontext'))}
new MutationObserver(syncContext).observe(doc.documentElement,{attributes:true,attributeFilter:['data-vinyl-covers','data-ui-style','data-player-layout']});const stage=id('stage');if(stage)new MutationObserver(syncContext).observe(stage,{attributes:true,attributeFilter:['class']});syncContext();
function exitSearch(focus=false){search.value='';clear.hidden=true;result.hidden=true;body.classList.remove('lnSearching');rows.replaceChildren();if(focus)search.focus();}
 function reveal(entry){exitSearch();openTab(entry.name);choose(entry.name,entry.sub,false);const target=entry.e;requestAnimationFrame(()=>{const shown=target.getClientRects().length>0;const focus=shown?(target.matches('.seg,.icos')?target.querySelector('button'):target):target.closest('.settingsGroup')?.querySelector('h4');if(!focus)return;if(!shown){const note=node('p','small lnSettingsConditional','Этот параметр доступен в соответствующем режиме.');focus.after(note);setTimeout(()=>note.remove(),3500);}focus.tabIndex=focus.matches('h4')?-1:focus.tabIndex;focus.scrollIntoView({block:'center',behavior:'instant'});focus.focus({preventScroll:true});const mark=shown?(target.closest('label,.field,.rng,.ovRow')||target):focus;mark.classList.add('lnSettingsFound');setTimeout(()=>mark.classList.remove('lnSettingsFound'),1800)})}
 function searchNow(){const q=search.value.trim();clear.hidden=!q;if(!q){exitSearch();return}window.LNMotionCraft?.statsLeave(doc);body.classList.add('lnSearching');result.hidden=false;rows.replaceChildren();const candidates=entries.filter(x=>available(x.e)&&!x.e.hidden&&match(q,x.hay));const directHits=candidates.filter(x=>match(q,x.direct));const matches=directHits.length?directHits:candidates;const scored=matches.map(x=>({x,score:match(q,x.title)?3:match(q,aliases[x.e.id]||'')?2:match(q,x.crumb)?1:0})).sort((a,b)=>b.score-a.score);status.textContent=matches.length?('Найдено: '+matches.length):'Ничего не найдено. Попробуй другое слово.';for(const {x}of scored){const b=node('button','lnSettingsResult');b.type='button';b.append(node('strong','',x.title),node('small','',x.crumb),node('span','lnSettingsArrow','›'));b.addEventListener('click',()=>reveal(x));rows.append(b)}body.scrollTop=0}
 search.addEventListener('input',searchNow);clear.addEventListener('click',()=>exitSearch(true));
 search.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='Enter'){const first=rows.querySelector('button');if(first){e.preventDefault();first.focus()}}});
 rows.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling;(n||search).focus()}});
 shell.addEventListener('keydown',e=>{if(e.key==='Escape'&&body.classList.contains('lnSearching')){e.preventDefault();e.stopImmediatePropagation();exitSearch(true)}},true);
 new MutationObserver(()=>{if(id('bgDlg').hidden)exitSearch()}).observe(id('bgDlg'),{attributes:true,attributeFilter:['hidden']});
 return{onTab(name){exitSearch();choose(name,active.get(name),false)},searchNow,entries,choose};
}
global.LNSettingsNavigation={init,normalize,match,groups,aliases,vinylContext};if(typeof module!=='undefined')module.exports=global.LNSettingsNavigation;
})(typeof window!=='undefined'?window:globalThis);