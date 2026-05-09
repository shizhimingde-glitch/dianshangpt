<template>
  <!-- 原有通用告警弹窗 -->
  <el-dialog
    v-model="visible"
    title="预警提醒"
    width="500px"
    :close-on-click-modal="false"
    @close="handleClose"
  >
    <div class="alert-content">
      <el-icon :class="alertIconClass" :size="48" class="alert-icon" />
      <h3 class="alert-title">{{ alertStore.currentAlert?.title }}</h3>
      <p class="alert-message">{{ alertStore.currentAlert?.message }}</p>
      <p class="alert-time">{{ formatTime(alertStore.currentAlert?.timestamp) }}</p>
    </div>
    <template #footer>
      <el-button @click="handleClose">关闭</el-button>
      <el-button type="primary" @click="handleMarkRead">标记已读</el-button>
    </template>
  </el-dialog>

  <!-- 新预警事件弹窗（由 db:changed:处理事件 INSERT 触发） -->
  <el-dialog
    v-model="eventPopupVisible"
    title="🔔 新预警通知"
    width="520px"
    :close-on-click-modal="false"
    @close="handleCloseEventPopup"
    class="event-popup-dialog"
  >
    <div v-if="alertStore.currentEventAlert" class="event-popup-content">
      <div class="event-popup-header">
        <el-tag :type="isLevel2 ? 'danger' : 'warning'" size="large" effect="dark">
          {{ isLevel2 ? '二级预警 · 重点关注' : '一级预警 · 重点观察' }}
        </el-tag>
      </div>
      <el-descriptions :column="1" border size="small" class="event-info">
        <el-descriptions-item label="店铺名称">
          <span class="info-value">{{ alertStore.currentEventAlert.shopName || '-' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="商品名称">
          <span class="info-value">{{ alertStore.currentEventAlert.productName || '-' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="当前曝光量">
          <span class="info-value exposure">{{ alertStore.currentEventAlert.exposure ?? '-' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="预警备注">
          <el-tag v-if="alertStore.currentEventAlert.remark === '重点关注'" type="danger" size="small">重点关注</el-tag>
          <el-tag v-else-if="alertStore.currentEventAlert.remark === '重点观察'" type="warning" size="small">重点观察</el-tag>
          <span v-else>{{ alertStore.currentEventAlert.remark || '-' }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="接收时间">
          {{ formatTime(alertStore.currentEventAlert.timestamp) }}
        </el-descriptions-item>
      </el-descriptions>
    </div>
    <template #footer>
      <el-button @click="handleCloseEventPopup">关闭</el-button>
      <el-button type="primary" @click="handleGoToProcess">
        <el-icon><Aim /></el-icon>
        前往处理
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { Aim } from '@element-plus/icons-vue';
import { useAlertStore } from '@/stores/alert';

const alertStore = useAlertStore();
const router = useRouter();

const visible = computed({
  get: () => alertStore.showAlertModal,
  set: (val) => {
    if (!val) {
      alertStore.closeModal();
    }
  },
});

const eventPopupVisible = computed({
  get: () => alertStore.showEventPopup,
  set: (val) => {
    if (!val) {
      alertStore.closeEventPopup();
    }
  },
});

const isLevel2 = computed(() => alertStore.currentEventAlert?.remark === '重点关注');

const alertIconClass = computed(() => {
  const type = alertStore.currentAlert?.type;
  switch (type) {
    case 'error':
      return 'icon-error';
    case 'warning':
      return 'icon-warning';
    default:
      return 'icon-info';
  }
});

function formatTime(timestamp?: string): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleString('zh-CN');
}

function handleClose(): void {
  alertStore.closeModal();
}

function handleMarkRead(): void {
  if (alertStore.currentAlert?.id) {
    alertStore.markAsRead(alertStore.currentAlert.id);
  }
  alertStore.closeModal();
}

function handleCloseEventPopup(): void {
  alertStore.closeEventPopup();
}

function handleGoToProcess(): void {
  alertStore.closeEventPopup();
  router.push('/information');
}
</script>

<style scoped>
.alert-content {
  text-align: center;
  padding: 20px 0;
}

.alert-icon {
  margin-bottom: 20px;
}

.icon-error {
  color: #f56c6c;
}

.icon-warning {
  color: #e6a23c;
}

.icon-info {
  color: #409eff;
}

.alert-title {
  font-size: 18px;
  color: #303133;
  margin: 0 0 15px 0;
}

.alert-message {
  font-size: 14px;
  color: #606266;
  margin: 0 0 15px 0;
  line-height: 1.6;
}

.alert-time {
  font-size: 12px;
  color: #909399;
  margin: 0;
}

/* 新预警弹窗样式 */
.event-popup-content {
  padding: 0;
}

.event-popup-header {
  text-align: center;
  margin-bottom: 16px;
}

.event-info {
  width: 100%;
}

.info-value {
  font-weight: 500;
}

.info-value.exposure {
  color: #e6a23c;
  font-size: 16px;
  font-weight: 700;
}
</style>
