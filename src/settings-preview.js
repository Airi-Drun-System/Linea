/* Live, illustrative setting previews. No media fetches, audio, settings mutations or new libraries. */
(()=>{
  'use strict';
  function boot(){
    const dlg=document.getElementById('bgDlg'),layout=dlg?.querySelector('.settingsLayout');
    if(!layout||document.getElementById('lnSettingPreview'))return;
    const root=document.documentElement,id=x=>document.getElementById(x),get=(x,f=0)=>{const n=Number(id(x)?.value);return Number.isFinite(n)?n:f;};
    const val=x=>get(x),clamp=(x,l,h)=>Math.max(l,Math.min(h,x)),fmt=x=>Math.round(x*10)/10;
    const choice=(query,data,f)=>document.querySelector(query)?.dataset[data]??f;
    const aside=document.createElement('aside');
    aside.id='lnSettingPreview';aside.className='ln-setting-preview';aside.hidden=true;
    aside.innerHTML='<div class="lnsp-top"><span>ЖИВОЙ ПРИМЕР</span><i aria-hidden="true"></i></div><div class="lnsp-copy"><b class="lnsp-title"></b><strong class="lnsp-value"></strong></div><div class="lnsp-screen"><canvas width="260" height="150" aria-hidden="true"></canvas><span class="lnsp-label">Демонстрация</span></div><p class="lnsp-desc"></p>';
    layout.append(aside);const cv=aside.querySelector('canvas'),g=cv.getContext('2d');
    if(!g){aside.remove();return;}
    dlg.setAttribute('role','dialog');dlg.setAttribute('aria-modal','true');dlg.setAttribute('aria-label','Настройки Linea');
    const title=aside.querySelector('.lnsp-title'),value=aside.querySelector('.lnsp-value'),desc=aside.querySelector('.lnsp-desc'),badge=aside.querySelector('.lnsp-label');
    const motion=matchMedia('(prefers-reduced-motion:reduce)');
    const map={
      coverAngle:['Перспектива обложки','cover','Наклоняет обложку в пространстве, не растягивая изображение.','°'],
      coverScale:['Масштаб обложки','cover','Увеличивает или уменьшает обложку относительно окна.','%'],
      coverRound:['Скругление обложки','cover','Меняет радиус углов квадратной обложки.',' px'],
      libraryWidth:['Ширина медиатеки','library','Боковая колонка становится шире; проигрывателю остаётся меньше места.',' px'],
      lyricBlur:['Размытие строк','lyrics','Размываются только неактивные строки; текущая остаётся чёткой.',' px'],
      lyricDim:['Яркость строк','lyrics','Неактивный текст светлеет или темнеет, а текущая строка выделена.','%'],
      lyrSize:['Размер слов','lyrics','Меняет размер текста песни относительно исходного шрифта.','%',100],
      sideA:['Прозрачность списка','library','При меньшем значении фон сильнее виден через список.','%',100],
      bgInt:['Смена картинок','slideshow','Интервал смены изображений. В примере цикл ускорен для наглядности.',' с'],
      bgBlur:['Размытие фона','background','Сглаживает детали фонового изображения, не затрагивая текст и кнопки.',' px'],
      bgDim:['Затемнение фона','background','Добавляет тёмный слой поверх изображения для читаемости.','%',100],
      bgBright:['Яркость фона','background','Меняет яркость изображения, не яркость элементов управления.','%',100],
      fxDensity:['Количество частиц','fx','Чем больше значение, тем больше частиц в кадре.','%'],
      fxSpeed:['Скорость частиц','fx','Меняет скорость движения частиц.','%'],
      fxSize:['Размер частиц','fx','Меняет размер отдельной частицы.','%'],
      fxOpacity:['Прозрачность частиц','fx','Меняет видимость частиц, не затрагивая обложку и текст.','%'],
      fxWind:['Ветер','fx','Отрицательное значение — влево, положительное — вправо.','%'],
      fxSel:['Эффект','fx','Как выбранный эффект выглядит в маленьком макете.'],
      fxColor:['Цвет частиц','fx','Показывает частицы с выбранным цветом.'],
      fxColorMode:['Источник цвета','fx','Цвет эффекта, акцент интерфейса или собственный цвет.'],
      fxBeat:['Реакция на бас','fx','Пульсация частиц на условных импульсах; звук не воспроизводится.'],
      fxRate:['Частота кадров','fx','Влияет на плавность основного эффекта. Пример ограничен 30 кадрами/с.'],
      lnWinterSnow:['Физический снег','winter','Снежинки оседают на поверхностях и образуют сугробы, из которых собираются снежки.'],
      xfSel:['Плавный переход','crossfade','Два локальных трека постепенно сменяют друг друга. График условный, звук не воспроизводится.'],
      eqSeg:['Эквалайзер','eq','Низкие, средние и высокие частоты; предусиление защищает от перегруза. Для локальных файлов.'],
      normOn:['Выравнивание громкости','normalize','Условный пример двух песен разной громкости. Для локальных файлов.'],
      vinylCovers:['Виниловые пластинки','cover','Вместо обложки в обычной теме появляется пластинка с обложкой в центре.'],
      coverPulse:['Реакция обложки на бас','cover','Условная пульсация обложки. Реальная реакция зависит от сигнала песни.'],
      liquidGlass:['Liquid Glass','library','Полупрозрачные элементы с видимым фоном. Поддержка зависит от устройства.'],
      uiStyle:['Стиль интерфейса','library','Меняет внешний вид плеера и медиатеки.'],
      playerLayout:['Вид плеера','cover','Обложка и текст рядом, классический вид или 3D-карусель.'],
      uiDensity:['Плотность','library','Меняет расстояния между элементами интерфейса.'],
      uiFont:['Шрифт интерфейса','library','Макет показывает общий размер и начертание текста.'],
      lyricFont:['Шрифт слов','lyrics','Меняет оформление текста песни.'],
      lyricMotion:['Анимация слов','lyrics','При плавном режиме активная строка выделяется движением.'],
      lyricAlign:['Выравнивание строк','lyrics','Меняет расположение текста относительно центра.'],
      motion:['Анимации','cover','Уменьшение анимаций оставляет статичные примеры.'],
      waveStyle:['Форма волны','wave','Условный сигнал — не анализ текущей песни.'],
      mascot:['Котокролик','wave','Небольшой персонаж у позиции воспроизведения.'],
      bgMode:['Тип фона','background','Обложка, свои картинки, градиент или однотонный фон.'],
      themeSeg:['Тема','library','Макет тёмного или светлого интерфейса.'],
      accCol:['Акцент','library','Цвет активных элементов и подсветки.'],
      g1:['Цвет градиента','background','Меняет первую точку цветового перехода.'],g2:['Цвет градиента','background','Меняет вторую точку цветового перехода.'],g3:['Цвет градиента','background','Меняет третью точку цветового перехода.'],
      txMode:['Цвет текста','lyrics','Меняет оформление активной строки.'],tx1:['Цвет текста','lyrics','Первый цвет текста.'],tx2:['Цвет текста','lyrics','Второй цвет текста.'],
      bgReact:['Реакция фона на бас','background','Условно показывает пульсацию яркости фона. Реальная реакция зависит от песни.'],
      gAnim:['Переливание градиента','background','При включении цветовые области плавно переливаются.'],
    };
    let active='coverScale',tab='',raf=0,last=0,start=0,width=260,height=150,serial=0,frames=0,wasOpen=false,restoreFocus=null,rendering=false;
    const reduced=()=>motion.matches||root.dataset.motion==='reduced'||document.body.dataset.lite==='2';
    const open=()=>!dlg.hidden&&getComputedStyle(dlg).display!=='none';
    const selectedTab=()=>layout.querySelector('[data-settings-panel]:not([hidden])')?.dataset.settingsPanel||'';
    const cssColor=(s,f)=>CSS.supports('color',s||'')?s:f;
    const accent=()=>cssColor(getComputedStyle(root).getPropertyValue('--a1').trim(),'#a5baff');
    const fg=()=>getComputedStyle(root).getPropertyValue('--fg-rgb').trim().replace(/\s*,\s*/g,',')||'230,230,240';
    const ag=(a=.8)=>'rgba('+fg()+','+a+')';
    const readChoice=key=>{const el=id(key);if(el?.tagName==='SELECT')return el.selectedOptions[0]?.textContent||el.value;if(el?.type==='checkbox')return el.checked?'Вкл.':'Выкл.';return el?.querySelector('button.on,button[aria-pressed="true"]')?.textContent?.trim()||'';};
    function label(key){
      const m=map[key],el=id(key);
      if(el?.type==='range')return fmt(get(key)*(m?.[4]||1))+(m?.[3]||'');
      if(key==='xfSel')return get(key)?get(key)+' с':'Выкл.';
      if(el?.type==='color')return el.value;
      return readChoice(key);
    }
    function round(x,y,w,h,r,col){g.fillStyle=col;g.beginPath();g.roundRect(x,y,Math.max(.1,w),Math.max(.1,h),Math.max(0,Math.min(r,w/2,h/2)));g.fill();}
    function stroke(x1,y1,x2,y2,c,w=1){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();}
    function text(s,x,y,c='#f3f5ff',size=11,align='left',weight='500',lyrics=false){const css=getComputedStyle(root),family=css.getPropertyValue(lyrics?'--lyric-font':'--ui').trim()||'system-ui,sans-serif';g.font=(lyrics?css.getPropertyValue('--lyric-weight').trim()||weight:weight)+' '+size+'px '+family;g.textAlign=align;g.textBaseline='middle';g.fillStyle=c;g.fillText(s,x,y);}
    function artwork(x,y,w,h,r=7,phase=0){
      g.save();g.beginPath();g.roundRect(x,y,w,h,Math.min(r,w*.48,h*.48));g.clip();
      const a=g.createLinearGradient(x,y,x+w,y+h);a.addColorStop(0,'#22293e');a.addColorStop(.48,'#7765ad');a.addColorStop(1,'#eea76f');g.fillStyle=a;g.fillRect(x,y,w,h);
      g.fillStyle='#f9d5a1';g.beginPath();g.arc(x+w*.70,y+h*.34,Math.min(w,h)*.17,0,Math.PI*2);g.fill();
      const hills=[['#574770',.55,.25],['#34374d',.77,.27],['#1d2538',.94,.17]];
      hills.forEach(([c,b,amp],i)=>{g.fillStyle=c;g.beginPath();g.moveTo(x,y+h);for(let j=0;j<=10;j++){const yy=y+h*(b-amp*Math.abs(Math.sin(j*.8+i+phase*.2)));g.lineTo(x+w*j/10,yy);}g.lineTo(x+w,y+h);g.closePath();g.fill();});
      g.restore();
    }
    function base(t){
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);
      g.setTransform(cv.width/width,0,0,cv.height/height,0,0);
      g.fillStyle='#171b24';g.fillRect(0,0,width,height);
    }
    function cover(t){
      const pulse=(active==='coverPulse'&&id('coverPulse')?.checked&&!reduced())?Math.pow(Math.max(0,Math.sin(t*5)),8)*.065:0;
      const scale=get('coverScale',85)/100+pulse,ax=get('coverAngle',0)*Math.PI/180;
      const s=Math.min(height*.70,width*.43)*scale,sceneX=(id('playerLayout')?.value==='split'?width*.39:width*.50);
      const y=height*.46,square=id('uiStyle')?.value==='soundcloud',vinyl=window.LNSettingsNavigation?.vinylContext(document)??(!!id('vinylCovers')?.checked&&!square);
      g.save();g.translate(sceneX,y);g.transform(square?1:Math.cos(ax),Math.sin(ax)*.25,0,1,0,0);
      g.shadowColor='rgba(0,0,0,.55)';g.shadowBlur=10;g.shadowOffsetY=5;
      if(vinyl){
        g.beginPath();g.arc(0,0,s*.5,0,Math.PI*2);g.fillStyle='#1e2025';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;
        for(let k=1;k<11;k++){g.strokeStyle=k%2?'#34373e':'#292b31';g.lineWidth=.7;g.beginPath();g.arc(0,0,s*.19+k*s*.025,0,Math.PI*2);g.stroke();}
        g.save();g.rotate(reduced()?0:t*1.9);g.beginPath();g.arc(0,0,s*.19,0,Math.PI*2);g.clip();artwork(-s*.19,-s*.19,s*.38,s*.38,0);g.restore();
        g.beginPath();g.arc(0,0,s*.018,0,Math.PI*2);g.fillStyle='#101116';g.fill();
      }else{
        const radius=s*clamp(get('coverRound',16)/200,0,.24);
        // SC hero remains original square; this setting illustrates the normal layout.
        round(-s/2,-s/2,s,s,square?3:radius,'#45465d');g.shadowBlur=0;g.shadowOffsetY=0;artwork(-s/2,-s/2,s,s,square?3:radius);
      }g.restore();
      if(id('playerLayout')?.value==='split'){for(let i=0;i<4;i++)round(width*.67,height*.33+i*11,width*(i%2?.20:.26),4,2,i===1?accent():'#6e748588');}
      round(width*.31,height*.87,width*.38,3,2,'#6e748577');round(width*.31,height*.87,width*.19,3,2,accent());
    }
    function library(){
      const bg=g.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#56537d');bg.addColorStop(1,'#c48e67');g.fillStyle=bg;g.fillRect(0,0,width,height);
      const th=choice('#themeSeg button.on','th','dark'),light=th==='light',color=light?'245,246,250':'20,24,31';
      const lw=clamp(get('libraryWidth',340)/900*width,width*.22,width*.48);
      const alpha=get('sideA',.55),left=7;
      round(left,8,lw-7,height-16,6,'rgba('+color+','+alpha+')');round(lw+7,8,width-lw-14,height-16,6,'rgba('+color+',.2)');
      text('Медиатека',left+6,18,light?'#222831':'#f5f6ff',9,'left','600');
      const dense=id('uiDensity')?.value==='compact',steps=dense?5:4;
      for(let i=0;i<steps;i++){const y=30+i*(height-44)/steps;
        if(i===1)round(left+3,y-1,lw-13,16,3,'rgba(255,255,255,.1)');
        artwork(left+6,y+2,12,12,2,i);round(left+23,y+5,(lw-31)*(.65+(i%3)*.1),3,1.5,i===1?accent():(light?'#46495588':'#e5e6ed88'));}
      const s=Math.min(height*.48,(width-lw)*.52);artwork(lw+(width-lw-s)/2,height*.14,s,s,8);round(lw+(width-lw)*.18,height*.77,(width-lw)*.62,4,2,light?'#272c37bb':'#e5e6edbb');
      if(id('liquidGlass')?.checked){round(lw+12,height*.85,width-lw-24,11,5,'rgba(255,255,255,.22)');stroke(lw+17,height*.85+1,width-18,height*.85+1,'#ffffff88');}
    }
    function lyrics(t){
      const size=clamp(11*get('lyrSize',1),8,17),blur=get('lyricBlur',1.5)*.7,dim=get('lyricDim',30)/100;
      const align=id('lyricAlign')?.value||'center',alignMode=align==='left'?'left':align==='right'?'right':'center',x=alignMode==='left'?12:alignMode==='right'?width-12:width*.5;
      const lines=['Предыдущая строка','Выбранная строка','Следующая строка','Текст ниже'];
      for(let i=0;i<4;i++){
        g.save();const y=height*.19+i*height*.205;
        if(i!==1){g.filter='blur('+blur.toFixed(1)+'px)';text(lines[i],x,y,'rgba(237,239,250,'+clamp(dim+(i===0?.1:0),0,1)+')',size,alignMode,'500',true);}
        else{
          const color=id('tx1')?.value&&choice('#txMode button.on','t','plain')!=='plain'?cssColor(id('tx1').value,'#fff'):'#fff';
          const wave=active==='lyricMotion'&&!reduced()&&id('lyricMotion')?.value==='flow'?Math.sin(t*3)*.6:0;
          text(lines[i],x,y+wave,color,size*1.22,alignMode,'700',true);round(width*.33,y+size*.9,width*.34,2,1,accent());
        }g.restore();
      }
    }
    function background(t,slide=false){
      const mode=choice('#bgMode button.on','m','cover'),secs=get('bgInt',16),period=clamp(secs/10,0.5,5),phase=slide?Math.floor(t/period)%3:0;
      const colors=['#7365a5','#d48863','#384c76'];
      const bmode=active==='g1'||active==='g2'||active==='g3'||mode==='gradient';
      const dynamic=!reduced()&&((active==='gAnim'&&id('gAnim')?.checked)||(active==='bgReact'&&id('bgReact')?.checked));
      const bright=get('bgBright',1)*(dynamic?(1+Math.sin(t*3)*.05):1),blur=Math.min(18,get('bgBlur',20)*.12);
      g.save();g.filter='blur('+blur+'px) brightness('+bright+')';
      if(bmode){
        const x=(dynamic?Math.sin(t*.8)*width*.2:0),c=g.createLinearGradient(x,0,width-x,height);
        c.addColorStop(0,cssColor(id('g1')?.value,colors[0]));c.addColorStop(.52,cssColor(id('g2')?.value,colors[1]));c.addColorStop(1,cssColor(id('g3')?.value,colors[2]));g.fillStyle=c;g.fillRect(-20,-20,width+40,height+40);
      }else if(mode==='solid'&&!slide){g.fillStyle=colors[2];g.fillRect(-20,-20,width+40,height+40);}
      else{artwork(-20,-20,width+40,height+40,0,phase*.9);if(phase){g.fillStyle=phase===1?'rgba(64,133,169,.26)':'rgba(201,92,109,.22)';g.fillRect(-20,-20,width+40,height+40);}}
      g.restore();g.fillStyle='rgba(0,0,0,'+get('bgDim',.25)+')';g.fillRect(0,0,width,height);
      const s=Math.min(height*.36,50);artwork(12,height*.27,s,s,4);
      text('Linea',12+s+10,height*.39,'#fff',14,'left','700');round(12+s+10,height*.53,width*.40,4,2,'#ffffff88');
      round(width*.15,height*.83,width*.7,4,2,'#ffffff48');
      if(slide){round(width*.15,height*.83,width*.7*((t%period)/period),4,2,accent());text('1 / 3 → 2 / 3',width*.5,height*.12,'#fff',9,'center');}
    }
    function rnd(i,n){return ((Math.sin(i*91.713+n*17.17)*43758.5453)%1+1)%1;}
    function fx(t,winter=false){
      const mode=winter?'snow':(id('fxSel')?.value==='off'?'snow':id('fxSel')?.value||'snow');
      const catMode=window.LNCats?.isFallMode(mode),catChoice=window.LNCats?.fallChoice(mode);
      const count=clamp(Math.round((catMode?8:28)*(winter?1:get('fxDensity',100)/100)),4,catMode?16:72);
      const speed=(winter?1:get('fxSpeed',100)/100),size=(winter?1:get('fxSize',100)/100),wind=(winter?0:get('fxWind',0)/100);
      const a=(winter?.88:get('fxOpacity',75)/100),colmode=id('fxColorMode')?.value;
      const color=colmode==='custom'?cssColor(id('fxColor')?.value,'#fff'):colmode==='accent'?accent():({rain:'#86cfff',embers:'#ff9359',petals:'#f9b9cd',stars:'#fff1ba',dust:'#e8e3d1'}[mode]||'#f1f6ff');
      const reaction=active==='fxBeat'&&id('fxBeat')?.checked&&!reduced()?1+Math.pow(Math.max(0,Math.sin(t*4)),7)*.3:1;
      for(let i=0;i<count;i++){
        const v=(22+rnd(i,1)*30)*speed*(mode==='rain'?2.8:1);
        const sign=mode==='bubbles'||mode==='embers'?-1:1;
        const x=((rnd(i,2)*width+t*wind*55+Math.sin(t*.8+i)*5)%width+width)%width;
        const y=((rnd(i,3)*height+t*v*sign)%height+height)%height;
        const r=clamp((.75+rnd(i,4)*2)*size*reaction,.5,15);
        g.save();g.globalAlpha=a*(.55+rnd(i,7)*.45);g.strokeStyle=g.fillStyle=color;
        g.translate(x,y);
        if(mode==='rain'){stroke(-wind*r,0,wind*r,r*5,color,Math.max(1,r*.55));}
        else if(mode==='stars'){stroke(-r,0,r,0,color,1);stroke(0,-r,0,r,color,1);}
        else if(mode==='confetti'||mode==='petals'){g.rotate(t+i);g.fillStyle=mode==='confetti'?['#fdcb73','#f68cb3','#7bd0d5','#bca1fa'][i%4]:color;g.fillRect(-r*.7,-r,r*1.4,r*2);}
        else if(catMode){
          const entries=window.LNCats.mixEntries,cat=catChoice==='mix'?entries[i%entries.length].id:catChoice;
          const img=window.LNCats.image(cat);
          if(img){const hh=clamp((9+rnd(i,4)*8)*size*reaction,6,Math.min(38,height*.4)),ww=hh*img.naturalWidth/img.naturalHeight;g.drawImage(img,-ww/2,-hh/2,ww,hh);}
        }
        else{g.beginPath();g.arc(0,0,r,0,Math.PI*2);if(mode==='bubbles')g.stroke();else g.fill();}
        g.restore();
      }
      if(winter){for(let i=0;i<3;i++){const x=width*.10+i*width*.29,y=height*.63;round(x,y,width*.24,18,5,'#485269');round(x,y-4,width*.24,6,3,'#e1effc');}const x=width*.5+Math.sin(t*1.7)*width*.32;round(0,height-7,width,7,2,'#d0e2ef');g.fillStyle='#eaf5ff';g.beginPath();g.arc(x,height-18,12,0,Math.PI*2);g.fill();}
    }
    function eq(){
      const k=Number(choice('#eqSeg button.on','eq',0)),p=[[0,0,0,0],[6,0,1,-4],[-3,4,1,-2],[-6,1,-4,0]][k]||[0,0,0,0];
      const x0=17,y=height*.44,col=accent(),step=(width-34)/3;
      stroke(x0,y,width-x0,y,'#ffffff45',1);
      const names=['120 Гц','2.5 кГц','8 кГц'];
      for(let i=0;i<3;i++){
        const x=x0+step*(i+.5),dy=-p[i]*height*.045,h=Math.abs(dy);
        round(x-step*.23,Math.min(y,y+dy),step*.46,Math.max(2,h),3,col);
        text((p[i]>0?'+':'')+p[i]+' dB',x,p[i]>=0?y+dy-10:y+dy+10,'#fff',10,'center','600');text(names[i],x,height*.80,'#aeb7c6',9,'center');
      }
      text('Предусиление: '+p[3]+' dB',width*.5,height*.91,'#bec8d6',10,'center');
    }
    function cross(t){
      const duration=get('xfSel',0),l=21,r=width-12,y1=17,y2=height-31,s=r-l;
      stroke(l,y1,l,y2,'#ffffff44');stroke(l,y2,r,y2,'#ffffff44');
      const begin=r-duration/10*s,mid=y2;
      if(duration){
        stroke(l,y1,begin,y1,'#84bbf3',2);stroke(begin,y1,r,mid,'#84bbf3',2);stroke(begin,mid,r,y1,'#f1b777',2);
        const x=begin+((t%2.8)/2.8)*(r-begin);stroke(x,y1-3,x,y2+2,'#ffffffaa');
      }else{stroke(l,y1,r-1,y1,'#84bbf3',2);stroke(r-1,y1,r-1,y2,'#f1b777',2);}
      text('A',l+6,y1+10,'#84bbf3',10);text('B',r-5,y1+10,'#f1b777',10,'right');
      text('-10 с',l,y2+11,'#aeb7c6',9);text('0',r,y2+11,'#aeb7c6',9,'right');
      text(duration?'Переход '+duration+' с':'Без наложения',width*.5,height-7,'#e2e8f2',10,'center');
    }
    function normalize(){
      const on=!!id('normOn')?.checked,rows=[[-20,-4],[-8,-1]],calc=(r,p)=>Math.max(-12,Math.min(-14-r,6,Math.max(0,-2-p)));
      rows.forEach(([r,p],i)=>{const y=20+i*51,out=r+(on?calc(r,p):0);
        text('Трек '+(i+1),12,y,'#e4eaf4',10);
        const a=clamp((r+32)/32,0,1),b=clamp((out+32)/32,0,1);
        round(12,y+14,(width-24)*a,5,2,'#74849a');round(12,y+23,(width-24)*b,7,3,accent());
        text(fmt(out)+' dB',width-12,y,'#e4eaf4',10,'right');});
      text('Серый — до · цвет — после',width*.5,height-8,'#b9c3d0',9,'center');
    }
    function wave(){
      const type=id('waveStyle')?.value||'wave';
      const y=height*.52,n=42,dx=(width-26)/n;
      g.strokeStyle=accent();g.lineWidth=1.7;g.beginPath();
      for(let i=0;i<n;i++){const a=4+Math.abs(Math.sin(i*.51)*Math.cos(i*.16))*height*.27,x=13+i*dx;
        if(type==='bars'){g.moveTo(x,y-a);g.lineTo(x,y+a);}
        else if(type==='line'){if(i===0)g.moveTo(x,y);else g.lineTo(x,y);}
        else{if(i===0)g.moveTo(x,y);else g.lineTo(x,y+Math.sin(i*.74)*a);}}
      g.stroke();const x=width*.57;stroke(x,y-height*.34,x,y+height*.34,'#ffffffaa');
      if(id('mascot')?.checked){g.fillStyle='#f0be97';g.beginPath();g.ellipse(x-3,y-7,2.8,5,-.3,0,Math.PI*2);g.ellipse(x+3,y-7,2.8,5,.3,0,Math.PI*2);g.ellipse(x,y,6,5,0,0,Math.PI*2);g.fill();}
    }
    function scene(){return map[active]?.[1]||'cover';}
    function isAnimated(){
      if(reduced())return false;
      const sc=scene();
      return ['fx','slideshow','crossfade','winter'].includes(sc)||(sc==='cover'&&((window.LNSettingsNavigation?.vinylContext(document)??(id('vinylCovers')?.checked&&id('uiStyle')?.value!=='soundcloud'))||(active==='coverPulse'&&id('coverPulse')?.checked)))||
        (sc==='background'&&((active==='gAnim'&&id('gAnim')?.checked)||(active==='bgReact'&&id('bgReact')?.checked)))||(active==='lyricMotion'&&id('lyricMotion')?.value==='flow');
    }
    function draw(t){
      if(!open()||aside.hidden||document.hidden)return;
      base(t);
      switch(scene()){
        case 'library':library();break;
        case 'lyrics':lyrics(t);break;
        case 'background':background(t);break;
        case 'slideshow':background(t,true);break;
        case 'fx':fx(t);break;
        case 'winter':fx(t,true);break;
        case 'eq':eq();break;
        case 'crossfade':cross(t);break;
        case 'normalize':normalize();break;
        case 'wave':wave();break;
        default:cover(t);break;
      }
      frames++;
    }
    function resize(){
      if(!open()||aside.hidden)return;
      const r=cv.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.5);
      if(!r.width||!r.height)return;
      width=r.width;height=r.height;
      const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
      if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
      draw(0);
    }
    function halt(){cancelAnimationFrame(raf);raf=0;last=0;rendering=false;}
    function tick(now){
      if(!open()||aside.hidden||document.hidden||!isAnimated()){halt();return;}
      if(!last||now-last>=32){draw((now-start)/1000);last=now;}
      raf=requestAnimationFrame(tick);
    }
    function run(){
      halt();if(!open()||aside.hidden||document.hidden)return;
      start=performance.now();draw(0);
      if(isAnimated()){rendering=true;raf=requestAnimationFrame(tick);}
    }
    function show(key){
      if(!map[key]||aside.hidden||!open())return;
      active=key;serial++;
      const m=map[key],vinyl=window.LNSettingsNavigation?.vinylContext(document),recordTitle=vinyl&&({coverAngle:'Наклон пластинки',coverScale:'Масштаб пластинки'}[key]);title.textContent=recordTitle||m[0];value.textContent=label(key);
      let description=recordTitle?(key==='coverAngle'?'Наклоняет пластинку в пространстве.':'Увеличивает или уменьшает пластинку относительно окна.'):m[2];
      if(m[1]==='fx'&&id('fxSel')?.value==='off')description+=' Эффект выключен; пример на снежинках.';
      if(m[1]==='cover'&&id('uiStyle')?.value==='soundcloud')description+=' SoundCloud сохраняет оригинальную обложку.';
      desc.textContent=description;
      badge.textContent=m[1]==='slideshow'?'Ускоренный пример':m[1]==='eq'||m[1]==='normalize'||m[1]==='crossfade'?'Без звука':'Демонстрация';
      aside.dataset.setting=key;run();
    }
    const keyOf=t=>{
      if(t?.id&&map[t.id])return t.id;
      const q=t?.closest?.('#eqSeg,#themeSeg,#bgMode,#txMode');
      if(q&&map[q.id])return q.id;
      const r=t?.closest?.('label')?.querySelector('input[id],select[id]');
      if(r&&map[r.id])return r.id;
      return null;
    };
    function sync(){
      const nowOpen=open();
      if(nowOpen&&!wasOpen){
        restoreFocus=document.activeElement;
        // Keep the live background readable; the full-screen overlay catches all
        // pointer events. Inert only existing background siblings, never the dialog.
        for(const e of document.querySelectorAll('.app,.side'))if(!e.contains(dlg)){e.dataset.lnspInert=String(e.inert);e.inert=true;}
        id('bgClose')?.focus({preventScroll:true});
      }else if(!nowOpen&&wasOpen){
        for(const e of document.querySelectorAll('[data-lnsp-inert]')){e.inert=e.dataset.lnspInert==='true';delete e.dataset.lnspInert;}
        if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});restoreFocus=null;
      }
      wasOpen=nowOpen;
      if(!nowOpen){aside.hidden=true;delete layout.dataset.previewTab;halt();return;}
      const next=selectedTab();
      if(next!=='appearance'&&next!=='audio'){aside.hidden=true;delete layout.dataset.previewTab;tab=next;halt();return;}
      const changed=next!==tab||aside.hidden;tab=next;aside.hidden=false;layout.dataset.previewTab=next;
      if(changed)show(next==='audio'?'eqSeg':'coverScale');else show(active);
      requestAnimationFrame(resize);
    }
    // Existing controls own every setting. Only delegated observers observe their inputs.
    dlg.addEventListener('input',e=>{const key=keyOf(e.target);if(key)show(key);});
    dlg.addEventListener('change',e=>{const key=keyOf(e.target);if(key)show(key);});
    dlg.addEventListener('focusin',e=>{const key=keyOf(e.target);if(key)show(key);});
    dlg.addEventListener('pointerover',e=>{const key=keyOf(e.target);if(key&&key!==active)show(key);});
    dlg.addEventListener('click',e=>{if(e.target.closest('[data-settings-tab]'))queueMicrotask(sync);else {const key=keyOf(e.target);if(key)queueMicrotask(()=>show(key));}});
    new MutationObserver(sync).observe(dlg,{attributes:true,attributeFilter:['hidden']});
    for(const p of layout.querySelectorAll('[data-settings-panel]'))new MutationObserver(sync).observe(p,{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(()=>{if(open()&&!aside.hidden)run();}).observe(root,{attributes:true,attributeFilter:['data-motion']});
    new MutationObserver(()=>{if(open()&&!aside.hidden)run();}).observe(document.body,{attributes:true,attributeFilter:['data-lite']});
    new ResizeObserver(resize).observe(cv);
    document.addEventListener('lnsettingscontext',()=>{if(open()&&!aside.hidden)show(active==='coverRound'&&window.LNSettingsNavigation?.vinylContext(document)?'coverScale':active)});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();else if(open()&&!aside.hidden)run();});
    motion.addEventListener?.('change',()=>{if(open()&&!aside.hidden)run();});
    Object.defineProperty(window,'lnSettingPreviewStats',{configurable:true,value:()=>({open:open(),tab,active,value:value.textContent,visible:!aside.hidden,rendering,frames,serial,mapped:Object.keys(map),width,height})});
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
