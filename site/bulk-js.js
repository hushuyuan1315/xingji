// Pure-JS fallback core (same interface as the Rust/WASM core) when WebAssembly is unavailable.
export class JsCore {
  init(maxCapLog = 27) {
    this.max = 2 ** Math.min(27, maxCapLog)
    this.size = 65536
    this.keys = new Uint32Array(this.size * 2)
    this.flags = new Uint8Array(this.size)
    this.maskCounts = new Float64Array(8)
    this.used = 0
    this.records = 0
  }
  add(hi, lo, bit) {
    let p = (Math.imul(hi, 0x9e3779b1) ^ Math.imul(lo, 0x85ebca6b)) >>> 0
    p = (p ^ (p >>> 16)) & (this.size - 1)
    while (this.flags[p] && (this.keys[p * 2] !== hi || this.keys[p * 2 + 1] !== lo)) p = (p + 1) & (this.size - 1)
    const before = this.flags[p]
    if (!before) {
      if (this.used >= this.size * 0.8) {
        if (this.size === this.max) throw Error('唯一 ID 数超过本模式容量')
        const prev = this.keys, bits = this.flags
        this.size *= 2; this.used = 0; this.maskCounts.fill(0)
        this.keys = new Uint32Array(this.size * 2); this.flags = new Uint8Array(this.size)
        for (let i = 0; i < bits.length; i++) if (bits[i]) this.add(prev[2 * i], prev[2 * i + 1], bits[i])
        return this.add(hi, lo, bit)
      }
      this.used++; this.keys[p * 2] = hi; this.keys[p * 2 + 1] = lo
    }
    this.flags[p] = before | bit
    if (before) this.maskCounts[before]--
    this.maskCounts[before | bit]++
  }
  begin(bit, expectedType) {
    this.bit = bit
    this.want = expectedType === 2 ? 'following' : 'follower'
    this.decoder = new TextDecoder('utf-8', {fatal: true})
    this.carry = ''
    this.first = true
    this.started = false
    this.closed = false
  }
  feed(bytes, isLast) {
    if (!bytes || !bytes.length) {
      if (isLast) this.closed = /^\s*\]\s*;?\s*$/.test(this.carry)
      return
    }
    const str = this.carry + this.decoder.decode(bytes, {stream: !isLast})
    let pos = 0
    if (!this.started) {
      const header = /^\s*(?:window\.YTD\.(follower|following)\.part\d+\s*=\s*)?\[/.exec(str)
      if (!header || header[1] && header[1] !== this.want) throw Error('文件头与名单类型不符')
      pos = header[0].length; this.started = true
    }
    const row = /\s*\{\s*"(follower|following)"\s*:\s*\{\s*"accountId"\s*:\s*"(0|[1-9]\d{0,18})"(?:\s*,\s*"(?:userLink|username|screen_name)"\s*:\s*"(?:[^"\\\r\n]|\\.)*")*\s*\}\s*\}/y
    const sep = /\s*,/y
    while (pos < str.length) {
      if (!this.first) {
        sep.lastIndex = pos
        if (!sep.test(str)) break
        row.lastIndex = sep.lastIndex
      } else row.lastIndex = pos
      const m = row.exec(str)
      if (!m) break
      if (m[1] !== this.want) throw Error('名单类型不符')
      const id = m[2]
      let lo = 0, hi = 0
      for (let j = 0; j < id.length; j++) {
        const v = lo * 10 + id.charCodeAt(j) - 48
        hi = hi * 10 + Math.floor(v / 4294967296); lo = v >>> 0
      }
      this.add(hi, lo, this.bit)
      this.records++; this.first = false; pos = row.lastIndex
    }
    this.carry = str.slice(pos)
    if (isLast) this.closed = /^\s*\]\s*;?\s*$/.test(this.carry)
    if (this.carry.length > 65536) throw Error('格式不支持或记录过长，请检查归档')
  }
  finish() {
    if (!this.closed) throw Error('格式不支持，请使用标准 X 关系文件，ID 须为 1 至 19 位数字字符串')
  }
  counts() { return Array.from(this.maskCounts) }
  stats() { return [this.used, this.records, this.size, this.size * 9] }
  list(require, forbid, skip = 0, limit = 1e6, maxBytes = 40 << 20) {
    const out = []
    let seen = 0, bytes = 0
    for (let p = 0; p < this.size && out.length < limit; p++) {
      const f = this.flags[p]
      if (!f || (f & require) !== require || (f & forbid)) continue
      if (seen++ < skip) continue
      const id = String(BigInt(this.keys[p * 2]) * 4294967296n + BigInt(this.keys[p * 2 + 1]))
      if (bytes + id.length + 1 > maxBytes) break
      out.push(id); bytes += id.length + 1
    }
    return out.join('\n') + (out.length ? '\n' : '')
  }
}
