# 产品编码目录路径设置功能优化 Spec

## Why
当前产品编码目录中，详情图和SKU图的路径设置功能体验不佳，用户需要手动输入文本路径，容易出错。用户要求能够直接选择文件夹，而不是上传文件。

## What Changes
- 修改"设置路径"功能：移除上传功能，仅保留文件夹选择功能
- 产品编码自动生成功能（格式：CPBMYYYYMMDD001）

## Impact
- Affected specs: 产品编码目录
- Affected code: ProductCatalog.vue 前端组件

## ADDED Requirements
### Requirement: 文件夹路径选择器
系统 SHALL 提供文件夹选择器让用户直接选择存储路径，而不是文本输入或文件上传。

#### Scenario: 设置路径对话框
- **WHEN** 用户点击"设置路径"按钮
- **THEN** 弹出对话框，显示详情图路径和SKU图路径两个文件夹选择器
- **AND** 用户点击"浏览"按钮后，可以直接选择本地文件夹
- **AND** 选择的文件夹路径显示在只读输入框中

### Requirement: 产品编码自动生成
系统 SHALL 自动生成产品编码，格式为 CPBMYYYYMMDD001，每天从001递增到999。

#### Scenario: 新增产品
- **WHEN** 用户点击"新增产品"按钮
- **THEN** 产品编码字段自动填充为当天可用的下一个编码（如 CPBM20260401001）
- **AND** 用户可手动修改编码

## MODIFIED Requirements
### Requirement: 设置路径对话框
移除图片上传功能，仅保留文件夹路径选择功能。路径保存到后端配置中，供图片上传时使用。

## REMOVED Requirements
### Requirement: 详情图/SKU图上传
**Reason**: 用户表示不需要上传功能，只需要选择文件夹路径
**Migration**: 路径选择功能保留，但上传功能可移除或禁用
