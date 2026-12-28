import {sampleFiles} from './site/archive.js'
import {zipSync,strToU8} from 'fflate'
import fs from 'node:fs'
fs.mkdirSync('samples/data',{recursive:true})
for(const [name,text] of sampleFiles())fs.writeFileSync('samples/'+name,text)
for(const split of [false,true]){
 const entries=Object.fromEntries(sampleFiles(true,split).map(([k,v])=>[k,strToU8(v)]))
 fs.writeFileSync('samples/'+(split?'split':'standard')+'.zip',zipSync(entries))
}
const old=sampleFiles()
const unpack=s=>JSON.parse(s.slice(s.indexOf('[')))
const historical=unpack(old[0][1])
for(const {following} of unpack(old[1][1]).slice(966).filter((_,i)=>i%7===0))historical.push({follower:following})
historical.splice(0,63)
for(let i=0;i<13;i++)historical.push({follower:{accountId:String(88000+i),userLink:'https://twitter.com/intent/user?user_id='+(88000+i)}})
old[0][1]='window.YTD.follower.part0 = '+JSON.stringify(historical)
fs.writeFileSync('samples/previous.zip',zipSync(Object.fromEntries(old.map(([k,v])=>[k,strToU8(v)]))))
