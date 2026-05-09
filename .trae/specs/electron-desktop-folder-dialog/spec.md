# Electron 桌面应用重构 Spec

## Why
当前 Web 应用无法调用系统原生的"浏览文件夹"对话框。浏览器安全限制导致 `<input type="file">` 无法提供真正的文件夹选择功能。用户需要一个桌面应用，可以直接调用系统原生对话框选择本地文件夹。

## What Changes
- 使用 Electron 将 Vue3 Web 应用包装成桌面应用
- 在 Electron 主进程中实现原生文件夹选择对话框
- 通过 IPC 通信将文件夹路径传递给前端
- 保留现有 Vue3 前端和 Node.js 后端架构

## Impact
- Affected: 整个应用架构
- 新增: Electron 主进程代码、预加载脚本
- 修改: 打包配置、启动方式

## ADDED Requirements
### Requirement: Electron 桌面应用
系统 SHALL 提供桌面应用，可调用系统原生文件夹选择对话框。

#### Scenario: 选择本地文件夹
- **WHEN** 用户点击"浏览"按钮
- **THEN** 系统打开原生"浏览文件夹"对话框（不是网页弹窗）
- **AND** 用户选择文件夹后，路径显示在前端

### Requirement: 原生对话框 API
Electron 主进程 SHALL 提供文件夹选择 API。

#### Scenario: 调用原生对话框
- **WHEN** 前端请求选择文件夹
- **THEN** Electron 通过 `dialog.showOpenDialog` 打开系统对话框
- **AND** 返回选中的文件夹路径给前端

## Technical Details
- Electron version: latest stable
- 使用 electron-builder 打包
- preload 脚本用于安全 IPC 通信
- dialog.showOpenDialog 配置 properties: ['openDirectory']
