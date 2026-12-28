import {gallery} from './gallery.js'
import {readFiles,classify,lostFollowers,parse,sampleFiles,changes,snapshotFiles} from './archive.js'
import {scene} from './space.js'
const $=id=>document.getElementById(id),names=['待回关','互相关注','未回粉']
try{localStorage.removeItem('tide-local-v1')}catch{}
const labels=[...document.querySelectorAll('.star')]
const sky=scene($('sky'),labels,showNode)
let groups,testing,example,active=0,matches=[],shown=0,timer,job
const wall=gallery(planetIcon,copy,i=>view('print',i))
let channel=0,previous=null,comparing=false,page=0,comparisonJob
let catalog=null,currentFiles=null
const VIS_CAP=4000,LIST_CAP=200000
const MASKS={'当前粉丝':[1,0],'正在关注':[2,0],'待回关':[1,2],'互相关注':[3,0],'当前未回粉':[2,1],'新增关注':[1,4],'不再关注':[4,1],'真爱粉':[5,0],'仍关注的流失账号':[6,1],'全部账号':[0,0]}
function idsOf(cat,key,cap){
 const [req,forbid]=MASKS[key]
 return cat.ids(req,forbid,0,cap,cap*21).trim().split('\n').filter(Boolean).map(id=>({id,username:''}))
}
function visualGroups(cat){
 return [idsOf(cat,'待回关',VIS_CAP),idsOf(cat,'互相关注',VIS_CAP),idsOf(cat,'当前未回粉',VIS_CAP)]
}
function notice(text){
 clearTimeout(timer);$('toast').textContent=text;$('toast').hidden=false
 timer=setTimeout(()=>$('toast').hidden=true,3000)
}
function blankList(){
 $('search').value='';$('rows').replaceChildren();matches=[];$('title').textContent='';$('hint').textContent=''
}
function cancel(){
 job?.abort();job=null;$('pick').disabled=false;$('progress').textContent='';$('files').value=''
}
function display(data,fixture=false,cat=null){
 comparisonJob?.abort();comparisonJob=null;previous=null;page=0;comparing=false
 $('old').value='';$('query').value='';$('tickets').replaceChildren()
 $('older').disabled=$('compare').disabled=false;$('receiptName').textContent=''
 $('receiptTitle').textContent='';$('receiptTotal').textContent='';$('pageNo').textContent=''
 $('explain').textContent='';wall.clear()
 blankList();example=!data&&!cat;catalog=cat
 groups=cat?visualGroups(cat):classify(data||parse(sampleFiles()))
 testing=fixture
 if(example||testing){
  const word=['luna','river','nori','moss','aero','sol','mira','kai','echo','lumi','ren','ion','opal','zora','atlas','nova']
  groups.flat().forEach((u,i)=>u.username=word[i%16]+'_'+word[(i*7+Math.floor(i/16))%16]+Math.floor(i/256))
  previous={followers:[...groups[0].slice(32),...groups[1].slice(31),...groups[2].filter((u,i)=>i%7===0),...Array.from({length:13},(_,i)=>({id:String(88000+i),username:'mist_owl'+i}))]}
 }
 const [a,b,c]=groups.map(g=>g.length)
 $('mode').textContent=cat?'海量归档 · 抽样展示':example?'示例数据':testing?'测试数据':'临时预览'
 $('clear').hidden=example
 $('name').textContent=example?'@orbit_demo':testing?'@orbit_test':'我的关系星图'
 $('totals').innerHTML='粉丝 <b>'+(cat?cat.result['当前粉丝']:a+b).toLocaleString()+'</b>　·　关注 <b>'+(cat?cat.result['正在关注']:b+c).toLocaleString()+'</b>'
 $('demo').hidden=!(example||testing)
 sky.update(groups);view("gallery")
}
function clear(){
 cancel();$('upload').close();$('directory').close();currentFiles=null;display(null)
}
window.addEventListener('pagehide',clear)
window.addEventListener('pageshow',e=>{if(e.persisted)clear()})
$('clear').onclick=()=>{clear();notice('已清除导入数据，已恢复示例')}

$('reset').onclick=sky.reset
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
$('import').onclick=()=>$('upload').showModal()
for(const btn of document.querySelectorAll('.close'))btn.onclick=()=>btn.closest('dialog').close()
$('upload').onclose=cancel
$('directory').onclose=blankList
$('try').onclick=()=>{
 if(job)return
 display(parse(sampleFiles()),true)
 $('upload').close()
 notice('已载入测试归档 · 仅本页有效')
}
$('pick').onclick=()=>$('files').click()
$('files').onchange=async e=>{
 const files=[...e.target.files];e.target.value=''
 if(!files.length)return

 const info=$('progress')

 const task=job=new AbortController()
 $('pick').disabled=true;info.textContent='正在本机读取…'
 try{
  const bytes=files.reduce((s,f)=>s+f.size,0)
  if(bytes>16*1024*1024){
   const {bulkRun}=await import('./bulk.js')
   const cat=await bulkRun({current:files,progress:p=>{if(job===task)info.textContent='正在本机流式解析 '+p+'%'},signal:task.signal})
   if(job!==task||!$('upload').open)return
   currentFiles=files
   if(cat.used>20000){
    display(null,false,cat);$('upload').close()
    notice('已完成 '+cat.records.toLocaleString()+' 条 / '+Math.round(cat.ms)+' ms（'+cat.backend+' 内核）· 统计与导出按全量，视图为抽样')
   }else{
    const data=await readFiles(files,p=>{if(job===task)info.textContent='正在本机读取 '+p+'%'},task.signal)
    display(data);$('upload').close();notice('仅在本页展示，刷新后清除')
   }
  }else{
   const data=await readFiles(files,p=>{if(job===task)info.textContent='正在本机读取 '+p+'%'},task.signal)
   if(job!==task||!$('upload').open)return
   currentFiles=files
   display(data);$('upload').close();notice('仅在本页展示，刷新后清除')
  }
 }catch(err){if(job===task)info.textContent='读取失败：'+(err?.message||'请解压后同时选择 follower.js 和 following.js 及全部分卷')}
 finally{if(job===task){job=null;$('pick').disabled=false}}
}
function showNode(u,k){
 const el=$('detail'),img=new Image(),txt=document.createElement('div'),close=document.createElement('button')
 img.src=planetIcon(u.id);img.alt='';img.className='sigil'
 txt.textContent=u.username?'@'+u.username:'ID '+u.id
 const status=document.createElement('small')
 status.textContent=(u.username?u.id+' · ':'')+names[k]+' · '+(example||testing?'模拟账号':'归档账号')
 txt.append(status)
 close.textContent='×';close.onclick=sky.reset;close.title='返回全景'
 el.replaceChildren(img,txt)
 if(!example&&!testing){
  const link=document.createElement('a')
  link.href='https://x.com/i/user/'+u.id;link.target='_blank';link.rel='noreferrer';link.textContent='X ↗'
  el.append(link)
 }
 el.append(close);el.hidden=false
}
$('pause').onclick=()=>{$('pause').textContent=sky.pause()?'继续':'暂停'}
$('demo').onclick=()=>{
 if(!(example||testing)||!groups[0].length)return
 sky.transfer(u=>{
  groups[0]=groups[0].filter(n=>n!==u);groups[1].push(u)
  $('totals').innerHTML='粉丝 <b>'+(groups[0].length+groups[1].length).toLocaleString()+'</b>　·　关注 <b>'+(groups[1].length+groups[2].length).toLocaleString()+'</b>'
  if($('directory').open)$('directory').close()
 })
}
document.onkeydown=e=>{if(e.key==='Escape'&&!tutorial.open&&$('gallery').hidden&&$('printer').hidden&&!$('directory').open&&!$('upload').open)sky.reset()}
function openList(k){
 active=k;$('title').textContent=names[k]+' · '+groups[k].length
 $('hint').textContent='点击名单定位粒子 · 图标由 ID 生成'
 filter();$('directory').showModal()
}
labels.forEach((el,k)=>el.onclick=()=>openList(k))
function filter(){
 const q=$('search').value.trim().toLowerCase().replace(/^@/,'')
 matches=groups[active].filter(u=>u.id.includes(q)||(u.username||'').toLowerCase().includes(q))
 shown=0;$('rows').replaceChildren();more()
 if(!matches.length)$('rows').textContent='暂无匹配账号'
}
function planetIcon(id){
 let seed=2166136261
 for(const digit of id)seed=Math.imul(seed^digit.charCodeAt(0),16777619)
 function pick(items){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return items[Math.floor(seed/4294967296*items.length)]
 }
 const h=pick([188,214,246,265,335,14,36,157])
 const hair=pick(['#25243b','#63384a','#303754','#ad553e','#55448e','#164558'])
 const skin=pick(['#ffcca3','#e69c78','#b76e56','#ffdfbd','#db9066'])
 const bangs=pick(['M23 44Q22 4 53 10Q78 10 77 43Q60 40 53 25Q40 41 23 44','M23 43Q20 10 49 10Q81 10 77 44L68 32L65 36H48L44 28L42 36H30Z','M22 40Q12 24 29 20Q31 4 47 10Q62 1 69 15Q89 17 76 40Q52 20 22 40'])
 const glasses=pick([true,false,false])?'<g fill="none" stroke="#302843" stroke-width="2"><circle cx="40" cy="46" r="8"/><circle cx="60" cy="46" r="8"/><path d="M48 46h4"/></g>':''
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl('+h+',85%,81%)"/><stop offset="1" stop-color="hsl('+((h+40)%360)+',72%,48%)"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="50" cy="60" r="43" fill="white" opacity=".21"/><rect x="22" y="11" width="56" height="'+pick([46,68,79])+'" rx="25" fill="'+hair+'"/><path d="M9 104Q10 69 50 69T91 104" fill="hsl('+((h+165)%360)+',74%,59%)"/><g fill="'+skin+'"><rect x="42" y="60" width="16" height="18" rx="7"/><circle cx="26" cy="48" r="6"/><circle cx="74" cy="48" r="6"/><ellipse cx="50" cy="43" rx="24" ry="27"/></g><path fill="'+hair+'" d="'+bangs+'"/><g fill="#292539"><circle cx="40" cy="46" r="2.4"/><circle cx="60" cy="46" r="2.4"/></g>'+glasses+'<path d="M45 57q5 '+pick([3,7,10])+' 10 0" stroke="#823f43" stroke-width="2" stroke-linecap="round" fill="none"/></svg>'
 return 'data:image/svg+xml,'+encodeURIComponent(svg)
}
function more(){
 const frag=document.createDocumentFragment()
 for(const u of matches.slice(shown,shown+32)){
  const a=document.createElement('button');a.className='row'
  a.textContent=u.username?'@'+u.username:'ID '+u.id
  const img=new Image()
  img.alt='';img.className='sigil';img.src=planetIcon(u.id)
  a.prepend(img)
  a.onclick=()=>{$('directory').close();sky.locate(active,u.id)}
  frag.append(a)
 }
 $('rows').append(frag);shown+=32;$('more').hidden=shown>=matches.length
}
$('search').oninput=filter;$('more').onclick=more
display(null)

function label(u){return u.username?'@'+u.username:u.id}
async function copy(text){
 if(!text)return notice('没有可复制的账号')
 try{
  if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable')
  await navigator.clipboard.writeText(text)
  notice('已复制 '+text)
 }catch{
  let ok=false
  try{
   const ta=document.createElement('textarea')
   ta.value=text;ta.style.cssText='position:fixed;left:-9999px;top:0'
   document.body.append(ta);ta.select();ok=document.execCommand('copy');ta.remove()
  }catch{}
  if(ok)notice('已复制 '+text)
  else prompt('请手动复制',text)
 }
}
function current(){return groups[0].concat(groups[1])}
function rows(){return previous?changes(current(),previous):[]}
function view(which,requested,expand=false){
 const print=which==='print',photo=which==='gallery'
 document.body.classList.toggle('printing',print)
 document.body.classList.toggle('gallery',photo)
 $('gallery').hidden=!photo;$('printer').hidden=!print
 for(const id of ['wall','print','gallery'])$(id+'Tab').setAttribute('aria-pressed',String(which===id))
 if(print||photo)sky.dismiss()
 if(photo){
  $('photoName').textContent=$('name').textContent
  $('older').hidden=example
  $('caption').textContent=''
  wall.show(current(),rows(),expand,groups[2].length)
 }
 if(print){page=0;$('query').value='';channel=requested??6;receipt()}
}
$('galleryTab').onclick=()=>view('gallery')
$('wallTab').onclick=()=>view('wall')
$('printTab').onclick=()=>view('print')
let lesson=0
function openLesson(index){
 const panel=$('guideBody'),steps=$('guideSteps'),count=panel.children.length
 if(index<0)return
 if(index>=count)return $('tutorial').close()
 lesson=index
 for(let i=0;i<count;i++){
  panel.children[i].hidden=i!==index
  steps.children[i].setAttribute('aria-pressed',String(i===index))
 }
 panel.scrollTop=0
 $('guideCount').textContent=(index+1)+' / '+count
 $('guideBack').disabled=index===0
 $('guideNext').textContent=index===count-1?'完成':'下一步 →'
}
$('definitions').onclick=()=>{$('guideBtn').click();openLesson(3)}
$('baseline').onclick=()=>$('saveLocal').click()
$('aboutBtn').onclick=()=>$('about').showModal()
$('guideBtn').onclick=()=>{
 const steps=$('guideSteps')
 steps.replaceChildren()
 Array.from($('guideBody').children).forEach((section,i)=>{
  const b=document.createElement('button')
  b.textContent=section.dataset.step
  b.onclick=()=>openLesson(i)
  steps.append(b)
 })
 openLesson(0)
 $('tutorial').showModal()
}
$('guideBack').onclick=()=>openLesson(lesson-1)
$('guideNext').onclick=()=>openLesson(lesson+1)
function saveFile(file,name){
 const url=URL.createObjectURL(file),a=document.createElement('a')
 a.href=url;a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),1500)
}
$('saveLocal').onclick=async()=>{
 const data=groups
 const {zipSync,strToU8}=await import('./fflate.js')
 if(groups!==data)return
 let entries
 if(catalog){
  const json=(req,key)=>'window.YTD.'+key+'.part0 = ['+catalog.ids(req,0,0,LIST_CAP,LIST_CAP*21).trim().split('\n').filter(Boolean).map(id=>'{"accountId":"'+id+'"}').join(',')+']'
  entries={'data/follower.js':strToU8(json(1,'follower')),'data/following.js':strToU8(json(2,'following'))}
  notice('已导出快照（最多 '+LIST_CAP.toLocaleString()+' 条/类）')
 }else entries=Object.fromEntries(snapshotFiles(data).map(([key,v])=>[key,strToU8(v)]))
 saveFile(new Blob([zipSync(entries,{level:1})],{type:'application/zip'}),'orbit-'+(example||testing?'demo-':'')+new Date().toISOString().slice(0,10)+'.zip')
}
function category(i){return ['新增关注','不再关注','真爱粉','当前未回粉','当前粉丝','仍关注的流失账号','全部账号'][i]}
function allAccounts(){
 const accounts=new Map()
 const sets=previous?rows():[null,null,null,null,current()]
 sets[3]=groups[2]
 sets.forEach((users,k)=>{
  for(const u of users||[]){
   const existing=accounts.get(u.id)
   if(existing){
    existing.group=category(5)
    existing.username ||= u.username
   }else accounts.set(u.id,{...u,group:category(k)})
  }
 })
 return [...accounts.values()]
}
function list(i){
 if(catalog){
  const key=category(i)
  if(!MASKS[key])return []
  return idsOf(catalog,key,LIST_CAP).map(u=>Object.assign(u,{group:key}))
 }
 if(i===6)return allAccounts()
 if(i===3)return groups[2]
 if(i===4)return current()
 if(i===5)return lostFollowers(groups[2],previous)
 return rows()[i]
}
function exportCSV(parts){
 const lines=['group,accountId,username,profile']
 for(const [k,arr] of parts)for(const u of arr){
  lines.push([u.group||category(k),u.id,u.username||'','https://x.com/i/user/'+u.id].join(','))
 }
 saveFile(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),'orbit-'+(example||testing?'demo-':'')+category(parts[0][0])+'.csv')
}
$('csv').onclick=()=>exportCSV(catalog?[[6,list(6)]]:[[6,allAccounts()]])
function filtered(){
 const q=$('query').value.trim().toLowerCase().replace(/^@/,'')
 return list(channel).filter(u=>u.id.includes(q)||u.username.toLowerCase().includes(q))
}
function receipt(){
 const demo=example||testing,results=filtered()
 const pages=Math.max(1,Math.ceil(results.length/7))
 page=Math.max(0,Math.min(pages-1,page))
 $('prev').disabled=page===0;$('next').disabled=page===pages-1
 $('receiptName').textContent=$('name').textContent
 $('receiptTitle').textContent=category(channel)
 $('receiptTotal').textContent=(demo?'模拟数据':'本地归档')+'   /   '+results.length+' 个账号'+(catalog&&results.length>=LIST_CAP?' · 仅列前 '+LIST_CAP/10000+' 万':'')
 $('scopeTitle').textContent=demo?'示例 · 两次归档对比':previous||catalog?.result['新增关注']!==undefined?'两次归档对比':'当前关系 · 一份归档'
 $('firstRun').hidden=!!previous
 $('explain').textContent=[
  '上次没有、这次出现的粉丝，也可能是重新关注。',
  '上次是粉丝，这次名单里没有了。停用或缺少分卷也可能导致消失。',
  '两次都是你的粉丝，不要求互关。中间是否曾取关无法判断。',
  '你关注了对方，对方目前没关注你。对方可能从未关注过你。',
  '本次归档中关注你的所有人，包括与你互关的人。',
  '上次是你的粉丝，这次已不在名单里，而你还关注着对方。这些人也属于当前未回粉。',
  '未选择分类，显示全部去重账号。'
 ][channel]+(channel===6?'':' 再点已选分类可取消。')
 $('copyAll').textContent='复制 ID 列表 · '+results.length
 $('saveList').textContent='导出 CSV · '+results.length
 $('copyAll').disabled=$('saveList').disabled=!results.length
 $('compare').textContent=previous?'更换旧归档':'对比旧归档'
 $('compare').hidden=example;$('allOut').hidden=true
 $('channels').replaceChildren()
 for(const k of previous?[0,1,2,3,5]:[4,3]){
  const b=document.createElement('button');b.textContent=category(k);b.setAttribute('aria-pressed',String(channel===k))
  b.onclick=()=>{channel=channel===k?6:k;page=0;receipt()};$('channels').append(b)
 }
 const box=$('tickets');box.replaceChildren()
 for(const [i,u] of results.slice(page*7,page*7+7).entries()){
  const row=document.createElement('div'),b=document.createElement('button')
  b.textContent=String(page*7+i+1).padStart(3,'0')+'  '+([1,5].includes(channel)?u.id:label(u))
  b.onclick=()=>copy(u.id);row.append(b)
  if(!demo){
   const a=document.createElement('a');a.href='https://x.com/i/user/'+u.id;a.target='_blank';a.rel='noreferrer';a.textContent='↗';row.append(a)
  }
  box.append(row)
 }
 if(!results.length)box.textContent='没有符合条件的账号'
 $('pageNo').textContent='PAGE  '+String(page+1).padStart(2,'0')+'   /   '+String(pages).padStart(2,'0')
 const paper=$('paper')
 paper.getAnimations().forEach(a=>a.cancel())
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!$('query').value)paper.animate([{transform:'translateY(-100%)'},{transform:'translateY(0)'}],{duration:1100,easing:'steps(36,end)'})
 if(!$('query').value)$('printer').scrollTop=0
}
$('saveList').onclick=()=>exportCSV([[channel,filtered()]])
$('copyAll').onclick=()=>copy(filtered().map(u=>u.id).join('\n'))
$('query').oninput=()=>{page=0;receipt()}
$('prev').onclick=()=>{page--;receipt()}
$('next').onclick=()=>{page++;receipt()}
$('reprint').onclick=receipt
$('older').onclick=$('compare').onclick=()=>$('old').click()
$('old').onchange=async e=>{
 const files=[...e.target.files];e.target.value=''
 if(!files.length)return
 if(catalog){
  const task=comparisonJob=new AbortController()
  $('compare').disabled=$('older').disabled=true
  try{
   const {bulkRun}=await import('./bulk.js')
   const cat=await bulkRun({current:currentFiles,old:files,signal:task.signal})
   if(task!==comparisonJob)return
   display(null,false,cat)
   notice('对比完成 · '+cat.records.toLocaleString()+' 条 / '+Math.round(cat.ms)+' ms')
  }catch(err){if(task===comparisonJob)notice('对比失败：'+(err?.message||'请检查旧归档'))}
  finally{if(task===comparisonJob){comparisonJob=null;$('compare').disabled=$('older').disabled=false}}
  return
 }
 const task=comparisonJob=new AbortController()
 $('compare').disabled=$('older').disabled=true
 try{
  const data=await readFiles(files,()=>{},task.signal)
  if(task!==comparisonJob)return
  if(testing&&!data.followers.every(u=>u.id.startsWith('9100000')||/^880[01][0-9]$/.test(u.id)))return notice('请先导入真实的本次归档，再选择旧归档')
  const known=new Map(groups.flat().map(u=>[u.id,u.username]))
  if(testing)for(const u of data.followers)u.username=known.get(u.id)||u.username||'mist_owl'+u.id.slice(-2)
  previous={followers:data.followers}
  if(!$('gallery').hidden)view('gallery',0,true)
  else view('print',1)
 }catch{if(task===comparisonJob)notice('请选择旧 ZIP，或旧版 follower.js 和 following.js 及全部分卷')}
 finally{if(task===comparisonJob){comparisonJob=null;$('compare').disabled=$('older').disabled=false}}
}


