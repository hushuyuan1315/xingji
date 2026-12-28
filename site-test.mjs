import assert from 'node:assert/strict'
import {zipSync,strToU8} from 'fflate'
import {changes,snapshotFiles,readFiles,classify,lostFollowers,parse,sampleFiles} from './pages/archive.js'
const entry=(name,ids,part=0)=>strToU8('window.YTD.'+name+'.part'+part+' = '+JSON.stringify(ids.map(accountId=>({[name]:{accountId}}))))
const entries={'data/follower.js':entry('follower',['1','2','2']),'data/follower-part1.js':entry('follower',['9999999999999999999'],1),'data/following.js':entry('following',['2','3']),'data/account.js':strToU8('window.YTD.account.part0 = [{"account":{"username":"tide_test","email":"ignored"}}]'),'data/direct-messages.js':strToU8('ignored')}
for(const files of [[new File([zipSync(entries)],'archive.zip')],Object.entries(entries).map(([name,v])=>new File([v],name))]){
 const d=await readFiles(files,()=>{})
 assert.equal(d.handle,undefined)
 assert.deepEqual(classify(d).map(g=>g.map(u=>u.id)),[['1','9999999999999999999'],['2'],['3']])
 assert(!JSON.stringify(d).includes('ignored'))
}
await assert.rejects(readFiles([new File([entries['data/follower.js']],'follower.js')]))
console.log('ZIP, JS, split files, deduplication, large IDs and missing lists passed')
// Exercise browser lifecycle handlers without using private data or storage.
const elements=new Map(),events={}
function el(){return {setAttribute(){},value:'',hidden:false,append(){},replaceChildren(){this.innerHTML=''},close(){this.open=false},showModal(){this.open=true}}}
globalThis.document={body:{classList:{toggle(){}}},getElementById(id){if(!elements.has(id))elements.set(id,el());return elements.get(id)},querySelectorAll:()=>[],createElement:el,createDocumentFragment:el}
globalThis.window={addEventListener:(name,fn)=>events[name]=fn}
globalThis.localStorage={removeItem:k=>assert.equal(k,'tide-local-v1')}
const {readFileSync}=await import('node:fs')
const script=readFileSync('pages/app.js','utf8').replace(/^import .*$/gm,'')
new Function('gallery','changes','readFiles','classify','lostFollowers','parse','sampleFiles','scene',script)(()=>({clear(){},show(){}}),changes,readFiles,classify,lostFollowers,parse,sampleFiles,()=>({update(){},dismiss(){}}))
const get=document.getElementById
for(const action of [get('clear').onclick,events.pagehide,()=>events.pageshow({persisted:true})]){
 get('import').onclick()

 get('import').onclick();await get('files').onchange({target:{files:[new File([zipSync(entries)],'test.zip')]}})
 assert.equal(get('name').textContent,'我的关系星图')
 action()
 assert.equal(get('name').textContent,'@orbit_demo')
 assert.equal(get('clear').hidden,true)

}
console.log('Clear, pagehide and restored-page tests passed')
for(const name of ['standard','split']){
 const zip=new File([readFileSync('samples/'+name+'.zip')],name+'.zip')
 const d=await readFiles([zip],()=>{})
 assert.deepEqual(classify(d).map(g=>g.length),[318,966,147])
 assert.equal(d.followers.length,1284)
 assert.equal(d.following.length,1113)
 assert.ok(d.followers.every(u=>u.id.length===19&&!u.username))
}
get('try').onclick()
assert.equal(get('mode').textContent,'测试数据')
get('clear').onclick()
assert.equal(get('mode').textContent,'示例数据')
console.log('Standard, split and built-in samples passed')

const prior=await readFiles([new File([readFileSync('samples/previous.zip')],'previous.zip')],()=>{})
assert.equal(lostFollowers(classify(parse(sampleFiles()))[2],prior).length,21)
assert.equal(classify(parse([['follower.js','[{"accountId":"5"}]'],['following.js','[{"accountId":"5","screen_name":"orbit"}]']]))[1][0].username,'orbit')
console.log('Snapshot difference and username tests passed')
const original=parse(sampleFiles()),today=classify(original)
assert.deepEqual(changes(today[0].concat(today[1]),{followers:[...today[0].slice(63),...today[1],...today[2].slice(0,21),{id:'11'}]}).map(g=>g.length),[63,22,1221])
assert.deepEqual(classify(parse(snapshotFiles(today))).map(g=>g.length),[318,966,147])
console.log('Snapshot export roundtrip and full differences passed')

assert.deepEqual(changes(original.followers,prior).map(g=>g.length),[63,34,1221])

for(const dataset of [original,prior,{followers:[{id:'9999999999999999999',username:'orbit_test'}],following:[]}]){
 const records=classify(dataset)
 const zipped=zipSync(Object.fromEntries(snapshotFiles(records).map(([key,value])=>[key,strToU8(value)])))
 const restored=await readFiles([new File([zipped],'snapshot.zip')],()=>{})
 assert.deepEqual(classify(restored),records)
 assert.deepEqual(changes(restored.followers,dataset).map(row=>row.length),[0,0,dataset.followers.length])
}
assert.throws(()=>parse([['follower.js','[{"id":9999999999999999999}]'],['following.js','[]']]))
console.log('ZIP round trip verified by account ID and username')

const {gallery}=await import('./pages/gallery.js')
let frame
globalThis.requestAnimationFrame=fn=>frame=fn
globalThis.matchMedia=()=>({matches:true})
globalThis.Image=class {removeAttribute(key){delete this[key]}}
document.querySelector=()=>null
document.createElement=()=>({...el(),style:{},dataset:{},append(img,name){Object.assign(this,{img,name})}})
for(const id of ['film','stage']){
 Object.assign(get(id),{clientWidth:980,clientHeight:480,style:{setProperty(){}},classList:{toggle(){}},children:[],append(btn){this.children.push(btn)},replaceChildren(){this.children=[]}})
}
get('gallery').hidden=false
let copied
get('saveLocal').classList={toggle(){}}
const wall=gallery(id=>id,id=>copied=id,()=>{})
wall.show(original.followers,changes(original.followers,prior),false)
function positions(){
 return [0,1,2].map(r=>{
 const row=get('film').children.filter(btn=>btn.dataset.row===r)
 return parseFloat(row[Math.floor(row.length/2)].style.transform.split('(')[1])
 })
}
for(const start of [0,1400]){
 for(let t=start;t<start+1200;t+=20)frame(t)
 const before=positions()
 frame(start+1200)
 assert.deepEqual(positions().map((x,i)=>Math.sign(x-before[i])),[-1,1,-1])
 for(const btn of get('film').children.filter(b=>!b.hidden)){
  btn.onclick()
  assert.match(copied,/^\d+$/)
  if(start&&btn.dataset.row===1){
   assert.equal(btn.img.src,undefined)
   assert.equal(btn.name.textContent.replaceAll('\n',''),copied)
  }else assert.equal(btn.img.src,copied)
 }
 get('flatten').onclick()
}
// Avatar click must copy the @handle shown on the card, otherwise the numeric ID.
wall.show([{id:'1000000000000000001',username:'sol_mira0'},{id:'1000000000000000002',username:''}],[],false)
frame(1000)
const named=get('film').children.find(b=>!b.hidden&&b.name.textContent==='@sol_mira0')
assert.ok(named,'named avatar rendered')
named.onclick()
assert.equal(copied,'@sol_mira0')
const unnamed=get('film').children.find(b=>!b.hidden&&b.name.textContent.startsWith('…'))
assert.ok(unnamed,'ID-only avatar rendered')
unnamed.onclick()
assert.match(copied,/^\d+$/)
console.log('3D and flat row motion verified; avatar copies @handle or ID')

const buttons=get('channels')
buttons.replaceChildren=()=>buttons.items=[]
buttons.append=b=>buttons.items.push(b)
get('paper').getAnimations=()=>[]
const output={}
new Function('gallery','changes','readFiles','classify','lostFollowers','parse','sampleFiles','scene','output',script+
 '\ncopy=text=>output.ids=text.split("\\n");saveFile=blob=>output.csv=blob;')(
 ()=>({clear(){},show(){}}),changes,readFiles,classify,lostFollowers,parse,sampleFiles,()=>({update(){},dismiss(){}}),output)
get('printTab').onclick()
async function checkScope(count){
 get('copyAll').onclick()
 get('saveList').onclick()
 assert.equal(output.ids.length,count)
 assert.equal(new Set(output.ids).size,count)
 const csv=(await output.csv.text()).split('\r\n').slice(1)
 assert.equal(csv.length,count)
 csv.forEach((line,i)=>{
  const [,id,,url]=line.split(',')
  assert.equal(id,output.ids[i])
  assert.equal(url,'https://x.com/i/user/'+id)
 })
}
await checkScope(1444)
buttons.items[2].onclick()
get('next').onclick()
await checkScope(1221)
get('query').value=output.ids[0]
get('query').oninput()
await checkScope(1)
get('query').value=''
buttons.items[3].onclick()
await checkScope(147)
buttons.items[3].onclick()
await checkScope(1444)
console.log('Printer selection, search, pagination, deselection and CSV profiles passed')

const guide=get('guideSteps')
guide.replaceChildren=()=>guide.children=[]
guide.append=b=>guide.children.push(b)
get('guideBody').children=Array.from({length:7},()=>({dataset:{step:'lesson'}}))
get('guideBtn').onclick()
guide.children[5].onclick()
assert.equal(get('guideCount').textContent,'6 / 7')
get('guideBack').onclick()
assert.equal(get('guideCount').textContent,'5 / 7')
for(let i=0;i<3;i++)get('guideNext').onclick()
assert.equal(get('tutorial').open,false)
const largeZip=new File([zipSync({'data/media/test.bin':[new Uint8Array(16*1024*1024),{level:0}],...entries})],'large.zip')
let accessed=0
const slice=largeZip.slice.bind(largeZip)
largeZip.slice=(...args)=>{const part=slice(...args);accessed+=part.size;return part}
const quick=await readFiles([largeZip],()=>{})
assert.deepEqual(quick.followers.map(u=>u.id),['1','2','9999999999999999999'])
assert.ok(accessed<4096)
console.log('Tutorial and indexed ZIP passed',accessed,largeZip.size)

get('import').onclick();await get('files').onchange({target:{files:[new File([zipSync(entries)],'current.zip')]}})
get('printTab').onclick()
assert.equal(get('firstRun').hidden,false)
assert.deepEqual(buttons.items.map(b=>b.textContent),['当前粉丝','当前未回粉'])
buttons.items[1].onclick()
await checkScope(1)
assert.deepEqual(output.ids,['3'])
await get('old').onchange({target:{files:[new File([zipSync({'follower.js':entry('follower',['2','3','4']),'following.js':entry('following',[])})],'old.zip')]}})
assert.equal(get('firstRun').hidden,true)
assert.equal(buttons.items.length,5)
await checkScope(2)
buttons.items[4].onclick()
await checkScope(1)
assert.deepEqual(output.ids,['3'])
console.log('First archive and subsequent comparison passed')


const guideHtml=readFileSync('pages/index.html','utf8')
assert.doesNotMatch(guideHtml,/download_your_data|登录|密钥|id="handle"|type="password"/)
assert.match(guideHtml,/id="about"[\s\S]*每周分析一次[\s\S]*永远用不上星迹/)
assert.doesNotMatch(guideHtml.split('<dialog id="tutorial"')[1],/永远用不上/)
get('aboutBtn').onclick()
assert.equal(get('about').open,true)
