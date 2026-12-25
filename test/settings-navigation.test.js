'use strict';
const assert=require('node:assert/strict'),L=require('../src/settings-navigation'),fs=require('node:fs'),path=require('node:path');
let n=0;function eq(a,b){assert.deepEqual(a,b);n++}function ok(a){assert.ok(a);n++}
eq(L.normalize('РЕЖИМ ЁЖИКА!'), 'режим ежика');eq(L.normalize('  Bass Boost 3D  '),'bass boost 3d');
ok(L.match('танцульки',L.aliases.dancingCat));ok(L.match('КОТ',L.aliases.mascot));ok(L.match('бас boost',L.aliases.bassBoost));ok(L.match('liquid glass',L.aliases.liquidGlass));ok(!L.match('слоны',L.aliases.dancingCat));ok(L.match('шрифт песни',L.aliases.lyricFont));
eq(L.groups.appearance.map(x=>x[0]),['layout','theme','type','cats','background','motion']);
eq(L.groups.audio.map(x=>x[0]),['sound','controls']);
eq(L.groups.stats.map(x=>x[0]),['overview','ranks','privacy']);
const src=path.resolve(__dirname,'../src'),html=fs.readFileSync(path.join(src,'index.html'),'utf8'),app=fs.readFileSync(path.join(src,'app.js'),'utf8'),js=fs.readFileSync(path.join(src,'settings-navigation.js'),'utf8');
ok(html.includes('href="settings-navigation.css"'));ok(html.indexOf('src="settings-navigation.js"')<html.indexOf('src="migration-bootstrap.js"'));
ok(app.includes('LNSettingsNavigation?.init'));ok(app.includes('settingsNavigation?.onTab(name)'));
ok(js.includes("e.closest('.pcOnly,.ln-dance-settings')"));ok(js.includes("e.id==='liquidGlass'"));ok(js.includes("indexed.has(e)"));ok(js.includes('directHits.length?directHits:candidates'));ok(js.includes("focus.scrollIntoView"));
for(const id of ['dancingCat','bassBoost','uiFont','lnStatsOn','lnGreetingMode','ytKey'])eq((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
const fake={documentElement:{dataset:{vinylCovers:'true',uiStyle:'linea'}},getElementById:()=>({matches:()=>false})};eq(L.vinylContext(fake),true);fake.documentElement.dataset.uiStyle='soundcloud';eq(L.vinylContext(fake),false);fake.documentElement.dataset.uiStyle='linea';fake.getElementById=()=>({matches:()=>true});eq(L.vinylContext(fake),false);fake.documentElement.dataset.vinylCovers='false';eq(L.vinylContext(fake),false);
console.log('Settings navigation: '+n+' assertions PASS');