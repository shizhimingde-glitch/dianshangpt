# 自动上架列表页面字段调整规范

## Why
自动上架列表页面当前的显示字段不符合用户实际需求，需要调整为更实用的展示字段顺序，并将ID替换为序号。

## What Changes
- 调整自动上架列表的显示字段顺序
- 将固定ID改为自增序号
- 新字段顺序：电脑编号、店铺名称、产品名称、商品ID、曝光量、昨天曝光量、前天曝光量、上架时间、商品状态、备注、巡检时间、操作

## Impact
- Affected specs: 自动上架模块
- Affected code: `frontend/ecommerce-monitor-web/src/views/AutoListing.vue`

## ADDED Requirements

### Requirement: 自动上架列表字段展示
系统应展示以下字段，依次为：
1. 序号（自增）
2. 电脑编号
3. 店铺名称
4. 产品名称
5. 商品ID
6. 曝光量
7. 昨天曝光量
8. 前天曝光量
9. 上架时间
10. 商品状态
11. 备注
12. 巡检时间
13. 操作（编辑、删除）

#### Scenario: 列表展示
- **WHEN** 用户打开自动上架页面
- **THEN** 列表显示所有数据，ID列显示自增序号（1, 2, 3...）
- **AND** 字段按指定顺序排列

### Requirement: 序号列
序号列应为自增数字，从1开始，不依赖于数据库ID。

#### Scenario: 分页场景
- **WHEN** 用户在第2页查看数据
- **THEN** 序号从 (当前页-1)×页面大小+1 开始
- **EXAMPLE** 第2页每页20条时，序号为 21, 22, 23...

## MODIFIED Requirements

### Requirement: 自动上架表单
表单应支持所有字段的编辑，包括：电脑编号、店铺名称、商品ID、曝光量相关、时间相关字段、商品状态、备注等。

## REMOVED Requirements

### Requirement: 旧版ID列显示
**Reason**: 用户要求将数据库ID改为自增序号，更适合业务展示
**Migration**: 使用前端计算序号替代数据库ID显示
