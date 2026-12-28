export function draw(canvas,s,counts,compact){
 const c=canvas.getContext('2d',{willReadFrequently:true}),W=compact?1100:1800,H=compact?1110:840
 canvas.width=W;canvas.height=H
 let seed=73
 const random=()=>((seed=seed*16807%2147483647)/2147483647)
 const ink='#103559',cream='#fff5d9'
 function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function path(d,color){c.fillStyle=color;c.fill(new Path2D(d))}
 function circle(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
 function text(value,x,y,size,color=ink,weight=600,width=800){
 c.fillStyle=color;c.font=weight+' '+size+'px Arial,"Microsoft YaHei",sans-serif';c.fillText(value,x,y,width)
 }
 const sky=c.createLinearGradient(0,0,0,H)
 sky.addColorStop(0,'#97d0e6');sky.addColorStop(.47,'#ffebc8');sky.addColorStop(1,'#ffcf92')
 rect(0,0,W,H,sky)
 c.save()
 if(compact)c.translate(-670,290)
 circle(1315,319,152,'#ff7953')
 for(let j=0;j<18;j++){
 const x=790+random()*1020,y=40+random()*360
 rect(x,y,random()*219+50,random()*5+1,'#fff7df88')
 }
 for(const [x,y,k] of [[1010,210,1],[1110,163,.68],[956,156,.46],[1175,248,.54],[1720,134,.5]]){
 c.save();c.translate(x,compact?y+70:y);c.scale(k,k);path('M-42 -11Q-11 -13 0 1Q13 -17 45 -14Q16 -9 0 10Q-18 -5 -42 -11',ink);c.restore()
 }
 path('M0 490L755 373 815 399 893 375 976 415 1050 402 1126 445 1240 458 1360 463 1440 437 1650 352 1800 381V550H0Z','#719db4')
 rect(0,472,1800,400,'#3589ad')
 for(let j=0;j<680;j++){
 const x=random()*1800,y=472+random()*220
 rect(x,y,8+random()*85,random()*4+1,Math.abs(x-1280)<random()*165?'#ffdc92':random()<.5?'#80c7ce':'#175889')
 }
 for(const [x,y,k] of [[1050,517,.95],[955,539,.55]]){
 c.save();c.translate(x,y);c.scale(k,k);path('M-31 0H34L23 10H-22Z',ink);path('M-24 -6L5 -73V-6Z M11 -57L29 -6H11Z',cream);c.restore()
 }
 path('M1140 655L1220 600 1300 567 1390 518 1445 466 1515 448 1590 453 1710 411 1800 386V780H990Z','#13537a')
 path('M1280 643L1420 543 1500 526 1560 475 1680 483 1800 400V799H1160Z',ink)
 path('M1380 529L1450 464 1521 447 1590 452 1681 420 1760 416 1585 476 1505 484Z','#5c927e')
 c.save();c.translate(1530,457)
 path('M-49 0L-25 -230H25L49 0Z',cream)
 path('M-33 -159H33L39 -100H-39Z','#ef5636')
 path('M9 -230H25L49 0H12Z','#163c5c44')
 rect(-41,-237,82,12,ink);rect(-25,-286,50,49,ink);rect(-17,-279,34,34,'#ffce69')
 path('M-41 -286L0 -318 41 -286Z','#da4327');rect(-2,-337,4,25,ink)
 rect(-9,-38,18,38,ink);rect(-6,-202,12,18,ink)
 rect(45,-55,90,55,cream);path('M33 -53L57 -82H121L147 -53Z','#e85c34')
 rect(65,-35,17,17,ink);rect(98,-35,17,17,ink)
 c.restore()
 for(let j=0;j<64;j++){
 const x=1580+random()*250,y=510-(x-1580)*.24+random()*60
 c.save();c.translate(x,y);c.scale(.4+random(),.4+random());path('M0 -95L-13 -55H-8L-22 -20H-15L-27 0H27L15 -20H22L8 -55H13Z',ink);c.restore()
 }
 c.restore()
 const wash=c.createLinearGradient(0,0,compact?0:1180,compact?640:0)
 wash.addColorStop(0,'#fff6e2');wash.addColorStop(.5,'#fff6e2');wash.addColorStop(1,'#fff6e200')
 rect(0,0,W,H,wash)
 const bottom=H-195
 rect(0,bottom,W,195,ink)
 for(let i=0;i<26000;i++)rect(random()*W,random()*H,1.6,1.6,random()<.5?'#18314110':'#ffffff27')
 const x=compact?55:85
 c.save();c.translate(x+18,64);c.scale(1.125,1.125)
 c.strokeStyle=ink;c.lineWidth=1.6;c.beginPath();c.ellipse(0,0,13,6.5,-28*Math.PI/180,0,Math.PI*2);c.stroke()
 c.fillStyle=ink;c.beginPath();c.moveTo(0,-6.5);c.lineTo(1.5,-1.5);c.lineTo(6.5,0);c.lineTo(1.5,1.5);c.lineTo(0,6.5);c.lineTo(-1.5,1.5);c.lineTo(-6.5,0);c.lineTo(-1.5,-1.5);c.closePath();c.fill()
 c.beginPath();c.arc(11.4,-6.1,1.8,0,Math.PI*2);c.fill();c.restore()
 text('星迹   /   @'+s.handle,x+48,90,36,ink,650,382)
 text(s.demo?'示例数据':'归档快照',x+465,89,29,'#466381')
 text('粉丝',x,compact?185:215,39)
 text(counts[0]+counts[1]+'',x-7,compact?331:395,compact?154:195,ink,700,compact?490:510)
 text('关注',x+555,compact?185:215,39)
 text(counts[1]+counts[2]+'',x+550,compact?331:395,compact?154:195,ink,700,compact?385:365)
 text(s.message,x,compact?418:505,44,ink,600,compact?935:885)
 text('制图 '+s.date+'    /    '+(s.imported?'导入 '+s.imported:'示例预览'),x,compact?477:580,29,'#41617a',500)
 ;['待回关','互相关注','未回粉'].forEach((label,i)=>{
 const a=x+i*W/3
 if(i)rect(i*W/3,bottom+41,2,110,'#ffffff40')
 circle(a+9,bottom+56,9,['#89e0eb','#ffaf68','#b9b4fc'][i])
 text(label,a+32,bottom+68,compact?32:36,cream)
 text(counts[i]+'',a,bottom+154,73,'white',650,W/3-100)
 })
}


