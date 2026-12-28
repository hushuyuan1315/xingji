import {build} from 'esbuild'
import {createHash} from 'node:crypto'
const load=name=>fs.readFileSync('pages/'+name,'utf8')
const {outputFiles}=await build({stdin:{contents:load('app.js')},bundle:true,minify:true,write:false,format:'iife',plugins:[{
 name:'offline',setup(b){
 b.onResolve({filter:/^\.\//},args=>({path:args.path.slice(2),namespace:'local'}))
 b.onLoad({filter:/.*/,namespace:'local'},args=>({contents:load(args.path)}))
 }}]})
const js=outputFiles[0].text.replaceAll('</script','<\\/script')
const hash=createHash('sha256').update(js).digest('base64')
const html=load('index.html').replace(/<a[^>]*data-online-only[^>]*>[\s\S]*?<\/a>/g,'').replace("default-src 'self';","default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-"+hash+"';").replace("img-src 'self'","img-src").replace(/<link rel="stylesheet".*<\/head>/,()=>'<style>'+load('style.css')+load('gallery.css')+'</style></head>').replace('<script type="module" src="app.js"></script>',()=>'<script>'+js+'</script>')
fs.writeFileSync('orbit-offline.html',html)
import fs from 'node:fs'
