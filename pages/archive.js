const match=name=>/(?:^|\/)(follower|following)(?:-part(\d+))?\.(?:js|json)$/i.exec(name)
const limit=96*1024*1024
export function parse(files){
 const maps={follower:new Map(),following:new Map()},parts={follower:new Set(),following:new Set()}

 for(const [name,text] of files){
  const m=match(name)
  if(!m)continue
  const key=m[1].toLowerCase(),part=Number(m[2]||0)
  const data=JSON.parse(text.replace(/^\s*window\.YTD\.[\w.]+\s*=\s*/,'').replace(/;\s*$/,''))
  if(!Array.isArray(data))throw Error('名单格式不正确')
  if(parts[key].has(part))throw Error('重复的名单分卷，请仅选择同一次归档')
  parts[key].add(part)
  for(const item of data){
   const u=item[key]||item,id=String(u.accountId??u.id??'')
   if(!/^\d{1,24}$/.test(id)||typeof (u.accountId??u.id)==='number'&&!Number.isSafeInteger(u.accountId??u.id))throw Error('账号 ID 格式不正确')
   const raw=u.username||u.screen_name||u.screenName||''
   const username=typeof raw==='string'&&/^@?[A-Za-z0-9_]{1,15}$/.test(raw)?raw.replace(/^@/,''):''
   maps[key].set(id,{id,username:username||maps[key].get(id)?.username||''})
  }
 }
 for(const set of Object.values(parts))if(!set.size||Math.max(...set)!==set.size-1)throw Error('请同时提供 follower.js 和 following.js 及其全部分卷')
 return {followers:[...maps.follower.values()],following:[...maps.following.values()]}
}
// Read only relationship entries in ordinary ZIPs. Retain streaming for ZIP64 and data descriptors.
export async function indexedArchive(file,signal){
 if(file.size<1048576||file.size>=0xffffffff)return file
 const read=async(start,length)=>{
  signal?.throwIfAborted()
  return new DataView(await file.slice(start,start+length).arrayBuffer())
 }
 const end=await read(file.size-22,22)
 if(end.getUint32(0,true)!==0x06054b50||end.getUint32(4,true))return file
 const count=end.getUint16(10,true),size=end.getUint32(12,true),offset=end.getUint32(16,true)
 if(count===65535||size>16777216||offset+size!==file.size-22)return file
 const dir=await read(offset,size),decoder=new TextDecoder(),parts=[]
 let pos=0
 for(let i=0;i<count;i++){
  if(pos+46>size||dir.getUint32(pos,true)!==0x02014b50)return file
  const n=dir.getUint16(pos+28,true),next=pos+46+n+dir.getUint16(pos+30,true)+dir.getUint16(pos+32,true)
  if(next>size)return file
  const name=decoder.decode(new Uint8Array(dir.buffer,pos+46,n))
  if(match(name)&&!/(?:__MACOSX|[/]media[/])/.test(name)){
   const at=dir.getUint32(pos+42,true),compressed=dir.getUint32(pos+20,true)
   if(at+30>offset||dir.getUint16(pos+8,true)&9||parts.length>=4096)return file
   const header=await read(at,30)
   if(header.getUint32(0,true)!==0x04034b50||header.getUint16(6,true)&9||header.getUint32(18,true)!==compressed)return file
   const stop=at+30+header.getUint16(26,true)+header.getUint16(28,true)+compressed
   if(stop>offset)return file
   parts.push(file.slice(at,stop))
  }
  pos=next
 }
 return pos===size&&parts.length?new Blob(parts):file
}
export async function readFiles(files,progress,signal){
 const entries=[]
 let total=0
 const add=n=>{if((total+=n)>limit)throw Error('关系数据超过 96 MB，请拆分后处理')}
 for(let f of files){
  signal?.throwIfAborted()
  if(!/\.zip$/i.test(f.name)){
   if(match(f.name)){add(f.size);entries.push([f.name,await f.text()])}
   continue
  }
  f=await indexedArchive(f,signal)
  const {Unzip,UnzipInflate}=await import('./fflate.js')
  const unzip=new Unzip(file=>{
   if(!match(file.name)||/(__MACOSX|\/media\/)/.test(file.name))return
   const decoder=new TextDecoder()
   let text=''
   file.ondata=(err,chunk,done)=>{
    if(err)throw err
    add(chunk.length);text+=decoder.decode(chunk,{stream:!done})
    if(done)entries.push([file.name,text])
   }
   file.start()
  })
  unzip.register(UnzipInflate)
  for(let i=0;i<f.size;i+=1048576){
   signal?.throwIfAborted()
   const end=Math.min(i+1048576,f.size)
   unzip.push(new Uint8Array(await f.slice(i,end).arrayBuffer()),end===f.size)
   progress(Math.floor(end/f.size*100))
  }
 }
 signal?.throwIfAborted()
 return parse(entries)
}
export function classify(data){
 const fans=new Map(data.followers.map(u=>[u.id,u])),following=new Map(data.following.map(u=>[u.id,u]))
 const groups=[[],[],[]]
 for(const [id,u] of fans)groups[following.has(id)?1:0].push({...u,username:u.username||following.get(id)?.username||''})
 for(const [id,u] of following)if(!fans.has(id))groups[2].push(u)
 return groups
}

// Synthetic identifiers stay strings even when they exceed Number.MAX_SAFE_INTEGER.
export function sampleFiles(large=true,split=false){
 const [a,b,c]=large?[318,966,147]:[48,96,26]
 const ids=Array.from({length:a+b+c},(_,i)=>'9100000'+String((i*73856093+193779317)%1000000000000).padStart(12,'0'))
 const files=[]
 for(const [key,list] of [['follower',ids.slice(0,a+b)],['following',ids.slice(a)]]){
  const step=split?800:list.length
  for(let i=0;i<list.length;i+=step){
   const part=i/step
   const rows=list.slice(i,i+step).map(accountId=>({[key]:{accountId,userLink:'https://twitter.com/intent/user?user_id='+accountId}}))
   files.push(['data/'+key+(part?'-part'+part:'')+'.js','window.YTD.'+key+'.part'+part+' = '+JSON.stringify(rows,null,2)])
  }
 }
 return files
}

export function lostFollowers(out,old){
 const past=new Map(old.followers.map(u=>[u.id,u]))
 return out.filter(u=>past.has(u.id)).map(u=>({...u,username:u.username||past.get(u.id).username}))
}

export function changes(current,old){
 const now=new Map(current.map(u=>[u.id,u]))
 if(!old)return [current,[],[]]
 const before=new Map(old.followers.map(u=>[u.id,u]))
 return [current.filter(u=>!before.has(u.id)),[...before.values()].filter(u=>!now.has(u.id)),current.filter(u=>before.has(u.id))]
}
export function snapshotFiles(groups){
 return [['follower',groups[0].concat(groups[1])],['following',groups[1].concat(groups[2])]].map(([type,list])=>['data/'+type+'.js','window.YTD.'+type+'.part0 = '+JSON.stringify(list.map(u=>({[type]:{accountId:u.id,username:u.username||undefined}})))])
}
