<template>
  <div class="system-settings">
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="流量预警配置" name="alert">
        <el-form :model="alertConfig" label-width="160px" class="config-form">
          <el-form-item label="一级预警阈值">
            <el-input-number
              v-model="alertConfig.level1Threshold"
              :min="0"
              :max="10000"
              :step="10"
              style="width: 200px"
            />
            <span class="form-hint">曝光量 ≥ 此值触发一级预警（重点观察）</span>
          </el-form-item>
          <el-form-item label="二级预警阈值">
            <el-input-number
              v-model="alertConfig.level2Threshold"
              :min="0"
              :max="10000"
              :step="10"
              style="width: 200px"
            />
            <span class="form-hint">曝光量 > 此值 且涨幅达标触发二级预警（重点关注）</span>
          </el-form-item>
          <el-form-item label="二级涨幅比例">
            <el-input-number
              v-model="alertConfig.level2RiseRate"
              :min="0"
              :max="10"
              :step="0.01"
              :precision="2"
              style="width: 200px"
            />
            <span class="form-hint">12小时涨幅 ≥ 此比例才触发二级（如 0.10 = 10%）</span>
          </el-form-item>
          <el-form-item label="绕过关键词">
            <div style="width: 100%">
              <div style="display: flex; gap: 8px; margin-bottom: 8px" v-for="(kw, idx) in alertConfig.bypassKeywords" :key="idx">
                <el-input v-model="alertConfig.bypassKeywords[idx]" placeholder="关键词" style="width: 200px" />
                <el-button type="danger" :icon="Delete" circle size="small" @click="alertConfig.bypassKeywords.splice(idx, 1)" />
              </div>
              <el-button type="primary" size="small" :icon="Plus" @click="alertConfig.bypassKeywords.push('')">添加关键词</el-button>
            </div>
            <span class="form-hint" style="display: block; margin-top: 4px">商品名称包含这些关键词时，不写入处理事件（仍更新商品列表字段）</span>
          </el-form-item>
          <el-form-item>
            <el-button type="success" @click="handleSaveAlert" :loading="savingAlert">
              <el-icon><Select /></el-icon>
              保存预警配置
            </el-button>
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <el-tab-pane label="数据库配置" name="database" lazy>
        <el-form :model="dbConfig" label-width="120px" class="config-form">
          <el-form-item label="数据库地址">
            <el-input v-model="dbConfig['db.host']" placeholder="请输入数据库地址，如：localhost 或 134.175.217.135" />
          </el-form-item>
          <el-form-item label="端口">
            <el-input v-model="dbConfig['db.port']" placeholder="请输入端口，默认：1433" />
          </el-form-item>
          <el-form-item label="数据库名">
            <el-input v-model="dbConfig['db.database']" placeholder="请输入数据库名" />
          </el-form-item>
          <el-form-item label="用户名">
            <el-input v-model="dbConfig['db.username']" placeholder="请输入数据库用户名" />
          </el-form-item>
          <el-form-item label="密码">
            <el-input
              v-model="dbConfig['db.password']"
              type="password"
              show-password
              placeholder="请输入数据库密码"
            />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleTestConnection" :loading="testing">
              <el-icon><Connection /></el-icon>
              测试连接
            </el-button>
            <el-button type="success" @click="handleSave" :loading="saving">
              <el-icon><Select /></el-icon>
              保存配置
            </el-button>
            <el-button type="warning" @click="handleRestart">
              <el-icon><RefreshRight /></el-icon>
              重启服务器
            </el-button>
          </el-form-item>
        </el-form>
        <el-alert
          v-if="testResult"
          :title="testResult.message"
          :type="testResult.type"
          :closable="false"
          show-icon
          style="margin-top: 10px"
        />
      </el-tab-pane>

      <el-tab-pane label="远控网关配置" name="guacd" lazy>
        <el-form :model="guacdConfig" label-width="140px" class="config-form">
          <el-alert
            type="info"
            :closable="false"
            show-icon
            style="margin-bottom: 20px"
          >
            <template #title>
              远控网关(guacd)需要部署在一台 Linux 服务器上，用于处理 RDP 远程桌面协议的代理转发。
              该服务器需要能访问被控电脑的 3389 端口。
            </template>
          </el-alert>
          <el-form-item label="guacd 地址">
            <el-input v-model="guacdConfig.host" placeholder="Linux 远控服务器 IP，如：10.0.0.100" />
          </el-form-item>
          <el-form-item label="guacd 端口">
            <el-input v-model="guacdConfig.port" placeholder="默认 4822" />
          </el-form-item>
          <el-form-item label="当前状态">
            <el-tag :type="guacdStatus.running ? 'success' : (guacdStatus.configured ? 'warning' : 'info')" size="large">
              {{ guacdStatus.running ? '运行中' : (guacdStatus.configured ? '已配置(需重启生效)' : '未配置') }}
            </el-tag>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleTestGuacd" :loading="testingGuacd">
              <el-icon><Connection /></el-icon>
              测试连接
            </el-button>
            <el-button type="success" @click="handleSaveGuacd" :loading="savingGuacd">
              <el-icon><Select /></el-icon>
              保存配置
            </el-button>
          </el-form-item>
        </el-form>
        <el-alert
          v-if="guacdTestResult"
          :title="guacdTestResult.message"
          :type="guacdTestResult.type"
          :closable="false"
          show-icon
          style="margin-top: 10px"
        />
      </el-tab-pane>

      <el-tab-pane label="微信推送配置" name="wxpush" lazy>
        <el-form :model="wxPushConfig" label-width="160px" class="config-form">
          <el-form-item label="启用微信推送">
            <el-switch v-model="wxPushConfig.enabled" />
            <span class="form-hint">开启后，触发预警时自动向微信推送接口发送消息</span>
          </el-form-item>
          <el-form-item label="接口地址">
            <el-input v-model="wxPushConfig.url" placeholder="如：http://www.lanyuxf.cn:8002/wx_file_handler/" />
          </el-form-item>
          <el-form-item label="微信号 (wxid)">
            <el-input v-model="wxPushConfig.wxid" placeholder="接收消息的微信号" />
          </el-form-item>
          <el-form-item label="文件目录 (file_dir)">
            <el-input v-model="wxPushConfig.fileDir" placeholder="如：D:\合同文件\" />
          </el-form-item>
          <el-form-item label="文件名 (path)">
            <el-input v-model="wxPushConfig.path" placeholder="多个文件用 | 分隔" />
            <span class="form-hint">如：a.pdf|b.pdf（留空则不发文件）</span>
          </el-form-item>
          <el-form-item label="消息内容模板">
            <el-input
              v-model="wxPushConfig.contentTemplate"
              type="textarea"
              :rows="10"
              placeholder="支持 {{变量名}} 占位符"
            />
            <div class="template-variables">
              <span class="form-hint">可用变量（点击插入）：</span>
              <el-tag
                v-for="v in templateVariables"
                :key="v.key"
                size="small"
                type="info"
                class="var-tag"
                @click="insertVariable(v.key)"
                style="cursor: pointer"
              >
                {{ v.label }}
              </el-tag>
            </div>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleTestWxPush" :loading="testingWxPush">
              <el-icon><Promotion /></el-icon>
              测试推送
            </el-button>
            <el-button type="success" @click="handleSaveWxPush" :loading="savingWxPush">
              <el-icon><Select /></el-icon>
              保存配置
            </el-button>
          </el-form-item>
        </el-form>
        <el-alert
          v-if="wxPushTestResult"
          :title="wxPushTestResult.message"
          :type="wxPushTestResult.type"
          :closable="false"
          show-icon
          style="margin-top: 10px"
        />
      </el-tab-pane>

      <el-tab-pane label="数据库初始化" name="dbinit" lazy>
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          style="margin-bottom: 20px"
        >
          <template #title>
            此功能用于首次部署时自动创建数据库表结构和初始化管理员账号。如果表已存在则不会重复创建。
          </template>
        </el-alert>

        <div class="init-section">
          <div class="init-actions">
            <el-button type="primary" @click="handleCheckSchema" :loading="checkingSchema">
              <el-icon><Search /></el-icon>
              检测数据库结构
            </el-button>
            <el-button type="success" @click="handleInitialize" :loading="initializing">
              <el-icon><SetUp /></el-icon>
              初始化数据库
            </el-button>
          </div>

          <el-alert
            v-if="initResult"
            :title="initResult.message"
            :type="initResult.type"
            :closable="true"
            show-icon
            style="margin-top: 16px"
          />

          <el-table
            v-if="schemaStatus.length > 0"
            :data="schemaStatus"
            stripe
            style="margin-top: 16px"
            size="small"
          >
            <el-table-column prop="tableName" label="表名" width="240" />
            <el-table-column prop="exists" label="状态" width="120">
              <template #default="{ row }">
                <el-tag :type="row.exists ? 'success' : 'danger'" size="small">
                  {{ row.exists ? '已存在' : '不存在' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="columnCount" label="字段数" width="100" />
          </el-table>
        </div>
      </el-tab-pane>

      <el-tab-pane label="自动下架" name="autoOffShelf" lazy>
        <el-form :model="autoOffShelfConfig" label-width="200px" class="config-form">
          <el-divider content-position="left">规则1：巡检超时自动下架</el-divider>
          <el-form-item label="启用巡检超时规则">
            <el-switch v-model="autoOffShelfConfig.enabled" />
            <span class="form-hint">开启后，系统每天在指定时间扫描商品列表，将长时间未巡检的商品移入下架商品表</span>
          </el-form-item>
          <el-form-item label="下架阈值（天）">
            <el-input-number
              v-model="autoOffShelfConfig.daysThreshold"
              :min="1"
              :max="365"
              :step="1"
              :precision="0"
              style="width: 200px"
            />
            <span class="form-hint">商品巡检时间距今 ≥ 此天数即被自动下架（仅支持整数）</span>
          </el-form-item>

          <el-divider content-position="left">规则2：低曝光连续自动下架</el-divider>
          <el-form-item label="启用低曝光规则">
            <el-switch v-model="autoOffShelfConfig.lowExposureEnabled" />
            <span class="form-hint">开启后，连续N天曝光量低于阈值的商品将被自动下架（历史字段为空的新商品会被跳过，避免误伤）</span>
          </el-form-item>
          <el-form-item label="连续天数">
            <el-input-number
              v-model="autoOffShelfConfig.lowExposureDays"
              :min="1"
              :max="3"
              :step="1"
              :precision="0"
              style="width: 200px"
            />
            <span class="form-hint">
              判定使用的字段：1=仅当前曝光量；2=当前+昨天；3=当前+昨天+前天（最大3天）
            </span>
          </el-form-item>
          <el-form-item label="曝光量阈值">
            <el-input-number
              v-model="autoOffShelfConfig.lowExposureThreshold"
              :min="0"
              :max="1000000"
              :step="1"
              :precision="0"
              style="width: 200px"
            />
            <span class="form-hint">曝光量严格小于此值视为"低曝光"（默认30）</span>
          </el-form-item>

          <el-divider content-position="left">每日执行时间（两条规则共用）</el-divider>
          <el-form-item label="每日执行时间">
            <el-time-picker
              v-model="autoOffShelfRunTimeModel"
              format="HH:mm"
              value-format="HH:mm"
              placeholder="选择时间"
              style="width: 200px"
            />
            <span class="form-hint">每天在此时间点执行一次扫描（24小时制，建议凌晨时段）</span>
          </el-form-item>
          <el-form-item>
            <el-button type="success" @click="handleSaveAutoOffShelf" :loading="savingAutoOffShelf">
              <el-icon><Select /></el-icon>
              保存自动下架配置
            </el-button>
            <el-button type="warning" @click="handleRunAutoOffShelfNow" :loading="runningAutoOffShelf" style="margin-left: 12px">
              <el-icon><RefreshRight /></el-icon>
              立即执行一次
            </el-button>
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <el-tab-pane label="拼多多API" name="pddApi" lazy>
        <el-alert type="info" :closable="false" show-icon style="margin-bottom: 16px">
          <template #title>
            开启 API 模式后，系统将通过拼多多开放平台 API 自动同步：商品列表、订单（待发货/待收货/当天成交）、店铺信息、上下架操作。
            <br/>
            <strong>注意：</strong>实时曝光量、当前余额等接口不开放的字段仍由插件维护；本配置不影响插件运行。
          </template>
        </el-alert>

        <el-form :model="pddApiConfig" label-width="200px" class="config-form">
          <el-divider content-position="left">总开关与凭证</el-divider>
          <el-form-item label="启用 API 模式">
            <el-switch v-model="pddApiConfig.enabled" />
            <span class="form-hint">开启后必须填写 client_id / client_secret / access_token，保存后立即生效</span>
          </el-form-item>
          <el-form-item label="client_id">
            <el-input v-model="pddApiConfig.client_id" placeholder="拼多多开放平台 应用 client_id" style="width: 400px" />
          </el-form-item>
          <el-form-item label="client_secret">
            <el-input v-model="pddApiConfig.client_secret" type="password" show-password
              :placeholder="pddApiConfig.client_secret_configured ? '已配置（如需修改请输入新值）' : '应用 client_secret'"
              style="width: 400px" />
          </el-form-item>
          <el-form-item label="默认 access_token">
            <el-input v-model="pddApiConfig.access_token" type="password" show-password
              :placeholder="pddApiConfig.access_token_configured ? '已配置（如需修改请输入新值）' : '主店或单店的 access_token'"
              style="width: 400px" />
            <span class="form-hint" style="display:block;margin-top:4px">单店：填写此项即可。多店：在下方"店铺级 access_token"中按店铺名称配置</span>
          </el-form-item>
          <el-form-item label="网关地址">
            <el-input v-model="pddApiConfig.gateway" style="width: 400px" />
          </el-form-item>

          <el-divider content-position="left">店铺级 access_token（多店覆盖）</el-divider>
          <el-form-item label="">
            <div style="width: 100%">
              <div style="display: flex; gap: 8px; margin-bottom: 8px" v-for="(item, idx) in pddApiStoreTokensList" :key="idx">
                <el-input v-model="item.store" placeholder="店铺名称（与系统中店铺名称完全一致）" style="width: 280px" />
                <el-input v-model="item.token" type="password" show-password
                  :placeholder="item.tokenMask ? '已配置: ' + item.tokenMask : 'access_token'" style="width: 320px" />
                <el-button type="primary" size="small" @click="handleTestStoreToken(item.store)" :disabled="!item.store">测试</el-button>
                <el-button type="danger" :icon="Delete" circle size="small" @click="pddApiStoreTokensList.splice(idx, 1)" />
              </div>
              <el-button type="primary" size="small" :icon="Plus" @click="pddApiStoreTokensList.push({ store: '', token: '', tokenMask: '' })">添加店铺</el-button>
            </div>
          </el-form-item>

          <el-divider content-position="left">同步模块开关</el-divider>
          <el-form-item label="同步店铺信息">
            <el-switch v-model="pddApiConfig.syncMallInfo" />
            <span class="form-hint">从 pdd.mall.info.get 获取店铺名/mall_id 写入"自动化店铺列表"</span>
          </el-form-item>
          <el-form-item label="同步商品列表">
            <el-switch v-model="pddApiConfig.syncGoods" />
            <span class="form-hint">从 pdd.goods.list.get 同步商品到"商品列表"（含商品名/上架状态，不修改曝光量）</span>
          </el-form-item>
          <el-form-item label="同步订单数据">
            <el-switch v-model="pddApiConfig.syncOrders" />
            <span class="form-hint">从 pdd.erp.order.list.get 拉取订单，回写"处理事件"的 待发货/待收货/当天成交数量</span>
          </el-form-item>
          <el-form-item label="同步资金流水">
            <el-switch v-model="pddApiConfig.syncTradeList" />
            <span class="form-hint">从 pdd.servicemarket.tradelist.get 拉取流水（仅用于展示，不替代"当前余额"）</span>
          </el-form-item>
          <el-form-item label="API 自动下架">
            <el-switch v-model="pddApiConfig.apiOffShelfEnabled" />
            <span class="form-hint">自动下架命中时，同步调用 pdd.goods.sale.status.set 在 PDD 平台真正下架</span>
          </el-form-item>

          <el-divider content-position="left">同步间隔（分钟）</el-divider>
          <el-form-item label="店铺信息间隔">
            <el-input-number v-model="pddApiConfig.intervalMallInfoMin" :min="1" :max="1440" :step="5" style="width: 200px" />
          </el-form-item>
          <el-form-item label="商品列表间隔">
            <el-input-number v-model="pddApiConfig.intervalGoodsMin" :min="1" :max="1440" :step="5" style="width: 200px" />
          </el-form-item>
          <el-form-item label="订单数据间隔">
            <el-input-number v-model="pddApiConfig.intervalOrdersMin" :min="1" :max="1440" :step="1" style="width: 200px" />
          </el-form-item>
          <el-form-item label="资金流水间隔">
            <el-input-number v-model="pddApiConfig.intervalTradeListMin" :min="1" :max="1440" :step="5" style="width: 200px" />
          </el-form-item>
          <el-form-item label="订单回溯天数">
            <el-input-number v-model="pddApiConfig.ordersDaysBack" :min="1" :max="30" :step="1" style="width: 200px" />
            <span class="form-hint">每次同步拉取最近 N 天的订单（默认1天，越大请求越多）</span>
          </el-form-item>

          <el-divider content-position="left">操作</el-divider>
          <el-form-item>
            <el-button type="primary" @click="handleTestPddApi" :loading="testingPddApi">
              <el-icon><Connection /></el-icon>
              测试连接（默认 token）
            </el-button>
            <el-button type="success" @click="handleSavePddApi" :loading="savingPddApi">
              <el-icon><Select /></el-icon>
              保存配置
            </el-button>
            <el-button type="warning" @click="handleManualSyncPdd('mall-info')" :loading="manualSyncing.mall">立即同步店铺</el-button>
            <el-button type="warning" @click="handleManualSyncPdd('goods')" :loading="manualSyncing.goods">立即同步商品</el-button>
            <el-button type="warning" @click="handleManualSyncPdd('orders')" :loading="manualSyncing.orders">立即同步订单</el-button>
            <el-button type="warning" @click="handleManualSyncPdd('trade-list')" :loading="manualSyncing.trade">立即同步流水</el-button>
            <el-button @click="loadPddApiSyncStatus" link type="primary">刷新状态</el-button>
          </el-form-item>
          <el-alert v-if="pddApiTestResult" :title="pddApiTestResult.message" :type="pddApiTestResult.type" :closable="false" show-icon style="margin-top: 10px" />

          <el-divider content-position="left">最近同步状态</el-divider>
          <el-table :data="pddApiSyncRows" stripe size="small" border>
            <el-table-column prop="module" label="模块" width="160" />
            <el-table-column prop="time" label="时间" width="200" />
            <el-table-column label="结果" width="100">
              <template #default="{ row }">
                <el-tag :type="row.success ? 'success' : 'danger'" size="small">{{ row.success ? '成功' : '失败' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="message" label="详情" min-width="240" show-overflow-tooltip />
          </el-table>
        </el-form>
      </el-tab-pane>

      <el-tab-pane label="版本发布" name="publisher" lazy>
        <!-- 发布服务器配置 -->
        <el-divider content-position="left">发布服务器配置</el-divider>
        <el-form :model="publisherConfig" label-width="140px" class="config-form" style="padding-top: 0">
          <el-form-item label="API 服务器地址">
            <el-input v-model="publisherConfig.server_url" placeholder="如：http://134.175.217.135:5000" />
          </el-form-item>
          <el-form-item label="认证 Token">
            <el-input v-model="publisherConfig.server_token" type="password" show-password placeholder="CURD API 认证令牌" />
          </el-form-item>
          <el-form-item label="文件服务器地址">
            <el-input v-model="publisherConfig.file_server_url" placeholder="如：http://134.175.217.135:3002" />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" @click="handleTestPublisher" :loading="testingPublisher">
              <el-icon><Connection /></el-icon>
              测试连接
            </el-button>
            <el-button type="success" @click="handleSavePublisher" :loading="savingPublisher">
              <el-icon><Select /></el-icon>
              保存配置
            </el-button>
          </el-form-item>
        </el-form>
        <el-alert
          v-if="publisherTestResult"
          :type="publisherTestResult.type"
          :closable="true"
          show-icon
          style="margin-bottom: 16px"
        >
          <template #title>
            <div>{{ publisherTestResult.apiMsg }}</div>
            <div>{{ publisherTestResult.fileMsg }}</div>
          </template>
        </el-alert>

        <!-- 发布操作 -->
        <el-divider content-position="left">发布操作</el-divider>
        <el-form :model="publishForm" label-width="140px" class="config-form" style="padding-top: 0">
          <el-form-item label="工具类型">
            <el-select v-model="publishForm.tool_type" placeholder="选择要发布的工具类型" style="width: 300px" @change="handleToolTypeChange">
              <el-option label="自动巡检插件" value="自动巡检插件" />
              <el-option label="PDD商品发布助手" value="PDD商品发布助手" />
              <el-option label="设备配置管理工具" value="设备配置管理工具" />
              <el-option label="客户端助手" value="客户端助手" />
            </el-select>
            <span class="form-hint" v-if="latestVersionInfo"> 服务器最新版本: <el-tag size="small" type="info">{{ latestVersionInfo }}</el-tag></span>
          </el-form-item>

          <!-- 插件类型：上传ZIP -->
          <template v-if="isPluginType">
            <el-form-item label="插件ZIP包">
              <el-upload
                class="upload-area"
                :before-upload="handlePluginBeforeUpload"
                :show-file-list="false"
                accept=".zip"
              >
                <el-button type="primary" size="small">
                  <el-icon><Upload /></el-icon>
                  选择ZIP文件
                </el-button>
              </el-upload>
              <span v-if="publishForm.file_name" class="form-hint" style="margin-left: 12px">
                {{ publishForm.file_name }} ({{ (publishForm.file_size / 1024 / 1024).toFixed(2) }}MB)
                <span v-if="publishForm.detected_version"> — 检测到版本: <el-tag size="small" type="success">{{ publishForm.detected_version }}</el-tag></span>
              </span>
            </el-form-item>
            <el-form-item label="自动创建更新任务">
              <el-switch v-model="publishForm.auto_create_tasks" />
              <span class="form-hint">发布成功后自动为在线设备创建更新任务</span>
            </el-form-item>
          </template>

          <!-- EXE类型：上传EXE -->
          <template v-else-if="publishForm.tool_type">
            <el-form-item label="EXE文件">
              <el-upload
                class="upload-area"
                :before-upload="handleExeBeforeUpload"
                :show-file-list="false"
                accept=".exe"
              >
                <el-button type="primary" size="small">
                  <el-icon><Upload /></el-icon>
                  选择EXE文件
                </el-button>
              </el-upload>
              <span v-if="publishForm.file_name" class="form-hint" style="margin-left: 12px">
                {{ publishForm.file_name }} ({{ (publishForm.file_size / 1024 / 1024).toFixed(2) }}MB)
              </span>
            </el-form-item>
            <el-form-item label="版本号">
              <el-input v-model="publishForm.version" placeholder="如：1.0.8" style="width: 200px" />
            </el-form-item>
          </template>

          <el-form-item label="更新说明" v-if="publishForm.tool_type">
            <el-input v-model="publishForm.description" type="textarea" :rows="3" placeholder="本次更新内容描述" />
          </el-form-item>

          <el-form-item v-if="publishForm.tool_type">
            <el-button type="danger" @click="handlePublish" :loading="publishing" :disabled="!canPublish">
              <el-icon><Upload /></el-icon>
              发布
            </el-button>
            <el-progress v-if="publishing" :percentage="publishProgress" :stroke-width="6" style="width: 300px; margin-left: 16px" />
          </el-form-item>
        </el-form>

        <!-- 发布日志 -->
        <el-divider content-position="left">
          发布日志
          <el-button type="primary" size="small" link @click="loadPublishLogs" style="margin-left: 8px">刷新</el-button>
        </el-divider>
        <el-table :data="publishLogs" stripe border size="small" style="width: 100%" max-height="300">
          <el-table-column prop="操作时间" label="时间" width="170" align="center" />
          <el-table-column prop="工具类型" label="工具类型" width="150" align="center" />
          <el-table-column prop="版本号" label="版本号" width="100" align="center" />
          <el-table-column prop="动作" label="操作" width="100" align="center" />
          <el-table-column prop="结果" label="结果" width="80" align="center">
            <template #default="{ row }">
              <el-tag :type="row.结果 === '成功' ? 'success' : 'danger'" size="small">{{ row.结果 }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="操作人" label="操作人" width="100" align="center" />
          <el-table-column prop="详情" label="详情" min-width="200" show-overflow-tooltip />
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { Connection, Select, RefreshRight, Delete, Plus, Upload } from '@element-plus/icons-vue';
import { Promotion } from '@element-plus/icons-vue';
import { Search, SetUp } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { onDbChanged, getSocket } from '@/utils/socket';

const testing = ref(false);
const saving = ref(false);
const activeTab = ref('alert');
const testResult = ref<{ message: string; type: 'success' | 'error' } | null>(null);

const dbConfig = reactive<Record<string, string>>({
  'db.host': '134.175.217.135',
  'db.port': '1433',
  'db.database': 'pdd',
  'db.username': 'sa',
  'db.password': '',
});

const savingAlert = ref(false);
const alertConfig = reactive({
  level1Threshold: 30,
  level2Threshold: 60,
  level2RiseRate: 0.10,
  bypassKeywords: [] as string[],
});

// guacd 远控网关
const testingGuacd = ref(false);
const savingGuacd = ref(false);
const guacdTestResult = ref<{ message: string; type: 'success' | 'error' } | null>(null);
const guacdConfig = reactive({ host: '', port: '4822' });
const guacdStatus = reactive({ configured: false, running: false });

// 微信推送配置
const testingWxPush = ref(false);
const savingWxPush = ref(false);
const wxPushTestResult = ref<{ message: string; type: 'success' | 'error' } | null>(null);
const wxPushConfig = reactive({
  enabled: false,
  url: 'http://www.lanyuxf.cn:8002/wx_file_handler/',
  wxid: '',
  fileDir: '',
  path: '',
  contentTemplate: '商品ID：{{商品ID}}\n店铺名称：{{店铺名称}}\n商品名称：{{商品名称}}\n曝光量：{{曝光量}}\n上一条曝光量：{{上一条曝光量}}\n当天成交量：{{当天成交量}}单\n当前待发货：{{待发货}}件\n当前待收货：{{待收货}}件\n当前余额：{{当前余额}}元\n备注：{{备注}}\n接收时间：{{接收时间}}',
});
const templateVariables = ref<{ key: string; label: string }[]>([]);

// 数据库初始化
const checkingSchema = ref(false);
const initializing = ref(false);
const schemaStatus = ref<{ tableName: string; exists: boolean; columnCount: number }[]>([]);
const initResult = ref<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

async function loadAlertConfig() {
  try {
    const res = await fetch('/api/alert-config');
    const json = await res.json();
    // API 返回 { code: 200, data: { ... } }，取 data 层
    const data = json?.data ?? json;
    if (data) {
      alertConfig.level1Threshold = data.level1Threshold ?? 30;
      alertConfig.level2Threshold = data.level2Threshold ?? 60;
      alertConfig.level2RiseRate = data.level2RiseRate ?? 0.10;
      alertConfig.bypassKeywords = Array.isArray(data.bypassKeywords) ? data.bypassKeywords : [];
    }
  } catch (e) {
    console.error('加载预警配置失败:', e);
  }
}

async function handleSaveAlert() {
  const locked = await acquireConfigLock('alert');
  if (!locked) return;
  savingAlert.value = true;
  try {
    // 过滤掉空字符串关键词
    const payload = {
      ...alertConfig,
      bypassKeywords: alertConfig.bypassKeywords.filter(k => k.trim() !== ''),
    };
    const res = await fetch('/api/alert-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await res.json();
    if (res.ok) {
      alertConfig.bypassKeywords = payload.bypassKeywords;
      ElMessage.success('预警配置已保存');
    } else {
      ElMessage.error(result.message || '保存失败');
    }
  } catch (e) {
    ElMessage.error('保存预警配置失败');
  } finally {
    savingAlert.value = false;
    releaseConfigLock('alert');
  }
}

// ============ 自动下架配置 ============
const savingAutoOffShelf = ref(false);
const runningAutoOffShelf = ref(false);
const autoOffShelfConfig = reactive({
  enabled: false,
  daysThreshold: 3,
  dailyRunTime: '03:00',
  lowExposureEnabled: false,
  lowExposureDays: 3,
  lowExposureThreshold: 30,
});
const autoOffShelfRunTimeModel = computed({
  get: () => autoOffShelfConfig.dailyRunTime,
  set: (v: string) => { autoOffShelfConfig.dailyRunTime = v || '03:00'; },
});

async function loadAutoOffShelfConfig() {
  try {
    const res = await fetch('/api/config/auto-offshelf');
    const result = await res.json();
    if (result.code === 200 && result.data) {
      autoOffShelfConfig.enabled = !!result.data.enabled;
      autoOffShelfConfig.daysThreshold = Number(result.data.daysThreshold) || 3;
      autoOffShelfConfig.dailyRunTime = result.data.dailyRunTime || '03:00';
      autoOffShelfConfig.lowExposureEnabled = !!result.data.lowExposureEnabled;
      autoOffShelfConfig.lowExposureDays = Math.min(3, Math.max(1, Number(result.data.lowExposureDays) || 3));
      autoOffShelfConfig.lowExposureThreshold = Number(result.data.lowExposureThreshold) || 30;
    }
  } catch (e) {
    console.error('加载自动下架配置失败:', e);
  }
}

async function handleSaveAutoOffShelf() {
  savingAutoOffShelf.value = true;
  try {
    const res = await fetch('/api/config/auto-offshelf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: autoOffShelfConfig.enabled,
        daysThreshold: autoOffShelfConfig.daysThreshold,
        dailyRunTime: autoOffShelfConfig.dailyRunTime,
        lowExposureEnabled: autoOffShelfConfig.lowExposureEnabled,
        lowExposureDays: autoOffShelfConfig.lowExposureDays,
        lowExposureThreshold: autoOffShelfConfig.lowExposureThreshold,
      }),
    });
    if (res.ok) {
      ElMessage.success('自动下架配置已保存');
    } else {
      ElMessage.error('保存失败');
    }
  } catch (e) {
    ElMessage.error('保存自动下架配置失败');
  } finally {
    savingAutoOffShelf.value = false;
  }
}

async function handleRunAutoOffShelfNow() {
  const parts: string[] = [];
  parts.push(`巡检时间超过 ${autoOffShelfConfig.daysThreshold} 天`);
  if (autoOffShelfConfig.lowExposureEnabled) {
    parts.push(`连续 ${autoOffShelfConfig.lowExposureDays} 天曝光量 < ${autoOffShelfConfig.lowExposureThreshold}`);
  }
  try {
    await ElMessageBox.confirm(
      `确认立即扫描并下架以下规则命中的商品？\n  • ${parts.join('\n  • ')}`,
      '执行确认',
      { confirmButtonText: '执行', cancelButtonText: '取消', type: 'warning' }
    );
  } catch {
    return;
  }
  runningAutoOffShelf.value = true;
  try {
    const res = await fetch('/api/auto-offshelf/run-now', { method: 'POST' });
    const result = await res.json();
    if (res.ok) {
      ElMessage.success(result.message || '执行完成');
    } else {
      ElMessage.error(result.error || '执行失败');
    }
  } catch (e) {
    ElMessage.error('执行失败');
  } finally {
    runningAutoOffShelf.value = false;
  }
}

async function loadConfig() {
  try {
    const res = await fetch('/api/config/list');
    const result = await res.json();
    if (result.code === 200 && result.data) {
      Object.assign(dbConfig, result.data);
      // 读取 guacd 配置
      guacdConfig.host = result.data['guacd.host'] || '';
      guacdConfig.port = result.data['guacd.port'] || '4822';
    }
  } catch (error) {
    console.error('加载配置失败', error);
  }
}

// ============ 拼多多 API 配置 ============
const testingPddApi = ref(false);
const savingPddApi = ref(false);
const manualSyncing = reactive({ mall: false, goods: false, orders: false, trade: false });
const pddApiTestResult = ref<{ message: string; type: 'success' | 'error' } | null>(null);
const pddApiConfig = reactive({
  enabled: false,
  client_id: '',
  client_secret: '',
  access_token: '',
  client_secret_configured: false,
  access_token_configured: false,
  gateway: 'https://gw-api.pinduoduo.com/api/router',
  syncMallInfo: true,
  syncGoods: true,
  syncOrders: true,
  syncTradeList: false,
  apiOffShelfEnabled: true,
  intervalGoodsMin: 30,
  intervalOrdersMin: 10,
  intervalMallInfoMin: 60,
  intervalTradeListMin: 60,
  ordersDaysBack: 1,
});
const pddApiStoreTokensList = ref<{ store: string; token: string; tokenMask: string }[]>([]);
const pddApiSyncRows = ref<{ module: string; time: string; success: boolean; message: string }[]>([]);

function getPddAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function loadPddApiConfig() {
  try {
    const res = await fetch('/api/pdd-api/config', { headers: getPddAuthHeaders() });
    const result = await res.json();
    if (result.code !== 200 || !result.data) return;
    const d = result.data;
    pddApiConfig.enabled = !!d.enabled;
    pddApiConfig.client_id = d.client_id || '';
    pddApiConfig.client_secret = '';
    pddApiConfig.access_token = '';
    pddApiConfig.client_secret_configured = !!d.client_secret_configured;
    pddApiConfig.access_token_configured = !!d.access_token_configured;
    pddApiConfig.gateway = d.gateway || 'https://gw-api.pinduoduo.com/api/router';
    pddApiConfig.syncMallInfo = d.syncMallInfo !== false;
    pddApiConfig.syncGoods = d.syncGoods !== false;
    pddApiConfig.syncOrders = d.syncOrders !== false;
    pddApiConfig.syncTradeList = !!d.syncTradeList;
    pddApiConfig.apiOffShelfEnabled = d.apiOffShelfEnabled !== false;
    pddApiConfig.intervalGoodsMin = Number(d.intervalGoodsMin) || 30;
    pddApiConfig.intervalOrdersMin = Number(d.intervalOrdersMin) || 10;
    pddApiConfig.intervalMallInfoMin = Number(d.intervalMallInfoMin) || 60;
    pddApiConfig.intervalTradeListMin = Number(d.intervalTradeListMin) || 60;
    pddApiConfig.ordersDaysBack = Number(d.ordersDaysBack) || 1;
    pddApiStoreTokensList.value = Object.keys(d.storeTokens || {}).map(k => ({
      store: k, token: '', tokenMask: d.storeTokens[k] || ''
    }));
  } catch (e) {
    console.error('加载 PDD API 配置失败:', e);
  }
}

async function handleSavePddApi() {
  if (pddApiConfig.enabled && !pddApiConfig.client_id) {
    ElMessage.warning('启用 API 模式必须填写 client_id');
    return;
  }
  if (pddApiConfig.enabled && !pddApiConfig.client_secret_configured && !pddApiConfig.client_secret) {
    ElMessage.warning('请填写 client_secret');
    return;
  }
  savingPddApi.value = true;
  try {
    const storeTokens: Record<string, string> = {};
    for (const item of pddApiStoreTokensList.value) {
      if (!item.store) continue;
      // 没输入新值且原本有 mask → 占位字符串告诉后端"保留旧密文"
      storeTokens[item.store] = item.token || (item.tokenMask ? '****unchanged****' : '');
    }
    const payload: Record<string, any> = {
      enabled: pddApiConfig.enabled,
      client_id: pddApiConfig.client_id,
      client_secret: pddApiConfig.client_secret || (pddApiConfig.client_secret_configured ? '****unchanged****' : ''),
      access_token: pddApiConfig.access_token || (pddApiConfig.access_token_configured ? '****unchanged****' : ''),
      storeTokens,
      gateway: pddApiConfig.gateway,
      syncMallInfo: pddApiConfig.syncMallInfo,
      syncGoods: pddApiConfig.syncGoods,
      syncOrders: pddApiConfig.syncOrders,
      syncTradeList: pddApiConfig.syncTradeList,
      apiOffShelfEnabled: pddApiConfig.apiOffShelfEnabled,
      intervalGoodsMin: pddApiConfig.intervalGoodsMin,
      intervalOrdersMin: pddApiConfig.intervalOrdersMin,
      intervalMallInfoMin: pddApiConfig.intervalMallInfoMin,
      intervalTradeListMin: pddApiConfig.intervalTradeListMin,
      ordersDaysBack: pddApiConfig.ordersDaysBack,
    };
    const res = await fetch('/api/pdd-api/config', { method: 'POST', headers: getPddAuthHeaders(), body: JSON.stringify(payload) });
    const result = await res.json();
    if (result.code === 200) {
      ElMessage.success('拼多多 API 配置已保存');
      await loadPddApiConfig();
    } else {
      ElMessage.error(result.error || '保存失败');
    }
  } catch (e: any) {
    ElMessage.error('保存失败: ' + (e?.message || e));
  } finally {
    savingPddApi.value = false;
  }
}

async function handleTestPddApi() {
  testingPddApi.value = true;
  pddApiTestResult.value = null;
  try {
    const res = await fetch('/api/pdd-api/test-connection', { method: 'POST', headers: getPddAuthHeaders(), body: JSON.stringify({}) });
    const result = await res.json();
    if (result.code === 200) {
      pddApiTestResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
    } else {
      pddApiTestResult.value = { message: result.message || '测试失败', type: 'error' };
      ElMessage.error(result.message || '测试失败');
    }
  } catch (e: any) {
    pddApiTestResult.value = { message: '请求失败: ' + (e?.message || e), type: 'error' };
  } finally {
    testingPddApi.value = false;
  }
}

async function handleTestStoreToken(storeName: string) {
  if (!storeName) return;
  try {
    const res = await fetch('/api/pdd-api/test-connection', { method: 'POST', headers: getPddAuthHeaders(), body: JSON.stringify({ storeName }) });
    const result = await res.json();
    if (result.code === 200) ElMessage.success(`[${storeName}] ${result.message}`);
    else ElMessage.error(`[${storeName}] ${result.message || '测试失败'}`);
  } catch (e: any) {
    ElMessage.error('请求失败: ' + (e?.message || e));
  }
}

async function handleManualSyncPdd(mod: 'mall-info' | 'goods' | 'orders' | 'trade-list') {
  const flagKey = mod === 'mall-info' ? 'mall' : mod === 'trade-list' ? 'trade' : mod;
  (manualSyncing as any)[flagKey] = true;
  try {
    const res = await fetch(`/api/pdd-api/sync/${mod}`, { method: 'POST', headers: getPddAuthHeaders() });
    const result = await res.json();
    if (result.code === 200) {
      ElMessage.success(`同步完成: ${JSON.stringify(result.data)}`);
      loadPddApiSyncStatus();
    } else {
      ElMessage.error(result.error || '同步失败');
    }
  } catch (e: any) {
    ElMessage.error('请求失败: ' + (e?.message || e));
  } finally {
    (manualSyncing as any)[flagKey] = false;
  }
}

async function loadPddApiSyncStatus() {
  try {
    const res = await fetch('/api/pdd-api/sync-status', { headers: getPddAuthHeaders() });
    const result = await res.json();
    if (result.code === 200 && result.data) {
      const labelMap: Record<string, string> = { mallInfo: '店铺信息', goods: '商品列表', orders: '订单数据', tradeList: '资金流水' };
      pddApiSyncRows.value = Object.keys(result.data).map(k => ({
        module: labelMap[k] || k,
        time: result.data[k].time,
        success: result.data[k].success,
        message: result.data[k].message,
      }));
    }
  } catch (e) {
    console.error('加载 PDD API 同步状态失败:', e);
  }
}

async function handleTestConnection() {
  testing.value = true;
  testResult.value = null;

  try {
    const response = await fetch('/api/config/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dbConfig),
    });

    const result = await response.json();

    if (result.code === 200) {
      testResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
    } else {
      testResult.value = { message: result.message, type: 'error' };
      ElMessage.error(result.message);
    }
  } catch (error) {
    testResult.value = { message: '无法连接到服务器', type: 'error' };
    ElMessage.error('无法连接到服务器');
  } finally {
    testing.value = false;
  }
}

async function handleSave() {
  saving.value = true;
  testResult.value = null;

  try {
    const response = await fetch('/api/config/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dbConfig),
    });

    const result = await response.json();

    if (result.code === 200) {
      testResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
    } else {
      testResult.value = { message: result.message, type: 'error' };
      ElMessage.error(result.message);
    }
  } catch (error) {
    ElMessage.error('保存失败');
  } finally {
    saving.value = false;
  }
}

async function handleRestart() {
  try {
    const response = await fetch('/api/restart', { method: 'POST' });
    const result = await response.json();
    ElMessage.success(result.message || '服务器重启成功');
  } catch (error) {
    ElMessage.error('重启失败');
  }
}

// guacd 远控网关
async function loadGuacdStatus() {
  try {
    const res = await fetch('/api/guacd/status');
    const result = await res.json();
    if (result.code === 200 && result.data) {
      guacdStatus.configured = result.data.configured;
      guacdStatus.running = result.data.running;
    }
  } catch (e) {
    console.error('加载 guacd 状态失败:', e);
  }
}

async function handleTestGuacd() {
  testingGuacd.value = true;
  guacdTestResult.value = null;
  try {
    const res = await fetch('/api/guacd/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(guacdConfig),
    });
    const result = await res.json();
    if (result.code === 200) {
      guacdTestResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
    } else {
      guacdTestResult.value = { message: result.message, type: 'error' };
      ElMessage.error(result.message);
    }
  } catch {
    guacdTestResult.value = { message: '无法连接到服务器', type: 'error' };
    ElMessage.error('无法连接到服务器');
  } finally {
    testingGuacd.value = false;
  }
}

async function handleSaveGuacd() {
  savingGuacd.value = true;
  guacdTestResult.value = null;
  try {
    const res = await fetch('/api/guacd/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(guacdConfig),
    });
    const result = await res.json();
    if (result.code === 200) {
      guacdTestResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
      loadGuacdStatus();
    } else {
      guacdTestResult.value = { message: result.message, type: 'error' };
      ElMessage.error(result.message);
    }
  } catch {
    ElMessage.error('保存失败');
  } finally {
    savingGuacd.value = false;
  }
}

// ===== 微信推送配置 =====
async function loadWxPushConfig() {
  try {
    const res = await fetch('/api/wx-push-config');
    const result = await res.json();
    if (result.code === 200 && result.data) {
      wxPushConfig.enabled = result.data.enabled ?? false;
      wxPushConfig.url = result.data.url ?? '';
      wxPushConfig.wxid = result.data.wxid ?? '';
      wxPushConfig.fileDir = result.data.fileDir ?? '';
      wxPushConfig.path = result.data.path ?? '';
      wxPushConfig.contentTemplate = result.data.contentTemplate ?? '';
    }
    if (result.variables) {
      templateVariables.value = result.variables;
    }
  } catch (e) {
    console.error('加载微信推送配置失败:', e);
  }
}

function insertVariable(key: string) {
  wxPushConfig.contentTemplate += `{{${key}}}`;
}

async function handleSaveWxPush() {
  savingWxPush.value = true;
  wxPushTestResult.value = null;
  try {
    const res = await fetch('/api/wx-push-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wxPushConfig),
    });
    const result = await res.json();
    if (res.ok) {
      ElMessage.success('微信推送配置已保存');
    } else {
      ElMessage.error(result.message || '保存失败');
    }
  } catch {
    ElMessage.error('保存微信推送配置失败');
  } finally {
    savingWxPush.value = false;
  }
}

async function handleTestWxPush() {
  testingWxPush.value = true;
  wxPushTestResult.value = null;
  try {
    const res = await fetch('/api/wx-push-config/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wxPushConfig),
    });
    const result = await res.json();
    if (result.code === 200) {
      wxPushTestResult.value = { message: result.message, type: 'success' };
      ElMessage.success(result.message);
    } else {
      wxPushTestResult.value = { message: result.message, type: 'error' };
      ElMessage.error(result.message);
    }
  } catch {
    wxPushTestResult.value = { message: '无法连接到服务器', type: 'error' };
    ElMessage.error('测试推送失败');
  } finally {
    testingWxPush.value = false;
  }
}

// ===== 数据库初始化 =====
async function handleCheckSchema() {
  checkingSchema.value = true;
  initResult.value = null;
  try {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/database/check-schema', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = await res.json();
    if (result.code === 200) {
      schemaStatus.value = result.data;
      const missing = result.data.filter((t: any) => !t.exists).length;
      if (missing === 0) {
        initResult.value = { message: '所有数据表均已存在，无需初始化', type: 'success' };
      } else {
        initResult.value = { message: `检测到 ${missing} 个表不存在，建议执行初始化`, type: 'warning' };
      }
    } else {
      initResult.value = { message: result.error || '检测失败', type: 'error' };
    }
  } catch {
    initResult.value = { message: '无法连接到服务器', type: 'error' };
  } finally {
    checkingSchema.value = false;
  }
}

async function handleInitialize() {
  initializing.value = true;
  initResult.value = null;
  try {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/database/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const result = await res.json();
    if (result.code === 200) {
      initResult.value = {
        message: `${result.data.schema} | ${result.data.admin}`,
        type: 'success',
      };
      ElMessage.success('数据库初始化完成');
      // 刷新表状态
      await handleCheckSchema();
    } else {
      initResult.value = { message: result.error || '初始化失败', type: 'error' };
      ElMessage.error(result.error || '初始化失败');
    }
  } catch {
    initResult.value = { message: '无法连接到服务器', type: 'error' };
    ElMessage.error('初始化失败');
  } finally {
    initializing.value = false;
  }
}

// ===== 版本发布 =====
const testingPublisher = ref(false);
const savingPublisher = ref(false);
const publishing = ref(false);
const publishProgress = ref(0);
const publisherTestResult = ref<{ type: 'success' | 'error'; apiMsg: string; fileMsg: string } | null>(null);
const latestVersionInfo = ref('');
const publishLogs = ref<any[]>([]);
const publisherConfig = reactive({
  server_url: 'http://134.175.217.135:5000',
  server_token: '',
  file_server_url: 'http://134.175.217.135:3002',
});
const publishForm = reactive({
  tool_type: '',
  version: '',
  description: '',
  file_name: '',
  file_size: 0,
  file_data: null as File | null,
  file_base64: '',
  detected_version: '',
  auto_create_tasks: true,
});

const isPluginType = computed(() => {
  return publishForm.tool_type === '自动巡检插件' || publishForm.tool_type === 'PDD商品发布助手';
});

const canPublish = computed(() => {
  if (!publishForm.tool_type) return false;
  if (isPluginType.value) {
    return !!publishForm.file_data;
  }
  return !!publishForm.file_data && !!publishForm.version;
});

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function loadPublisherConfig() {
  try {
    const res = await fetch('/api/publisher-config', { headers: getAuthHeaders() });
    const result = await res.json();
    if (result.code === 200 && result.data) {
      publisherConfig.server_url = result.data.server_url || '';
      publisherConfig.server_token = result.data.server_token || '';
      publisherConfig.file_server_url = result.data.file_server_url || '';
    }
  } catch (e) {
    console.error('加载发布配置失败:', e);
  }
}

async function handleSavePublisher() {
  savingPublisher.value = true;
  try {
    const res = await fetch('/api/publisher-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(publisherConfig),
    });
    const result = await res.json();
    if (res.ok) {
      ElMessage.success('发布配置已保存');
    } else {
      ElMessage.error(result.error || '保存失败');
    }
  } catch {
    ElMessage.error('保存发布配置失败');
  } finally {
    savingPublisher.value = false;
  }
}

async function handleTestPublisher() {
  testingPublisher.value = true;
  publisherTestResult.value = null;
  try {
    const res = await fetch('/api/publisher-config/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(publisherConfig),
    });
    const result = await res.json();
    if (result.code === 200 && result.data) {
      const d = result.data;
      publisherTestResult.value = {
        type: d.api && d.fileServer ? 'success' : 'error',
        apiMsg: d.apiMsg,
        fileMsg: d.fileMsg,
      };
    }
  } catch {
    publisherTestResult.value = { type: 'error', apiMsg: '无法连接到本地服务器', fileMsg: '' };
  } finally {
    testingPublisher.value = false;
  }
}

async function handleToolTypeChange() {
  // 清空表单
  publishForm.version = '';
  publishForm.description = '';
  publishForm.file_name = '';
  publishForm.file_size = 0;
  publishForm.file_data = null;
  publishForm.file_base64 = '';
  publishForm.detected_version = '';
  latestVersionInfo.value = '';

  if (!publishForm.tool_type) return;

  // 查询服务器最新版本
  try {
    const res = await fetch(`/api/publisher/latest-version?tool_type=${encodeURIComponent(publishForm.tool_type)}`, {
      headers: getAuthHeaders(),
    });
    const result = await res.json();
    if (result.code === 200 && result.data) {
      latestVersionInfo.value = result.data.版本号 || '无';
    } else {
      latestVersionInfo.value = '无';
    }
  } catch {
    latestVersionInfo.value = '查询失败';
  }
}

function handlePluginBeforeUpload(file: File): boolean {
  if (!file.name.endsWith('.zip')) {
    ElMessage.error('请选择ZIP文件');
    return false;
  }
  if (file.size > 50 * 1024 * 1024) {
    ElMessage.error('ZIP文件不能超过50MB');
    return false;
  }
  publishForm.file_data = file;
  publishForm.file_name = file.name;
  publishForm.file_size = file.size;

  // 读取ZIP中的manifest.json来检测版本号
  const reader = new FileReader();
  reader.onload = async (e) => {
    publishForm.file_base64 = (e.target?.result as string)?.split(',')[1] || '';
    // 尝试检测版本号（使用 JSZip 如果可用，否则留给后端处理）
    publishForm.detected_version = '(上传后由服务端检测)';
  };
  reader.readAsDataURL(file);
  return false; // 阻止自动上传
}

function handleExeBeforeUpload(file: File): boolean {
  if (!file.name.endsWith('.exe')) {
    ElMessage.error('请选择EXE文件');
    return false;
  }
  if (file.size > 100 * 1024 * 1024) {
    ElMessage.error('EXE文件不能超过100MB');
    return false;
  }
  publishForm.file_data = file;
  publishForm.file_name = file.name;
  publishForm.file_size = file.size;
  return false;
}

async function handlePublish() {
  if (!canPublish.value) return;

  // 版本对比 — 强制发布确认
  if (!isPluginType.value && publishForm.version && latestVersionInfo.value && latestVersionInfo.value !== '无' && latestVersionInfo.value !== '查询失败') {
    if (publishForm.version <= latestVersionInfo.value) {
      try {
        await ElMessageBox.confirm(
          `当前版本 ${publishForm.version} 不高于服务器最新版本 ${latestVersionInfo.value}，是否强制发布？`,
          '版本提醒',
          { confirmButtonText: '强制发布', cancelButtonText: '取消', type: 'warning' }
        );
      } catch {
        return; // 用户取消
      }
    }
  }

  publishing.value = true;
  publishProgress.value = 10;

  try {
    if (isPluginType.value) {
      await publishPlugin();
    } else {
      await publishExe();
    }
  } finally {
    publishing.value = false;
    publishProgress.value = 0;
  }
}

async function publishPlugin() {
  publishProgress.value = 20;
  try {
    const res = await fetch('/api/publisher/publish-plugin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        tool_type: publishForm.tool_type,
        description: publishForm.description,
        force: true,
        auto_create_tasks: publishForm.auto_create_tasks,
        zip_base64: publishForm.file_base64,
      }),
    });
    publishProgress.value = 90;
    const result = await res.json();
    if (result.code === 200) {
      publishProgress.value = 100;
      const d = result.data;
      ElMessage.success(`插件发布成功！版本: ${d.version}, 文件数: ${d.file_count}${d.task_count ? `, 更新任务: ${d.task_count}` : ''}`);
      // 刷新
      handleToolTypeChange();
      loadPublishLogs();
    } else {
      ElMessage.error(result.error || '发布失败');
    }
  } catch (e: any) {
    ElMessage.error('插件发布失败: ' + (e.message || '网络错误'));
  }
}

async function publishExe() {
  if (!publishForm.file_data) return;
  publishProgress.value = 20;

  try {
    // 读取文件为 ArrayBuffer 并以 raw body 发送
    const buffer = await publishForm.file_data.arrayBuffer();
    publishProgress.value = 40;

    const res = await fetch('/api/publisher/publish-exe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Tool-Type': publishForm.tool_type,
        'X-Version': publishForm.version,
        'X-Description': encodeURIComponent(publishForm.description || ''),
        'X-Force': 'true',
        ...getAuthHeaders(),
      },
      body: buffer,
    });
    publishProgress.value = 90;
    const result = await res.json();
    if (result.code === 200) {
      publishProgress.value = 100;
      const d = result.data;
      ElMessage.success(`EXE发布成功！版本: ${d.version}, 大小: ${(d.file_size / 1024 / 1024).toFixed(2)}MB`);
      handleToolTypeChange();
      loadPublishLogs();
    } else {
      ElMessage.error(result.error || '发布失败');
    }
  } catch (e: any) {
    ElMessage.error('EXE发布失败: ' + (e.message || '网络错误'));
  }
}

async function loadPublishLogs() {
  try {
    const res = await fetch('/api/publisher/publish-logs?size=30', { headers: getAuthHeaders() });
    const result = await res.json();
    if (result.code === 200) {
      publishLogs.value = result.data || [];
    }
  } catch (e) {
    console.error('加载发布日志失败:', e);
  }
}

// 编辑锁状态
const configLocked = ref(false);
const configLockedBy = ref('');
const currentUser = ref(localStorage.getItem('username') || '未知用户');
let lockRenewTimer: ReturnType<typeof setInterval> | null = null;

async function acquireConfigLock(group: string): Promise<boolean> {
  try {
    const res = await fetch('/api/config/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group, user: currentUser.value }),
    });
    const result = await res.json();
    if (result.code === 409) {
      ElMessage.warning(result.message);
      return false;
    }
    // 获取锁成功，开始续约
    if (lockRenewTimer) clearInterval(lockRenewTimer);
    lockRenewTimer = setInterval(() => {
      fetch('/api/config/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ group, user: currentUser.value }),
      }).catch(() => {});
    }, 20000);
    return true;
  } catch {
    return true; // 锁服务异常时允许编辑
  }
}

function releaseConfigLock(group: string): void {
  if (lockRenewTimer) { clearInterval(lockRenewTimer); lockRenewTimer = null; }
  fetch('/api/config/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ group, user: currentUser.value }),
  }).catch(() => {});
}

let unsubscribeConfig: (() => void) | null = null;
let unsubscribeLock: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

function silentReloadAll() {
  loadConfig();
  loadAlertConfig();
  loadGuacdStatus();
  loadWxPushConfig();
}

onMounted(() => {
  loadConfig();
  loadAlertConfig();
  loadGuacdStatus();
  loadWxPushConfig();
  loadPublisherConfig();
  loadPublishLogs();
  loadAutoOffShelfConfig();
  loadPddApiConfig();
  loadPddApiSyncStatus();
  unsubscribeConfig = onDbChanged('系统配置', () => silentReloadAll());
  fallbackTimer = setInterval(() => silentReloadAll(), 5000);
  // 监听编辑锁变更
  const sock = getSocket();
  if (sock) {
    const lockHandler = (data: { group: string; locked: boolean; user: string | null }) => {
      if (data.locked && data.user !== currentUser.value) {
        configLocked.value = true;
        configLockedBy.value = data.user || '';
      } else {
        configLocked.value = false;
        configLockedBy.value = '';
      }
    };
    sock.on('config:lock-changed', lockHandler);
    unsubscribeLock = () => sock.off('config:lock-changed', lockHandler);
  }
});

onUnmounted(() => {
  if (unsubscribeConfig) { unsubscribeConfig(); unsubscribeConfig = null; }
  if (unsubscribeLock) { unsubscribeLock(); unsubscribeLock = null; }
  // 离开页面时释放所有锁
  releaseConfigLock('alert');
  releaseConfigLock('database');
  releaseConfigLock('guacd');
  releaseConfigLock('wxpush');
  if (lockRenewTimer) { clearInterval(lockRenewTimer); lockRenewTimer = null; }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});
</script>

<style scoped>
.system-settings {
  height: 100%;
}

.config-form {
  padding: 20px 0;
}

.form-hint {
  color: #909399;
  font-size: 12px;
  margin-left: 12px;
}

.template-variables {
  margin-top: 8px;
}

.var-tag {
  margin: 2px 4px;
}

.init-section {
  padding: 20px 0;
}

.init-actions {
  display: flex;
  gap: 12px;
}

@media (max-width: 767px) {
  .init-actions {
    flex-wrap: wrap;
  }
}
</style>
