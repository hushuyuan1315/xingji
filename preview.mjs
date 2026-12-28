import './build.mjs'
import http from 'node:http'
import fs from 'node:fs'
const types={html:'text/html',css:'text/css',js:'text/javascript'}
http.createServer((req,res)=>{
 let p=req.url.split('?')[0].slice(1)||'index.html'
 if(!/^[a-z-]+\.(html|css|js)$/.test(p)||!fs.existsSync('pages/'+p)){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':types[p.split('.')[1]]+'; charset=utf-8','Cache-Control':'no-cache'})
 fs.createReadStream('pages/'+p).pipe(res)
}).listen(5192,'127.0.0.1',()=>console.log('http://127.0.0.1:5192'))
