const $=id=>document.getElementById(id)
const titles=['新增关注','不再关注','真爱粉']
export function gallery(icon,copy,ticket){
 const stage=$('stage'),film=$('film'),lanes=$('lanes')
 let data=[],people=[],cells=[],offset=0,flat=false,blend=0,stop=false,drag,prev=0
 let w,h,sz,N,columns=[],sign=-1,moved=false
 const slots=new Map(),iconCache=new Map()
 const cachedIcon=id=>{
  let uri=iconCache.get(id)
  if(!uri){uri=icon(id);if(iconCache.size>4000)iconCache.clear();iconCache.set(id,uri)}
  return uri
 }
 function resize(){
  const nw=stage.clientWidth,nh=stage.clientHeight
  const nsz=Math.max(36,Math.min(nw<600?nw/4.1:nw/7.9,nh/4.05,170))
  const nn=Math.ceil(nw/nsz/2)+3
  if(nw===w&&nh===h&&nsz===sz&&nn===N)return
  w=nw;h=nh;sz=nsz;N=nn
  stage.style.setProperty('--tile',sz+'px')
  film.style.perspective=Math.round(w*1.5)+'px'
  film.style.setProperty('--s',Math.floor(sz*.92)+'px')
  // 复用原有单元格，避免 resize / 全屏切换时整片销毁、图片重新解码造成闪屏
  const keep=new Set()
  for(let row=0;row<3;row++)for(let i=-N;i<=N;i++){
   const key=row+':'+i;keep.add(key)
   if(slots.has(key))continue
   const btn=document.createElement('button'),img=new Image(),name=document.createElement('span')
   btn.dataset.row=row;btn.className='photo';img.draggable=false;img.alt='';btn.append(img,name);film.append(btn)
   const cell={i,row,btn,img,name}
   btn.onclick=()=>{const ok=!moved;moved=false;if(ok&&cell.u)copy(cell.u.username?'@'+cell.u.username:cell.u.id)}
   slots.set(key,cell)
  }
  for(const [key,cell] of slots)if(!keep.has(key)){cell.btn.remove();slots.delete(key)}
  cells=[...slots.values()]
 }
 function paint(ms){
  requestAnimationFrame(paint)
  const dt=Math.min(.07,(ms-prev)/1000);prev=ms
  if($('gallery').hidden||document.hidden||(!people.length&&!flat))return
  if(!stop&&!drag&&!document.querySelector('dialog[open]'))offset+=dt*(flat?.72:.4)
  blend+=Math.sign(+flat-blend)*Math.min(Math.abs(+flat-blend),dt*1.05)
  const f=blend*blend*(3-2*blend),radius=w*.47
  for(const cell of cells){
   const {row,i,btn,img,name}=cell
   const list=flat?data[row]:columns[row]
   if(!list.length){btn.hidden=true;continue}
   const scroll=(row===1?1:-1)*offset+row*.035
   const index=i-Math.floor(scroll)
   const u=list[(index%list.length+list.length)%list.length]
   const dx=(list.length===1?i:i+scroll-Math.floor(scroll))*sz
   const a=dx/radius
   const x=(1-f)*radius*Math.sin(a)+f*dx,z=(1-f)*radius*(1-Math.cos(a))
   const y=(row-1)*sz+(1-f)*(z*.61-sz*.48)
   btn.hidden=Math.abs(dx)>w*.68+sz||dx < -sz*list.length/2||dx >= sz*list.length/2
   if(btn.hidden)continue
   const departed=flat&&row===1
   if(cell.u!==u||cell.departed!==departed){
    cell.u=u;cell.departed=departed
    btn.className=departed?'photo departed':'photo'
    img.hidden=departed
    if(departed)img.removeAttribute('src')
    else{
     const src=cachedIcon(u.id)
     if(img.src!==src)img.src=src
    }
    name.textContent=departed?u.id.match(/.{1,8}/g).join('\n'):u.username?'@'+u.username:'…'+u.id.slice(-7)
    name.style.fontSize=Math.max(8,Math.min(14,departed?sz*.134:sz*1.38/name.textContent.length))+'px'
    const handle=u.username?'@'+u.username:'ID '+u.id
    btn.title='点击复制 '+handle
    btn.setAttribute('aria-label',btn.title)
   }
   btn.style.transform='translate3d('+x+'px,'+y+'px,'+z+'px) rotateY('+(-a*(1-f))+'rad) rotateX('+((1-f)*.105)+'rad)'
  }
 }
 function mode(value,animate=true){
  if(animate&&flat!==value&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   for(const {btn,row,i} of cells){
    btn.animate([{opacity:1,scale:'1'},{opacity:.76,scale:'.94',offset:.3},{opacity:1,scale:'1'}],{duration:420,delay:Math.abs(i)*10+row*25,easing:'ease-out'})
   }
  }
  flat=value;lanes.hidden=!value;$('flatten').textContent=value?'收回环形':'展开对比'
  $('caption').textContent=value?'点行标签打印名单 · 点卡片复制 @名字或 ID':'拖动旋转 · 点击插画复制 @名字或 ID'
  film.classList.toggle('flat',value)
 }
 $('flatten').onclick=()=>{if(!flat&&!data.length){$('old').click();return}mode(!flat)}

 $('spin').onclick=()=>{$('spin').textContent=(stop=!stop)?'继续':'暂停'}
 stage.onpointerdown=e=>{
  sign=e.target.closest('.photo')?.dataset.row==='1'?1:-1; moved=false;drag={x:e.x,off:offset,id:e.pointerId}
 }
 stage.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  if(Math.abs(e.x-drag.x)>4){stage.setPointerCapture(e.pointerId);moved=true;offset=drag.off+sign*(e.x-drag.x)/sz}
 }
 stage.onpointerup=stage.onpointercancel=stage.onpointerleave=()=>drag=null
 stage.onkeydown=e=>{if(e.key==='Enter')moved=false}
 let resizeQueued=false
 window.addEventListener('resize',()=>{
  if($('gallery').hidden||resizeQueued)return
  resizeQueued=true
  requestAnimationFrame(()=>{resizeQueued=false;resize()})
 })
 requestAnimationFrame(paint)
 return {
  show(current,rows,expand,isOut=0){
   columns=[0,1,2].map(r=>current.filter((_,i)=>i%3===r))
   people=current;data=rows
   lanes.replaceChildren()
   rows.forEach((row,i)=>{
    const b=document.createElement('button');b.textContent=(i===1?'':'← ')+titles[i]+' '+row.length+(i===1?' →':'')
    b.onclick=()=>ticket(i);lanes.append(b)
   })
   $('flatten').hidden=!rows.length
   $('saveLocal').classList.toggle('firstSave',!rows.length)
   $('older').textContent=rows.length?'更换旧归档':'对比旧归档'
   $('stats').textContent=rows.length?'新增 '+rows[0].length+'　 /　 消失 '+rows[1].length+'　 /　 真爱粉 '+rows[2].length:'粉丝 '+people.length+'　·　当前未回粉 '+isOut
   mode((expand||!people.length)&&!!rows.length,false);resize()
   if(!rows.length)$('caption').textContent='首次使用？先导出快照，下次用它对比新增和流失。'
   if(!people.length&&!rows.length)$('caption').textContent='本次没有粉丝记录，仍可导出快照供下次对比'
  },
  clear(){
   columns=[];people=[];data=[];cells=[];drag=null;flat=false;offset=blend=0;stop=false;$('spin').textContent='暂停'
   film.replaceChildren();slots.clear();lanes.replaceChildren()
  }
 }
}

