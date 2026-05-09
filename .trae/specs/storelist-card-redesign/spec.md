# 店铺列表卡片 UI 优化 Spec

## Why
当前店铺列表卡片设计较为简单，缺乏质感和高级感。需要重新设计卡片样式，使其更具视觉吸引力和专业感。

## What Changes
- 重新设计店铺列表卡片布局和样式
- 增加毛玻璃效果、渐变背景、精致阴影
- 优化信息层次和可读性
- 提升整体质感和高级感

## Impact
- Affected code: StoreList.vue 卡片组件样式

## MODIFIED Requirements
### Requirement: 店铺卡片设计
店铺卡片 SHALL 具有高级质感和精致设计。

#### Scenario: 卡片视觉设计
- **WHEN** 用户浏览店铺列表
- **THEN** 卡片具有毛玻璃背景效果
- **AND** 渐变边框增添质感
- **AND** 精致的阴影和圆角
- **AND** 清晰的信息层次结构
- **AND** 悬停时有优雅的动效

## Design Elements
- 毛玻璃效果：backdrop-filter blur
- 渐变边框：gradient border + border-radius
- 多层阴影：box-shadow 层次感
- 渐变背景：subtle gradient
- 动效：transition 悬停效果
