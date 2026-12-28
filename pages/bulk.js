import {indexedArchive} from './archive.js'
import {JsCore} from './bulk-js.js'
import {loadWasm} from './bulk-wasm.js'

const NAME = /^(?:.*\/)?(follower|following)(?:-part(\d+))?\.(?:js|json)$/i
const kindOf = name => NAME.exec(name)[1].toLowerCase() === 'following' ? 1 : 0
// 按时间片让出主线程，让进度条与动画持续刷新，避免大归档处理时画面冻结/闪屏
let lastYield = 0
async function yieldToPaint() {
  const now = performance.now()
  if (now - lastYield < 24) return
  lastYield = now
  if (globalThis.scheduler?.yield) await globalThis.scheduler.yield()
  else await new Promise(resolve => setTimeout(resolve, 0))
}

async function scanZip(file, accept, onStart, onData, signal) {
  const {Unzip, UnzipInflate} = await import('./fflate.js')
  const data = await indexedArchive(file, signal)
  const unzip = new Unzip(entry => {
    if (!NAME.test(entry.name) || /(__MACOSX|\/media\/)/.test(entry.name) || !accept(entry.name)) return
    entry.ondata = (err, chunk, done) => {
      if (err) throw err
      onData(entry.name, chunk, done)
    }
    onStart(entry.name)
    entry.start()
  })
  unzip.register(UnzipInflate)
  for (let off = 0; off < data.size; off += 1 << 20) {
    signal?.throwIfAborted()
    const end = Math.min(off + (1 << 20), data.size)
    unzip.push(new Uint8Array(await data.slice(off, end).arrayBuffer()), end === data.size)
    await yieldToPaint()
    signal?.throwIfAborted()
  }
}

// Bound the WASM table by the device's reported RAM so other tabs/apps stay responsive.
export function capLogForDevice(){
  const gb = Math.max(2, Number(typeof navigator !== 'undefined' ? navigator.deviceMemory : 0) || 4)
  const budgetMB = Math.min(gb * 1024 * 0.25, 1536)
  const slots = Math.floor(budgetMB * 1048576 / 9)
  return Math.max(20, Math.min(27, Math.floor(Math.log2(slots))))
}

export async function bulkRun({current = [], old = [], progress, signal} = {}) {
  const start = performance.now()
  const capLog = capLogForDevice()
  let core, backend
  try {
    core = await loadWasm()
    core.init(capLog)
    backend = 'wasm'
  } catch {
    core = new JsCore()
    core.init(capLog)
    backend = 'js'
  }

  const jobs = []
  const collect = (files, past) => {
    const parts = [new Set(), new Set()]
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        jobs.push({file, past, zip: true})
        continue
      }
      const m = NAME.exec(file.name)
      if (!m) throw Error('请选择解压后的 follower.js、following.js 及分卷')
      const kind = m[1].toLowerCase() === 'following' ? 1 : 0
      const part = Number(m[2] || 0)
      if (past && kind) continue
      if (parts[kind].has(part)) throw Error('存在重复分卷')
      parts[kind].add(part)
      jobs.push({file, kind, part, bit: past ? 4 : kind + 1, past})
    }
    if (parts[0].size || parts[1].size || !files.some(f => /\.zip$/i.test(f.name))) {
      for (let k = 0; k < (past ? 1 : 2); k++) {
        const set = parts[k]
        if (!set.size) throw Error('缺少名单，请检查文件')
        for (let i = 0; i < set.size; i++) if (!set.has(i)) throw Error('缺少名单分卷')
      }
    }
  }
  collect(current, false)
  if (old.length) collect(old, true)

  const total = jobs.reduce((s, j) => s + j.file.size, 0) || 1
  let done = 0
  const bump = bytes => { done += bytes; progress?.(Math.min(100, Math.floor(done / total * 100))) }

  for (const job of jobs) {
    signal?.throwIfAborted()
    if (!/\.zip$/i.test(job.file.name)) {
      core.begin(job.bit, job.kind + 1)
      const size = 1 << 20
      if (!job.file.size) core.feed(new Uint8Array(0), true)
      for (let off = 0; off < job.file.size; off += size) {
        signal?.throwIfAborted()
        const end = Math.min(off + size, job.file.size)
        core.feed(new Uint8Array(await job.file.slice(off, end).arrayBuffer()), end === job.file.size)
        bump(end - off)
        await yieldToPaint()
        signal?.throwIfAborted()
      }
      core.finish?.()
    } else {
      let active = null
      await scanZip(
        job.file,
        name => {
          if (job.past && kindOf(name) === 1) return false
          const kind = kindOf(name)
          active = name
          core.begin(job.past ? 4 : kind + 1, kind + 1)
          return true
        },
        () => {},
        (name, chunk, finished) => {
          if (name !== active) return
          core.feed(chunk, finished)
          if (finished) core.finish?.()
        },
        signal,
      )
      bump(job.file.size)
    }
  }

  const c = core.counts()
  const [, a, b, c3, d, e, f, g] = c
  const result = {
    '当前粉丝': a + c3 + e + g,
    '正在关注': b + c3 + f + g,
    '待回关': a + e,
    '互相关注': c3 + g,
    '当前未回粉': b + f,
  }
  if (old.length) Object.assign(result, {
    '新增关注': a + c3,
    '不再关注': d + f,
    '真爱粉': e + g,
    '仍关注的流失账号': f,
  })
  const count = (require, forbid = 0) => {
    let sum = 0
    for (let m = 1; m < 8; m++) if ((m & require) === require && !(m & forbid)) sum += c[m]
    return sum
  }
  return {
    result,
    counts: c,
    count,
    ids: (require, forbid = 0, skip = 0, limit = 1e6, maxBytes = 40 << 20) =>
      core.list(require, forbid, skip, limit, maxBytes),
    stats: core.stats(),
    memory: core.memory?.() || 0,
    backend,
    capLog,
    records: core.stats()[1],
    used: core.stats()[0],
    ms: performance.now() - start,
  }
}

// Compatible with the standalone Worker benchmark (bulk-bench.mjs).
export function bulkWorker() {
  self.onmessage = async ({data: {current, old}}) => {
    try {
      const out = await bulkRun({current, old})
      self.postMessage({
        result: out.result,
        records: out.records,
        used: out.used,
        ms: out.ms,
        backend: out.backend,
      })
    } catch (err) {
      self.postMessage({error: err.message})
    }
  }
}
