// Chrome 禁止 file:// 页面加载 ES module，直接双击 pages/index.html 会只剩空壳。
// 检测到本地文件协议时自动切到同目录的内联单文件版（CSS/JS/WASM 全内嵌）。
if (location.protocol === 'file:') location.replace('orbit-offline.html')
