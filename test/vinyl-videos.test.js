'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','src',f),'utf8');
const app=read('app.js'),css=read('vinyl-covers.css'),mesh=read('vinyl3d.js'),meshCSS=read('vinyl3d.css'),md3=read('material3-expressive.css');
const thumb=app.match(/img.loading = 'lazy'; img.decoding = 'async';\s*([^\r\n]+)\r?\n\s*if \(s.imgUrl\)/)?.[1];
assert(thumb&&thumb.includes("disc.className='vinyl-thumb'"),'all library rows must have vinyl thumb markup');
assert(!/\bif\s*\(|isVideoFile|\.kind/.test(thumb),'thumbnail markup must not exclude any media type');
const enabled=mesh.match(/function enabled\(\)\{\s*return ([^;]+);/)?.[1];
assert(enabled);const allow=new Function('root','stage','document',`return ${enabled}`);
function can({kind='',style='linea',vinyl=true,mesh=true,lite='0',colonized=false}={}){return allow({dataset:{vinylCovers:String(vinyl),vinyl3d:String(mesh),uiStyle:style}},{classList:{contains:x=>x===kind}},{body:{dataset:{lite},classList:{contains:x=>x==='ln-colonized'&&colonized}}});}
for(const style of ['linea','md3']){assert(can({style,kind:'local-video'}));assert(can({style}));}
assert(!can({kind:'local-video',vinyl:false}));assert(!can({kind:'local-video',mesh:false}));assert(!can({kind:'local-video',lite:'2'}));assert(!can({kind:'local-video',colonized:true}));assert(!can({kind:'local-video',style:'soundcloud'}));assert(!can({kind:'yt'}));
for(const style of [css,meshCSS]){assert(!style.includes('.local-video'));assert(style.includes('[data-vinyl-covers="true"]'));assert(style.includes(':not(.yt)'));assert(style.includes(':not([data-ui-style="soundcloud"])'));}
assert(md3.includes(':not([data-vinyl-covers="true"]) .stage.local-video'),'local-video clipping only in square mode');
assert(app.includes("classList.toggle('local-video',!!s && isVideoFile(s.blob))"),'keep video metadata flag');
assert(app.includes('settings.videoBg !== false'),'leave opt-in video backdrop intact');
console.log('VINYL VIDEO: thumbnail, WebGL gate, fallback CSS and independent video background checks passed');