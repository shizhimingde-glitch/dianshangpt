# Tasks

## Task 1: 初始化 Electron 项目
- [x] Task 1.1: 创建 Electron 主进程入口文件 main.js
- [x] Task 1.2: 创建预加载脚本 preload.js
- [x] Task 1.3: 创建窗口管理代码
- [x] Task 1.4: 配置 electron-builder 打包

## Task 2: 实现原生文件夹选择对话框
- [x] Task 2.1: 在主进程实现 ipcMain.handle('select-folder')
- [x] Task 2.2: 使用 dialog.showOpenDialog 打开系统文件夹对话框
- [x] Task 2.3: 配置 openDirectory 属性

## Task 3: 前端集成
- [x] Task 3.1: 前端通过 preload 暴露的 API 调用文件夹选择
- [x] Task 3.2: 修改 ProductCatalog.vue 使用 Electron API

## Task 4: 打包测试
- [x] Task 4.1: 配置 package.json electron 脚本
- [x] Task 4.2: 配置 electron-builder
- [ ] Task 4.3: 安装 Electron 依赖并测试打包
