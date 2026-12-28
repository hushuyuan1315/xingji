import fs from 'node:fs'
const root='pages'
fs.mkdirSync(root,{recursive:true})
for(const f of ['index.html','style.css','app.js','archive.js','space.js','gallery.js','gallery.css','bulk.js','bulk-js.js','bulk-wasm.js','file-guard.js'])fs.copyFileSync('site/'+f,root+'/'+f)
if(fs.existsSync('orbit-offline.html'))fs.copyFileSync('orbit-offline.html',root+'/orbit-offline.html')
fs.copyFileSync('node_modules/fflate/esm/browser.js',root+'/fflate.js')
fs.copyFileSync('node_modules/fflate/LICENSE',root+'/fflate-license.txt')
fs.writeFileSync(root+'/_headers','/*\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  Cache-Control: public, max-age=3600\n  Content-Security-Policy: default-src \'self\'; img-src \'self\' data: blob:; font-src \'self\' data:; connect-src \'none\'; object-src \'none\'; base-uri \'none\'; frame-ancestors \'none\'\n\n/index.html\n  Cache-Control: no-cache\n\n/api/*\n  Cache-Control: no-store\n\n/xingji-offline.zip\n  Content-Disposition: attachment; filename="xingji-offline.zip"\n  Content-Type: application/zip\n')
if(fs.existsSync('cloudflare/worker/build/index.js')){
 fs.copyFileSync('cloudflare/worker/build/index.js',root+'/_worker.js')
 fs.copyFileSync('cloudflare/worker/build/index_bg.wasm',root+'/index_bg.wasm')
}
if(fs.existsSync('docs/index.html')){
 fs.mkdirSync(root+'/docs',{recursive:true})
 fs.copyFileSync('docs/index.html',root+'/docs/index.html')
}
fs.copyFileSync('site/math.js',root+'/math.js')
if(fs.existsSync('xingji-offline.zip'))fs.copyFileSync('xingji-offline.zip',root+'/xingji-offline.zip')

fs.rmSync(root+'/portraits.js',{force:true})
fs.rmSync(root+'/three-license.txt',{force:true})
