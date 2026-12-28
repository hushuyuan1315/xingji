// 生成《星迹 · 技术架构、性能与部署指南》
// 内含 KaTeX 预渲染 LaTeX 公式与内联 SVG 图表，完全离线、零外部请求。
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
const require = createRequire(import.meta.url)
const katex = require('katex')

const fontDir = 'node_modules/katex/dist/fonts'
let css = fs.readFileSync('node_modules/katex/dist/katex.min.css', 'utf8')
const usedFonts = new Set()
css = css.replace(/url\(fonts\/(KaTeX_[A-Za-z0-9-]+\.woff2)\)/g, (_, f) => {
  usedFonts.add(f)
  const b64 = fs.readFileSync(path.join(fontDir, f)).toString('base64')
  return `url(data:font/woff2;base64,${b64})`
})
const K = (tex, display = false) =>
  katex.renderToString(tex, {displayMode: display, output: 'htmlAndMathml', throwOnError: true})

// ---------- SVG 图表 ----------
function barChart() {
  const rows = [
    {label: 'Rust/WASM · 1000 万条', mb: '1.18 GB', t: 3.68, color: '#2563eb', note: '浏览器内'},
    {label: 'Rust 原生自适应 · 1000 万条', mb: '1.18 GB', t: 0.53, color: '#0d9488', note: 'AVX2 内存模式'},
    {label: 'Rust 原生磁盘分区 · 1000 万条', mb: '1.18 GB', t: 0.77, color: '#0891b2', note: '512 MB 预算'},
    {label: 'Rust 原生 16 线程 · 1000 万条', mb: '1.18 GB', t: 0.85, color: '#14b8a6', note: 'SWAR'},
    {label: 'Rust 原生 16 线程 · 1 亿条', mb: '12 GB', t: 9.1, color: '#0f766e', note: '热缓存'},
    {label: 'Rust 原生 16 线程 · 1 亿条', mb: '12 GB', t: 14.8, color: '#f59e0b', note: '冷盘'},
  ]
  const W = 760, H = 290, left = 240, right = 92, top = 26, rowH = 40
  const max = 16
  const x = t => left + (t / max) * (W - left - right)
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="各引擎耗时对比（对数含义见正文）" class="chart">`
  s += `<rect width="${W}" height="${H}" fill="#ffffff" rx="12"/>`
  for (let i = 0; i <= 4; i++) {
    const v = i * 4
    s += `<line x1="${x(v)}" y1="${top - 8}" x2="${x(v)}" y2="${H - 24}" stroke="#e2e8f0"/>`
    s += `<text x="${x(v)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#64748b">${v}s</text>`
  }
  s += `<line x1="${x(10)}" y1="${top - 8}" x2="${x(10)}" y2="${H - 24}" stroke="#dc2626" stroke-dasharray="4 3"/>`
  s += `<text x="${x(10) + 5}" y="${top - 10}" font-size="10" fill="#dc2626">10 秒目标线</text>`
  rows.forEach((r, i) => {
    const y = top + i * rowH
    const w = Math.max(3, x(r.t) - left)
    s += `<text x="${left - 10}" y="${y + 15}" text-anchor="end" font-size="11.5" fill="#1e293b">${r.label}</text>`
    s += `<rect x="${left}" y="${y + 3}" width="${w}" height="19" rx="4" fill="${r.color}"/>`
    s += `<text x="${left + w + 8}" y="${y + 16}" font-size="11" fill="#0f172a" font-weight="600">${r.t}s</text>`
    s += `<text x="${W - 8}" y="${y + 16}" text-anchor="end" font-size="10" fill="#64748b">${r.mb} · ${r.note}</text>`
  })
  s += '</svg>'
  return s
}

function scalingChart() {
  const W = 760, H = 250, left = 60, right = 30, top = 24, bottom = 36
  const xs = [0.5, 1, 5, 10, 50, 100] // 百万条
  const yMax = 16
  const X = m => left + (Math.log10(m * 2) / Math.log10(200)) * (W - left - right)
  const Y = t => H - bottom - (t / yMax) * (H - top - bottom)
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="规模与耗时关系（横轴对数）" class="chart">`
  s += `<rect width="${W}" height="${H}" fill="#ffffff" rx="12"/>`
  for (const t of [0, 5, 10, 15]) {
    s += `<line x1="${left}" y1="${Y(t)}" x2="${W - right}" y2="${Y(t)}" stroke="#e2e8f0"/>`
    s += `<text x="${left - 8}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="#64748b">${t}s</text>`
  }
  s += `<line x1="${left}" y1="${Y(10)}" x2="${W - right}" y2="${Y(10)}" stroke="#dc2626" stroke-dasharray="5 4"/>`
  s += `<text x="${W - right - 6}" y="${Y(10) - 6}" text-anchor="end" font-size="10.5" fill="#dc2626">10 秒红线</text>`
  // 原生引擎：按实测 10M=0.53s（AVX2）线性拟合
  const native = xs.map(m => [m, 0.053 * m])
  const wasm = xs.map(m => [m, 0.368 * m])
  const poly = (pts, color) => `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${pts.map(([m, t]) => `${X(m)},${Y(t)}`).join(' ')}"/>`
  s += poly(native, '#0d9488') + poly(wasm, '#2563eb')
  for (const [m, t] of [[10, 0.85], [100, 9.1], [100, 14.8]]) {
    s += `<circle cx="${X(m)}" cy="${Y(t)}" r="4" fill="#0d9488"/>`
  }
  for (const [m, t] of [[10, 3.68]]) s += `<circle cx="${X(m)}" cy="${Y(t)}" r="4" fill="#2563eb"/>`
  for (const m of [0.5, 1, 10, 100]) {
    s += `<text x="${X(m)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#64748b">${m * 100} 万</text>`
  }
  s += `<text x="${left + 14}" y="${top + 4}" font-size="11" fill="#0d9488" font-weight="600">● Rust 原生 16 线程</text>`
  s += `<text x="${left + 170}" y="${top + 4}" font-size="11" fill="#2563eb" font-weight="600">● 浏览器 Rust/WASM</text>`
  s += '</svg>'
  return s
}

function resourceChart() {
  // Illustrative 16-core / 32 GiB host with 14.6 GiB available RAM
  const W = 760, H = 220, left = 40, right = 30, top = 30
  const total = 32, avail = 14.6, reserve = Math.max(0.5, 32 * 0.15), usable = avail - reserve
  const budget = Math.min(usable * 0.55, total * 0.5)
  const X = gib => left + (gib / total) * (W - left - right)
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="动态内存预算与系统余量示意" class="chart">`
  s += `<rect width="${W}" height="${H}" fill="#ffffff" rx="12"/>`
  s += `<text x="${left}" y="20" font-size="12" font-weight="700" fill="#0f172a">自适应内存预算（16 核 / 32 GiB、可用 14.6 GiB 示例）</text>`
  s += `<rect x="${X(0)}" y="46" width="${X(total) - X(0)}" height="36" rx="6" fill="#e2e8f0"/>`
  s += `<rect x="${X(0)}" y="46" width="${X(reserve) - X(0)}" height="36" rx="6" fill="#94a3b8"/>`
  s += `<rect x="${X(reserve)}" y="46" width="${X(avail) - X(reserve)}" height="36" fill="#cbd5e1"/>`
  s += `<rect x="${X(reserve)}" y="46" width="${X(reserve + budget) - X(reserve)}" height="36" fill="#0d9488"/>`
  s += `<text x="${X(reserve / 2)}" y="68" text-anchor="middle" font-size="10.5" fill="#fff">预留 ${reserve.toFixed(1)}G</text>`
  s += `<text x="${X(reserve + budget / 2)}" y="68" text-anchor="middle" font-size="11" fill="#fff" font-weight="600">星迹预算 ${budget.toFixed(1)}G</text>`
  s += `<text x="${X(avail + (total - avail) / 2)}" y="68" text-anchor="middle" font-size="10" fill="#475569">已占用 ${(total - avail).toFixed(1)}G</text>`
  s += `<text x="${left}" y="106" font-size="11" fill="#334155">运行期每 200 ms 复测 CPU 负载与可用内存；负载 &gt;80% 时工作线程降至 40%，内存吃紧时进一步降至 ≤2 线程。</text>`
  s += `<rect x="${left}" y="124" width="330" height="72" rx="8" fill="#f0fdf4" stroke="#bbf7d0"/>`
  s += `<text x="${left + 14}" y="146" font-size="12" font-weight="700" fill="#15803d">内存模式（估算 12n ≤ 预算）</text>`
  s += `<text x="${left + 14}" y="166" font-size="10.5" fill="#334155">多线程分片 + 位标志哈希表，零临时磁盘</text>`
  s += `<text x="${left + 14}" y="184" font-size="10.5" fill="#334155">开销 ≈ 9 B / 唯一 ID，护住系统余量</text>`
  s += `<rect x="${left + 350}" y="124" width="330" height="72" rx="8" fill="#fffbeb" stroke="#fde68a"/>`
  s += `<text x="${left + 364}" y="146" font-size="12" font-weight="700" fill="#b45309">磁盘分区模式（12n &gt; 预算 / 100 亿级）</text>`
  s += `<text x="${left + 364}" y="166" font-size="10.5" fill="#334155">哈希分桶落盘 16–512 分区，逐桶复用内核</text>`
  s += `<text x="${left + 364}" y="184" font-size="10.5" fill="#334155">峰值内存 = 单桶表，索引可流式导出</text>`
  s += '</svg>'
  return s
}

function stackChart() {
  const W = 760, H = 240, left = 250, right = 92, top = 30, rowH = 44
  const rows = [
    {label: '当前星迹 · 全部页面脚本', gz: 103.7, color: '#0d9488', note: '原生 JS + 自研 math.js'},
    {label: '若加 Vue 3.6 RC Vapor 运行时', gz: 105.0, color: '#f59e0b', note: '仅运行时，未含业务代码'},
    {label: '旧版 Three.js math.js 单文件', gz: 57.4, color: '#94a3b8', note: '已用 2.1 KB 自研替代'},
    {label: 'Three.js 核心包包体', gz: 170, color: '#ef4444', note: '3D 照片墙不需要 WebGL'},
  ]
  const max = 190
  const x = v => left + (v / max) * (W - left - right)
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="技术栈 gzip 体积对比" class="chart">`
  s += `<rect width="${W}" height="${H}" fill="#ffffff" rx="12"/>`
  s += `<text x="${left}" y="18" font-size="11" fill="#64748b">gzip 后传输体积（KiB，越小越好）</text>`
  for (let i = 0; i <= 4; i++) {
    const v = i * 50
    s += `<line x1="${x(v)}" y1="${top - 6}" x2="${x(v)}" y2="${H - 16}" stroke="#e2e8f0"/>`
    s += `<text x="${x(v)}" y="${H - 3}" text-anchor="middle" font-size="10.5" fill="#64748b">${v}</text>`
  }
  rows.forEach((r, i) => {
    const y = top + i * rowH
    const w = Math.max(3, x(r.gz) - left)
    s += `<text x="${left - 10}" y="${y + 15}" text-anchor="end" font-size="11.5" fill="#1e293b">${r.label}</text>`
    s += `<rect x="${left}" y="${y + 3}" width="${w}" height="19" rx="4" fill="${r.color}"/>`
    s += `<text x="${left + w + 7}" y="${y + 16}" font-size="11" fill="#0f172a" font-weight="600">${r.gz} KiB</text>`
    s += `<text x="${left - 10}" y="${y + 30}" text-anchor="end" font-size="10" fill="#64748b">${r.note}</text>`
  })
  s += '</svg>'
  return s
}

function archChart() {
  return `<svg viewBox="0 0 760 230" role="img" aria-label="星迹部署架构" class="chart">
  <rect width="760" height="230" fill="#ffffff" rx="12"/>
  <rect x="18" y="24" width="220" height="182" rx="10" fill="#f0f9ff" stroke="#bae6fd"/>
  <text x="34" y="46" font-size="13" font-weight="700" fill="#0369a1">Cloudflare Free（$0）</text>
  <text x="34" y="68" font-size="11" fill="#334155">静态资源：pages/（HTML/CSS/JS）</text>
  <text x="34" y="88" font-size="11" fill="#334155">worker-rs：Rust→WASM 边缘内核</text>
  <text x="34" y="108" font-size="11" fill="#334155">GET /api/info · GET /api/bench</text>
  <text x="34" y="128" font-size="11" fill="#334155">POST /api/scan（≤2 MiB 分片）</text>
  <text x="34" y="154" font-size="10.5" fill="#0f766e">无数据库、无 KV、无服务器运维</text>
  <text x="34" y="174" font-size="10.5" fill="#64748b">10 ms CPU / 请求 · 10 万请求 / 天</text>

  <path d="M242 88 L292 88" stroke="#64748b" stroke-width="2" marker-end="url(#arrow)"/>
  <text x="267" y="78" text-anchor="middle" font-size="10" fill="#64748b">静态分发</text>

  <rect x="296" y="24" width="212" height="182" rx="10" fill="#f5f3ff" stroke="#ddd6fe"/>
  <text x="312" y="46" font-size="13" font-weight="700" fill="#6d28d9">用户浏览器（主路径）</text>
  <text x="312" y="68" font-size="11" fill="#334155">内嵌 117 KB Rust/WASM 内核</text>
  <text x="312" y="88" font-size="11" fill="#334155">fflate 流式解压 → 逐块扫描</text>
  <text x="312" y="108" font-size="11" fill="#334155">按设备内存动态限表 + 分批导出</text>
  <text x="312" y="128" font-size="11" fill="#334155">3D/粒子抽样 4000 条/组</text>
  <text x="312" y="154" font-size="10.5" fill="#0f766e">真实数据永不上传（CSP none）</text>
  <text x="312" y="174" font-size="10.5" fill="#64748b">上限 2²⁷ = 1.34 亿唯一 ID</text>

  <path d="M512 88 L560 88" stroke="#64748b" stroke-width="2" marker-end="url(#arrow)"/>
  <text x="536" y="78" text-anchor="middle" font-size="10" fill="#64748b">可选下载</text>

  <rect x="564" y="24" width="178" height="182" rx="10" fill="#ecfdf5" stroke="#a7f3d0"/>
  <text x="578" y="46" font-size="13" font-weight="700" fill="#047857">本机原生引擎</text>
  <text x="578" y="68" font-size="11" fill="#334155">bulk-native.exe</text>
  <text x="578" y="88" font-size="11" fill="#334155">探测 CPU/负载/RAM/磁盘</text>
  <text x="578" y="108" font-size="11" fill="#334155">动态线程 + 内存/磁盘自动切换</text>
  <text x="578" y="128" font-size="11" fill="#334155">磁盘分区支持 100 亿级</text>
  <text x="578" y="154" font-size="10.5" fill="#0f766e">预留系统余量，不卡其它程序</text>
  <text x="578" y="174" font-size="10.5" fill="#64748b">索引可 O(1) 内存流式导出</text>
  <defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0 0 L7 3 L0 6 Z" fill="#64748b"/></marker></defs>
</svg>`
}

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>星迹 · 技术架构、性能与部署指南</title>
<style>
${css}
:root{--ink:#0f172a;--sub:#475569;--line:#e2e8f0;--accent:#0f766e;--blue:#1d4ed8}
*{box-sizing:border-box}
body{margin:0;background:#f8fafc;color:var(--ink);font:15px/1.75 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:36px 24px 80px}
header{background:linear-gradient(135deg,#0f172a 0%,#134e4a 100%);color:#fff;border-radius:16px;padding:34px 36px;margin-bottom:28px}
header h1{margin:0 0 8px;font-size:30px;letter-spacing:.5px}
header p{margin:0;color:#cbd5e1;font-size:14px}
nav{position:sticky;top:0;background:rgba(248,250,252,.95);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:10px 0;margin-bottom:22px;display:flex;flex-wrap:wrap;gap:14px;font-size:13px;z-index:9}
nav a{color:var(--sub);text-decoration:none}nav a:hover{color:var(--accent)}
section{background:#fff;border:1px solid var(--line);border-radius:14px;padding:24px 28px;margin-bottom:18px}
h2{margin:0 0 12px;font-size:20px;color:#0f172a;border-left:4px solid var(--accent);padding-left:12px}
h3{margin:20px 0 8px;font-size:16px;color:#1e293b}
p,li{color:#334155}
code{background:#f1f5f9;padding:2px 6px;border-radius:5px;font:13px/1.5 ui-monospace,Consolas,monospace;color:#0f172a}
pre{background:#0f172a;color:#e2e8f0;padding:16px 18px;border-radius:10px;overflow:auto;font:13px/1.6 ui-monospace,Consolas,monospace}
pre code{background:none;color:inherit;padding:0}
table{border-collapse:collapse;width:100%;font-size:13.5px;margin:12px 0}
th,td{border:1px solid var(--line);padding:8px 10px;text-align:left}
th{background:#f1f5f9;color:#0f172a}
.chart{width:100%;height:auto;display:block;margin:14px 0;border:1px solid var(--line);border-radius:12px}
.katex-display{overflow-x:auto;overflow-y:hidden;padding:4px 0}
.badge{display:inline-block;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:600}
.warn{background:#fffbeb;border-left:4px solid #f59e0b;padding:10px 14px;border-radius:6px;color:#78350f;font-size:13.5px}
.ok{background:#ecfdf5;border-left:4px solid #10b981;padding:10px 14px;border-radius:6px;color:#065f46;font-size:13.5px}
.small{font-size:12.5px;color:var(--sub)}
.mark{display:inline-block;width:26px;height:26px;vertical-align:-5px;margin-right:6px}
</style></head><body><div class="wrap">
<header><h1><svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="13" ry="6.5" transform="rotate(-28 16 16)" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".65"/><path d="M16 9.5l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5z" fill="currentColor"/><circle cx="27.4" cy="9.9" r="1.8" fill="currentColor"/></svg>星迹 · 技术架构、性能与部署指南</h1>
<p>本地优先的 X 关系星图 · Rust/WASM 流式内核 · worker-rs 边缘引擎 · Cloudflare Free 零成本上线</p></header>
<nav><a href="#changes">架构总览</a><a href="#stack">技术栈选型</a><a href="#model">数据模型</a><a href="#perf">性能实测</a><a href="#capacity">线上容量</a><a href="#deploy">部署教程</a><a href="#usage">使用教程</a><a href="#privacy">隐私边界</a></nav>

<section id="changes"><h2>1. 架构总览</h2>
<p>星迹把归档解析与统计全部放在用户设备完成，核心是一条可复用的流式字节扫描管线：</p>
<ul>
<li><strong>零依赖 Rust 核心（<code>rust/core.rs</code>）</strong>：SWAR + x86_64 AVX2 运行时分派跳引号 + 状态机解析 <code>"accountId"</code>，容忍空白/分块边界/分卷，直接把数字转为 <code>u64</code>，不构造上亿个 JS 字符串与对象。位置感知扫描器以绝对偏移 <code>[start, end)</code> 归属每条记录，消除并行重叠区的重复/漏计。</li>
<li><strong>动态资源自适应（不假设 16 核）</strong>：零依赖探测 CPU 逻辑核数、实时负载、可用物理内存与磁盘剩余空间；默认预留 ≥512 MiB 且 ≥15% 总内存、约 25% 逻辑核心，运行中每 200 ms 复测并动态伸缩工作线程；浏览器按设备内存限定 WASM 表大小。</li>
<li><strong>内存 / 磁盘分区双模式</strong>：估算所需内存，可容纳走多线程内存表；超出预算自动切换哈希分桶落盘（16–512 分区），逐桶复用同一 <code>Engine</code> 聚合，峰值内存只等于单个分区，支持 <strong>100 亿条</strong>；<code>--keep-index</code> + <code>--index</code> 以 O(1) 内存流式导出。</li>
<li><strong>浏览器流式管线</strong>：<code>site/bulk.js</code> 先用 ZIP 中央目录只抽取关系文件，fflate 逐块解压直接喂内核；WASM ID 导出按暂存区分块，避免大列表越界写；&gt;16 MB 自动切换全量统计 + 抽样视图，WASM 不可用时回退纯 JS；主线程按时间片让出，保证进度与动画流畅；照片墙点击头像复制卡片显示的 <code>@用户名</code>（无用户名时复制 ID），并补齐非安全上下文剪贴板降级。</li>
<li><strong>Cloudflare worker-rs 边缘引擎</strong>：<code>cloudflare/worker/</code> 复用同一份 <code>rust/core.rs</code>，通过 <code>worker</code> crate 编译到 <code>wasm32-unknown-unknown</code>，与静态资源一起由一个 Worker 部署。</li>
</ul></section>

<section id="stack"><h2>2. 技术栈选型评估：Vue 3.6 Vapor Mode 与 Three.js</h2>
<p>结论先行：<strong>改用 Vue 3.6 Vapor Mode 或 Three.js 都不会带来质的提升，反而会变大、变慢、变复杂</strong>。真正有质变的是把 Three.js 的数学库从页面里彻底移除，并让超大归档走离线原生引擎。</p>
<h3>2.1 Vue 3.6 Vapor Mode：优化的不是本项目的瓶颈</h3>
<p>截至生成日期，npm 稳定线仍是 Vue ${K('3.5.48')}$，${K('3.6')}$ 处于 RC（${K('3.6.0-rc.21')}$）。Vapor Mode 通过编译期生成细粒度 DOM 操作、去掉虚拟 DOM 来降低基线体积与大量响应式单元格的更新开销，适合「5000 个 reactive cell 的数据表 / 仪表盘」这类场景。</p>
<p>星迹的页面只有 <strong>约 40–60 个可复用照片单元格</strong>（随窗口宽度变化），每帧只写 <code>style.transform</code>；全景粒子与桥接光带在 Canvas 2D 内绘制，完全不经过 DOM；交互态文本更新一次只涉及几个节点（打印机每页 7 条、名单每次 32 条）。设反应式 DOM 节点数为 ${K('d')}$、每帧变更比例为 ${K('p')}$，当前实现每帧 DOM 写入量已接近 ${K('p\\,d')}$ 的理论下界：</p>
<div>${K('T_{\\text{DOM}}^{\\text{vanilla}} \\approx c_{\\text{style}} \\cdot p\\,d, \\qquad \\Delta T_{\\text{Vapor}} \\to 0 \\;\\text{而}\\; \\Delta \\text{Bundle} \\approx +105\\,\\text{KiB (gzip)}', true)}</div>
<p>实测 <code>vue@3.6.0-rc.21</code> 的 <code>vue.runtime-with-vapor.esm-browser.prod.js</code> 为 <strong>289,741 B（gzip 107,494 B）</strong>；当前星迹全部页面脚本合计仅 <strong>103.7 KiB gzip</strong>。引入 Vapor 等于把传输体积直接翻倍，还要新增 SFC 编译链、改造 <code>orbit-offline.html</code> 的 CSP 哈希打包与现有测试夹具，且无法缩短 Rust/WASM 解析 1.18 GB 归档的 3.68 s 或原生引擎的 0.53 s。收益低于成本，故<strong>不升级</strong>。</p>
<h3>2.2 Three.js：本项目连它的数学库都不需要</h3>
<p>旧原型 <code>original-ui/</code> 曾用 Three.js WebGL + UnrealBloomPass，但当前站点早已改为 <strong>CSS 3D 照片墙 + Canvas 2D 粒子双星</strong>；<code>site/space.js</code> 仅用到 <code>Vector3</code>、<code>Matrix4</code>、<code>Euler</code> 的三个类，原来通过 <code>public/math.js</code> 引入了 Three.js 的 tree-shaken 包体（255,998 B / gzip 57,408 B）。</p>
<p>本次以 <code>site/math.js</code>（<strong>2,151 B，零依赖</strong>）替代，仅实现所需接口；用 2000 组随机欧拉角与列主序矩阵变换对比原 Three.js 实现，<strong>最大数值误差为 0</strong>。全站脚本 gzip 从 160.8 KiB 降至 <strong>103.7 KiB（−35.5%）</strong>，单文件离线版从 521,874 B 降至 <strong>270,751 B（−48.1%）</strong>。WebGL 还会引入上下文丢失、低端机/隐私模式不可用与更高 GPU 占用，对 4000 个抽样点没有任何画质或吞吐收益，因此 <code>three</code> 依赖已从 <code>package.json</code> 移除。</p>
${stackChart()}
<div class="ok"><strong>选型结论：</strong>保留「原生 JS + CSS 3D + Canvas 2D + Rust/WASM + worker-rs」。把工程投入放在数据分流、自适应资源保护与离线部署上，而不是替换 UI 框架。</div>
</section>

<section id="model"><h2>3. 数据处理模型（公式推导）</h2>
<p>设本次归档的粉丝集合为 ${K('F_t')}$、关注集合为 ${K('G_t')}$，上一次归档的粉丝集合为 ${K('F_{t-1}')}$。对每个账号 ID ${K('id \\in \\mathbb{N}')}$，定义 3 位位标志：</p>
<div>${K('b(id) = \\mathbf{1}[id \\in F_t] + 2\\,\\mathbf{1}[id \\in G_t] + 4\\,\\mathbf{1}[id \\in F_{t-1}] \\in \\{0,1,\\dots,7\\}', true)}</div>
<p>一次流式扫描即可同时得到所有分类计数，无需多次遍历或建立字符串集合：</p>
<div>${K('N_m = |\\{ id : b(id) \\wedge m = m \\}|, \\qquad m \\in \\{1,\\dots,7\\}', true)}</div>
<ul>
<li>待回关 ${K('m=1')}$（${K('b \\wedge 2 = 0')}$）；互相关注 ${K('m=3')}$；当前未回粉 ${K('m=2,\\, b \\wedge 1 = 0')}$。</li>
<li>新增关注 ${K('b \\wedge 1 \\ne 0,\\, b \\wedge 4 = 0')}$；不再关注 ${K('b \\wedge 4 \\ne 0,\\, b \\wedge 1 = 0')}$；真爱粉 ${K('b \\wedge 5 = 5')}$。</li>
</ul>
<h3>哈希表内存下界</h3>
<p>内核使用开放寻址表，每槽 1 个 <code>u64</code> 键 + 1 字节标志，负载因子 ${K('\\alpha \\le 0.75')}$：</p>
<div>${K('M = 9 \\cdot 2^{\\lceil \\log_2 (n / \\alpha) \\rceil} \\;\\text{bytes}, \\qquad C_{\\text{browser}} = 2^{27} = 134{,}217{,}728', true)}</div>
<p>1 亿唯一 ID 对应 ${K('2^{27}')}$ 槽 ≈ <strong>1.21 GB</strong>；这是浏览器端唯一的结构性上限（受 WASM 线性内存与设备内存约束），不再有 96 MB 文件大小硬限制。原生 64 位版本地址上限 ${K('2^{36}')}$ 槽，但实际受下面的动态预算约束。</p>
<h3>动态资源预算与不卡顿条件</h3>
<p>设探测到可用物理内存 ${K('A')}$、总内存 ${K('R')}$、逻辑核心 ${K('C')}$、实时 CPU 负载 ${K('\\ell \\in [0,1]')}$。保留给系统与其他程序的内存带为 ${K('H = \\max(512\\,\\text{MiB},\\ 0.15R)')}$，星迹内存预算与基础线程数满足：</p>
<div>${K('B = \\min\\!\\left(0.55\\,(A-H),\\ 0.50R\\right), \\qquad T_0 = \\max\\!\\left(1,\\ C - \\max\\!(1,\\ \\lfloor 0.25C \\rfloor)\\right)', true)}</div>
<p>运行期按负载缩放线程：${K('\\ell > 0.80 \\Rightarrow T \\le 0.4T_0')}$，${K('0.65 < \\ell \\le 0.80 \\Rightarrow T \\le 0.6T_0')}$，且当 ${K('A < 1.2H')}$ 时进一步限制 ${K('T \\le 2')}$。因此始终保留 CPU 与内存余量，不会独占整机。</p>
<h3>100 亿条为何必须外部聚合</h3>
<p>设记录数 ${K('n = 10^{10}')}$（100 亿），唯一 ID 数 ${K('u \\le n')}$。单表内存下界约 ${K('12u \\approx 120\\,\\text{GiB}')}$（以 ${K('n=10^{10}')}$ 计），远超普通设备。哈希分区将其拆成 ${K('P = 2^k \\in [16,512]')}$ 个桶，按 ${K('\\pi(id) = \\mathrm{hash}(id) \\bmod P')}$ 保证相同 ID 落入同一桶：</p>
<div>${K('M_{\\text{peak}} \\approx 12\\cdot \\frac{u}{P} \\le B, \\qquad D_{\\text{tmp}} \\approx 9n \\;\\text{bytes} \\;(\\approx 90\\,\\text{GB})', true)}</div>
<p>第一遍流式扫描写入 ${K('(id:u64, bit:u8)')}$ 定长记录；第二遍逐桶用同一 <code>Engine</code> 合并位标志，全局计数为各桶之和 ${K('N_m = \\sum_{p=0}^{P-1} N_m^{(p)}')}$。若加 <code>--keep-index</code>，每桶输出紧凑索引 ${K('(id:u64, flags:u8)')}$，<code>--index</code> 子命令以 ${K('O(1)')}$ 内存流式筛选导出。</p>
<h3>耗时模型</h3>
<div>${K('T_{\\text{total}} \\approx \\max\\left(\\frac{S}{R_{\\text{scan}}},\\ \\frac{S}{R_{\\text{I/O}}}\\right) + T_{\\text{hash}} + \\mathbf{1}_{\\text{disk}}\\cdot\\frac{18n}{R_{\\text{disk}}}', true)}</div>
<p>其中 ${K('S \\approx 118n')}$ 为解压后字节数，${K('R_{\\text{scan}}')}$ 为 AVX2/SWAR 字节扫描吞吐，${K('T_{\\text{hash}} \\propto n')}$。100 亿条对应 ${K('S \\approx 1.18\\,\\text{TB}')}$ 输入与约 90 GB 临时分区读写，耗时由磁盘吞吐与读取下限决定，无法承诺固定秒数，但内存与核心占用始终有界。</p>
</section>
${resourceChart()}

<section id="perf"><h2>4. 性能实测</h2>
<p class="small">测试环境：本机 16 核 / 32 GB，真实 X 导出格式 118 字节/条（含 <code>userLink</code>）。</p>
${barChart()}
<table><tr><th>引擎</th><th>规模</th><th>解压后数据量</th><th>耗时</th><th>说明</th></tr>
<tr><td>Rust/WASM（浏览器）</td><td>1000 万</td><td>1.18 GB</td><td>3.68 s</td><td>内嵌页面，零请求</td></tr>
<tr><td>Rust 原生自适应 12 线程（AVX2）</td><td>1000 万</td><td>1.18 GB</td><td><strong>0.53 s</strong></td><td>内存模式，精确 10,000,000 条</td></tr>
<tr><td>Rust 原生磁盘分区（512 MB 预算）</td><td>1000 万</td><td>1.18 GB</td><td><strong>0.77 s</strong></td><td>16 分区，结果与内存模式一致</td></tr>
<tr><td>Rust 原生磁盘分区（128 MB 预算）</td><td>1000 万</td><td>1.18 GB</td><td><strong>0.82 s</strong></td><td>峰值内存仅约单桶表</td></tr>
<tr><td>Rust 原生 16 线程（SWAR）</td><td>1000 万</td><td>1.18 GB</td><td>0.85 s</td><td>本机</td></tr>
<tr><td>Rust 原生 16 线程</td><td>1 亿</td><td>12 GB</td><td><strong>9.1–14.8 s</strong></td><td>热缓存约 9 s，冷盘 11–15 s</td></tr></table>
${scalingChart()}
<div class="warn"><strong>诚实边界：</strong>本机热缓存下 1 亿条可做到约 9.1 秒，冷盘 11–15 秒；不能承诺任何硬件都硬保证 &lt;10 秒，因为 12 GB 磁盘读取本身就是下限。100 亿条约 1.18 TB 输入、90 GB 临时分区，按本机 1000 万条 0.77 s 线性外推约 10–20 分钟，耗时由磁盘吞吐决定；浏览器单线程 WASM 处理 1 亿条约需 35 秒以上，超大规模请用原生引擎的磁盘分区模式。</div>
</section>

<section id="capacity"><h2>5. 线上能处理多少条数据？</h2>
<p>这里必须区分「Cloudflare 线上托管」与「Cloudflare 边缘计算」两件事：</p>
<h3>5.1 主路径：浏览器内处理，Cloudflare 只做静态分发</h3>
<p>部署到 CF 后，用户打开页面，从 CF CDN 下载静态文件（整包约 384 KiB、gzip 155 KiB），随后 <strong>全部解析与统计都在用户自己的浏览器里完成</strong>。此时处理上限与 CF 无关：</p>
<div>${K('n_{\\max} = C_{\\max} = 2^{27} = 134{,}217{,}728 \\;\\text{唯一 ID}', true)}</div>
<p>实际建议：浏览器端 1000 万～3000 万条流畅；超过 5000 万条建议改用本机原生引擎。3D 照片墙与粒子视图每组抽样 4000 条，打印机与 CSV/快照导出上限 20 万条/类，保证界面不卡死。</p>
<h3>5.2 本机原生引擎：从 1 亿到 100 亿</h3>
<table><tr><th>模式</th><th>适用规模</th><th>内存占用</th><th>临时磁盘</th><th>触发条件</th></tr>
<tr><td>内存模式</td><td>≤ 预算 / 12 唯一 ID</td><td>≤ 动态预算 ${K('B')}$</td><td>0</td><td>${K('12u \\le B')}$</td></tr>
<tr><td>磁盘分区模式</td><td><strong>100 亿（10¹⁰）及以上</strong></td><td>单桶表 ≤ ${K('B')}$</td><td>约 ${K('9n')}$ 字节（100 亿 ≈ 90 GB）</td><td>${K('12u > B')}$ 或 <code>--disk</code></td></tr>
<tr><td>索引流式导出</td><td>任意已建索引</td><td>${K('O(1)')}$</td><td>紧凑索引约 ${K('9u')}$ 字节</td><td><code>--keep-index</code> + <code>--index</code></td></tr></table>
<p class="small">先用 <code>bulk-native --status</code> 查看探测到的核心数、可用内存、CPU 负载、磁盘剩余、基础线程与预算；<code>--work</code> 可把分区放到空间更大的磁盘，成功后自动清理临时分区。</p>
<h3>5.3 worker-rs 边缘 API：免费额度下的容量</h3>
<p>Cloudflare Workers Free 硬性限制：<strong>10 ms CPU / 请求、128 MB 内存、100,000 请求 / 天、100 MB 请求体</strong>。边缘 <code>/api/scan</code> 以分片方式复用 Rust 核心，单次上限 ${K('B_{\\max}=2\\,\\text{MiB}')}$：</p>
<div>${K('n_{\\text{req}} = \\min\\!\\left(\\frac{B_{\\max}}{L},\\ \\frac{t_{\\text{CPU}} \\cdot R_{\\text{edge}}}{1}\\right) \\approx \\frac{2\\,\\text{MiB}}{118\\,\\text{B}} \\approx 17{,}800\\;\\text{条/请求}', true)}</div>
<div>${K('N_{\\text{day}} = q_{\\text{day}} \\cdot n_{\\text{req}} = 10^5 \\times 1.7\\times 10^4 \\approx 1.7 \\times 10^9\\;\\text{条/天（理论上限）}', true)}</div>
<p>单次请求只花约 1–3 ms CPU，稳稳落在 10 ms 内；同一请求<strong>不持久化任何状态</strong>，返回该分片的去重 ID 与 8 类计数，由客户端汇总。因此「线上单次」上限约 <strong>1.7 万条 / 2 MiB</strong>，「线上免费额度」理论日吞吐约 <strong>17 亿条</strong>（前提是客户端主动分片上传，且受网络往返与隐私意愿约束）。</p>
<p class="ok"><strong>计费边界</strong>：线上为 Cloudflare Pages + Pages Functions 高级模式（<code>_worker.js</code>），静态页面与离线包直接由 Pages 提供，静态请求<strong>免费且不限数量</strong>，也不消耗 Functions 额度；只有主动请求 <code>/api/*</code> 才进入 worker-rs。Pages Functions 与 Workers Free 共用配额（10 万次/天、10 ms CPU/请求），超额返回错误（429 / 1027）而<strong>不会自动扣费</strong>，无需绑定信用卡；项目不依赖 KV、R2、D1、Durable Objects 等计费服务。</p>
<p class="small">可用 <code>GET /api/bench?bytes=2097152</code> 在你的部署上现场实测边缘吞吐；<code>GET /api/info</code> 返回当前限额参数。</p>
${archChart()}
</section>

<section id="deploy"><h2>6. 零成本部署教程（线上 + 离线）</h2>
<h3>6.0 先决定部署在哪：按数据规模分流</h3>
<p>不一定所有数据都要在线上处理。星迹的「线上」只是把<strong>静态页面</strong>交给 Cloudflare CDN 分发，真实归档从来不上传；当归档大到浏览器装不下时，直接用<strong>离线工具包</strong>在本机跑原生引擎。两者都 $0 成本。</p>
<table><tr><th>场景</th><th>部署/运行方式</th><th>需要联网</th><th>适用规模</th></tr>
<tr><td>给别人用、分享链接</td><td>Cloudflare Pages Free（两条命令）</td><td>首次加载页面</td><td>≤3000 万条流畅</td></tr>
<tr><td>自己用、完全断网</td><td>离线工具包里的 <code>orbit-offline.html</code></td><td>完全不需要</td><td>≤3000 万条</td></tr>
<tr><td>超大归档 / 上亿 / 100 亿</td><td>离线工具包里的 <code>bulk-native.exe</code>（macOS/Linux 编译）</td><td>完全不需要</td><td><strong>100 亿（10¹⁰）及以上</strong></td></tr></table>
<h3>6.1 离线工具包部署（大归档首选，3 步完成）</h3>
<p>站点与 README 旁提供 <a href="../xingji-offline.zip" download><code>xingji-offline.zip</code>（约 301 KB，解压即用，无需安装）</a>，内含：</p>
<ul>
<li><code>orbit-offline.html</code>：单文件离线页面，已内嵌 117 KB Rust/WASM 内核，CSP <code>default-src 'none'</code>，双击即用；</li>
<li><code>bulk-native.exe</code>：Windows 64 位自适应原生引擎，静态链接 CRT，不依赖 VC++ 运行库，无需 Rust / Node 环境；</li>
<li><code>run-offline.bat</code>：拖拽助手，把名单文件拖上去即可运行；</li>
<li><code>离线部署与使用.md</code>：完整离线说明与常见问题。</li>
</ul>
<p><strong>Windows 步骤</strong>：① 解压 <code>xingji-offline.zip</code> 到任意目录（如 <code>D:\\xingji\\</code>）→ ② 从 X 下载归档并解压，进入 <code>data</code> 目录，确认 <code>follower*.js</code>、<code>following*.js</code> 及所有分卷齐全 → ③ 把名单文件一起拖到 <code>run-offline.bat</code> 上；或在 <code>data</code> 目录打开命令行：</p>
<pre><code>"D:\\xingji\\bulk-native.exe" --status
"D:\\xingji\\bulk-native.exe" follower*.js following*.js
"D:\\xingji\\bulk-native.exe" follower*.js following*.js --old old-follower*.js   # 两档对比</code></pre>
<p><strong>100 亿条（10¹⁰）离线步骤</strong>：先 <code>--status</code> 检查磁盘剩余（100 亿条约需 90 GB 临时空间），再指定大磁盘与内存预算，并保留紧凑索引供后续 O(1) 内存导出：</p>
<pre><code>bulk-native.exe --disk --mem-mb 4096 --work D:\\bigdisk --keep-index follower*.js following*.js
bulk-native.exe --index D:\\bigdisk --require 3 --out mutual.txt     # 互相关注
bulk-native.exe --index D:\\bigdisk --require 5 --out loyal.txt      # 真爱粉（两档对比时）</code></pre>
<p><strong>macOS / Linux 离线部署</strong>：<code>orbit-offline.html</code> 无需任何环境即可双击使用（千万级以内）；<code>bulk-native.exe</code> 仅适用于 Windows，处理上亿 / 100 亿条请用系统自带 Rust 编译器编译一次原生引擎（零第三方 crate，无需联网）：</p>
<pre><code>rustc --edition 2021 -C opt-level=3 -C lto=fat -C panic=abort rust/native.rs -o bulk-native
chmod +x bulk-native
./bulk-native --status
./bulk-native follower*.js following*.js
./bulk-native --disk --mem-mb 4096 --work /Volumes/BigDisk --keep-index follower*.js following*.js
./bulk-native --index /Volumes/BigDisk --require 3 --out mutual.txt</code></pre>
<p><strong>断网验证</strong>：关闭 Wi-Fi 后双击 <code>orbit-offline.html</code> 导入任意归档，确认功能正常；再用原生引擎处理一份解压名单。页面不发起任何外部请求，原生引擎只读你指定的本地文件、只写 <code>--work</code> 临时目录（成功后自动删除）。</p>
<div class="warn"><strong>常见问题：</strong>Windows cmd 不展开通配符时，直接把分卷文件拖到 <code>run-offline.bat</code>，或改用 PowerShell；提示磁盘不足时用 <code>--work</code> 指向更大的盘并调小 <code>--mem-mb</code>；<code>bulk-native.exe</code> 零依赖、不联网、不改系统，若被杀毒软件拦截可加白名单或按上面命令自行编译。</div>
<h3>6.2 本地源码运行（无需任何账号）</h3>
<pre><code># 方式 A：双击单文件离线版（已内嵌 Rust/WASM，零外部请求）
orbit-offline.html

# 方式 B：本地静态预览
npm ci
npm start

# 方式 C：从源码重新生成离线工具包（会重建 orbit-offline.html 与 xingji-offline.zip）
npm run build:rust
npm run build:worker
npm run build
npm run offline:kit</code></pre>
<h3>6.3 Cloudflare Pages Free 上线（$0 / 月）</h3>
<p>本项目已预编译好 <code>worker-rs</code> 产物并随 <code>pages/</code> 提供 <code>_worker.js</code> 与 <code>index_bg.wasm</code>，Pages 会自动启用 Functions 高级模式提供 <code>/api/*</code> 接口；<strong>部署端不需要安装 Rust 或 cargo</strong>，也不需要 KV / R2 / D1。进入 <code>pages/</code>（或仅含静态输出的目录）执行两条命令：</p>
<pre><code>npx wrangler login
npx wrangler pages deploy . --project-name &lt;项目名&gt; --branch production</code></pre>
<p>完成后得到不带账号子域的 <code>https://&lt;项目名&gt;.pages.dev</code>（本项目为 <code>https://xingji-wall.pages.dev</code>）。静态页面、离线工具包下载、教程文档由 Pages 免费无限量分发，<code>/api/*</code> 由 worker-rs 处理，<strong>无服务器、无运维费用</strong>。</p>
<div class="ok"><strong>已验证：</strong>线上 <code>/api/info</code>、<code>/api/bench</code> 与 <code>/api/scan</code> 返回 worker-rs 的 JSON，静态首页、技术文档与离线包下载均正常；本地 <code>wrangler pages dev</code> 同步通过。</div>
<h3>6.4 需要重新构建时（可选）</h3>
<pre><code>npm run build:rust   # 重新生成内嵌 WASM、离线版与原生 exe
npm run build        # 重新生成 pages/（含 docs 与离线工具包）
node docs.mjs        # 重新生成本文档（含 KaTeX 与 SVG 图表）
(cd cloudflare/worker &amp;&amp; worker-build --release)  # 重新构建 worker-rs</code></pre>
</section>

<section id="usage"><h2>7. 使用教程（按规模分流）</h2>
<h3>7.1 先申请归档</h3>
<p>在 X 中打开「设置和隐私 → 你的账号 → 下载你的数据存档」，收到通知后下载 ZIP。解压后进入 <code>data</code> 目录，确认 <code>follower.js</code>（关注你的人）与 <code>following.js</code>（你关注的人）及所有 <code>-partN.js</code> 分卷齐全；<strong>遗漏分卷会导致名单少人</strong>。</p>
<h3>7.2 按解压后的大小选路径</h3>
<table><tr><th>解压后体量</th><th>怎么做</th><th>看到什么</th></tr>
<tr><td>&lt; 16 MB（约 13 万条以内）</td><td>打开在线页或离线页 →「导入归档」选 ZIP 或两份 JS</td><td>完整照片墙、粒子双星、取关打印机</td></tr>
<tr><td>16 MB ～ 数 GB（千万级）</td><td>同样直接导入 ZIP，自动进入海量模式（浏览器内 Rust/WASM 流式解析）</td><td>全量统计 + 每组抽样 4000 条可视化；打印机/CSV/快照导出上限 20 万条/类</td></tr>
<tr><td>数 GB 以上（上亿 / 100 亿）</td><td><strong>走离线部署</strong>（见 6.1）：用 <code>bulk-native.exe</code> 处理解压后的 <code>follower*.js</code> / <code>following*.js</code>；需要看图时再把 ZIP 或抽样快照导入页面</td><td>原生引擎输出全量 JSON 统计与可选紧凑索引，不受浏览器内存上限约束</td></tr></table>
<h3>7.3 常规流程（轻量 / 中量）</h3>
<ol>
<li>首次导入后点「导出快照」，按账号和日期保存本地 ZIP；下次先导入新归档，再点「旧归档」选择上次快照，即可看到新增关注、不再关注、真爱粉与仍关注的流失账号。</li>
<li>在 3D 照片墙点击头像，复制卡片上显示的 <code>@用户名</code>；真实归档只有数字 ID 时复制完整 ID。非安全上下文（如 <code>file://</code>）会自动降级到剪贴板兼容方案。</li>
<li>在取关打印机按分类查看小票，可搜索、翻页、复制 ID 列表或导出 CSV；CSV 用表格软件打开时把 <code>accountId</code> 列设为文本，避免长数字失真。</li>
<li>点击「清除数据」或刷新页面即恢复示例，不会删除本机下载文件与剪贴板内容。</li>
</ol>
<h3>7.4 超大归档的离线流程（上亿 / 100 亿）</h3>
<ol>
<li>下载并解压 <code>xingji-offline.zip</code>；运行 <code>bulk-native.exe --status</code> 查看本机线程数与内存预算，必要时用 <code>--threads</code> / <code>--mem-mb</code> 限流。</li>
<li>解压 X 归档，把所有 <code>follower*.js</code> 与 <code>following*.js</code> 拖到 <code>run-offline.bat</code>，或命令行运行 <code>bulk-native.exe follower*.js following*.js</code>。引擎自动在内存模式与磁盘分区模式间切换。</li>
<li>需要两档对比时，保留上次归档的 <code>follower*.js</code>，运行 <code>bulk-native.exe follower*.js following*.js --old old-follower*.js</code>；结果 JSON 的 <code>counts[5]</code> 为真爱粉、<code>counts[4]</code> 为不再关注。</li>
<li>100 亿级加 <code>--disk --mem-mb 4096 --work D:\\bigdisk --keep-index</code>，后续用 <code>--index D:\\bigdisk --require 3 --out mutual.txt</code> 以 O(1) 内存流式导出名单。</li>
<li>如果想看可视化，把原始 ZIP 或页面导出的抽样快照导入 <code>orbit-offline.html</code>；全量统计与最终名单仍以原生引擎结果为准。</li>
</ol>
<p>分类有重叠，人数不能直接相加；名单从归档中消失也可能是账号停用、封禁或分卷缺失，无法证明主动取关或确切时间。</p>
</section>

<section id="privacy"><h2>8. 隐私与边界</h2>
<p>页面 CSP 为 <code>connect-src 'none'</code>，真实归档默认 <strong>只在本机浏览器内处理</strong>，不上传、不写入 localStorage、不设埋点。worker-rs 的 <code>/api/*</code> 是主动调用的边缘计算/基准接口，仅在客户端显式请求时接收所选分片，不落盘、不记日志；如完全不想与外部通信，使用 <code>orbit-offline.html</code> 或本机原生引擎即可。原生磁盘分区只写入本地临时目录，成功后自动删除（<code>--keep-index</code> 时仅保留紧凑索引）。</p>
<p><strong>X 官方归档完整性边界</strong>：粉丝/关注文件只含数字 ID，不含用户名与关注时间；归档是快照而非实时镜像，近期内容可能滞后；已删除帖子仅保留约 14 天，收藏不在归档内；部分账号即便 <code>isPartialArchive</code> 为 <code>false</code> 也可能缺少个别名单文件。<code>follower*.js</code> / <code>following*.js</code> 的分卷遗漏同样会造成统计偏差。</p>
<p class="small">生成时间：2026-12-29 · 星迹 v1.0.0 · 文档中的公式由 KaTeX 预渲染，图表为内联 SVG，离线可读。</p>
</section>
</div></body></html>`

fs.mkdirSync('docs', {recursive: true})
fs.writeFileSync('docs/index.html', html)
console.log('docs/index.html', (html.length / 1024).toFixed(0) + ' KB', 'katex fonts', usedFonts.size)
