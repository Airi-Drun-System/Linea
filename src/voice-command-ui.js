/* User-triggered, local Whisper command preview. No automatic microphone permission. */
(()=>{
  'use strict';
  function boot(){
    const api=window.lnApp,command=window.lnVoiceCommand;
    if(document.getElementById('lnVoiceOpen'))return;
    const root=document.documentElement,top=document.querySelector('.topbar'),sideTop=document.querySelector('.sideTop'),gear=document.getElementById('bgBtn');if(!top||!gear||!sideTop)return;
    const open=document.createElement('button');open.type='button';open.id='lnVoiceOpen';open.className='lnVoiceQuiet';open.title=open.ariaLabel='Колонизировать Linea';
    open.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="10" r="1.15"/><circle cx="10" cy="10" r="1.15"/><circle cx="15" cy="10" r="1.15"/></svg>';
    // Keep one real accessible native button. SoundCloud desktop hides sideTop,
    // so move that same control to its unobtrusive topbar fallback location.
    const placeVoice=()=>{const fallback=root.classList.contains('sc-desktop')||getComputedStyle(sideTop).display==='none';open.classList.toggle('lnVoiceFallback',fallback);const anchor=fallback?gear:document.getElementById('libClose');if(anchor&&open.nextElementSibling!==anchor)anchor.before(open);};
    placeVoice();new MutationObserver(placeVoice).observe(root,{attributes:true,attributeFilter:['class','data-ui-style']});addEventListener('resize',placeVoice,{passive:true});
    open.addEventListener('click',()=>window.dispatchEvent(new Event('ln-colonize')));
    // Voice is optional; the subtle shortcut above launches the easter egg directly.
    if(!api?.voiceStatus||!command)return;
    const voiceAnchor=document.getElementById('lnColonizeNow');
    const voiceOpen=document.createElement('button');voiceOpen.type='button';voiceOpen.id='lnVoiceSettingsOpen';voiceOpen.className='chipB';voiceOpen.textContent='Голосовая команда';
    if(voiceAnchor?.parentElement)voiceAnchor.parentElement.append(voiceOpen);
    const dlg=document.createElement('div');dlg.id='lnVoiceDlg';dlg.className='over';dlg.hidden=true;dlg.setAttribute('role','dialog');dlg.setAttribute('aria-modal','true');dlg.ariaLabel='Голосовая команда Whisper';
    dlg.innerHTML='<div class="card lnVoiceCard"><div class="lnVoiceHead"><h3>Голосовая команда</h3><button class="x" type="button" id="lnVoiceClose" aria-label="Закрыть">×</button></div><p>Скажи: <b>Линеа колонизировать</b>.</p><p class="small">Whisper Base, русский язык, работает локально. Модель (~142 МиБ) устанавливается отдельно; микрофон только по твоему нажатию, до 6 секунд. Запись не отправляется и не сохраняется.</p><p id="lnVoiceStatus" role="status" aria-live="polite"></p><div class="acts"><button class="main" id="lnVoiceRecord" type="button" disabled>Начать запись</button><button class="chipB" id="lnVoiceCancel" type="button" hidden>Отмена</button></div><form id="lnVoiceTextForm"><label for="lnVoiceText">Или введи команду текстом</label><div class="lnVoiceTextRow"><input class="find" id="lnVoiceText" maxlength="180" spellcheck="false" autocomplete="off" placeholder="Линеа колонизировать"><button class="chipB" type="submit">Выполнить</button></div></form></div>';
    document.body.appendChild(dlg);
    const q=x=>dlg.querySelector('#'+x),rec=q('lnVoiceRecord'),cancelBtn=q('lnVoiceCancel'),status=q('lnVoiceStatus'),txt=q('lnVoiceText');
    let modelReady=false,attempt=null,checking=0;
    const messages={gesture:'Нажми кнопку записи вручную.',missing:'Whisper не установлен. Доступна текстовая команда.',integrity:'Файлы Whisper не прошли проверку. Доступна текстовая команда.',unsupported:'Голосовая команда доступна только на Windows x64. Доступен текст.',permissions:'Нет разрешения на микрофон. Доступна текстовая команда.',sender:'Нужно активное окно Linea.',lease:'Время ожидания записи истекло.',busy:'Предыдущая команда ещё обрабатывается.',timeout:'Whisper не успел обработать команду.',size:'Запись слишком короткая или длинная.',format:'Неверный формат записи.',silence:'Слишком тихо или речи нет. Повтори команду.',engine:'Локальное распознавание не запустилось.'};
    const set=s=>{status.textContent=s;};
    function update(){
      const busy=!!attempt,phase=attempt?.phase;
      rec.disabled=!modelReady||phase==='starting'||phase==='finishing'||phase==='processing';
      rec.textContent=phase==='recording'?'Остановить и распознать':phase==='processing'?'Распознаю…':'Начать запись';
      rec.dataset.recording=String(phase==='recording');cancelBtn.hidden=!busy;
    }
    function stopTracks(a){for(const t of a?.stream?.getTracks()||[])try{t.stop();}catch{}a.stream=null;}
    function release(a){
      if(!a)return;clearTimeout(a.timer);stopTracks(a);
      try{a.source?.disconnect();}catch{}try{a.node?.disconnect();a.node?.port.close();}catch{}try{a.gain?.disconnect();}catch{}
      if(a.ctx){a.ctx.close().catch(()=>{});a.ctx=null;}a.source=a.node=a.gain=null;
      if(a.samples){a.samples.fill(0);a.samples=null;}a.used=0;
    }
    function abort(s){
      const a=attempt;if(a){attempt=null;release(a);api.voiceCancel(a.token||null).catch(()=>{});}
      update();if(s)set(s);
    }
    function close(){checking++;abort();dlg.hidden=true;txt.value='';open.focus({preventScroll:true});}
    function dispatch(){window.dispatchEvent(new Event('ln-colonize'));close();}
    async function check(){
      const gen=++checking;modelReady=false;set('Проверяю локальную модель…');update();
      try{const r=await api.voiceStatus();if(gen!==checking||dlg.hidden)return;modelReady=!!r?.ok;set(modelReady?'Whisper готов. Нажми кнопку и произнеси команду.':messages[r?.code]||messages.engine);}
      catch{if(gen!==checking||dlg.hidden)return;set(messages.engine);}
      update();
    }
    voiceOpen.addEventListener('click',()=>{const settings=document.getElementById('bgDlg');if(settings)settings.hidden=true;dlg.hidden=false;txt.value='';q('lnVoiceClose').focus({preventScroll:true});check();});
    q('lnVoiceClose').addEventListener('click',close);dlg.addEventListener('click',e=>{if(e.target===dlg)close();});
    dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}e.stopPropagation();});
    q('lnVoiceTextForm').addEventListener('submit',e=>{e.preventDefault();const text=txt.value;txt.value='';if(command.matches(text))dispatch();else set('Команда не совпала. Введи точную фразу.');});
    cancelBtn.addEventListener('click',()=>abort('Запись отменена.'));
    function encode(a){
      const count=Math.min(96000,Math.floor(a.used*16000/a.rate));if(count<4000)return null;
      const ary=new ArrayBuffer(44+count*2),v=new DataView(ary),ascii=(s,o)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
      ascii('RIFF',0);v.setUint32(4,ary.byteLength-8,true);ascii('WAVEfmt ',8);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii('data',36);v.setUint32(40,count*2,true);
      for(let i=0;i<count;i++){const pos=i*a.rate/16000,p=Math.floor(pos),f=pos-p,raw=a.samples[p]+(a.samples[Math.min(p+1,a.used-1)]-a.samples[p])*f,x=Math.max(-1,Math.min(1,Number.isFinite(raw)?raw:0));v.setInt16(44+i*2,x<0?x*32768:x*32767,true);}
      return ary;
    }
    async function finish(a){
      if(attempt!==a||a.phase!=='recording')return;
      a.phase='finishing';clearTimeout(a.timer);stopTracks(a);update();
      try{
        if(a.node)await new Promise(resolve=>{const timer=setTimeout(resolve,130);a.flush=()=>{clearTimeout(timer);resolve();};a.node.port.postMessage('flush');});
        if(attempt!==a)return;
        const wav=encode(a);release(a);
        if(!wav){abort(messages.size);return;}
        a.phase='processing';set('Распознаю локально, микрофон выключен.');update();
        let r;try{r=await api.voiceTranscribe(a.token,new Uint8Array(wav));}finally{new Uint8Array(wav).fill(0);}
        if(attempt!==a)return;attempt=null;update();
        if(r?.ok&&r.matched)dispatch();else set(r?.ok?'Фраза не совпала. Повтори или введи текстом.':messages[r?.code]||messages.engine);
      }catch{if(attempt===a)abort(messages.engine);}
    }
    async function start(){
      if(attempt||!modelReady||dlg.hidden||document.hidden)return;
      const a={phase:'starting',token:null,stream:null,ctx:null,used:0,samples:null};attempt=a;update();set('Запрашиваю микрофон…');
      try{
        const arm=await api.voiceArm();if(attempt!==a||dlg.hidden){if(arm?.token)api.voiceCancel(arm.token).catch(()=>{});return;}
        if(!arm?.ok){abort(messages[arm?.code]||messages.engine);return;}a.token=arm.token;
        // Only this explicitly initiated code path requests microphone access.
        const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false},video:false});
        if(attempt!==a||dlg.hidden||document.hidden){for(const t of media.getTracks())t.stop();api.voiceCancel(a.token).catch(()=>{});return;}
        a.stream=media;a.timer=setTimeout(()=>{if(attempt===a){if(a.phase==='recording')finish(a);else abort(messages.lease);}},6000);
        const seal=await api.voiceSeal(a.token);if(attempt!==a)return;if(!seal?.ok){abort(messages.lease);return;}
        a.ctx=new AudioContext({sampleRate:16000});a.rate=a.ctx.sampleRate;a.samples=new Float32Array(Math.ceil(a.rate*6));
        await a.ctx.audioWorklet.addModule('voice-pcm-worklet.js');if(attempt!==a)return;
        a.source=a.ctx.createMediaStreamSource(media);a.node=new AudioWorkletNode(a.ctx,'ln-voice-pcm',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});a.gain=a.ctx.createGain();a.gain.gain.value=0;
        a.node.port.onmessage=e=>{if(attempt!==a||!a.samples)return;if(e.data?.done){a.flush?.();return;}if(e.data?.pcm instanceof ArrayBuffer){const pcm=new Float32Array(e.data.pcm),n=Math.min(pcm.length,a.samples.length-a.used);if(n>0){a.samples.set(pcm.subarray(0,n),a.used);a.used+=n;}pcm.fill(0);}};
        a.source.connect(a.node).connect(a.gain).connect(a.ctx.destination);await a.ctx.resume();if(attempt!==a)return;
        a.phase='recording';set('Запись… Говори. Остановится через 6 секунд.');update();
      }catch{if(attempt===a)abort(messages.permissions);}
    }
    rec.addEventListener('click',e=>{if(!e.isTrusted)return;if(attempt?.phase==='recording')finish(attempt);else if(!attempt)start();});
    window.addEventListener('blur',()=>{if(attempt)abort('Запись остановлена: окно не активно.');});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&attempt)abort('Запись остановлена.');});
    window.addEventListener('pagehide',()=>abort());
    update();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
