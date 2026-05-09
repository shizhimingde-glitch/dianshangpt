const { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execSync, exec } = require('child_process');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const os = require('os');
const { createReadStream, createWriteStream } = require('fs');
const { pipeline } = require('stream/promises');

let mainWindow;
let backendProcess = null;
let isStarting = false;
let allowQuit = false; // 看门狗标志：只有输入管理员密码后才允许退出
let heartbeatTimer = null;
let isMainClient = false; // 是否主程序
let _needResetMainOnFirstHeartbeat = false; // 首次心跳后自动降级标志
let tray = null; // 系统托盘

// ========== 热更新看门狗状态 ==========
var _postUpdateMode = false;       // 是否处于热更新后的启动监控期
var _postUpdateCrashCount = 0;     // 后端连续快速崩溃次数
var _backendStartTime = 0;         // 后端进程启动的时间戳
var _postUpdateHealthTimer = null; // 健康检查定时器

// 获取有效版本号：优先从 backend/package.json 读取（热更新后版本在此），回退到 Electron 版本
function getEffectiveVersion() {
  try {
    var backendPkg = path.join(BACKEND_DIR, 'package.json');
    if (fs.existsSync(backendPkg)) {
      var pkg = JSON.parse(fs.readFileSync(backendPkg, 'utf-8'));
      if (pkg.version) return pkg.version;
    }
  } catch (_) {}
  return app.getVersion();
}

// ========== 单实例锁 ==========
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', function() {
    // 第二个实例尝试启动时，聚焦已有窗口
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// ========== 端口进程清理 ==========
function killProcessOnPort(port) {
  try {
    var result = execSync('netstat -ano | findstr ":' + port + ' " | findstr LISTENING', { windowsHide: true, timeout: 5000 }).toString();
    var lines = result.trim().split('\n');
    var pids = new Set();
    for (var i = 0; i < lines.length; i++) {
      var parts = lines[i].trim().split(/\s+/);
      var pid = parts[parts.length - 1];
      if (pid && pid !== '0' && /^\d+$/.test(pid)) pids.add(pid);
    }
    pids.forEach(function(pid) {
      try { execSync('taskkill /pid ' + pid + ' /T /F', { windowsHide: true, timeout: 5000 }); } catch (_) {}
    });
    if (pids.size > 0) pushLog('已清理端口 ' + port + ' 上的残留进程 (PID: ' + Array.from(pids).join(', ') + ')');
  } catch (_) {
    // 没有找到占用端口的进程，正常情况
  }
}
let backendLogs = [];
const MAX_LOG_LINES = 500;

// ========== 路径配置 ==========
// 检测是否从热更新位置加载（resources/backend/electron/main.js）
var _isHotLoaded = app.isPackaged && __dirname.replace(/\\/g, '/').includes('/backend/electron');

// Electron 应用根目录（app.asar 所在的目录）
var _electronAppDir = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar')  // 打包模式: app.asar 内
  : __dirname;                                      // 开发模式: electron/ 目录

function getBackendDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'backend');
  }
  return path.join(__dirname, '..', 'backend');
}

function getElectronAssetsDir() {
  // 热更新版的 main.js 中没有 assets，使用 app.asar 内的原始资源
  if (_isHotLoaded) {
    return path.join(process.resourcesPath, 'app.asar');
  }
  return __dirname;
}

function getElectronDir() {
  // preload.js 和 manager.html 的位置
  // 热更新版：在 resources/backend/electron/ 下
  // 内置版 / 开发模式：在 __dirname 下
  return __dirname;
}

function getFrontendDir() {
  return path.join(__dirname, '..', 'frontend', 'ecommerce-monitor-web');
}

const BACKEND_DIR = getBackendDir();
const FRONTEND_DIR = getFrontendDir();
const CONFIG_PATH = path.join(BACKEND_DIR, 'config.json');
const ENV_PROD_PATH = path.join(BACKEND_DIR, '.env.production');
const ALERT_CONFIG_PATH = path.join(BACKEND_DIR, 'config', 'alert-config.json');
const WX_PUSH_CONFIG_PATH = path.join(BACKEND_DIR, 'config', 'wx-push-config.json');
const IMAGE_PATHS_CONFIG = path.join(BACKEND_DIR, 'config', 'image-paths.json');

// ========== 通用配置文件读写 ==========
function readJsonFile(filePath, defaults) {
  try {
    if (fs.existsSync(filePath)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(filePath, 'utf-8')) };
    }
  } catch (e) {
    console.error('Read ' + filePath + ' failed:', e);
  }
  return { ...defaults };
}

function writeJsonFile(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { success: true };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ========== 主配置管理 ==========
// --- 本地退出密码管理 ---
const EXIT_PWD_PATH = path.join(app.getPath('userData'), 'exit-pwd.json');
const CLIENT_ID_PATH = path.join(app.getPath('userData'), 'client-id.json');
const DB_CONFIG_BACKUP_PATH = path.join(app.getPath('userData'), 'db-config.json');

function hashSHA256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

// ========== 客户端 ID 管理 ==========
function getClientId() {
  try {
    if (fs.existsSync(CLIENT_ID_PATH)) {
      var data = JSON.parse(fs.readFileSync(CLIENT_ID_PATH, 'utf-8'));
      if (data.id) return data.id;
    }
  } catch (_) {}
  // 生成新 ID
  var id = crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex');
  writeJsonFile(CLIENT_ID_PATH, { id: id });
  return id;
}

function getLocalIP() {
  var interfaces = os.networkInterfaces();
  var candidates = [];
  for (var name in interfaces) {
    var iface = interfaces[name];
    for (var i = 0; i < iface.length; i++) {
      if (iface[i].family === 'IPv4' && !iface[i].internal) {
        candidates.push({ address: iface[i].address, name: name });
      }
    }
  }
  if (candidates.length === 0) return '127.0.0.1';
  // 优先选择常见局域网网段（192.168.x.x > 10.x.x.x），排除虚拟网卡（172.x 常为Docker/Hyper-V）
  var priority = [
    function(c) { return /^192\.168\./.test(c.address); },
    function(c) { return /^10\./.test(c.address); },
    function(c) { return !/^172\.(1[6-9]|2\d|3[01])\./.test(c.address); },
  ];
  for (var p = 0; p < priority.length; p++) {
    for (var j = 0; j < candidates.length; j++) {
      if (priority[p](candidates[j])) return candidates[j].address;
    }
  }
  return candidates[0].address;
}

// ========== 公网IP获取（带缓存） ==========
var _publicIpCache = { ip: null, expireAt: 0 };

function getPublicIP() {
  return new Promise(function(resolve) {
    // 缓存10分钟
    if (_publicIpCache.ip && Date.now() < _publicIpCache.expireAt) {
      return resolve(_publicIpCache.ip);
    }
    var https = require('https');
    var apis = ['https://api.ipify.org', 'https://ifconfig.me/ip', 'https://icanhazip.com'];
    var tried = 0;
    function tryNext() {
      if (tried >= apis.length) {
        _publicIpCache.ip = '内网环境';
        _publicIpCache.expireAt = Date.now() + 60000; // 失败时1分钟后重试
        return resolve('内网环境');
      }
      var url = apis[tried++];
      var req = https.get(url, { timeout: 5000, headers: { 'User-Agent': 'curl/7.0' } }, function(res) {
        var data = '';
        res.on('data', function(chunk) { data += chunk; });
        res.on('end', function() {
          var ip = data.trim();
          if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip)) {
            _publicIpCache.ip = ip;
            _publicIpCache.expireAt = Date.now() + 600000; // 缓存10分钟
            resolve(ip);
          } else {
            tryNext();
          }
        });
      });
      req.on('error', function() { tryNext(); });
      req.on('timeout', function() { req.destroy(); tryNext(); });
    }
    tryNext();
  });
}

// ========== 心跳机制 ==========
function startHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  sendHeartbeat(); // 立即发一次
  heartbeatTimer = setInterval(sendHeartbeat, 30000); // 每30秒
}

function stopHeartbeat() {
  if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
}

async function sendHeartbeat() {
  if (!isBackendRunning()) return;
  try {
    var publicIp = await getPublicIP();
    var result = await fetchBackendApi('/api/clients/heartbeat', 'POST', {
      clientId: getClientId(),
      hostname: os.hostname(),
      ip: getLocalIP(),
      publicIp: publicIp,
      version: getEffectiveVersion(),
      port: parseInt(getBackendPort(), 10),
    });
    if (result && result.code === 200 && result.data) {
      isMainClient = !!result.data.is_main;
      // 首次心跳成功后自动降级（重启后重置主程序状态）
      if (_needResetMainOnFirstHeartbeat) {
        _needResetMainOnFirstHeartbeat = false;
        fetchBackendApi('/api/clients/unset-main', 'POST', { clientId: getClientId() }).then(function() {
          isMainClient = false;
          pushLog('已自动重置为普通客户端模式（重启降级）');
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('main-client-status', { isMain: false });
          }
        }).catch(function() {});
      }
      // 通知渲染进程更新主程序状态
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('main-client-status', { isMain: isMainClient });
      }
      // 重启后回报更新完成状态
      reportPendingUpdateResult();
      // 回报回滚失败结果（如果有）
      reportRollbackResult();
      // 心跳成功说明后端正常运行，清除热更新监控模式
      if (_postUpdateMode) {
        _postUpdateMode = false;
        _postUpdateCrashCount = 0;
        if (_postUpdateHealthTimer) { clearTimeout(_postUpdateHealthTimer); _postUpdateHealthTimer = null; }
        pushLog('热更新后首次心跳成功，健康监控已解除');
      }
      // 检查待执行的更新任务
      if (result.data.pendingUpdate && !isMainClient) {
        handlePendingUpdate(result.data.pendingUpdate);
      }
    }
  } catch (_) {}
}

// 重启后回报上次热更新结果（仅执行一次）
var _pendingReportDone = false;
function reportPendingUpdateResult() {
  if (_pendingReportDone) return;
  try {
    var reportFile = path.join(app.getPath('userData'), 'pending-update-report.json');
    if (!fs.existsSync(reportFile)) return;
    var report = JSON.parse(fs.readFileSync(reportFile, 'utf-8'));
    // 超过10分钟的报告视为过期
    if (Date.now() - report.timestamp > 600000) {
      fs.unlinkSync(reportFile);
      return;
    }
    _pendingReportDone = true;
    var currentVersion = getEffectiveVersion();
    var codeHash = fileSHA256Sync(path.join(BACKEND_DIR, 'dist', 'app.js'));
    pushLog('回报热更新结果: 任务 ' + report.taskId + '，当前版本 ' + currentVersion + '，代码hash ' + codeHash.substring(0, 12));
    fetchBackendApi('/api/hot-update/report', 'POST', {
      taskId: report.taskId,
      clientId: getClientId(),
      status: 'completed',
      message: '更新完成，当前版本 ' + currentVersion + '，代码hash ' + codeHash.substring(0, 12),
    }).then(function() {
      pushLog('热更新结果已回报成功');
      try { fs.unlinkSync(reportFile); } catch (_) {}
    }).catch(function(err) {
      pushLog('回报热更新结果失败: ' + err.message);
    });
  } catch (_) {}
}

// ========== 热更新接收 ==========
var isUpdating = false;
var UPDATE_COOLDOWN_MS = 3 * 60 * 1000; // 3分钟冷却期
var MAX_UPDATE_RETRIES = 3; // 最大连续更新次数

function getUpdateHistory() {
  try {
    var histFile = path.join(app.getPath('userData'), 'update-history.json');
    if (fs.existsSync(histFile)) return JSON.parse(fs.readFileSync(histFile, 'utf-8'));
  } catch (_) {}
  return { lastAttempt: 0, consecutiveAttempts: 0, lastTaskId: null };
}
function saveUpdateHistory(hist) {
  try {
    var histFile = path.join(app.getPath('userData'), 'update-history.json');
    fs.writeFileSync(histFile, JSON.stringify(hist), 'utf-8');
  } catch (_) {}
}

async function handlePendingUpdate(updateInfo) {
  if (isUpdating) return;
  var myVersion = getEffectiveVersion();
  // 如果版本一致，跳过更新
  if (myVersion === updateInfo.targetVersion) {
    pushLog('收到更新任务，但当前版本已是最新 (' + myVersion + ')，跳过');
    await fetchBackendApi('/api/hot-update/report', 'POST', {
      taskId: updateInfo.taskId,
      clientId: getClientId(),
      status: 'skipped',
      message: '已是最新版本 ' + myVersion + '，无需更新',
    });
    return;
  }
  // 冷却期检查：防止反复更新-重启陷入死循环
  var hist = getUpdateHistory();
  var now = Date.now();
  if (hist.lastTaskId === updateInfo.taskId && hist.consecutiveAttempts >= MAX_UPDATE_RETRIES) {
    pushLog('热更新已连续尝试 ' + hist.consecutiveAttempts + ' 次仍未成功，停止更新以防死循环 (任务: ' + updateInfo.taskId + ')');
    await fetchBackendApi('/api/hot-update/report', 'POST', {
      taskId: updateInfo.taskId,
      clientId: getClientId(),
      status: 'failed',
      message: '连续更新 ' + hist.consecutiveAttempts + ' 次失败，已停止重试',
    });
    return;
  }
  if (now - hist.lastAttempt < UPDATE_COOLDOWN_MS) {
    pushLog('热更新冷却中，距上次更新仅 ' + Math.round((now - hist.lastAttempt) / 1000) + '秒，需等待 ' + Math.round(UPDATE_COOLDOWN_MS / 1000) + '秒');
    return;
  }
  // 记录本次更新尝试
  saveUpdateHistory({
    lastAttempt: now,
    consecutiveAttempts: (hist.lastTaskId === updateInfo.taskId ? hist.consecutiveAttempts : 0) + 1,
    lastTaskId: updateInfo.taskId,
  });
  isUpdating = true;
  pushLog('收到热更新任务: 目标版本 ' + updateInfo.targetVersion);
  // 更新窗口标题提示用户
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle('⏳ 正在更新... - 电商监控平台');
    mainWindow.webContents.send('hot-update-progress', { status: 'downloading', message: '正在下载更新包... (目标版本: ' + updateInfo.targetVersion + ')' });
  }
  try {
    // 1. 下载更新包（从本地后端下载，后端从共享数据库读取）
    var updateDir = path.join(app.getPath('userData'), 'updates');
    if (!fs.existsSync(updateDir)) fs.mkdirSync(updateDir, { recursive: true });
    var zipPath = path.join(updateDir, 'update.zip');
    var localDownloadUrl = 'http://127.0.0.1:' + getBackendPort() + '/api/hot-update/download';
    pushLog('从本地后端下载更新包: ' + localDownloadUrl);
    await downloadFile(localDownloadUrl, zipPath);
    pushLog('更新包下载完成');

    // 2. 校验 hash
    if (updateInfo.packageHash) {
      var fileHash = await computeFileHash(zipPath);
      if (fileHash !== updateInfo.packageHash) {
        throw new Error('更新包校验失败: hash 不匹配');
      }
      pushLog('更新包校验通过');
    }

    // 3. 备份当前配置
    var backupDir = path.join(app.getPath('userData'), 'config-backup');
    backupConfigs(backupDir);
    pushLog('配置已备份');

    // 4. 解压更新包到临时目录（后端还在运行，不影响）
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hot-update-progress', { status: 'installing', message: '正在解压更新包...' });
    }
    var tempExtractDir = path.join(updateDir, 'temp-extract');
    if (fs.existsSync(tempExtractDir)) deleteDirRecursive(tempExtractDir);
    fs.mkdirSync(tempExtractDir, { recursive: true });
    await extractZip(zipPath, tempExtractDir);
    pushLog('更新包解压完成');

    // 5. 报告"升级中"（必须在停止后端之前，否则HTTP请求无法发送）
    try {
      await fetchBackendApi('/api/hot-update/report', 'POST', {
        taskId: updateInfo.taskId,
        clientId: getClientId(),
        status: 'installing',
        message: '正在更新...',
      });
      pushLog('已报告升级中状态');
    } catch (reportErr) {
      pushLog('报告状态失败: ' + reportErr.message);
    }

    // 6. 停止后端（释放文件锁）
    if (isBackendRunning()) {
      stopBackend();
      await new Promise(function(r) { setTimeout(r, 2000); });
    }
    pushLog('后端已停止');

    // 6.5 完整代码备份（在安装新文件前，确保可以回滚）
    try {
      backupCodeForUpdate();
    } catch (backupErr) {
      pushLog('代码备份失败（继续更新）: ' + backupErr.message);
    }

    // 7. 快速安装（直接删旧覆盖新，不做逐文件hash对比，避免阻塞主线程）
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle('📦 正在安装更新... - 电商监控平台');
      mainWindow.webContents.send('hot-update-progress', { status: 'installing', message: '正在替换文件...' });
    }
    var installResult = fastInstall(tempExtractDir, BACKEND_DIR);
    pushLog('安装完成: 覆盖 ' + installResult.added + ' 个目录, 更新 ' + installResult.updated + ' 个文件');
    // 清理
    try { deleteDirRecursive(tempExtractDir); } catch (_) {}
    try { fs.unlinkSync(zipPath); } catch (_) {}

    // 8. 恢复配置
    restoreConfigs(backupDir);
    pushLog('配置已恢复');

    // 9. 重启后端服务（不重启整个Electron应用，避免白屏/无响应问题）
    pushLog('文件替换完成，正在重启后端服务...');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle('✅ 更新完成，正在重启服务... - 电商监控平台');
      mainWindow.webContents.send('hot-update-progress', { status: 'restarting', message: '更新完成，正在重启后端服务...' });
    }

    // 启用热更新后崩溃检测（后端连续崩溃3次触发回滚）
    _postUpdateMode = true;
    _postUpdateCrashCount = 0;
    if (_postUpdateHealthTimer) { clearTimeout(_postUpdateHealthTimer); _postUpdateHealthTimer = null; }
    _postUpdateHealthTimer = setTimeout(async function() {
      if (!_postUpdateMode) return;
      var h = await httpHealthCheck(5000);
      if (!h) {
        pushLog('热更新后90秒内后端未通过健康检查，触发回滚');
        performUpdateRollback('后端服务启动后90秒内未通过健康检查');
      } else {
        pushLog('热更新后健康检查通过');
        _postUpdateMode = false;
      }
    }, 90000);

    startBackend();

    // 10. 等待后端就绪，直接报告完成（不再依赖重启后心跳回报）
    var reportDone = false;
    for (var waitI = 0; waitI < 30; waitI++) {
      await new Promise(function(r) { setTimeout(r, 2000); });
      var isHealthy = await httpHealthCheck(3000);
      if (isHealthy) {
        _postUpdateMode = false;
        if (_postUpdateHealthTimer) { clearTimeout(_postUpdateHealthTimer); _postUpdateHealthTimer = null; }
        try {
          await fetchBackendApi('/api/hot-update/report', 'POST', {
            taskId: updateInfo.taskId,
            clientId: getClientId(),
            status: 'completed',
            message: '更新成功，当前版本 ' + getEffectiveVersion(),
          });
          reportDone = true;
          pushLog('热更新完成，已报告成功状态');
        } catch (rptErr) {
          pushLog('报告完成状态失败: ' + rptErr.message);
        }
        break;
      }
    }

    if (!reportDone) {
      // 后端60秒内未就绪，保存待回报信息（下次心跳补报）
      writeJsonFile(path.join(app.getPath('userData'), 'pending-update-report.json'), {
        taskId: updateInfo.taskId,
        targetVersion: updateInfo.targetVersion,
        timestamp: Date.now(),
      });
      pushLog('后端未就绪，已保存待回报信息');
    }

    saveUpdateHistory({ lastAttempt: 0, consecutiveAttempts: 0, lastTaskId: null });
    isUpdating = false;

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle('电商监控平台');
      mainWindow.webContents.send('hot-update-progress', {
        status: 'completed',
        message: reportDone ? '✅ 热更新完成！当前版本: ' + getEffectiveVersion() : '✅ 文件已更新，后端重启中...',
      });
    }

  } catch (e) {
    pushLog('热更新失败: ' + e.message);
    isUpdating = false;
    // 清理未完成的回报文件
    try { fs.unlinkSync(path.join(app.getPath('userData'), 'pending-update-report.json')); } catch (_) {}
    // 恢复配置（回滚）
    try {
      var backupDir2 = path.join(app.getPath('userData'), 'config-backup');
      restoreConfigs(backupDir2);
    } catch (_) {}
    // 尝试重启后端（如果已停止），以便报告失败状态
    if (!isBackendRunning()) {
      try { startBackend(); await new Promise(function(r) { setTimeout(r, 3000); }); } catch (_) {}
    }
    try {
      await fetchBackendApi('/api/hot-update/report', 'POST', {
        taskId: updateInfo.taskId,
        clientId: getClientId(),
        status: 'failed',
        message: '更新失败: ' + e.message,
      });
    } catch (_) {
      pushLog('无法报告失败状态（后端可能未运行）');
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle('❌ 更新失败 - 电商监控平台');
      mainWindow.webContents.send('hot-update-progress', { status: 'failed', message: '更新失败: ' + e.message });
      // 5秒后恢复正常标题
      setTimeout(function() {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle('电商监控平台');
      }, 5000);
    }
  }
}

// 下载文件（增加超时和错误处理）
function downloadFile(url, destPath) {
  return new Promise(function(resolve, reject) {
    var file = fs.createWriteStream(destPath);
    var req = http.get(url, { timeout: 30000 }, function(response) {
      if (response.statusCode === 301 || response.statusCode === 302) {
        file.close();
        try { fs.unlinkSync(destPath); } catch (_) {}
        downloadFile(response.headers.location, destPath).then(resolve).catch(reject);
        return;
      }
      if (response.statusCode !== 200) {
        file.close();
        try { fs.unlinkSync(destPath); } catch (_) {}
        reject(new Error('下载失败: HTTP ' + response.statusCode));
        return;
      }
      response.pipe(file);
      file.on('finish', function() { file.close(resolve); });
    });
    req.on('timeout', function() {
      req.destroy();
      file.close();
      try { fs.unlinkSync(destPath); } catch (_) {}
      reject(new Error('下载超时: 无法连接到主程序 ' + url + '（请检查防火墙是否放行端口）'));
    });
    req.on('error', function(err) {
      file.close();
      try { fs.unlinkSync(destPath); } catch (_) {}
      reject(new Error('下载失败: ' + err.message + '（请检查主程序IP是否可达，防火墙是否放行端口）'));
    });
  });
}

// 计算文件 SHA256
function computeFileHash(filePath) {
  return new Promise(function(resolve, reject) {
    var hash = crypto.createHash('sha256');
    var stream = fs.createReadStream(filePath);
    stream.on('data', function(chunk) { hash.update(chunk); });
    stream.on('end', function() { resolve(hash.digest('hex')); });
    stream.on('error', reject);
  });
}

// 备份配置文件
function backupConfigs(backupDir) {
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  var filesToBackup = [
    'config.json',
    '.env.production',
    path.join('config', 'alert-config.json'),
    path.join('config', 'wx-push-config.json'),
    path.join('config', 'image-paths.json'),
    path.join('config', 'retention-config.json'),
  ];
  // 记录服务运行状态
  writeJsonFile(path.join(backupDir, '_service-state.json'), {
    wasRunning: isBackendRunning(),
    timestamp: new Date().toISOString(),
  });
  for (var i = 0; i < filesToBackup.length; i++) {
    var srcFile = path.join(BACKEND_DIR, filesToBackup[i]);
    var destFile = path.join(backupDir, filesToBackup[i]);
    if (fs.existsSync(srcFile)) {
      var destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(srcFile, destFile);
    }
  }
}

// 恢复配置文件
function restoreConfigs(backupDir) {
  if (!fs.existsSync(backupDir)) return;
  var filesToRestore = [
    'config.json',
    '.env.production',
    path.join('config', 'alert-config.json'),
    path.join('config', 'wx-push-config.json'),
    path.join('config', 'image-paths.json'),
    path.join('config', 'retention-config.json'),
  ];
  for (var i = 0; i < filesToRestore.length; i++) {
    var srcFile = path.join(backupDir, filesToRestore[i]);
    var destFile = path.join(BACKEND_DIR, filesToRestore[i]);
    if (fs.existsSync(srcFile)) {
      var destDir = path.dirname(destFile);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(srcFile, destFile);
    }
  }
  // 对新增配置项做合并补全（新版本可能新增了字段）
  mergeNewConfigDefaults();
}

// 合并新配置默认值：已有配置字段保留，新增的用新版本默认值
function mergeNewConfigDefaults() {
  var configFiles = [
    { path: path.join(BACKEND_DIR, 'config', 'alert-config.json'), defaults: { level1Threshold: 30, level2Threshold: 60, level2RiseRate: 0.1, bypassKeywords: [] } },
    { path: path.join(BACKEND_DIR, 'config', 'retention-config.json'), defaults: { retentionDays: 30, autoCleanup: false } },
  ];
  for (var i = 0; i < configFiles.length; i++) {
    var item = configFiles[i];
    try {
      if (fs.existsSync(item.path)) {
        var current = JSON.parse(fs.readFileSync(item.path, 'utf-8'));
        var merged = { ...item.defaults, ...current };
        fs.writeFileSync(item.path, JSON.stringify(merged, null, 2), 'utf-8');
      }
    } catch (_) {}
  }
}

// ========== 完整代码备份与回滚（热更新安全网）==========
var CODE_BACKUP_DIR; // 延迟初始化（需要 app ready 后才能调用 app.getPath）
function getCodeBackupDir() {
  if (!CODE_BACKUP_DIR) CODE_BACKUP_DIR = path.join(app.getPath('userData'), 'code-backup');
  return CODE_BACKUP_DIR;
}

// 备份热更新涉及的所有代码目录和文件
function backupCodeForUpdate() {
  var backupDir = getCodeBackupDir();
  if (fs.existsSync(backupDir)) deleteDirRecursive(backupDir);
  fs.mkdirSync(backupDir, { recursive: true });
  var dirs = ['dist', 'public', 'electron'];
  var files = ['package.json'];
  for (var d = 0; d < dirs.length; d++) {
    var src = path.join(BACKEND_DIR, dirs[d]);
    var dest = path.join(backupDir, dirs[d]);
    if (fs.existsSync(src)) copyDirRecursive(src, dest);
  }
  for (var f = 0; f < files.length; f++) {
    var srcF = path.join(BACKEND_DIR, files[f]);
    var destF = path.join(backupDir, files[f]);
    if (fs.existsSync(srcF)) fs.copyFileSync(srcF, destF);
  }
  pushLog('完整代码已备份到 ' + backupDir);
}

// 从备份恢复代码（回滚）
function rollbackCodeFromBackup() {
  var backupDir = getCodeBackupDir();
  if (!fs.existsSync(backupDir)) {
    pushLog('无备份可回滚');
    return false;
  }
  var dirs = ['dist', 'public', 'electron'];
  var files = ['package.json'];
  for (var d = 0; d < dirs.length; d++) {
    var src = path.join(backupDir, dirs[d]);
    var dest = path.join(BACKEND_DIR, dirs[d]);
    if (fs.existsSync(src)) {
      if (fs.existsSync(dest)) deleteDirRecursive(dest);
      copyDirRecursive(src, dest);
    }
  }
  for (var f = 0; f < files.length; f++) {
    var srcF = path.join(backupDir, files[f]);
    var destF = path.join(BACKEND_DIR, files[f]);
    if (fs.existsSync(srcF)) fs.copyFileSync(srcF, destF);
  }
  pushLog('代码已从备份回滚');
  return true;
}

// 执行完整的热更新回滚流程
function performUpdateRollback(reason) {
  pushLog('⚠️ 触发热更新回滚: ' + reason);
  _postUpdateMode = false;
  _postUpdateCrashCount = 0;
  if (_postUpdateHealthTimer) { clearTimeout(_postUpdateHealthTimer); _postUpdateHealthTimer = null; }

  // 1. 停后端
  if (isBackendRunning()) stopBackend();

  // 2. 恢复代码
  var rolled = rollbackCodeFromBackup();
  if (!rolled) {
    pushLog('回滚失败：无备份，尝试直接重启后端');
  }

  // 3. 恢复配置
  try {
    var cfgBackup = path.join(app.getPath('userData'), 'config-backup');
    restoreConfigs(cfgBackup);
  } catch (_) {}

  // 4. 修改 pending-update-report 为失败（避免误报"成功"）
  var reportFile = path.join(app.getPath('userData'), 'pending-update-report.json');
  try {
    if (fs.existsSync(reportFile)) {
      var report = JSON.parse(fs.readFileSync(reportFile, 'utf-8'));
      writeJsonFile(path.join(app.getPath('userData'), 'rollback-report.json'), {
        taskId: report.taskId,
        targetVersion: report.targetVersion,
        reason: reason,
        timestamp: Date.now(),
      });
      fs.unlinkSync(reportFile); // 删除成功回报文件
    }
  } catch (_) {}

  // 5. 重启后端
  pushLog('回滚完成，重新启动后端服务...');
  setTimeout(function() {
    startBackend();
  }, 2000);

  // 6. 更新窗口标题
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle('⚠️ 更新已回滚 - 电商监控平台');
    mainWindow.webContents.send('hot-update-progress', {
      status: 'failed',
      message: '更新失败已自动回滚: ' + reason,
    });
    setTimeout(function() {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle('电商监控平台');
    }, 10000);
  }
}

// 回报回滚失败结果（后端恢复后调用）
function reportRollbackResult() {
  try {
    var rollbackFile = path.join(app.getPath('userData'), 'rollback-report.json');
    if (!fs.existsSync(rollbackFile)) return;
    var report = JSON.parse(fs.readFileSync(rollbackFile, 'utf-8'));
    if (Date.now() - report.timestamp > 600000) {
      fs.unlinkSync(rollbackFile);
      return;
    }
    var currentVersion = getEffectiveVersion();
    pushLog('回报回滚结果: 任务 ' + report.taskId + '，原因: ' + report.reason);
    fetchBackendApi('/api/hot-update/report', 'POST', {
      taskId: report.taskId,
      clientId: getClientId(),
      status: 'failed',
      message: '更新失败已自动回滚(当前版本 ' + currentVersion + '): ' + report.reason,
    }).then(function() {
      pushLog('回滚结果已回报成功');
      try { fs.unlinkSync(rollbackFile); } catch (_) {}
    }).catch(function(err) {
      pushLog('回报回滚结果失败: ' + err.message);
    });
  } catch (_) {}
}

// HTTP 健康检查（直接发请求，不依赖 isBackendRunning）
function httpHealthCheck(timeoutMs) {
  return new Promise(function(resolve) {
    var port = getBackendPort();
    var req = http.request({
      hostname: '127.0.0.1',
      port: parseInt(port, 10),
      path: '/api/health',
      method: 'GET',
      timeout: timeoutMs || 5000,
    }, function(res) {
      var data = '';
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() { resolve(res.statusCode === 200); });
    });
    req.on('error', function() { resolve(false); });
    req.on('timeout', function() { req.destroy(); resolve(false); });
    req.end();
  });
}

// 启动外部看门狗进程（在热更新重启前调用，确保应用一定会启动成功）
function launchUpdateWatchdog() {
  if (!app.isPackaged) return; // 开发模式不需要看门狗
  var exePath = process.execPath;
  var port = getBackendPort();
  var currentPid = process.pid;
  var watchdogDir = path.join(app.getPath('userData'), 'watchdog');
  if (!fs.existsSync(watchdogDir)) fs.mkdirSync(watchdogDir, { recursive: true });
  var scriptPath = path.join(watchdogDir, 'update-watchdog.ps1');
  var rollbackMarker = path.join(app.getPath('userData'), 'rollback-trigger.json');
  var logFile = path.join(watchdogDir, 'watchdog.log');

  // 用双引号包裹路径变量以处理中文路径
  var script = [
    '$ErrorActionPreference = "SilentlyContinue"',
    '$exePath = "' + exePath.replace(/\\/g, '\\\\').replace(/"/g, '`"') + '"',
    '$port = ' + port,
    '$oldPid = ' + currentPid,
    '$rollbackMarker = "' + rollbackMarker.replace(/\\/g, '\\\\').replace(/"/g, '`"') + '"',
    '$logFile = "' + logFile.replace(/\\/g, '\\\\').replace(/"/g, '`"') + '"',
    '',
    'function Log($msg) {',
    '  $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"',
    '  try { Add-Content -Path $logFile -Value "[$ts] $msg" -Encoding UTF8 } catch {}',
    '}',
    '',
    'function Test-AppHealth {',
    '  try {',
    '    $tcp = New-Object System.Net.Sockets.TcpClient',
    '    $tcp.Connect("127.0.0.1", $port)',
    '    $tcp.Close()',
    '    return $true',
    '  } catch {',
    '    return $false',
    '  }',
    '}',
    '',
    'Log "Watchdog started. PID=$oldPid Port=$port"',
    '',
    '# 等待旧进程退出（最多30秒）',
    '$w = 0',
    'while ($w -lt 30) {',
    '  try { Get-Process -Id $oldPid -ErrorAction Stop | Out-Null; Start-Sleep 2; $w += 2 }',
    '  catch { break }',
    '}',
    'if ($w -ge 30) {',
    '  try { Stop-Process -Id $oldPid -Force } catch {}',
    '  Start-Sleep 2',
    '  Log "Force killed old process"',
    '}',
    'Log "Old process exited"',
    '',
    '# 等待新进程出现（最多20秒）',
    'Start-Sleep 5',
    '$found = $false',
    'for ($i = 0; $i -lt 4; $i++) {',
    '  $procs = Get-Process | Where-Object { try { $_.MainModule.FileName -eq $exePath } catch { $false } }',
    '  if ($procs) { $found = $true; break }',
    '  Start-Sleep 5',
    '}',
    'if (-not $found) {',
    '  Log "New process not found, launching..."',
    '  Start-Process -FilePath $exePath',
    '  Start-Sleep 10',
    '}',
    '',
    '# 第一轮健康检查（120秒）',
    '$healthy = $false',
    'for ($e = 0; $e -lt 120; $e += 5) {',
    '  if (Test-AppHealth) { $healthy = $true; break }',
    '  Start-Sleep 5',
    '  if ($e % 30 -eq 0) { Log "Health check waiting... ($e/120s)" }',
    '}',
    '',
    'if ($healthy) {',
    '  Log "Application is healthy!"',
    '  Remove-Item $logFile -Force -ErrorAction SilentlyContinue',
    '  exit 0',
    '}',
    '',
    'Log "Unhealthy after 120s, force restarting..."',
    '# 杀死并重启',
    'Get-Process | Where-Object { try { $_.MainModule.FileName -eq $exePath } catch { $false } } | Stop-Process -Force',
    'Start-Sleep 3',
    'Start-Process -FilePath $exePath',
    '',
    '# 第二轮健康检查（120秒）',
    '$healthy2 = $false',
    'for ($e2 = 0; $e2 -lt 120; $e2 += 5) {',
    '  if (Test-AppHealth) { $healthy2 = $true; break }',
    '  Start-Sleep 5',
    '}',
    '',
    'if ($healthy2) {',
    '  Log "Healthy after forced restart"',
    '  exit 0',
    '}',
    '',
    '# 两轮都失败，写回滚标记',
    'Log "Still unhealthy, writing rollback marker..."',
    '$json = \'{"reason":"watchdog_health_timeout","timestamp":\' + [string][long]((Get-Date).ToUniversalTime().Subtract([datetime]"1970-01-01").TotalMilliseconds) + \'}\'',
    'Set-Content -Path $rollbackMarker -Value $json -Force -Encoding UTF8',
    'Get-Process | Where-Object { try { $_.MainModule.FileName -eq $exePath } catch { $false } } | Stop-Process -Force',
    'Start-Sleep 3',
    'Start-Process -FilePath $exePath',
    'Log "Watchdog finished with rollback trigger"',
  ].join('\r\n');

  // 写入带 BOM 的 UTF-8 文件确保 PowerShell 正确处理中文路径
  var bom = Buffer.from([0xEF, 0xBB, 0xBF]);
  var content = Buffer.from(script, 'utf-8');
  fs.writeFileSync(scriptPath, Buffer.concat([bom, content]));

  var watchdogProc = spawn('powershell', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath,
  ], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  watchdogProc.unref();
  pushLog('已启动外部看门狗进程 (PID: ' + watchdogProc.pid + ')');
}

// 解压 ZIP（使用 PowerShell 异步解压，不阻塞主线程）
function extractZip(zipPath, destDir) {
  return new Promise(function(resolve, reject) {
    var cmd = 'powershell -NoProfile -Command "Expand-Archive -Path \'' + zipPath.replace(/'/g, "''") + '\' -DestinationPath \'' + destDir.replace(/'/g, "''") + '\' -Force"';
    exec(cmd, { windowsHide: true, timeout: 120000 }, function(err) {
      if (err) {
        reject(new Error('解压失败: ' + err.message));
      } else {
        resolve();
      }
    });
  });
}

// 递归删除目录
function deleteDirRecursive(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  var entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (var i = 0; i < entries.length; i++) {
    var fullPath = path.join(dirPath, entries[i].name);
    if (entries[i].isDirectory()) {
      deleteDirRecursive(fullPath);
    } else {
      fs.unlinkSync(fullPath);
    }
  }
  fs.rmdirSync(dirPath);
}

// 递归复制目录（快速覆盖，不做 hash 对比）
function copyDirRecursive(src, dest) {
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  var entries = fs.readdirSync(src, { withFileTypes: true });
  for (var i = 0; i < entries.length; i++) {
    var srcPath = path.join(src, entries[i].name);
    var destPath = path.join(dest, entries[i].name);
    if (entries[i].isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// 快速安装：删除旧目录后直接覆盖（避免逐文件 hash 阻塞主线程）
function fastInstall(srcDir, destDir) {
  var stats = { updated: 0, added: 0, deleted: 0 };
  var syncDirs = ['dist', 'public', 'electron'];
  var syncFiles = ['package.json'];

  // 诊断日志：记录安装前的 dist/app.js 指纹
  var destAppJs = path.join(destDir, 'dist', 'app.js');
  var srcAppJs = path.join(srcDir, 'dist', 'app.js');
  var beforeHash = fileSHA256Sync(destAppJs);
  var srcInstallHash = fileSHA256Sync(srcAppJs);
  pushLog('[热更新诊断] 安装前 dist/app.js SHA256: ' + beforeHash);
  pushLog('[热更新诊断] 更新包 dist/app.js SHA256: ' + srcInstallHash);

  for (var d = 0; d < syncDirs.length; d++) {
    var dirName = syncDirs[d];
    var srcSub = path.join(srcDir, dirName);
    var destSub = path.join(destDir, dirName);
    if (!fs.existsSync(srcSub)) continue;
    // 删除旧目录
    if (fs.existsSync(destSub)) {
      deleteDirRecursive(destSub);
      stats.deleted++;
    }
    // 复制新目录
    copyDirRecursive(srcSub, destSub);
    stats.added++;
  }

  // 处理根文件（始终覆盖）
  for (var f = 0; f < syncFiles.length; f++) {
    var srcFile = path.join(srcDir, syncFiles[f]);
    var destFile = path.join(destDir, syncFiles[f]);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, destFile);
      stats.updated++;
    }
  }

  // 诊断日志：记录安装后的 dist/app.js 指纹
  var afterHash = fileSHA256Sync(destAppJs);
  pushLog('[热更新诊断] 安装后 dist/app.js SHA256: ' + afterHash);
  if (beforeHash === afterHash) {
    pushLog('[热更新诊断] ⚠️ 安装前后 hash 一致，代码可能未实际更新！');
  } else {
    pushLog('[热更新诊断] ✅ 代码已更新 (hash 已变化)');
  }

  return stats;
}

// 计算单个文件的 SHA256（同步，用于诊断日志）
function fileSHA256Sync(filePath) {
  try {
    var data = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(data).digest('hex');
  } catch (_) { return 'N/A'; }
}

// 创建更新包 ZIP（主程序从本地安装目录打包）- 异步不阻塞UI
// 注意：热更新包含后端代码（dist/public/package.json）+ Electron主进程文件（electron/），不包含node_modules
function createUpdatePackage() {
  return new Promise(function(resolve, reject) {
    try {
      var updateDir = path.join(app.getPath('userData'), 'updates');
      if (!fs.existsSync(updateDir)) fs.mkdirSync(updateDir, { recursive: true });
      var zipPath = path.join(updateDir, 'update-package.zip');
      var itemsToInclude = [];
      var distDir = path.join(BACKEND_DIR, 'dist');
      var publicDir = path.join(BACKEND_DIR, 'public');
      var pkgJson = path.join(BACKEND_DIR, 'package.json');
      var electronDir = path.join(BACKEND_DIR, 'electron');

      // 诊断日志：记录打包源文件的 SHA256 指纹
      var appJsPath = path.join(distDir, 'app.js');
      var srcHash = fileSHA256Sync(appJsPath);
      pushLog('[热更新诊断] 打包源 dist/app.js SHA256: ' + srcHash);
      if (fs.existsSync(distDir)) itemsToInclude.push("'" + distDir.replace(/'/g, "''") + "'");
      if (fs.existsSync(publicDir)) itemsToInclude.push("'" + publicDir.replace(/'/g, "''") + "'");
      if (fs.existsSync(pkgJson)) itemsToInclude.push("'" + pkgJson.replace(/'/g, "''") + "'");
      // Electron 主进程文件（main.js / preload.js / manager.html）
      if (fs.existsSync(electronDir)) {
        itemsToInclude.push("'" + electronDir.replace(/'/g, "''") + "'");
        pushLog('[热更新诊断] 打包包含 electron/ 主进程文件');
      }
      if (itemsToInclude.length === 0) {
        reject(new Error('没有可打包的文件'));
        return;
      }
      // 删除旧包
      if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
      pushLog('正在创建更新包（异步）...');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('hot-update-progress', { status: 'packaging', message: '正在打包更新文件...' });
      }
      var cmd = 'powershell -NoProfile -Command "Compress-Archive -Path ' + itemsToInclude.join(',') + ' -DestinationPath \'' + zipPath.replace(/'/g, "''") + '\' -Force"';
      exec(cmd, { windowsHide: true, timeout: 300000 }, function(err) {
        if (err) {
          reject(new Error('创建更新包失败: ' + err.message));
          return;
        }
        try {
          // 异步计算 hash（使用流式读取避免阻塞）
          var hashSum = crypto.createHash('sha256');
          var stream = fs.createReadStream(zipPath);
          stream.on('data', function(chunk) { hashSum.update(chunk); });
          stream.on('end', function() {
            var hash = hashSum.digest('hex');
            var stat = fs.statSync(zipPath);
            pushLog('更新包创建完成: ' + (stat.size / 1024 / 1024).toFixed(2) + ' MB');
            resolve({ zipPath: zipPath, hash: hash, size: stat.size, codeHash: srcHash });
          });
          stream.on('error', function(e) {
            reject(new Error('计算hash失败: ' + e.message));
          });
        } catch (e) {
          reject(new Error('创建更新包失败: ' + e.message));
        }
      });
    } catch (e) {
      reject(new Error('创建更新包失败: ' + e.message));
    }
  });
}

function getLocalExitPassword() {
  try {
    if (fs.existsSync(EXIT_PWD_PATH)) {
      var data = JSON.parse(fs.readFileSync(EXIT_PWD_PATH, 'utf-8'));
      return data.hash || null;
    }
  } catch (_) {}
  return null;
}

function saveLocalExitPassword(plainPassword) {
  writeJsonFile(EXIT_PWD_PATH, { hash: hashSHA256(plainPassword) });
}

function verifyLocalExitPassword(plainPassword) {
  var stored = getLocalExitPassword();
  if (!stored) return false;
  return stored === hashSHA256(plainPassword);
}

function loadConfig() {
  const defaults = {
    'db.host': '127.0.0.1',
    'db.port': '1433',
    'db.database': 'pdd',
    'db.username': 'sa',
    'db.password': '',
    'server.port': '8888',
    'guacd.host': '',
    'guacd.port': '4822',
  };
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      if (fs.existsSync(ENV_PROD_PATH)) {
        const envContent = fs.readFileSync(ENV_PROD_PATH, 'utf-8');
        const portMatch = envContent.match(/^PORT=(\d+)/m);
        if (portMatch) data['server.port'] = portMatch[1];
      }
      // 如果config.json中数据库配置为空，尝试从本地备份恢复
      if (!data['db.password'] && fs.existsSync(DB_CONFIG_BACKUP_PATH)) {
        try {
          var backup = JSON.parse(fs.readFileSync(DB_CONFIG_BACKUP_PATH, 'utf-8'));
          if (backup['db.password']) {
            pushLog('从本地备份恢复数据库配置');
            // 将备份配置写回 config.json 和 .env.production
            var merged = { ...data, ...backup };
            saveConfig(merged);
            return { ...defaults, ...merged };
          }
        } catch (_) {}
      }
      return { ...defaults, ...data };
    }
  } catch (e) {
    console.error('Load config failed:', e);
  }
  // config.json不存在，尝试从本地备份恢复
  if (fs.existsSync(DB_CONFIG_BACKUP_PATH)) {
    try {
      var backup = JSON.parse(fs.readFileSync(DB_CONFIG_BACKUP_PATH, 'utf-8'));
      if (backup['db.password']) {
        pushLog('从本地备份恢复数据库配置（覆盖安装后首次启动）');
        saveConfig({ ...defaults, ...backup });
        return { ...defaults, ...backup };
      }
    } catch (_) {}
  }
  return defaults;
}

function saveConfig(cfg) {
  try {
    const jsonConfig = {
      'db.host': cfg['db.host'],
      'db.port': cfg['db.port'],
      'db.database': cfg['db.database'],
      'db.username': cfg['db.username'],
      'db.password': cfg['db.password'],
      'guacd.host': cfg['guacd.host'] || '',
      'guacd.port': cfg['guacd.port'] || '4822',
      'server.port': cfg['server.port'] || '8888',
    };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(jsonConfig, null, 2), 'utf-8');

    const port = cfg['server.port'] || '8888';
    const envContent = [
      'DB_HOST=' + cfg['db.host'],
      'DB_PORT=' + cfg['db.port'],
      'DB_DATABASE=' + cfg['db.database'],
      'DB_USERNAME=' + cfg['db.username'],
      'DB_PASSWORD=' + cfg['db.password'],
      '',
      'JWT_SECRET=pdd-monitor-secret-key-2026',
      '',
      'PORT=' + port,
      'NODE_ENV=production',
    ].join('\n');
    fs.writeFileSync(ENV_PROD_PATH, envContent, 'utf-8');

    // 同时备份数据库配置到本地用户目录（覆盖安装时不会丢失）
    if (cfg['db.password']) {
      writeJsonFile(DB_CONFIG_BACKUP_PATH, {
        'db.host': cfg['db.host'],
        'db.port': cfg['db.port'],
        'db.database': cfg['db.database'],
        'db.username': cfg['db.username'],
        'db.password': cfg['db.password'],
        'server.port': cfg['server.port'] || '8888',
      });
    }

    return { success: true };
  } catch (e) {
    return { success: false, message: e.message };
  }
}

// ========== 预警配置 ==========
function loadAlertConfig() {
  return readJsonFile(ALERT_CONFIG_PATH, {
    level1Threshold: 30,
    level2Threshold: 60,
    level2RiseRate: 0.1,
    bypassKeywords: [],
  });
}

function saveAlertConfig(data) {
  return writeJsonFile(ALERT_CONFIG_PATH, {
    level1Threshold: data.level1Threshold || 30,
    level2Threshold: data.level2Threshold || 60,
    level2RiseRate: data.level2RiseRate || 0.1,
    bypassKeywords: data.bypassKeywords || [],
  });
}

// ========== 微信推送配置 ==========
const DEFAULT_WX_TEMPLATE = '商品ID：{{商品ID}}\\n店铺名称：{{店铺名称}}\\n商品名称：{{商品名称}}\\n曝光量：{{曝光量}}\\n上一条曝光量：{{上一条曝光量}}\\n当天成交量：{{当天成交量}}单\\n当前待发货：{{待发货}}件\\n当前待收货：{{待收货}}件\\n当前余额：{{当前余额}}元\\n备注：{{备注}}\\n接收时间：{{接收时间}}';

function loadWxPushConfig() {
  return readJsonFile(WX_PUSH_CONFIG_PATH, {
    enabled: false,
    url: 'http://www.lanyuxf.cn:8002/wx_file_handler/',
    wxid: '',
    fileDir: '',
    path: '',
    contentTemplate: DEFAULT_WX_TEMPLATE,
  });
}

function saveWxPushConfig(data) {
  return writeJsonFile(WX_PUSH_CONFIG_PATH, {
    enabled: !!data.enabled,
    url: data.url || '',
    wxid: data.wxid || '',
    fileDir: data.fileDir || '',
    path: data.path || '',
    contentTemplate: data.contentTemplate || DEFAULT_WX_TEMPLATE,
  });
}

// ========== 图片路径配置 ==========
function loadImagePaths() {
  return readJsonFile(IMAGE_PATHS_CONFIG, {
    detailPath: '',
    skuPath: '',
  });
}

function saveImagePaths(data) {
  return writeJsonFile(IMAGE_PATHS_CONFIG, {
    detailPath: data.detailPath || '',
    skuPath: data.skuPath || '',
  });
}

// ========== 通过后端 API 读写配置（后端运行时优先使用） ==========
function getBackendPort() {
  var cfg = loadConfig();
  return cfg['server.port'] || '8888';
}

async function fetchBackendApi(urlPath, method, body, timeoutMs) {
  if (!isBackendRunning()) return null;
  var http = require('http');
  var port = getBackendPort();
  return new Promise(function(resolve) {
    var options = {
      hostname: '127.0.0.1',
      port: parseInt(port, 10),
      path: urlPath,
      method: method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      timeout: timeoutMs || 3000,
    };
    var req = http.request(options, function(res) {
      var data = '';
      res.on('data', function(chunk) { data += chunk; });
      res.on('end', function() {
        try { resolve(JSON.parse(data)); } catch (e) { resolve(null); }
      });
    });
    req.on('error', function() { resolve(null); });
    req.on('timeout', function() { req.destroy(); resolve(null); });
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// ========== 日志管理 ==========
function pushLog(text) {
  const ts = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  const line = '[' + ts + '] ' + text;
  backendLogs.push(line);
  if (backendLogs.length > MAX_LOG_LINES) backendLogs.shift();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('backend-log', line);
  }
}

// ========== 后端进程管理 ==========
function isBackendRunning() {
  return backendProcess !== null && backendProcess.exitCode === null;
}

function startBackend() {
  if (isStarting) {
    return { success: false, message: '服务正在启动中，请稍候...' };
  }
  if (isBackendRunning()) {
    return { success: false, message: '后端服务已在运行中' };
  }

  const distApp = path.join(BACKEND_DIR, 'dist', 'app.js');
  if (!fs.existsSync(distApp)) {
    return { success: false, message: '后端未编译，请先执行"一键部署"' };
  }

  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    return { success: false, message: '后端依赖未安装，请先执行"一键部署"' };
  }

  const cfg = loadConfig();
  const port = cfg['server.port'] || '8888';

  // 清理端口上可能残留的旧进程
  killProcessOnPort(port);

  const env = {
    ...process.env,
    PORT: port,
    NODE_ENV: 'production',
    DB_HOST: cfg['db.host'],
    DB_PORT: cfg['db.port'],
    DB_DATABASE: cfg['db.database'],
    DB_USERNAME: cfg['db.username'],
    DB_PASSWORD: cfg['db.password'],
  };

  backendLogs = [];
  pushLog('正在启动后端服务 (端口 ' + port + ')...');

  isStarting = true;

  // 在打包模式下使用 Electron 自带的 Node 运行后端（无需系统安装 Node.js）
  var nodeCmd, nodeArgs;
  if (app.isPackaged) {
    nodeCmd = process.execPath;
    nodeArgs = ['dist/app.js'];
    env.ELECTRON_RUN_AS_NODE = '1';
    pushLog('使用内置 Node 引擎启动后端');
  } else {
    nodeCmd = 'node';
    nodeArgs = ['dist/app.js'];
  }

  backendProcess = spawn(nodeCmd, nodeArgs, {
    cwd: BACKEND_DIR,
    env,
    shell: false,
    windowsHide: true,
  });

  _backendStartTime = Date.now(); // 记录启动时间用于崩溃循环检测

  backendProcess.on('error', function(err) {
    pushLog('[错误] 启动后端进程失败: ' + err.message);
    backendProcess = null;
    isStarting = false;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('backend-status', { running: false, error: err.message });
    }
  });

  backendProcess.stdout.on('data', (data) => {
    data.toString().split('\n').filter(Boolean).forEach(line => pushLog(line.trim()));
  });

  backendProcess.stderr.on('data', (data) => {
    data.toString().split('\n').filter(Boolean).forEach(line => pushLog('[错误] ' + line.trim()));
  });

  backendProcess.on('close', (code) => {
    pushLog('后端服务已停止 (退出码: ' + code + ')');
    backendProcess = null;
    isStarting = false;
    stopHeartbeat();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('backend-status', { running: false });
    }

    // ---- 热更新后崩溃循环检测 ----
    if (_postUpdateMode && code !== 0 && code !== null) {
      var runDuration = Date.now() - _backendStartTime;
      if (runDuration < 30000) {
        // 后端在30秒内崩溃，可能是更新导致的代码错误
        _postUpdateCrashCount++;
        pushLog('⚠️ 热更新后后端快速崩溃 (第' + _postUpdateCrashCount + '次, 运行' + Math.round(runDuration / 1000) + '秒, 退出码:' + code + ')');
        if (_postUpdateCrashCount >= 3) {
          pushLog('连续崩溃3次，触发自动回滚');
          performUpdateRollback('后端连续崩溃' + _postUpdateCrashCount + '次（退出码:' + code + '）');
          return; // 回滚函数会负责重启
        }
        // 未达阈值，自动重启后端
        pushLog(_postUpdateCrashCount + '/3 次崩溃，' + (2 * _postUpdateCrashCount) + '秒后自动重试...');
        setTimeout(function() { startBackend(); }, 2000 * _postUpdateCrashCount);
        return;
      }
    }
  });

  // 3秒后解除启动锁定
  setTimeout(function() { isStarting = false; }, 3000);

  // 标记需要在首次心跳成功后重置主程序状态（重启降级）
  _needResetMainOnFirstHeartbeat = true;

  // 5秒后开始心跳（等后端完全启动）
  setTimeout(function() { startHeartbeat(); }, 5000);

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('backend-status', { running: true, port });
  }

  return { success: true, port };
}

function stopBackend() {
  if (!isBackendRunning()) {
    return { success: false, message: '后端服务未运行' };
  }
  pushLog('正在停止后端服务...');
  var cfg = loadConfig();
  var port = cfg['server.port'] || '8888';
  try {
    if (process.platform === 'win32') {
      // 优先通过 PID 杀进程树
      execSync('taskkill /pid ' + backendProcess.pid + ' /T /F', { windowsHide: true, timeout: 5000 });
    } else {
      backendProcess.kill('SIGTERM');
    }
  } catch (e) {
    try { backendProcess.kill('SIGKILL'); } catch (_) {}
  }
  backendProcess = null;
  isStarting = false;
  // 额外清理端口上的残留进程
  killProcessOnPort(port);
  return { success: true };
}

// ========== TCP 测试连接 ==========
function testTcpConnection(host, port, timeout) {
  timeout = timeout || 5000;
  return new Promise(function(resolve) {
    const socket = new net.Socket();
    socket.setTimeout(timeout);
    socket.on('connect', function() {
      socket.destroy();
      resolve({ success: true, message: '成功连接到 ' + host + ':' + port });
    });
    socket.on('timeout', function() {
      socket.destroy();
      resolve({ success: false, message: '连接 ' + host + ':' + port + ' 超时' });
    });
    socket.on('error', function(err) {
      resolve({ success: false, message: '连接失败: ' + err.message });
    });
    socket.connect(port, host);
  });
}

// ========== 部署功能 ==========
function runCmd(cmd, args, cwd) {
  return new Promise(function(resolve, reject) {
    pushLog('执行: ' + cmd + ' ' + args.join(' '));
    const proc = spawn(cmd, args, { cwd, shell: true, windowsHide: true });
    let output = '';
    proc.stdout.on('data', function(d) {
      const text = d.toString();
      output += text;
      text.split('\n').filter(Boolean).forEach(function(l) { pushLog(l.trim()); });
    });
    proc.stderr.on('data', function(d) {
      const text = d.toString();
      output += text;
      text.split('\n').filter(Boolean).forEach(function(l) { pushLog(l.trim()); });
    });
    proc.on('close', function(code) {
      if (code === 0) resolve(output);
      else reject(new Error('命令退出码 ' + code));
    });
    proc.on('error', reject);
  });
}

function copyDirSync(src, dest) {
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  var entries = fs.readdirSync(src, { withFileTypes: true });
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    var srcPath = path.join(src, entry.name);
    var destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function deploy() {
  try {
    if (isBackendRunning()) {
      stopBackend();
      await new Promise(function(r) { setTimeout(r, 1000); });
    }

    if (app.isPackaged) {
      pushLog(' [1/1] 安装后端运行依赖 ');
      if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
        await runCmd('npm', ['install', '--production', '--omit=dev'], BACKEND_DIR);
      } else {
        pushLog('后端依赖已存在，跳过');
      }
    } else {
      pushLog(' [1/5] 安装后端依赖 ');
      if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
        await runCmd('npm', ['install'], BACKEND_DIR);
      } else {
        pushLog('后端依赖已存在，跳过');
      }

      pushLog(' [2/5] 安装前端依赖 ');
      if (!fs.existsSync(path.join(FRONTEND_DIR, 'node_modules'))) {
        await runCmd('npm', ['install'], FRONTEND_DIR);
      } else {
        pushLog('前端依赖已存在，跳过');
      }

      pushLog(' [3/5] 构建前端 ');
      await runCmd('npx', ['vite', 'build'], FRONTEND_DIR);

      pushLog(' [4/5] 编译后端 ');
      await runCmd('npx', ['tsc'], BACKEND_DIR);

      pushLog(' [5/5] 整合前后端 ');
      var publicDir = path.join(BACKEND_DIR, 'public');
      var frontendDist = path.join(FRONTEND_DIR, 'dist');
      if (fs.existsSync(publicDir)) {
        fs.rmSync(publicDir, { recursive: true, force: true });
      }
      fs.mkdirSync(publicDir, { recursive: true });
      copyDirSync(frontendDist, publicDir);
    }

    pushLog(' ✔ 部署完成！ ');
    return { success: true };
  } catch (e) {
    pushLog('部署失败: ' + e.message);
    return { success: false, message: e.message };
  }
}

// ========== 环境检测 ==========
function checkNodeInstalled() {
  try {
    var ver = execSync('node -v', { windowsHide: true }).toString().trim();
    return { installed: true, version: ver };
  } catch (e) {
    return { installed: false, version: null };
  }
}

function isDeployed() {
  var hasDistAndPublic = fs.existsSync(path.join(BACKEND_DIR, 'dist', 'app.js')) &&
                         fs.existsSync(path.join(BACKEND_DIR, 'public', 'index.html'));
  var hasNodeModules = fs.existsSync(path.join(BACKEND_DIR, 'node_modules'));
  return hasDistAndPublic && hasNodeModules;
}

// ========== 系统托盘 ==========
function createTray() {
  if (tray) return;
  // 使用 Electron 默认图标（从 exe 自身提取）
  var iconPath = process.platform === 'win32'
    ? path.join(getElectronAssetsDir(), 'assets', 'tray-icon.ico')
    : path.join(getElectronAssetsDir(), 'assets', 'tray-icon.png');
  var icon;
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath);
  } else {
    // 无自定义图标时使用 app 的 exe 图标
    icon = nativeImage.createFromPath(app.getPath('exe'));
    if (icon.isEmpty()) {
      // 兜底：创建一个 16x16 的蓝色小方块
      var size = 16;
      var buf = Buffer.alloc(size * size * 4);
      for (var i = 0; i < size * size; i++) {
        buf[i * 4] = 66;     // B
        buf[i * 4 + 1] = 133; // G
        buf[i * 4 + 2] = 244; // R
        buf[i * 4 + 3] = 255; // A
      }
      icon = nativeImage.createFromBuffer(buf, { width: size, height: size });
    }
  }
  tray = new Tray(icon);
  tray.setToolTip('电商监控平台 - 后台运行中');

  var contextMenu = Menu.buildFromTemplate([
    {
      label: '显示主窗口',
      click: function() {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    { type: 'separator' },
    {
      label: '退出程序',
      click: function() {
        // 退出需要密码验证
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send('request-close-auth');
        } else {
          allowQuit = true;
          app.quit();
        }
      }
    }
  ]);
  tray.setContextMenu(contextMenu);

  tray.on('double-click', function() {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ========== 窗口创建 ==========
function createWindow() {
  var { screen } = require('electron');
  var { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  var winW = Math.min(Math.max(Math.round(sw * 0.72), 960), 1600);
  var winH = Math.min(Math.max(Math.round(sh * 0.78), 640), 1000);

  mainWindow = new BrowserWindow({
    width: winW,
    height: winH,
    minWidth: 860,
    minHeight: 580,
    title: '电商监控系统 - 管理控制台',
    webPreferences: {
      preload: path.join(getElectronDir(), 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(getElectronAssetsDir(), 'assets', 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    show: false,
  });

  mainWindow.once('ready-to-show', function() { mainWindow.show(); });

  mainWindow.loadFile(path.join(getElectronDir(), 'manager.html'));

  // 看门狗：拦截窗口关闭，要求管理员密码验证
  var userLoggedIn = false;

  ipcMain.on('user-logged-in', function() { userLoggedIn = true; });

  mainWindow.on('close', function(e) {
    if (allowQuit) return; // 已验证，允许关闭
    if (!userLoggedIn) {
      // 用户还在登录界面，允许直接关闭
      allowQuit = true;
      if (isBackendRunning()) stopBackend();
      return;
    }
    // 最小化到系统托盘，后端继续运行
    e.preventDefault();
    mainWindow.hide();
  });

  mainWindow.on('closed', function() {
    mainWindow = null;
  });
}

// ========== IPC 注册 ==========
function registerIPC() {
  ipcMain.handle('get-config', function() { return loadConfig(); });
  ipcMain.handle('save-config', async function(_, cfg) {
    var result = saveConfig(cfg);
    if (!result.success) return result;
    // 同步服务端口到后端数据库（如果后端运行中）
    if (cfg['server.port'] && isBackendRunning()) {
      fetchBackendApi('/api/config/server-port', 'POST', { port: cfg['server.port'] }).catch(function() {});
    }
    // 通知后端重新连接数据库，等待结果返回
    if (cfg['db.password'] && isBackendRunning()) {
      try {
        var backendResult = await fetchBackendApi('/api/config/save', 'POST', cfg, 30000);
        if (backendResult && backendResult.code === 200) {
          result.dbConnected = true;
        } else {
          result.dbConnected = false;
          result.dbError = (backendResult && backendResult.message) || '数据库连接失败';
        }
      } catch (e) {
        result.dbConnected = false;
        result.dbError = '后端通信失败: ' + (e.message || '');
      }
    } else if (cfg['db.password'] && !isBackendRunning()) {
      result.dbConnected = false;
      result.dbError = '后端服务未运行，无法验证数据库连接。请确保后端已启动。';
    }
    return result;
  });

  ipcMain.handle('get-status', function() {
    return {
      node: checkNodeInstalled(),
      deployed: isDeployed(),
      backendRunning: isBackendRunning(),
      port: loadConfig()['server.port'] || '8888',
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle('start-backend', function() { return startBackend(); });
  ipcMain.handle('stop-backend', function() { return stopBackend(); });
  ipcMain.handle('restart-backend', async function() {
    if (isBackendRunning()) stopBackend();
    await new Promise(function(r) { setTimeout(r, 1500); });
    return startBackend();
  });

  ipcMain.handle('deploy', async function() { return deploy(); });
  ipcMain.handle('get-logs', function() { return backendLogs; });

  ipcMain.handle('open-browser', function(_, port) {
    var url = 'http://localhost:' + (port || loadConfig()['server.port'] || '8888');
    shell.openExternal(url);
  });

  ipcMain.handle('test-db', async function(_, cfg) {
    // 优先通过后端测试真实SQL连接（包括认证）
    if (isBackendRunning()) {
      try {
        var result = await fetchBackendApi('/api/config/test-connection', 'POST', cfg, 15000);
        if (result && result.code === 200) {
          return { success: true, message: result.message || '数据库连接成功' };
        } else if (result) {
          return { success: false, message: result.message || '数据库连接失败' };
        }
      } catch (_) {}
    }
    // 后端不可用时回退到TCP测试
    var host = cfg['db.host'] || '127.0.0.1';
    var port = parseInt(cfg['db.port'] || '1433', 10);
    var tcpResult = await testTcpConnection(host, port);
    if (tcpResult.success) {
      tcpResult.message = '端口连通（后端未就绪，无法验证账户密码）';
    }
    return tcpResult;
  });

  ipcMain.handle('test-guacd', async function(_, cfg) {
    var host = cfg['guacd.host'];
    var port = parseInt(cfg['guacd.port'] || '4822', 10);
    if (!host) return { success: false, message: '未配置 Guacd 地址' };
    return testTcpConnection(host, port);
  });

  ipcMain.handle('get-alert-config', async function() {
    var apiResult = await fetchBackendApi('/api/alert-config', 'GET');
    if (apiResult && apiResult.code === 200) return apiResult.data;
    return loadAlertConfig();
  });
  ipcMain.handle('save-alert-config', async function(_, data) {
    var apiResult = await fetchBackendApi('/api/alert-config', 'POST', data);
    if (apiResult && apiResult.code === 200) return { success: true };
    return saveAlertConfig(data);
  });

  ipcMain.handle('get-wx-push-config', async function() {
    var apiResult = await fetchBackendApi('/api/wx-push-config', 'GET');
    if (apiResult && apiResult.code === 200) return apiResult.data;
    return loadWxPushConfig();
  });
  ipcMain.handle('save-wx-push-config', async function(_, data) {
    var apiResult = await fetchBackendApi('/api/wx-push-config', 'POST', data);
    if (apiResult && apiResult.code === 200) return { success: true };
    return saveWxPushConfig(data);
  });

  ipcMain.handle('get-image-paths', async function() {
    var apiResult = await fetchBackendApi('/api/config/image-paths', 'GET');
    if (apiResult && apiResult.code === 200) return apiResult.data;
    return loadImagePaths();
  });
  ipcMain.handle('save-image-paths', async function(_, data) {
    var apiResult = await fetchBackendApi('/api/config/image-paths', 'POST', data);
    if (apiResult && apiResult.code === 200) return { success: true };
    return saveImagePaths(data);
  });

  ipcMain.handle('select-folder', async function() {
    var result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: '选择文件夹',
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('open-devtools', function() {
    if (mainWindow) mainWindow.webContents.openDevTools();
  });

  ipcMain.handle('get-paths', function() {
    return {
      backendDir: BACKEND_DIR,
      frontendDir: FRONTEND_DIR,
      configPath: CONFIG_PATH,
      alertConfigPath: ALERT_CONFIG_PATH,
      wxPushConfigPath: WX_PUSH_CONFIG_PATH,
      imagePathsConfig: IMAGE_PATHS_CONFIG,
      isPackaged: app.isPackaged,
      appVersion: getEffectiveVersion(),
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      platform: process.platform,
      arch: process.arch,
    };
  });

  ipcMain.handle('open-folder', function(_, folderPath) {
    if (fs.existsSync(folderPath)) {
      shell.openPath(folderPath);
    }
  });

  // ========== 数据保留天数配置 ==========
  ipcMain.handle('get-retention-config', async function() {
    // 优先从后端数据库读取
    if (isBackendRunning()) {
      try {
        var result = await fetchBackendApi('/api/config/retention', 'GET');
        if (result && result.code === 200 && result.data) {
          return result.data;
        }
      } catch (_) {}
    }
    // 后端未运行时读本地文件
    return readJsonFile(path.join(BACKEND_DIR, 'config', 'retention-config.json'), {
      retentionDays: 30,
      autoCleanup: false,
    });
  });

  ipcMain.handle('save-retention-config', async function(_, data) {
    var cleaned = {
      retentionDays: Math.max(1, parseInt(data.retentionDays, 10) || 30),
      autoCleanup: !!data.autoCleanup,
    };
    // 写本地文件（兜底）
    writeJsonFile(path.join(BACKEND_DIR, 'config', 'retention-config.json'), cleaned);
    // 同步到后端数据库
    if (isBackendRunning()) {
      try {
        await fetchBackendApi('/api/config/retention', 'POST', cleaned);
      } catch (_) {}
    }
    return true;
  });

  ipcMain.handle('run-data-cleanup', async function(_, days) {
    if (!isBackendRunning()) {
      return { success: false, message: '后端服务未运行，请先启动服务' };
    }
    var result = await fetchBackendApi('/api/data-cleanup', 'POST', { retentionDays: days });
    if (result && result.code === 200) {
      return { success: true, message: result.message };
    }
    return { success: false, message: (result && result.message) || '清理失败' };
  });

  ipcMain.handle('reinstall-deps', async function() {
    try {
      if (isBackendRunning()) {
        stopBackend();
        await new Promise(function(r) { setTimeout(r, 1000); });
      }

      // 确保 backend 目录和 package.json 存在
      if (!fs.existsSync(BACKEND_DIR)) {
        return { success: false, message: '后端目录不存在: ' + BACKEND_DIR };
      }
      if (!fs.existsSync(path.join(BACKEND_DIR, 'package.json'))) {
        return { success: false, message: '未找到 package.json，请先执行一键部署' };
      }

      var nmPath = path.join(BACKEND_DIR, 'node_modules');
      if (fs.existsSync(nmPath)) {
        pushLog('正在清理旧依赖...');
        try {
          fs.rmSync(nmPath, { recursive: true, force: true });
        } catch (rmErr) {
          pushLog('清理旧依赖失败，尝试强制删除...');
          // Windows 下文件可能被占用，使用命令行强制删除
          try {
            execSync('rmdir /s /q "' + nmPath + '"', { windowsHide: true });
          } catch (_) {
            return { success: false, message: '无法删除旧依赖目录，可能有文件被占用。请关闭所有相关程序后重试。' };
          }
        }
      }

      pushLog('正在重新安装依赖...');
      if (app.isPackaged) {
        await runCmd('npm', ['install', '--production', '--omit=dev'], BACKEND_DIR);
      } else {
        await runCmd('npm', ['install'], BACKEND_DIR);
      }
      pushLog('依赖重新安装完成！');
      return { success: true };
    } catch (e) {
      pushLog('重新安装失败: ' + e.message);
      return { success: false, message: e.message };
    }
  });

  // ========== 测试预警触发 ==========
  ipcMain.handle('trigger-test-alert', async function() {
    if (!isBackendRunning()) {
      return { success: false, message: '后端服务未运行，请先启动服务' };
    }
    var result = await fetchBackendApi('/api/alert/manual-trigger', 'POST', {});
    if (result && result.code === 200) {
      return { success: true, message: result.message };
    }
    return { success: false, message: (result && result.message) || '触发失败' };
  });

  // ========== 看门狗：验证管理员密码后退出 ==========
  ipcMain.handle('verify-admin-and-quit', async function(_, password) {
    try {
      var verified = false;

      // 1. 优先通过后端 API 验证（如果后端运行中）
      if (isBackendRunning()) {
        var port = getBackendPort();
        var result = await new Promise(function(resolve) {
          var postData = JSON.stringify({ password: password });
          var options = {
            hostname: '127.0.0.1',
            port: parseInt(port, 10),
            path: '/api/auth/verify-admin',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
            timeout: 5000,
          };
          var req = http.request(options, function(res) {
            var data = '';
            res.on('data', function(chunk) { data += chunk; });
            res.on('end', function() {
              try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
              catch (e) { resolve({ status: res.statusCode, body: {} }); }
            });
          });
          req.on('error', function() { resolve({ status: 0, body: { error: '无法连接后端服务' } }); });
          req.on('timeout', function() { req.destroy(); resolve({ status: 0, body: { error: '请求超时' } }); });
          req.write(postData);
          req.end();
        });
        if (result.status === 200) {
          verified = true;
          // 后端验证成功，同步更新本地密码缓存
          saveLocalExitPassword(password);
        }
      }

      // 2. 后端不可用或验证失败时，尝试本地密码验证
      if (!verified) {
        if (getLocalExitPassword()) {
          verified = verifyLocalExitPassword(password);
        } else {
          // 没有本地密码且后端不可用时，接受默认密码 admin123
          verified = (password === 'admin123');
        }
      }

      if (verified) {
        allowQuit = true;
        if (isBackendRunning()) stopBackend();
        app.quit();
        return { success: true };
      }
      return { success: false, message: '密码错误' };
    } catch (e) {
      return { success: false, message: e.message };
    }
  });

  // ========== 跳过验证直接退出（后端未运行时的降级） ==========
  ipcMain.handle('force-quit', function() {
    allowQuit = true;
    if (isBackendRunning()) stopBackend();
    app.quit();
    return { success: true };
  });

  // ========== 卸载功能 ==========
  ipcMain.handle('uninstall', async function(_, password) {
    try {
      var verified = false;

      // 优先通过后端 API 验证
      if (isBackendRunning()) {
        var port = getBackendPort();
        var result = await new Promise(function(resolve) {
          var postData = JSON.stringify({ password: password });
          var options = {
            hostname: '127.0.0.1',
            port: parseInt(port, 10),
            path: '/api/auth/verify-admin',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
            timeout: 5000,
          };
          var req = http.request(options, function(res) {
            var data = '';
            res.on('data', function(chunk) { data += chunk; });
            res.on('end', function() {
              try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
              catch (e) { resolve({ status: res.statusCode, body: {} }); }
            });
          });
          req.on('error', function() { resolve({ status: 0, body: {} }); });
          req.on('timeout', function() { req.destroy(); resolve({ status: 0, body: {} }); });
          req.write(postData);
          req.end();
        });
        if (result.status === 200) verified = true;
      }

      // 后端不可用时使用本地密码验证
      if (!verified) {
        if (getLocalExitPassword()) {
          verified = verifyLocalExitPassword(password);
        } else {
          verified = (password === 'admin123');
        }
      }

      if (!verified) {
        return { success: false, message: '密码错误' };
      }
      // 停止后端
      if (isBackendRunning()) stopBackend();
      // 运行 NSIS 卸载程序
      if (app.isPackaged) {
        var uninstallerPath = path.join(path.dirname(process.execPath), 'Uninstall 电商监控平台.exe');
        if (fs.existsSync(uninstallerPath)) {
          spawn(uninstallerPath, ['/S'], { detached: true, stdio: 'ignore' }).unref();
        }
      }
      allowQuit = true;
      app.quit();
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message };
    }
  });

  // ========== 依赖检查 ==========
  ipcMain.handle('check-deps', function() {
    var hasNodeModules = fs.existsSync(path.join(BACKEND_DIR, 'node_modules'));
    var hasDistApp = fs.existsSync(path.join(BACKEND_DIR, 'dist', 'app.js'));
    return { hasNodeModules: hasNodeModules, hasDistApp: hasDistApp };
  });

  // ========== 退出密码管理 ==========
  // 退出/卸载统一使用管理员密码验证（已通过 verify-admin-and-quit 和 uninstall 实现）
  ipcMain.handle('get-exit-password-status', function() {
    return { hasPassword: true }; // 统一使用管理员密码
  });

  // ========== 首次配置检测 ==========
  ipcMain.handle('check-first-run', function() {
    var cfg = loadConfig();
    // 如果数据库密码为空，认为是首次运行需要配置
    var needsSetup = !cfg['db.password'];
    return { needsSetup: needsSetup };
  });

  // ========== 重启应用 ==========
  ipcMain.handle('relaunch-app', function() {
    allowQuit = true;
    if (isBackendRunning()) stopBackend();
    app.relaunch();
    app.exit(0);
    return { success: true };
  });

  // ========== 管理员登录验证 ==========
  ipcMain.handle('login-admin', async function(_, username, password) {
    if (!isBackendRunning()) {
      return { success: false, message: '后端服务未运行，请稍候重试' };
    }
    // 先检查数据库是否就绪
    try {
      var healthResult = await fetchBackendApi('/api/health', 'GET');
      if (!healthResult || !healthResult.data || !healthResult.data.database) {
        return { success: false, message: '数据库尚未就绪，请稍候重试' };
      }
    } catch (_) {}
    try {
      var result = await fetchBackendApi('/api/auth/login', 'POST', { username: username, password: password }, 10000);
      if (result === null) {
        return { success: false, message: '无法连接后端服务，请稍候重试' };
      }
      if (result && result.token) {
        // 登录成功，缓存本地密码用于退出验证
        saveLocalExitPassword(password);
        return { success: true };
      }
      return { success: false, message: (result && (result.message || result.error)) || '用户名或密码错误' };
    } catch (e) {
      return { success: false, message: '登录验证失败: ' + e.message };
    }
  });

  // ========== 热更新重启检测 ==========
  var HOT_RESTART_FLAG = path.join(app.getPath('userData'), 'hot-restart-flag.json');

  ipcMain.handle('check-hot-update-restart', function() {
    try {
      if (fs.existsSync(HOT_RESTART_FLAG)) {
        var data = JSON.parse(fs.readFileSync(HOT_RESTART_FLAG, 'utf-8'));
        // 清除标记（一次性使用）
        fs.unlinkSync(HOT_RESTART_FLAG);
        // 标记必须在5分钟内有效
        if (data.timestamp && (Date.now() - data.timestamp) < 300000) {
          return { isHotRestart: true };
        }
      }
    } catch (_) {}
    return { isHotRestart: false };
  });

  // ========== 重置管理员密码 ==========
  ipcMain.handle('reset-admin-password', async function(_, newPwd) {
    if (!newPwd || typeof newPwd !== 'string' || newPwd.length < 6) {
      return { success: false, message: '密码长度不能少于6位' };
    }
    if (!isBackendRunning()) {
      return { success: false, message: '后端服务未运行，请先启动服务' };
    }
    try {
      var result = await fetchBackendApi('/api/auth/reset-admin-password', 'POST', { newPassword: newPwd });
      if (result && result.code === 200) {
        return { success: true, message: result.message };
      }
      return { success: false, message: (result && result.error) || '重置失败' };
    } catch (e) {
      return { success: false, message: '请求失败: ' + e.message };
    }
  });

  // ========== 数据库表结构检查与修复 ==========
  ipcMain.handle('check-db-schema', async function() {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/config/check-db', 'GET');
    if (result && result.code === 200) return { success: true, data: result.data };
    return { success: false, message: (result && result.message) || '检查失败' };
  });

  ipcMain.handle('repair-db-schema', async function() {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/config/repair-db', 'POST', {});
    if (result && result.code === 200) return { success: true, data: result.data };
    return { success: false, message: (result && result.message) || '修复失败' };
  });

  // ========== 健康检查（含数据库状态） ==========
  ipcMain.handle('check-health', async function() {
    if (!isBackendRunning()) return { server: false, database: false };
    var result = await fetchBackendApi('/api/health', 'GET');
    if (result && result.data) return result.data;
    return { server: true, database: false };
  });

  // ========== 主程序 & 热更新 IPC ==========

  ipcMain.handle('get-client-id', function() {
    return getClientId();
  });

  ipcMain.handle('get-client-info', async function() {
    var publicIp = await getPublicIP();
    return {
      clientId: getClientId(),
      hostname: os.hostname(),
      ip: getLocalIP(),
      publicIp: publicIp,
      version: getEffectiveVersion(),
      isMain: isMainClient,
    };
  });

  // 超级管理员密码相关
  ipcMain.handle('super-admin-status', async function() {
    var result = await fetchBackendApi('/api/super-admin/status', 'GET');
    if (result && result.code === 200) return result.data;
    return { hasPassword: false };
  });

  ipcMain.handle('super-admin-set-password', async function(_, data) {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/super-admin/set-password', 'POST', data);
    if (result && result.code === 200) return { success: true, message: result.message };
    return { success: false, message: (result && result.error) || '设置失败' };
  });

  ipcMain.handle('super-admin-verify', async function(_, password) {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/super-admin/verify', 'POST', { password: password });
    if (result && result.code === 200) return { success: true };
    return { success: false, message: (result && result.error) || '验证失败' };
  });

  // 主程序切换
  ipcMain.handle('switch-to-main', async function() {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/clients/set-main', 'POST', {
      clientId: getClientId(),
      version: getEffectiveVersion(),
    });
    if (result && result.code === 200) {
      isMainClient = true;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('main-client-status', { isMain: true });
      }
      return { success: true, message: result.message };
    }
    return { success: false, message: (result && result.error) || '切换失败' };
  });

  ipcMain.handle('unset-main', async function() {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    var result = await fetchBackendApi('/api/clients/unset-main', 'POST', { clientId: getClientId() });
    if (result && result.code === 200) {
      isMainClient = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('main-client-status', { isMain: false });
      }
      return { success: true, message: result.message };
    }
    return { success: false, message: (result && result.error) || '取消失败' };
  });

  // 获取客户端列表
  ipcMain.handle('get-clients', async function() {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行', data: [] };
    var result = await fetchBackendApi('/api/clients', 'GET');
    if (result && result.code === 200) return { success: true, data: result.data };
    return { success: false, message: '获取失败', data: [] };
  });

  // 创建更新包并下发
  ipcMain.handle('send-hot-update', async function(_, targetClientIds) {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    if (!isMainClient) return { success: false, message: '仅主程序可以下发热更新' };
    try {
      // 安全过滤：始终排除本机
      var selfId = getClientId();
      var filteredIds = (targetClientIds || []).filter(function(id) { return id !== selfId; });
      if (filteredIds.length === 0) return { success: false, message: '没有其他客户端可以下发' };
      // 1. 创建更新包（不含node_modules，只含代码）
      pushLog('开始创建热更新包...');
      var pkg = await createUpdatePackage();
      // 2. 将包信息写入本地，供后端读取
      writeJsonFile(path.join(BACKEND_DIR, 'config', 'update-package-info.json'), {
        zipPath: pkg.zipPath,
        hash: pkg.hash,
        size: pkg.size,
        version: getEffectiveVersion(),
        codeHash: pkg.codeHash || '',
        createdAt: new Date().toISOString(),
      });
      // 3. 上传更新包到共享数据库（客户端从各自本地后端下载，后端从DB读取）
      pushLog('正在上传更新包到数据库...');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('hot-update-progress', { status: 'packaging', message: '正在上传更新包到数据库...' });
      }
      var uploadResult = await fetchBackendApi('/api/hot-update/upload-package', 'POST', {}, 120000);
      if (!uploadResult || uploadResult.error) {
        throw new Error('上传更新包到数据库失败: ' + ((uploadResult && uploadResult.error) || '未知错误'));
      }
      pushLog('更新包已上传到数据库 (' + (pkg.size / 1024 / 1024).toFixed(2) + ' MB)');
      // 4. downloadUrl使用相对路径，客户端会从自己的本地后端下载
      var downloadUrl = '/api/hot-update/download';
      // 5. 告诉后端创建更新任务
      var result = await fetchBackendApi('/api/hot-update/create-task', 'POST', {
        senderClientId: selfId,
        targetClientIds: filteredIds,
        targetVersion: getEffectiveVersion(),
        downloadUrl: downloadUrl,
        packageHash: pkg.hash,
      });
      if (result && result.code === 200) {
        pushLog('热更新任务已下发: ' + result.message);
        return { success: true, message: result.message };
      }
      return { success: false, message: (result && result.error) || '下发失败' };
    } catch (e) {
      pushLog('下发热更新失败: ' + e.message);
      return { success: false, message: e.message };
    }
  });

  // 获取更新任务列表
  ipcMain.handle('get-update-tasks', async function() {
    if (!isBackendRunning()) return { success: false, data: [] };
    var result = await fetchBackendApi('/api/hot-update/tasks', 'GET');
    if (result && result.code === 200) return { success: true, data: result.data };
    return { success: false, data: [] };
  });

  ipcMain.handle('cancel-update-task', async function(_, taskId) {
    if (!isBackendRunning()) return { success: false, message: '后端服务未运行' };
    if (!isMainClient) return { success: false, message: '仅主程序可以撤回任务' };
    var result = await fetchBackendApi('/api/hot-update/cancel-task', 'POST', { taskId: taskId });
    if (result && result.code === 200) return { success: true, message: result.message };
    return { success: false, message: (result && result.error) || '撤回失败' };
  });
}

// ========== 应用生命周期 ==========
app.whenReady().then(function() {
  // ---- 热更新重启后的看门狗检查 ----
  var rollbackTriggerFile = path.join(app.getPath('userData'), 'rollback-trigger.json');
  var hotRestartFlag = path.join(app.getPath('userData'), 'hot-restart-flag.json');

  // 检查外部看门狗是否触发了回滚
  if (fs.existsSync(rollbackTriggerFile)) {
    try {
      var triggerData = JSON.parse(fs.readFileSync(rollbackTriggerFile, 'utf-8'));
      fs.unlinkSync(rollbackTriggerFile);
      pushLog('检测到看门狗回滚触发: ' + (triggerData.reason || 'unknown'));
      // 延迟执行回滚（等 IPC 和窗口初始化完毕）
      setTimeout(function() {
        performUpdateRollback('外部看门狗检测到应用无法正常启动: ' + (triggerData.reason || ''));
      }, 2000);
    } catch (e) {
      try { fs.unlinkSync(rollbackTriggerFile); } catch (_) {}
    }
  }

  // 检查是否是热更新后的重启
  if (fs.existsSync(hotRestartFlag)) {
    try {
      var flagData = JSON.parse(fs.readFileSync(hotRestartFlag, 'utf-8'));
      if (flagData.timestamp && (Date.now() - flagData.timestamp) < 300000) {
        _postUpdateMode = true;
        _postUpdateCrashCount = 0;
        pushLog('热更新后首次启动，启用健康监控（90秒超时）');
        // 90秒健康检查定时器：如果后端一直无法响应HTTP，触发回滚
        _postUpdateHealthTimer = setTimeout(async function() {
          if (!_postUpdateMode) return; // 已经成功或已回滚
          var healthy = await httpHealthCheck(5000);
          if (!healthy) {
            pushLog('热更新后90秒内后端未通过健康检查，触发回滚');
            performUpdateRollback('后端服务启动后90秒内未通过健康检查');
          } else {
            pushLog('热更新后健康检查通过');
            _postUpdateMode = false;
          }
        }, 90000);
      }
    } catch (_) {}
    // 注意：不删除 flag 文件，由 IPC handler check-hot-update-restart 处理
  }

  registerIPC();
  createWindow();
  createTray();

  // 自动启动后端服务（如果环境就绪）
  setTimeout(function() {
    autoStartBackend();
  }, 500);

  app.on('activate', function() {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// 自动启动后端：检测是否已部署，如果是则自动启动
function autoStartBackend() {
  if (isBackendRunning()) {
    pushLog('后端服务已在运行中');
    return;
  }
  var distApp = path.join(BACKEND_DIR, 'dist', 'app.js');
  var nodeModulesDir = path.join(BACKEND_DIR, 'node_modules');
  if (fs.existsSync(distApp) && fs.existsSync(nodeModulesDir)) {
    pushLog('检测到已部署环境，正在自动启动后端服务...');
    startBackend();
  } else if (fs.existsSync(distApp) && !fs.existsSync(nodeModulesDir)) {
    // dist存在但node_modules缺失（可能是更新导致），自动安装依赖后启动
    pushLog('检测到依赖缺失，正在自动安装...');
    autoInstallAndStart();
  } else {
    pushLog('后端未部署，请先执行一键部署');
  }
}

async function autoInstallAndStart() {
  try {
    if (!fs.existsSync(path.join(BACKEND_DIR, 'package.json'))) {
      pushLog('未找到 package.json，无法自动安装依赖');
      return;
    }
    await runCmd('npm', ['install', '--production', '--omit=dev'], BACKEND_DIR);
    pushLog('依赖安装完成，正在启动后端服务...');
    startBackend();
  } catch (e) {
    pushLog('自动安装依赖失败: ' + e.message);
  }
}

app.on('window-all-closed', function() {
  // 不做任何操作，后端通过托盘继续运行
  // 仅在 allowQuit 时真正退出
  if (allowQuit) {
    if (isBackendRunning()) stopBackend();
    app.quit();
  }
});

app.on('before-quit', function() {
  allowQuit = true; // 确保 before-quit 后窗口可以正常关闭
  if (isBackendRunning()) stopBackend();
  if (tray) { tray.destroy(); tray = null; }
});
