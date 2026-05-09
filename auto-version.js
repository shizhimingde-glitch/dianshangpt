/**
 * 自动版本号递增脚本
 * 
 * 版本号格式: major.minor.patch
 * 
 * 规则:
 *   - patch 每次翻倍: 8 → 16 → 32 → 64
 *   - patch 翻倍超过 64 时: minor + 1, patch 回到 8
 *   - minor 最高 3 (0,1,2,3), 超过 3 时: major + 1, minor 回到 0
 * 
 * 示例: 2.2.8 → 2.2.16 → 2.2.32 → 2.2.64 → 2.3.8 → ... → 2.3.64 → 3.0.8 → ...
 * 
 * 用法: node auto-version.js
 */

const fs = require('fs');
const path = require('path');

const ELECTRON_PKG = path.join(__dirname, 'electron', 'package.json');
const BACKEND_PKG = path.join(__dirname, 'backend', 'package.json');

function bumpVersion(versionStr) {
  const parts = versionStr.split('.').map(Number);
  let [major, minor, patch] = parts;

  // patch 翻倍
  patch = patch * 2;

  if (patch > 64) {
    // patch 超过 64，minor 进位，patch 回到 8
    patch = 8;
    minor++;
    if (minor > 3) {
      // minor 超过 3，major 进位，minor 回到 0
      major++;
      minor = 0;
    }
  }

  return `${major}.${minor}.${patch}`;
}

// 读取 package.json
const pkg = JSON.parse(fs.readFileSync(ELECTRON_PKG, 'utf-8'));
const oldVersion = pkg.version;
const newVersion = bumpVersion(oldVersion);

pkg.version = newVersion;
fs.writeFileSync(ELECTRON_PKG, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');

// 同步版本号到 backend/package.json
try {
  const backendPkg = JSON.parse(fs.readFileSync(BACKEND_PKG, 'utf-8'));
  backendPkg.version = newVersion;
  fs.writeFileSync(BACKEND_PKG, JSON.stringify(backendPkg, null, 2) + '\n', 'utf-8');
} catch (e) {
  console.warn('同步 backend/package.json 版本失败:', e.message);
}

console.log(`版本号已更新: ${oldVersion} -> ${newVersion}`);
