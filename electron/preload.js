const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // 主配置
  getConfig: function() { return ipcRenderer.invoke('get-config'); },
  saveConfig: function(cfg) { return ipcRenderer.invoke('save-config', cfg); },

  // 状态
  getStatus: function() { return ipcRenderer.invoke('get-status'); },

  // 服务控制
  startBackend: function() { return ipcRenderer.invoke('start-backend'); },
  stopBackend: function() { return ipcRenderer.invoke('stop-backend'); },
  restartBackend: function() { return ipcRenderer.invoke('restart-backend'); },

  // 部署
  deploy: function() { return ipcRenderer.invoke('deploy'); },
  getLogs: function() { return ipcRenderer.invoke('get-logs'); },

  // 浏览器
  openBrowser: function(port) { return ipcRenderer.invoke('open-browser', port); },

  // 连接测试
  testDb: function(cfg) { return ipcRenderer.invoke('test-db', cfg); },
  testGuacd: function(cfg) { return ipcRenderer.invoke('test-guacd', cfg); },

  // 预警配置
  getAlertConfig: function() { return ipcRenderer.invoke('get-alert-config'); },
  saveAlertConfig: function(data) { return ipcRenderer.invoke('save-alert-config', data); },

  // 微信推送配置
  getWxPushConfig: function() { return ipcRenderer.invoke('get-wx-push-config'); },
  saveWxPushConfig: function(data) { return ipcRenderer.invoke('save-wx-push-config', data); },

  // 图片路径配置
  getImagePaths: function() { return ipcRenderer.invoke('get-image-paths'); },
  saveImagePaths: function(data) { return ipcRenderer.invoke('save-image-paths', data); },

  // 文件夹选择
  selectFolder: function() { return ipcRenderer.invoke('select-folder'); },

  // 开发者工具
  openDevtools: function() { return ipcRenderer.invoke('open-devtools'); },
  getPaths: function() { return ipcRenderer.invoke('get-paths'); },
  openFolder: function(p) { return ipcRenderer.invoke('open-folder', p); },
  reinstallDeps: function() { return ipcRenderer.invoke('reinstall-deps'); },

  // 数据保留天数
  getRetentionConfig: function() { return ipcRenderer.invoke('get-retention-config'); },
  saveRetentionConfig: function(data) { return ipcRenderer.invoke('save-retention-config', data); },
  runDataCleanup: function(days) { return ipcRenderer.invoke('run-data-cleanup', days); },

  // 测试预警
  triggerTestAlert: function() { return ipcRenderer.invoke('trigger-test-alert'); },

  // 看门狗 & 卸载
  verifyAdminAndQuit: function(password) { return ipcRenderer.invoke('verify-admin-and-quit', password); },
  forceQuit: function() { return ipcRenderer.invoke('force-quit'); },
  uninstall: function(password) { return ipcRenderer.invoke('uninstall', password); },
  checkDeps: function() { return ipcRenderer.invoke('check-deps'); },
  notifyLoggedIn: function() { ipcRenderer.send('user-logged-in'); },

  // 退出密码管理（统一使用管理员密码）
  getExitPasswordStatus: function() { return ipcRenderer.invoke('get-exit-password-status'); },

  // 首次运行检测
  checkFirstRun: function() { return ipcRenderer.invoke('check-first-run'); },

  // 重启应用
  relaunchApp: function() { return ipcRenderer.invoke('relaunch-app'); },

  // 管理员登录
  loginAdmin: function(username, password) { return ipcRenderer.invoke('login-admin', username, password); },

  // 热更新重启检测
  checkHotUpdateRestart: function() { return ipcRenderer.invoke('check-hot-update-restart'); },

  // 重置管理员密码
  resetAdminPassword: function(pwd) { return ipcRenderer.invoke('reset-admin-password', pwd); },

  // 数据库表结构检查与修复
  checkDbSchema: function() { return ipcRenderer.invoke('check-db-schema'); },
  repairDbSchema: function() { return ipcRenderer.invoke('repair-db-schema'); },

  // 健康检查（含数据库状态）
  checkHealth: function() { return ipcRenderer.invoke('check-health'); },

  // ========== 主程序 & 热更新 ==========
  getClientId: function() { return ipcRenderer.invoke('get-client-id'); },
  getClientInfo: function() { return ipcRenderer.invoke('get-client-info'); },

  // 超级管理员密码
  superAdminStatus: function() { return ipcRenderer.invoke('super-admin-status'); },
  superAdminSetPassword: function(data) { return ipcRenderer.invoke('super-admin-set-password', data); },
  superAdminVerify: function(password) { return ipcRenderer.invoke('super-admin-verify', password); },

  // 主程序切换
  switchToMain: function() { return ipcRenderer.invoke('switch-to-main'); },
  unsetMain: function() { return ipcRenderer.invoke('unset-main'); },

  // 客户端管理
  getClients: function() { return ipcRenderer.invoke('get-clients'); },

  // 热更新
  sendHotUpdate: function(targets) { return ipcRenderer.invoke('send-hot-update', targets); },
  getUpdateTasks: function() { return ipcRenderer.invoke('get-update-tasks'); },
  cancelUpdateTask: function(taskId) { return ipcRenderer.invoke('cancel-update-task', taskId); },

  // 事件监听
  onBackendLog: function(cb) {
    ipcRenderer.on('backend-log', function(_, line) { cb(line); });
  },
  onBackendStatus: function(cb) {
    ipcRenderer.on('backend-status', function(_, status) { cb(status); });
  },
  onRequestCloseAuth: function(cb) {
    ipcRenderer.on('request-close-auth', function() { cb(); });
  },
  onMainClientStatus: function(cb) {
    ipcRenderer.on('main-client-status', function(_, data) { cb(data); });
  },
  onHotUpdateProgress: function(cb) {
    ipcRenderer.on('hot-update-progress', function(_, data) { cb(data); });
  },
});
