import {execFileSync} from 'node:child_process'
import fs from 'node:fs'

const rustc = process.env.RUSTC || 'rustc'
const wasmFlags = ['--edition', '2021', '--target', 'wasm32-unknown-unknown', '-C', 'opt-level=3', '-C', 'lto=fat', '-C', 'panic=abort', '--crate-type', 'cdylib']
execFileSync(rustc, [...wasmFlags, 'rust/wasm.rs', '-o', 'rust/bulk.wasm'], {stdio: 'inherit'})
const wasm = fs.readFileSync('rust/bulk.wasm')
const b64 = wasm.toString('base64')
// Single-file offline HTML needs no external fetch; CSP stays connect-src 'none'.
fs.writeFileSync('site/bulk-wasm.js', 'const B64="' + b64 + '"\n' +
`const bin=Uint8Array.from(atob(B64),c=>c.charCodeAt(0))
let cached
export async function loadWasm(){
 if(cached)return cached
 const {instance}=await WebAssembly.instantiate(bin,{})
 const e=instance.exports
 cached=new WasmCore(e)
 return cached
}
class WasmCore{
 constructor(e){
  this.e=e
  this.chunk=1<<20
  this.ptr=e.bulk_scratch(this.chunk+4096)
  this.out=this.ptr+this.chunk
  this.dec=new TextDecoder()
 }
 init(maxCapLog=27){if(e0(this.e.bulk_init(maxCapLog))<0)throw Error(this.error()||'WASM 初始化失败')}
 begin(bit,expectedType){if(e0(this.e.bulk_begin(bit,expectedType))<0)throw Error(this.error()||'文件头不符')}
 feed(bytes,isLast){
  if(!bytes||!bytes.length){if(isLast&&this.e.bulk_feed_scratch(0,1)<0)throw Error(this.error()||'归档格式不符合预期');return}
  let off=0
  while(off<bytes.length){
   const n=Math.min(this.chunk,bytes.length-off)
   new Uint8Array(this.e.memory.buffer,this.ptr,n).set(bytes.subarray(off,off+n))
   const rc=this.e.bulk_feed_scratch(n,isLast&&off+n>=bytes.length?1:0)
   if(rc<0)throw Error(this.error()||'归档格式不符合预期')
   off+=n
  }
 }
 counts(){const out=new BigUint64Array(this.e.memory.buffer,this.out,8);this.e.bulk_counts(this.out);return Array.from(out,n=>Number(n))}
 stats(){const out=new BigUint64Array(this.e.memory.buffer,this.out,4);this.e.bulk_stats(this.out);return Array.from(out,n=>Number(n))}
 list(require,forbid,skip=0,limit=1e6,maxBytes=40<<20){
  const cnt=new Uint32Array(this.e.memory.buffer,this.out,2)
  const dst=this.out+16
  const parts=[]
  let at=skip,rem=limit,bytes=0
  while(rem>0&&bytes<maxBytes){
   const cap=Math.min(this.chunk-32,maxBytes-bytes)
   if(cap<21)break
   this.e.bulk_list(require,forbid,BigInt(at),BigInt(rem),dst,cap,this.out)
   const ids=cnt[0],n=cnt[1]
   if(!ids||!n)break
   parts.push(this.dec.decode(new Uint8Array(this.e.memory.buffer,dst,n)))
   at+=ids;rem-=ids;bytes+=n
  }
  return parts.join('')
 }
 error(){const e=this.e,n=e.bulk_error_len();return n?new TextDecoder().decode(new Uint8Array(e.memory.buffer,e.bulk_error_ptr(),n)):''}
 memory(){return this.e.bulk_memory()}
}
function e0(rc){return rc}
`)
fs.writeFileSync('pages/bulk-wasm.js', fs.readFileSync('site/bulk-wasm.js'))

const nativeFlags = ['--edition', '2021', '-C', 'opt-level=3', '-C', 'lto=fat', '-C', 'panic=abort']
const exe = process.platform === 'win32' ? 'rust/bulk-native.exe' : 'rust/bulk-native'
// Windows 静态链接 CRT：不依赖 VCRUNTIME140.dll / VC++ 运行库，纯净系统解压即用
const flags = process.platform === 'win32' ? [...nativeFlags, '-C', 'target-feature=+crt-static'] : nativeFlags
execFileSync(rustc, [...flags, 'rust/native.rs', '-o', exe], {stdio: 'inherit'})
console.log('Rust core built: wasm', wasm.length, 'bytes; native', fs.statSync(exe).size, 'bytes')
