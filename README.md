# 星迹 · X 关系星图

> 一个为 X 用户看清「谁留下、谁离开、谁与你互相关注」的本地关系星图——名单只属于你自己。

**用什么技术**：原生 HTML / CSS / JavaScript（CSS 3D 照片墙、Canvas 2D 粒子双星）、fflate、零依赖 Rust 核心（浏览器 WebAssembly + 本机多线程与磁盘分区）、Cloudflare Pages Free / worker-rs（Pages Functions）。

**实现了什么**：导入 X 归档的 `follower*.js` / `following*.js`，流式统计粉丝与关注并对比两档快照，提供 3D 照片墙、粒子双星、取关打印机、复制与 CSV 导出；支持在线页、单文件离线页和本机原生引擎。

**解决了什么问题**：X 不提供直观的粉丝与关注变化视图，第三方关系分析又常要求上传名单或授权账号。星迹只用你的官方归档，就能看清谁新关注、谁悄悄离开、谁一直互相关注，对比两档快照识别单向关注、批量取关与异常账号，帮你判断关系是否对等、往来是否真实；所有名单只在自己设备上分析，不必交给别人的服务器。

线上：`https://xingji-wall.pages.dev` · 离线包：`xingji-offline.zip` · 单文件：`orbit-offline.html` · 技术文档：[`docs/index.html`](docs/index.html)
源码：[GitHub](https://github.com/hushuyuan1315/xingji) · [Gitee](https://gitee.com/onetree1314/xingji)

## X 官方归档的事实边界

- 粉丝/关注名单（`follower*.js` / `following*.js`）**只有数字账号 ID**，不含用户名、关注时间，因而照片墙在真实归档下显示的是 ID 尾缀而不是 `@名字`；示例/测试数据与快照中的 `@名字` 可以点击直接复制。
- 归档是生成时刻的**快照而非实时镜像**：排队和打包可能造成近期数据滞后；`deleted-tweets.js` 只保留约 14 天删除记录；收藏（Bookmarks）不在归档内；点赞数据也可能不完整。
- 有实测显示，即便 `isPartialArchive` 为 `false`，个别归档也可能缺少 `follower.js` / `following.js` 等文件；分卷遗漏同样会造成名单少人。
- 因此「不再关注」只表示 ID 不在本次名单中，可能是主动取关、账号停用/封禁、归档滞后或分卷缺失，不能据此断定取关原因与时间。

## 数据处理能力与性能

星迹由零依赖 Rust 核心驱动：浏览器内以 WebAssembly 流式运行，本机可用原生多线程与磁盘分区引擎处理超大规模归档，Cloudflare 边缘引擎复用同一份核心。

1. **零依赖 Rust 核心（`rust/core.rs`）**：SWAR + x86_64 AVX2 运行时分派跳引号，状态机解析 `"accountId"`，容忍空白/分块边界/分卷，直接把数字转 `u64`；splitmix64 哈希 + 开放寻址位标志表，每槽 `u64` 键 + 1 字节标志（bit0 本次粉丝 / bit1 本次关注 / bit2 旧粉丝），一次扫描同时算出交集、差集与两档对比。位置感知扫描器用 `[start, end)` 绝对偏移精确归属每条记录，多线程重叠区不重复、不漏计。
2. **动态资源自适应与保护（不假设固定核数）**：零依赖探测逻辑核心数、实时 CPU 负载、可用物理内存、磁盘剩余空间。默认预留 ≥512 MiB 且 ≥15% 总内存、约 25% 逻辑核心给系统与其它程序；内存预算默认只取「可用内存 − 预留」的 55%（上限总内存 50%）；运行中每 200 ms 复测负载与可用内存，按压力动态伸缩工作线程（`--status` 可查看探测结果，可用 `--threads`、`--mem-mb` 覆盖）。浏览器端按 `navigator.deviceMemory` 限定 WASM 表容量（约 1/4 设备内存，上限 2²⁷ 槽），低配机也不会被拖垮。
3. **内存模式 / 磁盘分区模式自动切换**：估算唯一 ID 所需内存，放得下走多线程内存表；放不下自动走外部聚合——复用同一 `Scanner` 与 `Engine::route` 把 ID 按哈希分桶落盘（16–512 分区），再逐桶用同一 `Engine` 聚合，峰值内存只等于单个分区，支持 **100 亿条（10¹⁰）** 级别的总量；`--keep-index` 保留紧凑索引，`--index` 子命令以 O(1) 内存流式导出 ID。
4. **浏览器流式管线**：`site/bulk.js` 先用 ZIP 中央目录只抽取关系文件（跳过 media/图片），fflate 逐块解压直接喂内核；ID 导出按 WASM 暂存区分块，消除大列表越界写；>16 MB 自动切换全量统计 + 抽样视图（3D/粒子每组抽样 4000 条，打印机与 CSV/快照导出上限 20 万条/类），WASM 不可用时回退纯 JS `site/bulk-js.js`。
5. **Cloudflare worker-rs 边缘引擎（`cloudflare/worker/`）**：复用同一份 `rust/core.rs`，通过 `worker` crate 编译为 WASM，由 Pages Functions 提供 `/api/*` 接口。

本机 16 核 / 32 GB、真实 X 格式 118 字节/条实测（实际速度取决于设备与磁盘状态）：

| 引擎                         | 规模      | 数据量     | 耗时                               |
| -------------------------- | ------- | ------- | -------------------------------- |
| Rust/WASM（浏览器）             | 1000 万  | 1.18 GB | 3.68 s                           |
| Rust 原生自适应（12 线程，AVX2）     | 1000 万  | 1.18 GB | **0.53 s**                       |
| Rust 原生自适应（磁盘分区 512 MB 预算） | 1000 万  | 1.18 GB | **0.77 s**                       |
| Rust 原生自适应（磁盘分区 128 MB 预算） | 1000 万  | 1.18 GB | **0.82 s**                       |
| Rust 原生 16 线程（SWAR）        | 1000 万  | 1.18 GB | 0.85 s                           |
| Rust 原生 16 线程              | 1 亿     | 12 GB   | 9.1–14.8 s（热缓存约 9 s）             |
| worker-rs 边缘 `/api/scan`   | 1.7 万/片 | 2 MiB   | 约 5 ms（Workers Free 10 ms CPU 内） |

**容量边界（诚实说明）**：

| 路径                     | 记录规模                             | 内存/磁盘占用                      | 说明                                                                                                                 |
| ---------------------- | -------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 浏览器主路径                 | 建议 ≤3000 万，硬上限 2²⁷ = 1.34 亿唯一 ID | 受设备内存自动限制                    | 单线程 WASM，1 亿条约 35 s 以上，受 HTML/JS 内存上限约束                                                                            |
| 原生内存模式                 | 取决于可用内存（约 9 B/唯一 ID）             | 默认不超预算                       | 速度与核数、内存带宽相关                                                                                                       |
| 原生磁盘分区模式               | **100 亿（10¹⁰）及以上**               | 约 9 B/条临时分区 + 9 B/唯一 ID 可选索引 | 内存占用有界；100 亿 ≈ 1.18 TB 原始文本、约 90 GB 临时分区；按本机 1000 万条 0.77 s 线性外推约 10–20 分钟，耗时由磁盘吞吐决定，不能承诺固定秒数；先用 `--status` 检查磁盘剩余 |
| Cloudflare `/api/scan` | 单次 ≤2 MiB ≈ 1.7 万条               | Worker 128 MB 内              | 免费 10 ms CPU/请求，10 万请求/天理论日吞吐约 17 亿条，默认不上传真实数据                                                                     |

带 SVG 图表与 KaTeX 公式渲染的完整文档见 [`docs/index.html`](docs/index.html)（也可在线访问 `/docs/`）。

## 部署教程（线上 + 离线，$0 成本）

**不一定所有数据都要在线上处理。** Cloudflare 只负责分发静态页面，真实归档始终在用户设备解析；归档特别大时，直接走离线部署。

### 按规模选部署路径

| 场景          | 路径                                                          | 联网需求   | 适用规模               |
| ----------- | ----------------------------------------------------------- | ------ | ------------------ |
| 分享链接给别人用    | Cloudflare Pages Free                                       | 首次加载页面 | ≤3000 万条流畅         |
| 自己用、断网环境    | `xingji-offline.zip` 中的 `orbit-offline.html`                | 完全不需要  | ≤3000 万条           |
| 上亿 / 100 亿条 | `xingji-offline.zip` 中的 `bulk-native.exe`（macOS/Linux 自行编译） | 完全不需要  | **100 亿（10¹⁰）及以上** |

### 离线部署（大归档首选，Windows 三步）

1. 下载并解压 `xingji-offline.zip`（约 301 KB，含 `orbit-offline.html`、`bulk-native.exe`、`run-offline.bat`、`离线部署与使用.md`）。**不需要安装包，也不需要 Rust、Node 或 VC++ 运行库**：`bulk-native.exe` 已静态编译，Windows 解压即用；`orbit-offline.html` 是内嵌全部资源的单文件页面。
2. 从 X 申请并解压归档，进入 `data` 目录，确认 `follower*.js`、`following*.js` 及所有分卷齐全。
3. 把名单文件一起拖到 `run-offline.bat` 上；或在命令行执行：

```bat
"D:\xingji\bulk-native.exe" --status
"D:\xingji\bulk-native.exe" follower*.js following*.js
"D:\xingji\bulk-native.exe" follower*.js following*.js --old old-follower*.js   # 两档对比
# 100 亿级：先确认约 90 GB 临时磁盘空间，再指定大磁盘与内存预算并保留索引
"D:\xingji\bulk-native.exe" --disk --mem-mb 4096 --work D:\bigdisk --keep-index follower*.js following*.js
"D:\xingji\bulk-native.exe" --index D:\bigdisk --require 3 --out mutual.txt
```

macOS / Linux：`bulk-native.exe` 仅适用于 Windows；单文件页面 `orbit-offline.html` 无需任何运行环境即可双击打开（千万级以内）。上亿 / 100 亿条需安装 `rustc` 后编译一次原生引擎（零第三方 crate，无需联网下载依赖）：

```bash
rustc --edition 2021 -C opt-level=3 -C lto=fat -C panic=abort rust/native.rs -o bulk-native
chmod +x bulk-native
./bulk-native --status
./bulk-native follower*.js following*.js
./bulk-native --disk --mem-mb 4096 --work /Volumes/BigDisk --keep-index follower*.js following*.js
./bulk-native --index /Volumes/BigDisk --require 3 --out mutual.txt
```

断网验证：关闭 Wi-Fi 后双击 `orbit-offline.html` 导入任意归档，再用原生引擎处理一份解压名单；页面 CSP 为 `default-src 'none'`，零外部请求，原生引擎只写 `--work` 指定临时目录（成功后自动删除）。常见问题（cmd 通配符不展开、杀毒误报、磁盘不足等）见包内 `离线部署与使用.md` 或 `docs/index.html#deploy`。

### 本地源码运行

双击 `orbit-offline.html`（或 `pages/index.html`，本地 `file://` 打开时会自动切到同目录的单文件版），或 `npm ci && npm start` 后访问 `http://127.0.0.1:5192`。重新打包离线产物：`npm run build:rust && npm run build && npm run offline:kit`。手动限流示例：

```bash
./rust/bulk-native --threads 4 --mem-mb 1024 follower*.js following*.js
```

Windows 自行编译命令（静态链接 CRT，不依赖 VC++ 运行库）：`rustc --edition 2021 -C opt-level=3 -C lto=fat -C panic=abort -C target-feature=+crt-static rust/native.rs -o rust/bulk-native.exe`。

### Cloudflare Pages Free + worker-rs（$0 / 月）

Cloudflare 只分发静态页面与按需边缘接口，真实归档默认始终在用户设备解析。`pages/` 已包含预编译的 `_worker.js` 与 `index_bg.wasm`（worker-rs），部署端无需 Rust / Node 构建，也无需绑定信用卡：

```bash
cd pages
npx wrangler login
npx wrangler pages deploy . --project-name <项目名> --branch production
```

本项目线上地址为 `https://xingji-wall.pages.dev`（`xingji.pages.dev` 已被他人占用，故项目名加后缀）。Pages 自动启用 Functions 高级模式：`/api/*` 由 worker-rs 处理，其余请求走静态资源。静态请求与带宽**免费且不限量**；Functions 与 Workers Free 共用 10 万次/天、10 ms CPU/请求的硬限额，Pages 另有 500 次构建/月限制；超额只拒绝本次请求或部署，**不会自动扣费**。

重新构建静态产物（可选）：`npm run build:rust`、`npm run build`、`(cd cloudflare/worker && worker-build --release)`。

## 使用教程（按归档规模分流）

1. **申请归档**：X →「设置和隐私 → 你的账号 → 下载你的数据存档」，收到通知后下载 ZIP；解压后确认 `data` 目录内 `follower*.js`、`following*.js` 及所有分卷齐全。
2. **轻量（< 16 MB，约 13 万条以内）**：打开在线页或离线页 →「导入归档」选 ZIP 或两份 JS，可完整浏览照片墙、粒子双星、取关打印机。
3. **中量（16 MB ～ 数 GB，千万级）**：同样直接导入 ZIP，自动进入海量模式（浏览器内 Rust/WASM 流式解析、全量统计 + 抽样视图；打印机/CSV/快照导出上限 20 万条/类）。
4. **海量（数 GB 以上，上亿 / 100 亿）**：走上面的离线部署，用 `bulk-native.exe` 处理解压后的名单；需要可视化时再把原始 ZIP 或抽样快照导入 `orbit-offline.html`，全量统计与导出以原生引擎结果为准。
5. **两档对比**：首次导入后点「导出快照」保存 ZIP；下次先导入新归档再点「旧归档」选上次快照。离线模式下保留上次 `follower*.js` 并用 `--old` 传入，即可算出新增关注、不再关注、真爱粉。
6. **复制与导出**：3D 照片墙点击头像复制卡片显示的 `@用户名`（真实归档只有数字 ID 时复制完整 ID）；打印机支持搜索、翻页、复制 ID 列表、导出 CSV；CSV 打开时把 `accountId` 列设为文本。点击「清除数据」或刷新页面即恢复示例，不会删除本机文件与剪贴板内容。

**边缘接口**：

- `GET /api/info`：引擎版本与限额参数；
- `GET /api/bench?bytes=2097152`：现场基准测试；
- `POST /api/scan?kind=follower&bit=1&limit=30000`：≤2 MiB 分片扫描，返回去重 ID 与 8 类计数，不落盘、不记日志。

### 隐私说明

真实归档默认完全在本地浏览器处理（`connect-src 'none'`）。`/api/*` 仅在主动调用时接收所选分片；若完全不想与外部通信，使用 `orbit-offline.html` 或本机原生引擎即可。请勿开启第三方埋点；打开外部 X 链接会访问 X。原生磁盘分区仅写入本地临时目录，成功后自动删除（指定 `--keep-index` 时仅保留紧凑索引）。

星迹是独立开源项目，非 X 官方产品，与 X Corp. 无关联或授权关系；页面、分享图与文档中的星轨图标为原创设计，不使用 X 官方图标文件，文中「X」仅指代 X 平台与归档来源。

## 源码与许可

- GitHub：https://github.com/hushuyuan1315/xingji
- Gitee：https://gitee.com/onetree1314/xingji
- 许可：MIT（见 `LICENSE`），欢迎提交 Issue 与 Pull Request。

