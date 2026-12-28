import fs from 'node:fs'
import path from 'node:path'
import {zipSync,strToU8} from 'fflate'

const guide = `# 星迹 · 离线部署与使用说明

适用对象：归档很大（千万 / 上亿 / 100 亿条）、不想上传任何数据、或没有网络的环境。
本包完全离线运行，不联网、不写注册表、不写浏览器存储，所有计算都在你自己的电脑上完成。

## 一、包内文件

| 文件 | 用途 |
|---|---|
| \`orbit-offline.html\` | 单文件离线页面，已内嵌 Rust/WASM 内核，双击即可打开，零外部请求 |
| \`bulk-native.exe\` | Windows 64 位原生自适应引擎，处理上亿 / 100 亿条 |
| \`run-offline.bat\` | Windows 拖拽助手，把名单文件拖上去即可运行 |
| \`离线部署与使用.md\` | 本说明 |

**不需要安装，不需要 Rust / Node / VC++ 运行库**：Windows 下 \`bulk-native.exe\` 已静态编译（仅依赖系统自带 DLL），\`orbit-offline.html\` 已内嵌 CSS、JS 与 Rust/WASM 内核，解压后双击即可运行。

## 二、按归档规模选路（先看这里）

| 归档解压后 | 推荐路径 | 是否需要联网 |
|---|---|---|
| < 16 MB（约 13 万条以内） | 双击 \`orbit-offline.html\` → 导入 ZIP 或 \`follower.js\` + \`following.js\` | 不需要 |
| 16 MB ～ 数 GB（千万级） | 双击 \`orbit-offline.html\` → 直接选原 ZIP，浏览器内 Rust/WASM 流式统计 | 不需要 |
| > 数 GB（上亿 / 100 亿条） | 解压归档 → 用 \`bulk-native.exe\` 离线处理 → 需要看图时再用页面导入抽样快照 | 不需要 |

说明：网页版上限为 2²⁷ = 1.34 亿唯一 ID，且受设备内存限制；超过 5000 万条建议直接用原生引擎。
原生引擎会自动检测 CPU 核数、实时负载、可用内存与磁盘剩余，预留系统余量，不会把电脑拖卡。

## 三、Windows 离线部署（三步）

### 第 1 步：解压与查看本机资源
把 \`xingji-offline.zip\` 解压到任意本地目录（例如 \`D:\\xingji\\\`）。
打开命令提示符（Win + R → 输入 \`cmd\` → 回车），进入该目录并运行：

\`\`\`bat
cd /d D:\\xingji
bulk-native.exe --status
\`\`\`

输出会显示逻辑核心数、可用内存、CPU 负载、磁盘剩余、自动基础线程数与内存预算。

### 第 2 步：从 X 下载并解压归档
在 X 中打开「设置和隐私 → 你的账号 → 下载你的数据存档」，收到通知后下载 ZIP。
用系统自带的解压或 7-Zip 解压，进入 \`data\` 目录，找到：

- \`follower.js\`（可能还有 \`follower-part1.js\`、\`follower-part2.js\` …）
- \`following.js\`（可能还有 \`following-part1.js\` …）

**所有分卷必须齐全**，遗漏分卷会导致统计偏少。

### 第 3 步：处理名单

**方式 A（最简单，拖放）**：把 \`data\` 目录里所有 \`follower*.js\` 与 \`following*.js\` 文件一起选中，拖到 \`run-offline.bat\` 上松开。窗口会显示 JSON 统计结果。

**方式 B（命令行，推荐大归档）**：在 \`data\` 目录打开命令提示符，执行：

\`\`\`bat
"D:\\xingji\\bulk-native.exe" follower*.js following*.js
\`\`\`

结果 JSON 中 \`counts\` 的 8 个数字对应 3 位位标志：
bit0 = 本次粉丝，bit1 = 本次关注，bit2 = 上次粉丝。
例如 \`counts[3]\` = 互相关注，\`counts[1]\` = 待回关，\`counts[2]\` = 当前未回粉。

### 两档对比（新增 / 不再关注 / 真爱粉）
保留上一次的 \`follower*.js\`，与本次一起传给 \`--old\`：

\`\`\`bat
"D:\\xingji\\bulk-native.exe" follower*.js following*.js --old old-follower*.js
\`\`\`

\`counts[5]\` = 真爱粉（两次都是粉丝），\`counts[1]\` 在对比模式下 = 新增关注，\`counts[4]\` = 不再关注。

## 四、100 亿条（10¹⁰）离线处理

100 亿条约 1.18 TB 原始文本，单表需要约 120 GiB 内存，普通电脑装不下。
引擎会自动切换到**磁盘分区外部聚合**：第一遍把 ID 按哈希写入分区文件，
第二遍逐桶用同一内核合并，峰值内存只等于单个分区。

\`\`\`bat
REM 先确认磁盘空间：100 亿条约需 90 GB 临时空间
bulk-native.exe --status

REM 指定大磁盘作为临时目录，限制内存预算 4 GB，并保留紧凑索引
bulk-native.exe --disk --mem-mb 4096 --work D:\\bigdisk --keep-index follower*.js following*.js

REM 之后以 O(1) 内存流式导出任意分类（3 = 互相关注，5 = 真爱粉）
bulk-native.exe --index D:\\bigdisk --require 3 --limit 100000 --out mutual.txt
bulk-native.exe --index D:\\bigdisk --require 5 --limit 0 --out loyal.txt
\`\`\`

- \`--mem-mb M\`：手动限制内存预算（MB），例如在办公电脑上设 2048。
- \`--threads N\`：手动限制线程数，例如 \`--threads 4\`。
- \`--work DIR\`：把临时分区放到剩余空间更大的盘；成功后自动清理，加 \`--keep-index\` 才保留紧凑索引。
- 100 亿条耗时由磁盘吞吐决定，无法承诺固定秒数，但内存与 CPU 占用始终有界。

## 五、macOS / Linux 离线部署

本包内的 \`bulk-native.exe\` 是 Windows 可执行文件。macOS / Linux 下 \`orbit-offline.html\` 无需任何环境即可双击使用（千万级以内）；处理上亿 / 100 亿条请用系统自带的 Rust 编译器编译一次原生引擎（零第三方 crate，无需联网下载依赖）：

\`\`\`bash
# 安装 rustc（如尚未安装）：https://rustup.rs
rustc --edition 2021 -C opt-level=3 -C lto=fat -C panic=abort rust/native.rs -o bulk-native
chmod +x bulk-native
./bulk-native --status

# 处理名单（shell 会自动展开通配符）
./bulk-native follower*.js following*.js
./bulk-native follower*.js following*.js --old old-follower*.js
./bulk-native --disk --mem-mb 4096 --work /Volumes/BigDisk --keep-index follower*.js following*.js
./bulk-native --index /Volumes/BigDisk --require 3 --out mutual.txt
\`\`\`

页面部分无需编译：直接用浏览器打开 \`orbit-offline.html\` 即可（macOS / Linux / Windows 通用）。

## 六、把离线结果带回页面查看

原生引擎默认输出统计 JSON；如果想要可交互的名单，从引擎导出 ID 文本后，
在 \`orbit-offline.html\` 中点击「导入归档」选择原始 ZIP 或 \`follower.js\` + \`following.js\`。
超大归档在页面里会自动走流式内核并抽样展示（每组最多 4000 条），全量统计与导出仍以原生引擎结果为准。

页面中的「导出快照 ZIP」可作为下次对比的旧档；离线引擎两档对比时，也可用上一次解压后的 \`follower*.js\` 直接作为 \`--old\` 输入。

## 七、断网验证与隐私

1. 断开网络（关闭 Wi-Fi / 拔网线）。
2. 双击 \`orbit-offline.html\`，导入任意归档，确认功能正常。
3. 页面 CSP 为 \`default-src 'none'\` 且只允许内联脚本哈希，不会发起任何外部请求。
4. 原生引擎只读取你指定的本地文件；磁盘模式只写 \`--work\` 指定目录，成功后自动删除临时分区。

## 八、常见问题

- **通配符没展开**：Windows cmd 不展开 \`follower*.js\` 时，请在资源管理器选中所有分卷，直接拖到 \`run-offline.bat\` 上；或在 PowerShell 中运行。
- **提示磁盘空间不足**：先用 \`--status\` 查看剩余空间，再用 \`--work\` 指向更大的磁盘，或调小 \`--mem-mb\`。
- **结果条数比 X 后台显示少**：检查是否漏选分卷；X 归档本身是快照，近期数据可能滞后，个别账号的名单文件也可能缺失。
- **杀毒软件误报**：\`bulk-native.exe\` 是零依赖 Rust 编译的本地命令行程序，不联网、不修改系统；如被拦截，可加入白名单，或按第五节自行用 \`rustc\` 编译。
- **Excel 打开 CSV 长数字失真**：导入时把 \`accountId\` 列设为文本格式。

## 九、X 官方归档的边界

粉丝 / 关注文件只含数字账号 ID，不含用户名与关注时间；归档是生成时的快照而非实时镜像，近期内容可能缺失；
已删除帖子仅保留约 14 天，收藏不在归档内；部分账号即便 \`isPartialArchive\` 为 \`false\`，也可能缺少个别名单文件。
因此名单中少人不一定代表对方取关，也可能是账号停用、归档滞后或分卷不完整。
`

const bat = `@echo off
setlocal
set "EXE=%~dp0bulk-native.exe"
if not exist "%EXE%" (
  echo bulk-native.exe not found in this folder.
  pause
  exit /b 1
)
if "%~1"=="" (
  echo Drop follower*.js and following*.js onto this file,
  echo   or run: run-offline.bat follower*.js following*.js
  echo.
  "%EXE%" --status
  pause
  exit /b 1
)
"%EXE%" %*
echo.
pause
`

const files = {
  'orbit-offline.html': [new Uint8Array(fs.readFileSync('orbit-offline.html')), {level: 6}],
  'bulk-native.exe': [new Uint8Array(fs.readFileSync('rust/bulk-native.exe')), {level: 6}],
  'run-offline.bat': [strToU8(bat), {level: 9}],
  '离线部署与使用.md': [strToU8(guide), {level: 9}],
}
const zip = zipSync(files, {level: 6})
fs.writeFileSync('xingji-offline.zip', zip)
console.log('xingji-offline.zip', (zip.length / 1024).toFixed(0) + ' KB', Object.keys(files).join(', '))
