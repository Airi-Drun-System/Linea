'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'),'utf8');
const html = fs.readFileSync(path.join(root, 'src/index.html'),'utf8');
const css = fs.readFileSync(path.join(root, 'src/rounded-typography.css'),'utf8');
const overlay = fs.readFileSync(path.join(root, 'src/overlay.html'),'utf8');
const boot = app.slice(0, app.indexOf('// Retire the experimental glass theme'));
function bootWith(saved) {
  const storage = new Map([['ln.settings', JSON.stringify(saved)]]);
  const context = { document: {}, localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) } };
  return JSON.parse(vm.runInNewContext(boot + '\nJSON.stringify(settings);', context));
}
const fresh = bootWith({});
assert.equal(fresh.uiFont, 'rounded');
assert.equal(fresh.lyricFont, 'rounded');
const upgraded = bootWith({uiFont:'neo', lyricFont:'code', fontCollectionV1:true, volume:0.2, uiStyle:'soundcloud'});
assert.equal(upgraded.uiFont,'rounded');
assert.equal(upgraded.lyricFont,'rounded');
assert.equal(upgraded.volume,0.2);
assert.equal(upgraded.uiStyle,'soundcloud');
const custom = bootWith({uiFont:'custom',lyricFont:'serif',fontCollectionV1:true});
assert.equal(custom.uiFont,'custom');
assert.equal(custom.lyricFont,'serif');
const deliberate = bootWith({uiFont:'neo',lyricFont:'code',roundedTypographyV1:true,fontCollectionV1:true});
assert.equal(deliberate.uiFont,'neo');
assert.equal(deliberate.lyricFont,'code');
assert.match(html, /id="uiFont"><option value="rounded"/);
assert.match(html, /id="lyricFont"><option value="rounded"/);
assert.match(html, /href="rounded-typography.css"/);
assert.match(overlay, /href="rounded-typography.css"/);
assert.match(css, /data-ui-font="rounded"/);
for (const w of [700,800,900]) {
  const file = fs.readFileSync(path.join(root, 'src/fonts', 'nunito-'+w+'.ttf'));
  assert.ok(file.length > 10000);
  assert.equal(file.readUInt32BE(0),0x00010000);
  assert.ok(css.includes('nunito-'+w+'.ttf'));
}
assert.match(fs.readFileSync(path.join(root,'src/fonts/OFL-Nunito.txt'),'utf8'),/SIL OPEN FONT LICENSE/);
console.log('rounded typography: defaults, one-time migration, custom fonts, three embedded weights and overlay OK');
