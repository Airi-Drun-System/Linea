'use strict';
(()=>{
 const api=window.lnApp?.migration;
 if(!api?.begin||window.lnApp?.tauriPreview||window.lnApp?.mobile)return;
 const panel=document.querySelector('[data-settings-panel="about"]');if(!panel||document.getElementById('lnMigrateRustBtn'))return;
 const group=document.createElement('div');group.className='settingsGroup';group.id='lnMigrateRustGroup';
 const h=document.createElement('h4');h.textContent='Переход на Rust';
 const p=document.createElement('p');p.className='small';p.textContent='Сохраните локальную медиатеку и настройки для новой версии Linea. Выберите папку на нужном диске. Старая Linea и песни останутся на месте.';
 const btn=document.createElement('button');btn.id='lnMigrateRustBtn';btn.type='button';btn.className='chipB';btn.textContent='Перейти на Rust';
 const status=document.createElement('p');status.id='lnMigrateRustStatus';status.className='small';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const bar=document.createElement('progress');bar.id='lnMigrateRustProgress';bar.max=1;bar.value=0;bar.hidden=true;bar.style.cssText='width:100%;accent-color:var(--a1);margin:8px 0';
 const details=document.createElement('details');details.hidden=true;const summary=document.createElement('summary');summary.textContent='Квитанция сохранения';const receipt=document.createElement('pre');receipt.id='lnMigrateRustReceipt';receipt.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;font-size:11px';details.append(summary,receipt);
 group.append(h,p,btn,bar,status,details);panel.append(group);
 const mib=n=>(n/1048576).toFixed(1)+' МиБ';
 const set=s=>{status.textContent=s;};
 btn.addEventListener('click',async()=>{
  if(btn.disabled)return;btn.disabled=true;bar.hidden=false;bar.value=0;details.hidden=true;receipt.textContent='';
  set('Подготавливаем локальный снимок...');
  try{
    const r=await window.lnMigration.exportSnapshot({onProgress:info=>{
      if(info.stage==='select'){set('Подтвердите папку для снимка и новой Linea.');bar.removeAttribute('value');}
      else if(info.stage==='write'){bar.value=info.written/info.total;set('Сохранение: '+mib(info.written)+' из '+mib(info.total));}
      else if(info.stage==='verify'){bar.removeAttribute('value');set('Сверяем SHA-256 сохранённого файла. Не закрывайте Linea.');}
    }});
    if(!r?.verified)throw Error('Снимок не подтвердил контрольную сумму');
    bar.value=1;set('Готово! Контрольная сумма совпала. Теперь запустите отдельно предоставленный проверенный установщик Linea Rust. При первом запуске песни перенесутся автоматически. Старую Linea пока не удаляйте.');
    receipt.textContent=['Проверено: SHA-256','ID: '+r.id,'Размер: '+mib(r.size),'SHA-256: '+r.sha256,r.storageRoot?'Место: '+r.storageRoot:'Локальная папка переноса',r.profilePath?'Новый профиль и кеш: '+r.profilePath:''].filter(Boolean).join('\n');
    details.hidden=false;details.open=true;btn.textContent="Обновить снимок";details.scrollIntoView({block:"nearest",behavior:"smooth"});
    window.dispatchEvent(new CustomEvent('ln-migration-ready',{detail:r}));
  }catch(e){bar.hidden=true;set('Переход остановлен: '+String(e?.message||e)+'. Исходная медиатека не изменена.');window.dispatchEvent(new CustomEvent('ln-migration-error',{detail:String(e?.message||e)}));}
  finally{btn.disabled=false;}
 });
})();
