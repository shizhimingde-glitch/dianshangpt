/**
 * Electron 引导脚本（热更新入口）
 * 
 * 作用：Electron 启动时先检查 resources/backend/ 下是否有热更新版的 main.js，
 * 如果有则加载热更新版，否则加载内置的 _main.js（原始 main.js 重命名后的文件）。
 * 
 * 这样热更新就能覆盖 Electron 主进程代码（main.js / preload.js / manager.html），
 * 不再局限于只更新 backend 的 dist/ 和 public/。
 */
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

// 热更新版 main.js 的位置（在 resources/backend/electron/ 目录下）
function getHotMainPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'backend', 'electron', 'main.js');
  }
  // 开发模式：直接用当前目录的 _main.js
  return null;
}

const hotMainPath = getHotMainPath();

if (hotMainPath && fs.existsSync(hotMainPath)) {
  // 加载热更新版 main.js
  try {
    require(hotMainPath);
  } catch (e) {
    console.error('加载热更新版 main.js 失败，回退到内置版本:', e.message);
    require('./_main.js');
  }
} else if (app.isPackaged) {
  // 打包模式但没有热更新版 → 使用内置版
  require('./_main.js');
} else {
  // 开发模式：直接加载 main.js
  require('./main.js');
}
