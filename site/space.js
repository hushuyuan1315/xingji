import {Vector3,Matrix4,Euler} from './math.js'
const tau=Math.PI*2,clamp=x=>Math.min(1,Math.max(0,x)),mix=(a,b,f)=>a+(b-a)*f
let seed=274
const rand=()=>((seed=seed*16807%2147483647)/2147483647)
const colors=['#50bbff','#ffa763','#ac86ff']
function haze(c,x,y,r,col){
 const g=c.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00')
 c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
}
function backdrop(w,h){
 const saved=seed;seed=274 // 固定背景随机序列，resize / 全屏切换时星空图案不跳变
 const bg=document.createElement('canvas')
 bg.width=w;bg.height=h
 const c=bg.getContext('2d')
 c.fillStyle='#030611';c.fillRect(0,0,w,h)
 haze(c,w*.16,h*.44,w*.49,'#0f427058');haze(c,w*.77,h*.56,w*.46,'#38266150')
 for(let j=0;j<190;j++){
  const x=rand()*w,y=h*.65-.28*h*x/w+(rand()+rand()-1)*h*.29
  haze(c,x,y,rand()*w*.11+25,x<w*.52?'#408ec70c':'#996aab0c')
 }
 for(let j=0;j<w*h/380;j++){
  const x=rand()*w,y=rand()*h,a=rand()**5
  c.fillStyle='rgba(214,230,255,'+(.16+.78*a)+')'
  c.beginPath();c.arc(x,y,.25+a*.9,0,tau);c.fill()
  if(a>.93){
   haze(c,x,y,6,'#83b6ff64')
   if(a>.99){c.fillRect(x-5,y,10,.5);c.fillRect(x,y-5,.5,10)}
  }
 }
 seed=saved
 return bg
}
const $=id=>document.getElementById(id)
function sprite(color){
 const el=document.createElement('canvas');el.width=el.height=96
 const c=el.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48)
 for(const [d,v] of [[0,'white'],[.115,'#ffffff'],[.19,color],[.23,color+'bb'],[.4,color+'44'],[1,color+'00']])g.addColorStop(d,v)
 c.fillStyle=g;c.fillRect(0,0,96,96);return el
}
const sprites=colors.map(sprite)
function dot(c,k,x,y,s){
 c.drawImage(sprites[k],x-5*s,y-5*s,10*s,10*s)
}
function shell(users,k){
 const pts=users.map((u,i)=>{
  const h=1-2*(i+.5)/users.length,a=i*2.39996323+k,rad=Math.sqrt(1-h*h)
  const origin=new Vector3(rad*Math.sin(a),h,rad*Math.cos(a))
  const jitter=.76/Math.sqrt(users.length)
  origin.add(new Vector3(rand()-.5,rand()-.5,rand()-.5).multiplyScalar(jitter)).normalize()
  return {u,k,origin,v:new Vector3(),phase:rand()*tau,weight:.65+rand()**3*.92,edges:[]}
 })
 // Neighbouring Fibonacci spirals form short links in 3D, even at the poles.
 const max=4.65/Math.sqrt(users.length)
 for(let i=0;i<pts.length;i++){
  const p=pts[i]
  for(let a=1,b=2;i+a<pts.length&&a<Math.sqrt(pts.length)*2;[a,b]=[b,a+b]){
   const q=pts[i+a]
   if(p.origin.distanceTo(q.origin)<max)p.edges.push(q)
  }
 }
 return pts
}
function bridge(c,a,b,t){
 if(!a.points.length||!b.points.length)return
 const len=Math.hypot(b.x-a.x,b.y-a.y)
 if(len<2)return
 c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
 const g=c.createLinearGradient(a.r*.6,0,len-b.r*.6,0)
 g.addColorStop(0,colors[a.k]);g.addColorStop(.52,'#caddff');g.addColorStop(1,colors[b.k])
 c.strokeStyle=g;c.lineWidth=.68
 const amp=Math.min(a.r,b.r)*.31
 for(let j=0;j<20;j++){
  const track=p=>amp*Math.sin(p*tau+t*.46+j*.094)*(j%2?1:-1)*(.25+Math.abs(p-.5)*2)
  c.globalAlpha=.19;c.beginPath()
  for(let i=0;i<=70;i++){const p=i/70;c.lineTo(p*len,track(p))}
  c.stroke()
  const p=(t*.09+j*.618)%1
  c.globalAlpha=.8;dot(c,p<.5?a.k:b.k,p*len,track(p),j%4?1:2.1)
 }
 c.restore()
}
const dust=Array.from({length:680},()=>[rand()*tau,1.12+rand()**2*.39,rand()**3])
function stream(c,p,t,front){
 const {x,y,k,r}=p
 c.save();c.translate(x,y);c.rotate([-.46,-.29,.39][k])
 c.strokeStyle=colors[k];c.fillStyle=colors[k]
 for(let i=0;i<5;i++){
  c.globalAlpha=i===1?.53:.2
  c.lineWidth=i===1?1:.55;c.beginPath()
  c.ellipse(0,0,r*(1.15+i*.082),r*(.18+i*.027),.018*i,front?0:Math.PI,front?Math.PI:tau);c.stroke()
 }
 for(const [a,f,d] of dust){
  const u=a+t*.21/f
  if((Math.sin(u)>0)!==front)continue
  const px=r*f*Math.cos(u),py=r*(.22+(f-1.12)*.22)*Math.sin(u)+px*.032
  c.globalAlpha=.18+d*.8;c.fillRect(px,py,.65+d,.65+d)
 }
 for(let i=0;i<3;i++){
  const u=t*(.33+i*.05)+i*2+k
  if((Math.sin(u)>0)!==front)continue
  for(let j=0;j<26;j++){
   const a=u-j*.008
   c.globalAlpha=(1-j/26)**2
   dot(c,k,Math.cos(a)*r*1.34,Math.sin(a)*r*.24,j===0?2.6:1)
  }
 }
 c.restore()
}
const bound=(x,a,b)=>Math.min(b,Math.max(x,a))
export function scene(canvas,labels,onSelect){
 const c=canvas.getContext('2d'),stars=colors.map((_,k)=>({k,points:[],mat:new Matrix4(),spin:0,tilt:0,zoom:1}))
 let w,h,d,bg,base,third=false,drag,hover,selected,focus,paused=false,flight,t=0,last=0,cam=1,panX=0,panY=0
 const live=()=>stars.slice(0,third?3:2)
 function dismiss(){
  selected=hover=focus=null;$('summary').hidden=false;$('detail').hidden=true;$('detail').replaceChildren()
 }
 function arrange(){
  dismiss();cam=1;panX=panY=0;drag=null
  const small=w<610&&h>w
  base=small?Math.min(w*.234,h*.113):Math.min(w*.169,h*.20)
  const layout=small?(third?[[.255,.333],[.647,.522],[.25,.714]]:[[.297,.342],[.653,.642]]):third?[[.17,.46],[.508,.49],[.839,.45]]:[[.245,.49],[.735,.49]]
  stars.forEach((p,i)=>{
   const [x,y]=layout[i]||[.85,.42]
   Object.assign(p,{cx:w*x,cy:h*y,zoom:1,spin:i*.42,tilt:.25,r:0})
  })
  labels[2].hidden=!third
 }
 function resize(){
  const nw=innerWidth,nh=innerHeight,nd=Math.min(devicePixelRatio,2)
  if(nw===w&&nh===h&&nd===d)return
  w=nw;h=nh;d=nd
  canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);c.setTransform(d,0,0,d,0,0)
  bg=backdrop(w,h);arrange()
  c.drawImage(bg,0,0,w,h) // 设定 canvas 尺寸会立刻清空画布，同步铺底避免空帧闪屏
 }
 function frame(dt){
  const bodies=live(),max=Math.max(1,...bodies.map(p=>p.points.length))
  if(drag?.moved&&drag.p&&!drag.rotate){
   const edge=(x,v)=>clamp((x-v+40)/40)-clamp((40-x)/40)
   const dx=edge(drag.px,w)*dt*520,dy=edge(drag.py,h)*dt*520
   panX-=dx;panY-=dy;drag.p.cx+=dx/cam;drag.p.cy+=dy/cam
  }
  for(const p of bodies){
   p.radius=base*p.zoom*(.55+.5*Math.sqrt(p.points.length/max))
   if(!paused&&!flight&&hover?.k!==p.k&&drag?.p!==p&&selected?.k!==p.k)p.spin+=dt*(.205+p.k*.035)
   if(focus?.k===p.k){
    const v=focus.origin
    const diff=-Math.atan2(v.x,v.z)-p.spin
    p.spin+=Math.atan2(Math.sin(diff),Math.cos(diff))*Math.min(1,dt*6)
    p.tilt=mix(p.tilt,Math.asin(bound(v.y,-1,1)),Math.min(1,dt*6))
   }
  }
  for(let pass=0;pass<7;pass++)for(const a of bodies)for(const b of bodies){
   if(a.k>=b.k)continue
   const p=drag?.p===a||focus?.k===b.k?a:b,q=p===a?b:a
   const dx=p.cx-q.cx,dy=p.cy-q.cy,limit=(a.radius+b.radius)*1.17+8
   if(Math.hypot(dx,dy)<limit){
    const theta=Math.atan2(dy,dx);p.cx=q.cx+Math.cos(theta)*limit;p.cy=q.cy+Math.sin(theta)*limit
   }
  }
  if(flight){
   const a=stars[0],b=stars[1],f=clamp(dt*6)
   const margin=Math.max(a.radius,b.radius)*1.35
   const zoom=Math.min(w*.92/(Math.abs(a.cx-b.cx)+2*margin),h*.68/(Math.abs(a.cy-b.cy)+2*margin))
   cam=mix(cam,zoom,f)
   panX=mix(panX,w/2-(a.cx+b.cx)*zoom/2,f)
   panY=mix(panY,h*.46-(a.cy+b.cy)*zoom/2,f)
  }
  if(focus){
   const p=stars[focus.k],f=clamp(dt*5)
   cam=mix(cam,Math.min(w*.32,h*.24)/p.radius,f)
   panX=mix(panX,w*.5-p.cx*cam,f);panY=mix(panY,h*.435-p.cy*cam,f)
  }
  for(const p of bodies){
   p.x=p.cx*cam+panX+(focus?0:Math.cos(t*.46+p.k*3)*base*.045);p.y=p.cy*cam+panY+(focus?0:Math.sin(t*.69+p.k*2)*base*.078);p.r=p.radius*cam
   p.mat.makeRotationFromEuler(new Euler(p.tilt,p.spin,0,'XYZ'))
   const len=p.points.length
   for(const node of p.points){
    const v=node.v.copy(node.origin).applyMatrix4(p.mat)
    const ratio=1+.017*Math.sin(t*1.2+node.phase)
    node.x=p.x+p.r*v.x*ratio;node.y=p.y+p.r*v.y*ratio
    node.s=bound(p.r/Math.sqrt(len)*.44,.66,8)*node.weight*(.84+.31*v.z)
   }
  }
 }
 function paintStar(p){
  const {x,y,k,r,points}=p,el=labels[k]
  el.style.left=x+'px';el.style.top=y+r+Math.max(10,r*.19)+'px'
  el.hidden=!!flight||!!focus||y+r>h-123||x<25||x>w-25
  if(x+r*1.6<0||x-r*1.6>w||y+r*1.6<0||y-r*1.6>h)return
  c.save()
  if(!points.length){
   c.strokeStyle=colors[k]+'66';c.setLineDash([2,6]);c.beginPath();c.arc(x,y,r,0,tau);c.stroke();c.restore();return
  }
  stream(c,p,t,false)
  haze(c,x,y,r*1.85,colors[k]+'50')
  c.globalCompositeOperation='lighter'
  c.strokeStyle=colors[k];c.lineWidth=.65
  for(const front of [false,true]){
   c.globalAlpha=front?.29:.08;c.beginPath()
   for(const n of points){
    if((n.v.z>=0)!==front)continue
    for(const q of n.edges){c.moveTo(n.x,n.y);c.lineTo(q.x,q.y)}
   }
   c.stroke()
   for(const n of points){
    if((n.v.z>=0)!==front||n===flight?.source||n===flight?.node)continue
    c.globalAlpha=(front?.79+.17*n.v.z:.24)*(.87+.13*Math.sin(t*2+n.phase))
    dot(c,k,n.x,n.y,n.s)
   }
  }
  c.restore();stream(c,p,t,true)
 }
 const tags=[]
 function drawNames(p){
  if(flight||p.r<36)return
  const max=Math.min(19,Math.max(3,Math.floor(p.r/14)))
  const {points}=p
  if(!points.length)return
  c.save()
  const fs=bound(p.r*.088,11,15)
  c.font='600 '+fs+'px system-ui'
  const cap=Math.min(120,points.length)
  let drawn=0
  for(let i=0;i<cap&&drawn<max;i++){
   const n=points[(Math.floor((i*.61803398875%1)*points.length)+Math.floor(t/12))%points.length]
   if(n.v.z<.34||n===selected)continue
   const text=n.u.username?'@'+n.u.username:'…'+n.u.id.slice(-7)
   const width=c.measureText(text).width+16,height=fs+10
   const x=n.x-width/2,y=n.y-height/2
   if(x<4||x+width>w-4||y<80||y+height>h-86)continue
   if(tags.some(q=>Math.abs(q.n.x-n.x)<(width+q.width)/2+4&&Math.abs(q.n.y-n.y)<height+7))continue
   tags.push({n,x,y,width,height});drawn++
   c.fillStyle='#050e20db';c.strokeStyle=colors[p.k]+'a0';c.lineWidth=.8
   c.beginPath();c.roundRect(x,y,width,height,height/2);c.fill();c.stroke()
   c.fillStyle='#fff';c.fillText(text,x+8,y+fs+3)
  }
  c.restore()
 }
 function tagAt(e){return tags.find(q=>e.x>=q.x&&e.x<=q.x+q.width&&e.y>=q.y&&e.y<=q.y+q.height)?.n}
 function highlight(n){
  c.save();c.strokeStyle=colors[n.k];c.lineWidth=1.3
  for(const q of n.edges){c.beginPath();c.moveTo(n.x,n.y);c.lineTo(q.x,q.y);c.stroke()}
  const s=Math.max(9,n.s*1.8)
  dot(c,n.k,n.x,n.y,s*.64)
  c.beginPath();c.arc(n.x,n.y,s+4+Math.sin(4*t)*2,0,tau);c.stroke()
  if(!selected){
   const text=n.u.username?'@'+n.u.username:'ID '+n.u.id
   c.font='13px monospace';const width=c.measureText(text).width+22
   const x=bound(n.x-width/2,6,w-width-6),y=n.y>65?n.y-56:n.y+20
   c.fillStyle='#060f20ef';c.beginPath();c.roundRect(x,y,width,30,9);c.fill();c.stroke()
   c.fillStyle='white';c.fillText(text,x+11,y+20)
  }
  c.restore()
 }
 function animate(ms){
  requestAnimationFrame(animate)
  const dt=Math.min(.06,(ms-last)/1000);last=ms
  if(document.hidden||!$('printer').hidden||!$('gallery').hidden||document.querySelector('dialog[open]'))return
  if(!paused)t+=dt
  frame(dt)
  c.drawImage(bg,0,0,w,h)
  bridge(c,stars[0],stars[1],t)
  if(third)bridge(c,stars[1],stars[2],t)
  for(const p of live())paintStar(p)
  tags.length=0;for(const p of live())drawNames(p)
  if(flight)travel(ms)
  else if(selected||hover)highlight(selected||hover)
 }
 function starAt(e){return stars[tagAt(e)?.k]||live().find(p=>Math.hypot(p.x-e.x,p.y-e.y)<p.r*1.09+5)}
 function nearest(p,e){
  let best,score=Infinity
  for(const n of p.points){
   const d=Math.hypot(n.x-e.x,n.y-e.y)+(n.v.z<0?5:0)
   if(d<score){best=n;score=d}
  }
  return best
 }
 function lock(n){
  if(!n||flight)return
  selected=focus=n;hover=null;$('summary').hidden=true;onSelect(n.u,n.k)
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onpointerdown=e=>{
  if(drag||flight)return
  const p=starAt(e)
  canvas.setPointerCapture(e.pointerId)
  drag={p,id:e.pointerId,x:e.x,y:e.y,px:e.x,py:e.y,rotate:e.button===2||e.shiftKey||!!focus,node:tagAt(e)||p&&nearest(p,e)}
 }
 canvas.onpointermove=e=>{
  if(flight)return
  if(!drag){
   const p=starAt(e)
   hover=tagAt(e)||p&&nearest(p,e)
   canvas.style.cursor=p?'crosshair':'grab';return
  }
  if(drag.id!==e.pointerId)return
  const {p,x,y,px,py,rotate}=drag
  if(Math.hypot(x-e.x,y-e.y)>4)drag.moved=true
  if(!drag.moved)return
  if(selected)dismiss()
  const dx=e.x-px,dy=e.y-py
  if(!p){panX+=dx;panY+=dy}
  else if(rotate){p.spin+=dx/p.r;p.tilt-=dy/p.r}
  else{p.cx+=dx/cam;p.cy+=dy/cam}
  drag.px=e.x;drag.py=e.y
 }
 canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  if(!drag.moved&&e.button===0){if(drag.node)lock(drag.node);else if(selected)arrange()}
  drag=null
 }
 canvas.onpointerleave=()=>hover=null
 canvas.onpointercancel=canvas.onlostpointercapture=()=>drag=null
 canvas.onwheel=e=>{
  e.preventDefault();if(flight)return
  const p=starAt(e),f=Math.exp(bound(-e.deltaY*.0013,-.5,.5))
  dismiss()
  if(p&&!e.shiftKey)p.zoom=bound(p.zoom*f,.2,12)
  else{
   const old=cam;cam=bound(old*f,.0001,30)
   panX=e.x-(e.x-panX)*cam/old;panY=e.y-(e.y-panY)*cam/old
  }
 }
 function travel(ms){
  const {node,source,time,done}=flight
  const f=clamp((ms-time-650)/3200),v=Math.sin(f*Math.PI)**2
  const point=u=>{
   const s=u*u*(3-2*u),a=Math.sin(u*Math.PI)**2
   return [mix(mix(source.x,node.x,s),w/2,a),mix(mix(source.y,node.y,s),h*.4,a)]
  }
  c.save();c.fillStyle='rgba(1,5,16,'+v*.82+')';c.fillRect(0,0,w,h)
  for(let i=70;i>=0;i--){
   const [x,y]=point(Math.max(0,f-i*.005));c.globalAlpha=(1-i/70)*.65
   dot(c,1,x,y,2+v*4)
  }
  const [x,y]=point(f)
  c.globalAlpha=v*.8
  for(let i=0;i<105;i++){
   const a=i*2.4,r=56+((i*.618+f*2.7)%1)**3*w
   c.strokeStyle=i%2?'#ffb771':'#74d8ff'
   c.beginPath();c.moveTo(x+r*Math.cos(a),y+r*Math.sin(a));c.lineTo(x+r*1.12*Math.cos(a),y+r*1.12*Math.sin(a));c.stroke()
  }
  c.globalAlpha=1;dot(c,1,x,y,node.s+v*12)
  c.globalAlpha=v;c.textAlign='center';c.fillStyle='white';c.font='bold 17px monospace'
  c.fillText(node.u.username?'@'+node.u.username:'ID '+node.u.id,x,y+60,w*.85);c.font='15px system-ui';c.fillStyle=colors[1]
  c.fillText('模拟回关  ·  飞往互关星',x,y+88)
  c.restore()
  if(f>=1){flight=null;done()}
 }
 let resizeQueued=false
 window.addEventListener('resize',()=>{
  if(resizeQueued)return
  resizeQueued=true
  requestAnimationFrame(()=>{resizeQueued=false;resize()})
 })
 resize();requestAnimationFrame(animate)
 return {
  update(groups){
   tags.length=0
   flight=null
   stars.forEach((p,k)=>{
    p.points=shell(k<2?groups[k]:[],k)
    labels[k].innerHTML=['待回关','互相关注','未回粉'][k]+'<b>'+groups[k].length.toLocaleString()+'</b>'
   })
   arrange()
  },
  reset:arrange,dismiss,
  locate(k,id){lock(stars[k].points.find(n=>n.u.id===id))},
  pause(){return paused=!paused},
  toggle(){third=!third;arrange();return third},
  transfer(done){
   if(flight||!stars[0].points.length)return
   const source=selected?.k===0?selected:stars[0].points.find(n=>n.v.z>.7)||stars[0].points[0]
   dismiss();$('summary').hidden=true
   const a=stars[0],b=stars[1]
   const node={...source,k:1,v:new Vector3(),origin:new Vector3().randomDirection(),edges:[]}
   b.points.push(node)
   flight={node,source,time:performance.now(),done:()=>{
    a.points=a.points.filter(n=>n!==source)
    for(const n of a.points)n.edges=n.edges.filter(q=>q!==source)
    node.edges=b.points.filter(n=>n!==node).sort((l,r)=>node.origin.distanceTo(l.origin)-node.origin.distanceTo(r.origin)).slice(0,4)
    labels[0].querySelector('b').textContent=a.points.length.toLocaleString()
    labels[1].querySelector('b').textContent=b.points.length.toLocaleString()
    done(source.u)
    lock(node)
   }}
  }
 }
}
