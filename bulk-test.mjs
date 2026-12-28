import assert from 'node:assert/strict'
import fs from 'node:fs'
import {zipSync, strToU8} from 'fflate'
import {bulkRun} from './pages/bulk.js'
import {JsCore} from './pages/bulk-js.js'
import {loadWasm} from './pages/bulk-wasm.js'

const zip = name => new File([fs.readFileSync('samples/' + name + '.zip')], name + '.zip')
const current = zip('standard'), previous = zip('previous')
const out = await bulkRun({current: [current], old: [previous]})
assert.equal(out.backend, 'wasm')
assert.deepEqual(out.result, {
  '当前粉丝': 1284, '正在关注': 1113, '待回关': 318, '互相关注': 966, '当前未回粉': 147,
  '新增关注': 63, '不再关注': 34, '真爱粉': 1221, '仍关注的流失账号': 21,
})
assert.equal(out.count(1, 2), 318)
assert.equal(out.ids(3, 0, 0, 2000).trim().split('\n').length, 966)
console.log('WASM streaming ZIP + two-archive diff passed', out.records, 'records in', out.ms.toFixed(1), 'ms')

// Loose split files and whitespace-tolerant JSON must match ZIP results.
const z1 = zipSync({'data/follower.js': strToU8('window.YTD.follower.part0 = [{"follower":{"accountId":"1"}}]'), 'data/follower-part1.js': strToU8('window.YTD.follower.part1 = [{"follower": { "accountId" : "2" }}]'), 'data/following.js': strToU8('[{"following":{"accountId":"2"}}]')})
const loose = Object.entries({
  'follower.js': 'window.YTD.follower.part0 = [{"follower":{"accountId":"1"}}]',
  'follower-part1.js': 'window.YTD.follower.part1 = [{"follower": { "accountId" : "2" }}]',
  'following.js': '[{"following":{"accountId":"2"}}]',
}).map(([name, text]) => new File([text], name))
const fromZip = await bulkRun({current: [new File([z1], 'a.zip')]})
const fromLoose = await bulkRun({current: loose})
assert.deepEqual(fromZip.result, fromLoose.result)
assert.equal(fromLoose.result['互相关注'], 1)
console.log('Split parts, whitespace and loose file equivalence passed')

// JS fallback must produce identical aggregates and ID lists.
const jsCore = new JsCore()
jsCore.init(27)
const wasmCore = await loadWasm()
wasmCore.init(27)
const refs = [
  ['follower.js', 'window.YTD.follower.part0 = [{"follower":{"accountId":"1"}},{"follower":{"accountId":"2"}}]'],
  ['following.js', 'window.YTD.following.part0 = [{"following":{"accountId":"2"}},{"following":{"accountId":"3"}}]'],
]
for (const [name, text] of refs) {
  const bytes = new TextEncoder().encode(text)
  jsCore.begin(name.startsWith('follower') ? 1 : 2, name.startsWith('follower') ? 1 : 2)
  wasmCore.begin(name.startsWith('follower') ? 1 : 2, name.startsWith('follower') ? 1 : 2)
  jsCore.feed(bytes, true); jsCore.finish()
  wasmCore.feed(bytes, true)
}
assert.deepEqual(jsCore.counts(), wasmCore.counts())
assert.equal(jsCore.list(3, 0), wasmCore.list(3, 0))
console.log('JS fallback parity passed')

// App integration: a >16 MB ZIP triggers the streaming catalog (sampled view, full totals).
const n = 400000
const follower = 'window.YTD.follower.part0 = [' + Array.from({length: n}, (_, i) => '{"follower":{"accountId":"' + (9000000000000000000n + BigInt(i)) + '","userLink":"https://twitter.com/intent/user?user_id=' + (9000000000000000000n + BigInt(i)) + '"}}').join(',') + ']'
const noise = new Uint8Array(17 * 1024 * 1024)
for (let i = 0; i < noise.length; i += 4096) noise[i] = (i * 2654435761) >>> 24
const bigZip = new File([zipSync({
  'data/follower.js': [strToU8(follower), {level: 1}],
  'data/following.js': [strToU8('window.YTD.following.part0 = []'), {level: 1}],
  'data/media/noise.bin': [noise, {level: 0}],
})], 'big.zip')
assert.ok(bigZip.size > 16 * 1024 * 1024, 'test archive must exceed the streaming threshold')
const cat = await bulkRun({current: [bigZip]})
assert.equal(cat.result['当前粉丝'], n)
assert.equal(cat.count(1, 2), n)
assert.equal(cat.ids(1, 2, 0, 5).trim().split('\n').length, 5)
// >1 MiB ID export must be chunked inside WASM scratch rather than overwriting memory.
assert.equal(cat.ids(1, 2, 0, 200000, 200000 * 21).trim().split('\n').length, 200000)
console.log('Large ZIP streaming passed', (bigZip.size / 2 ** 20).toFixed(1), 'MB ->', n, 'IDs in', cat.ms.toFixed(0), 'ms')

const elements = new Map(), events = {}
function el() { return {setAttribute(){}, value:'', hidden:false, append(){}, replaceChildren(){this.innerHTML=''}, close(){this.open=false}, showModal(){this.open=true}, classList:{toggle(){}}, children:[], style:{setProperty(){}}, getAnimations:()=>[]} }
globalThis.document = {body:{classList:{toggle(){}}}, getElementById(id){if(!elements.has(id))elements.set(id, el());return elements.get(id)}, querySelectorAll:()=>[], querySelector:()=>null, createElement:el, createDocumentFragment:el}
globalThis.window = {addEventListener:(name,fn)=>events[name]=fn}
globalThis.localStorage = {removeItem(){}}
globalThis.requestAnimationFrame = () => {}
globalThis.matchMedia = () => ({matches:true})
globalThis.Image = class {removeAttribute(){}}
const script = fs.readFileSync('pages/app.js', 'utf8').replace(/^import .*$/gm, '').replaceAll("import('./bulk.js')", "import('./pages/bulk.js')").replaceAll("import('./fflate.js')", "import('./pages/fflate.js')")
let copied
const output = {}
new Function('gallery','changes','readFiles','classify','lostFollowers','parse','sampleFiles','scene','copy','output',script +
  '\nsaveFile=f=>output.zip=f;')(
  ()=>({clear(){},show(){}}), ()=>[[],[],[]], async()=>{throw Error('legacy path must not run')}, ()=>[[],[],[]],
  ()=>[], ()=>({followers:[],following:[]}), ()=>[], ()=>({update(){},dismiss(){},reset(){},pause(){},locate(){},transfer(){}}),
  async t=>copied=t, output)
const get = document.getElementById
get('import').onclick()
await get('files').onchange({target:{files:[bigZip], value:''}})
if (get('mode').textContent !== '海量归档 · 抽样展示') console.log('PROGRESS:', get('progress').textContent)
assert.equal(get('mode').textContent, '海量归档 · 抽样展示')
assert.ok(get('totals').innerHTML.includes(n.toLocaleString()))
get('printTab').onclick()
assert.match(get('receiptTotal').textContent, /200000 个账号 · 仅列前 20 万/)
await get('saveLocal').onclick()
assert.ok(output.zip.size > 0)
console.log('App streaming catalog, printer and snapshot export passed')
