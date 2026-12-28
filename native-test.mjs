import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const exe = path.resolve(process.platform === 'win32' ? 'rust/bulk-native.exe' : 'rust/bulk-native')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xingji-native-'))
const row = (key, id) =>
  '{"' + key + '":{"accountId":"' + id + '","userLink":"https://twitter.com/intent/user?user_id=' + id + '"}}'
const section = (key, start, count) =>
  'window.YTD.' + key + '.part0 = [' +
  Array.from({length: count}, (_, i) => row(key, 1000000000000000000n + BigInt(start + i))).join(',') + '];\n'

const files = {
  follower: path.join(tmp, 'follower.js'),
  following: path.join(tmp, 'following.js'),
  old: path.join(tmp, 'old-follower.js'),
}
fs.writeFileSync(files.follower, section('follower', 0, 20000))
fs.writeFileSync(files.following, section('following', 1000, 5000))
fs.writeFileSync(files.old, section('follower', 2000, 5000))
const run = (...args) => JSON.parse(execFileSync(exe, args, {encoding: 'utf8'}).trim())

try {
  const status = run('--status')
  assert.ok(status.logicalCPUs >= 1 && status.baseThreads <= status.logicalCPUs)
  assert.ok(status.budgetMB > 0 && status.reserveMB >= 512)
  assert.ok(status.budgetMB < status.availRAMMB, 'budget must leave RAM for other apps')
  console.log('Adaptive resource probe passed', status)

  const base = run('--threads', '1', files.follower, files.following)
  assert.equal(base.records, 25000)
  assert.equal(base.used, 20000)
  assert.equal(base.result['当前粉丝'], 20000)
  assert.equal(base.result['互相关注'], 5000)
  assert.equal(base.result['待回关'], 15000)

  for (const t of [2, 4, 12, 16]) {
    const r = run('--threads', String(t), files.follower, files.following)
    assert.deepEqual(r.result, base.result, 'thread count ' + t + ' must not change totals')
    assert.equal(r.records, 25000, 'parallel boundaries must not duplicate or drop records')
    assert.equal(r.used, 20000)
  }
  console.log('Parallel boundary exactness passed (1/2/4/12/16 threads)')

  const disk = run('--disk', '--mem-mb', '16', files.follower, files.following)
  assert.deepEqual(disk.result, base.result)
  assert.equal(disk.records, 25000)
  assert.equal(disk.used, 20000)
  assert.equal(disk.mode, 'disk')
  assert.ok(disk.parts >= 16 && disk.budgetMB === 16)
  console.log('Disk-backed partition parity passed', disk.parts, 'partitions in', disk.ms.toFixed(0), 'ms')

  const diff = run(files.follower, files.following, '--old', files.old)
  assert.equal(diff.result['不再关注'], 0)
  assert.equal(diff.result['真爱粉'], 5000)
  assert.equal(diff.result['新增关注'], 15000)
  assert.equal(diff.records, 30000)
  console.log('Two-snapshot diff passed')

  const idx = path.join(tmp, 'index')
  const kept = run('--disk', '--mem-mb', '16', '--keep-index', '--work', idx, files.follower, files.following)
  assert.equal(kept.indexDir, idx)
  const exported = execFileSync(exe, ['--index', idx, '--require', '3'], {encoding: 'utf8'})
    .trim().split('\n').filter(Boolean)
  assert.equal(exported.length, 5000)
  assert.equal(new Set(exported).size, 5000)
  console.log('Streaming index export passed', exported.length, 'IDs with O(1) memory')
} finally {
  fs.rmSync(tmp, {recursive: true, force: true})
}
