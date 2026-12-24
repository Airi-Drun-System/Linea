/* Tonal role calculation from Google's vendored Material Color Utilities. */
window.lnM3Apply=(()=>{
  const roles=['primary','onPrimary','primaryContainer','onPrimaryContainer','secondary','onSecondary','secondaryContainer','onSecondaryContainer','tertiary','onTertiary','tertiaryContainer','onTertiaryContainer','surface','surfaceDim','surfaceBright','surfaceContainerLowest','surfaceContainerLow','surfaceContainer','surfaceContainerHigh','surfaceContainerHighest','onSurface','onSurfaceVariant','outline','outlineVariant','error','onError','errorContainer','onErrorContainer','inverseSurface','inverseOnSurface','inversePrimary'];
  let lastKey='',palette;
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(',');
  return (seed,dark)=>{
    if(typeof LN_MATERIAL==='undefined')return false;
    seed=/^#[0-9a-f]{6}$/i.test(seed)?seed:'#8b82ce';
    const key=seed.toLowerCase()+'|'+dark;
    if(key!==lastKey||!palette){
      const {Hct,SchemeTonalSpot,hexFromArgb,argbFromHex}=LN_MATERIAL;
      const scheme=new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)),!!dark,0);
      palette=Object.fromEntries(roles.map(role=>[role,hexFromArgb(scheme[role])]));
      lastKey=key;
      const root=document.documentElement.style;
      for(const [role,hex] of Object.entries(palette)){const name=role.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());root.setProperty('--m3-'+name,hex);}
      root.setProperty('--m3-on-surface-rgb',rgb(palette.onSurface));
      root.setProperty('--m3-surface-rgb',rgb(palette.surface));
      root.setProperty('--m3-scrim-rgb',rgb('#000000'));
    }
    const r=document.documentElement.style;
    r.setProperty('--a1',palette.primary);r.setProperty('--a2',palette.secondary);r.setProperty('--a3',palette.tertiary);r.setProperty('--on-a1',palette.onPrimary);
    return true;
  };
})();
