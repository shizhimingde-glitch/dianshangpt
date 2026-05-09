<template>
  <div class="information-center">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>信息处理中心</span>
          <div class="header-actions">
            <el-button size="small" @click="handleMute">
              🔇 消音
            </el-button>
            <el-button type="warning" size="small" :loading="triggerLoading" @click="handleManualTrigger">
              <el-icon><Aim /></el-icon>
              手动触发预警
            </el-button>
            <el-button type="primary" size="small" @click="fetchEvents(false)">
              <el-icon><Refresh /></el-icon>
              刷新
            </el-button>
          </div>
        </div>
      </template>

      <el-empty v-if="eventRows.length === 0" description="暂无预警信息" />

      <el-table
        v-else
        v-loading="loading"
        :data="displayList"
        style="width: 100%"
        stripe
        border
        row-key="ID"
        :row-class-name="rowClassName"
        size="small"
      >
        <el-table-column prop="店铺名称" label="店铺名称" min-width="120" show-overflow-tooltip align="center" />
        <el-table-column prop="名称" label="商品名称" min-width="180" show-overflow-tooltip align="center" />
        <el-table-column prop="商品ID" label="商品ID" width="110" align="center" />
        <el-table-column prop="曝光量" label="曝光量" width="90" align="center">
          <template #default="{ row }">
            <span :class="{ 'text-danger': isHighExposure(row) }">{{ row.曝光量 ?? '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="上一条曝光量" label="上一条曝光量" width="110" align="center">
          <template #default="{ row }">{{ row.上一条曝光量 ?? '-' }}</template>
        </el-table-column>
        <el-table-column prop="十二小时前曝光量" label="前12h曝光量" width="110" align="center">
          <template #default="{ row }">{{ row.十二小时前曝光量 ?? '-' }}</template>
        </el-table-column>
        <el-table-column prop="前一天总曝光量" label="昨天总曝光" width="110" align="center">
          <template #default="{ row }">{{ row.前一天总曝光量 ?? '-' }}</template>
        </el-table-column>
        <el-table-column prop="状态" label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="getStatusTagType(row.状态)" size="small">
              {{ row.状态 || '待处理' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="处理情况" label="处理情况" min-width="120" show-overflow-tooltip align="center">
          <template #default="{ row }">{{ row.处理情况 || '-' }}</template>
        </el-table-column>
        <el-table-column prop="备注" label="备注" width="100" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.备注 === '重点关注'" type="danger" size="small">重点关注</el-tag>
            <el-tag v-else-if="row.备注 === '重点观察'" type="warning" size="small">重点观察</el-tag>
            <span v-else>{{ row.备注 || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="接收时间" label="接收时间" width="160" align="center">
          <template #default="{ row }">{{ formatTime(row.接收时间) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openHandleDialog(row)">
              处理
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-wrap" v-if="totalEvents > 0">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100, 200]"
          :total="totalEvents"
          layout="total, sizes, prev, pager, next"
          small
          @current-change="fetchEvents(true)"
          @size-change="() => { currentPage = 1; fetchEvents(true); }"
        />
      </div>
    </el-card>

    <!-- 处理弹窗（支持多条预警标签页） -->
    <el-dialog v-model="handleDialogVisible" :title="'处理告警信息' + (pendingAlerts.length > 1 ? ` (${activeTabIndex + 1}/${pendingAlerts.length})` : '')" width="720px" :close-on-click-modal="false" @close="onDialogClose">
      <!-- 多条预警时显示标签页 -->
      <div v-if="pendingAlerts.length > 1" class="alert-tabs">
        <div
          v-for="(item, idx) in pendingAlerts"
          :key="item.ID"
          :class="['alert-tab', { active: idx === activeTabIndex }]"
          @click="switchTab(idx)"
        >
          <span class="tab-label">{{ item.店铺名称 || '未知店铺' }}</span>
          <el-tag size="small" :type="item.备注 === '重点关注' ? 'danger' : 'warning'" style="margin-left: 4px">
            {{ item.备注 === '重点关注' ? '🔥' : '📈' }}
          </el-tag>
        </div>
      </div>

      <template v-if="currentEvent">
        <el-descriptions :column="2" border size="small" style="margin-bottom: 16px">
          <el-descriptions-item label="店铺">{{ currentEvent.店铺名称 }}</el-descriptions-item>
          <el-descriptions-item label="商品ID">{{ currentEvent.商品ID }}</el-descriptions-item>
          <el-descriptions-item label="商品" :span="2">{{ currentEvent.名称 }}</el-descriptions-item>
          <el-descriptions-item label="曝光量">{{ currentEvent.曝光量 }}</el-descriptions-item>
          <el-descriptions-item label="备注">{{ currentEvent.备注 }}</el-descriptions-item>
        </el-descriptions>

        <!-- 本商品处理历史 -->
        <div v-if="productHistory.length > 0" style="margin-bottom: 16px">
          <div style="font-weight: 600; margin-bottom: 8px; font-size: 13px; color: #606266">📋 本商品处理历史</div>
          <el-table :data="productHistory" size="small" border stripe max-height="200">
            <el-table-column prop="处理时间" label="处理时间" width="150" align="center">
              <template #default="{ row }">{{ formatTime(row.处理时间) }}</template>
            </el-table-column>
            <el-table-column prop="状态" label="状态" width="80" align="center">
              <template #default="{ row }">
                <el-tag size="small" :type="getStatusTagType(row.状态)">{{ row.状态 }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="曝光量" label="曝光量" width="80" align="center" />
            <el-table-column prop="处理情况" label="处理情况" show-overflow-tooltip align="center" />
          </el-table>
        </div>
        <el-empty v-else description="暂无历史记录" :image-size="40" style="padding: 8px 0" />

        <el-form label-width="80px">
          <el-form-item label="状态">
            <el-select v-model="handleForm.状态" style="width: 100%">
              <el-option label="已刷单" value="已刷单" />
              <el-option label="待观察" value="待观察" />
              <el-option label="已放弃" value="已放弃" />
              <el-option label="知道了" value="知道了" />
              <el-option label="已处理" value="已处理" />
            </el-select>
          </el-form-item>
          <el-form-item label="处理情况">
            <el-input
              v-model="handleForm.处理情况"
              type="textarea"
              :rows="3"
              placeholder="请输入处理情况描述..."
            />
          </el-form-item>
        </el-form>
      </template>
      <template #footer>
        <el-button @click="handleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitHandle">确认提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Aim, Refresh } from '@element-plus/icons-vue';
import request from '@/utils/request';
import { onDbChanged } from '@/utils/socket';
import { useAlertStore } from '@/stores/alert';
import { restorePageTitle } from '@/utils/alertWatcher';
import { ElMessage } from 'element-plus';

interface EventRow {
  ID: number;
  店铺名称: string;
  名称: string;
  商品ID: string;
  曝光量: number | null;
  上一条曝光量: number | null;
  十二小时前曝光量: number | null;
  前一天总曝光量: number | null;
  状态: string;
  处理情况: string;
  备注: string;
  接收时间: string;
}

const eventRows = ref<EventRow[]>([]);
const currentPage = ref(1);
const pageSize = ref(50);
const totalEvents = ref(0);
const loading = ref(false);
const triggerLoading = ref(false);
const handleDialogVisible = ref(false);
const currentEvent = ref<EventRow | null>(null);
const submitting = ref(false);
const handleForm = ref({ 状态: '已刷单', 处理情况: '' });
const productHistory = ref<any[]>([]);
const knownPendingIds = ref<Set<number>>(new Set());
const pendingAlerts = ref<EventRow[]>([]);
const activeTabIndex = ref(0);
let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

const displayList = computed(() => eventRows.value);

function isHighExposure(row: EventRow): boolean {
  return (row.曝光量 ?? 0) >= 60;
}

function rowClassName({ row }: { row: EventRow }): string {
  const doneStatuses = ['已刷单', '待观察', '已放弃', '知道了', '已处理'];
  if (doneStatuses.includes(row.状态)) return 'row-handled';
  if (row.备注 === '重点关注') return 'row-level2';
  if (row.备注 === '重点观察') return 'row-level1';
  return '';
}

function formatTime(val: string | undefined): string {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch { return '-'; }
}

function speakTodoReminder(): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const utterance = new SpeechSynthesisUtterance('你有一条代办消息，请及时处理。');
  utterance.lang = 'zh-CN';
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

async function fetchEvents(silent = true): Promise<void> {
  loading.value = !silent;
  try {
    const res = await request.get<{ code: number; data: EventRow[]; total: number }>('/events', {
      params: { page: currentPage.value, limit: pageSize.value },
    });
    const rows: EventRow[] = Array.isArray(res?.data) ? res.data : [];
    totalEvents.value = (res as any)?.total ?? rows.length;
    // 检查新待处理
    const doneStatuses = ['已刷单', '待观察', '已放弃', '知道了', '已处理'];
    const newPendingIds = new Set(rows.filter(r => !doneStatuses.includes(r.状态)).map(r => r.ID));
    let hasNew = false;
    newPendingIds.forEach(id => { if (!knownPendingIds.value.has(id)) hasNew = true; });
    knownPendingIds.value = newPendingIds;
    eventRows.value = rows;

    // 清理 pendingAlerts 中已不存在于事件表中的过期项（被后端自动归档/删除）
    if (pendingAlerts.value.length > 0) {
      const currentIds = new Set(rows.map(r => r.ID));
      const before = pendingAlerts.value.length;
      pendingAlerts.value = pendingAlerts.value.filter(a => currentIds.has(a.ID));
      if (pendingAlerts.value.length < before) {
        // 有过期项被移除，调整弹窗状态
        if (pendingAlerts.value.length === 0) {
          handleDialogVisible.value = false;
          useAlertStore().stopAlertSound();
        } else {
          activeTabIndex.value = Math.min(activeTabIndex.value, pendingAlerts.value.length - 1);
          switchTab(activeTabIndex.value);
        }
      }
    }
  } catch (error) {
    if (!silent) ElMessage.error('获取处理事件失败');
  } finally {
    loading.value = false;
  }
}

function openHandleDialog(row: EventRow): void {
  currentEvent.value = row;
  handleForm.value = {
    状态: '已刷单',
    处理情况: row.处理情况 || '',
  };
  productHistory.value = [];
  // 单条处理（表格点击）时清空待处理队列
  if (!handleDialogVisible.value) {
    pendingAlerts.value = [row];
    activeTabIndex.value = 0;
  }
  handleDialogVisible.value = true;
  fetchProductHistory(row.商品ID);
}

function switchTab(idx: number): void {
  if (idx < 0 || idx >= pendingAlerts.value.length) return;
  activeTabIndex.value = idx;
  const row = pendingAlerts.value[idx];
  currentEvent.value = row;
  handleForm.value = {
    状态: '已刷单',
    处理情况: row.处理情况 || '',
  };
  productHistory.value = [];
  fetchProductHistory(row.商品ID);
}

function onDialogClose(): void {
  pendingAlerts.value = [];
  activeTabIndex.value = 0;
}

async function fetchProductHistory(productId: string): Promise<void> {
  try {
    const res = await request.get<{ code: number; data: any[]; total: number }>('/event-history', {
      params: { productId, limit: 50 },
    });
    productHistory.value = Array.isArray(res?.data) ? res.data : [];
  } catch {
    productHistory.value = [];
  }
}

function getStatusTagType(status: string): string {
  switch (status) {
    case '已刷单': return 'success';
    case '待观察': return 'warning';
    case '已放弃': return 'info';
    case '知道了': return '';
    case '已处理': return 'success';
    default: return 'info';
  }
}

async function submitHandle(): Promise<void> {
  if (!currentEvent.value) return;
  submitting.value = true;
  try {
    await request.put(`/events/${currentEvent.value.ID}`, {
      处理情况: handleForm.value.处理情况,
      状态: handleForm.value.状态,
    });
    ElMessage.success('处理成功');

    // 从待处理队列中移除当前项
    const currentId = currentEvent.value.ID;
    pendingAlerts.value = pendingAlerts.value.filter(a => a.ID !== currentId);

    if (pendingAlerts.value.length > 0) {
      // 还有其他待处理预警 → 切换到下一个
      activeTabIndex.value = Math.min(activeTabIndex.value, pendingAlerts.value.length - 1);
      switchTab(activeTabIndex.value);
    } else {
      // 全部处理完 → 关闭弹窗
      handleDialogVisible.value = false;
      useAlertStore().stopAlertSound();
    }

    await fetchEvents(true);
    // 检查是否还有未处理事件，没有则恢复标题
    const pendingCount = eventRows.value.filter(
      (e) => !['已刷单','待观察','已放弃','知道了','已处理'].includes(e.状态)
    ).length;
    if (pendingCount === 0) restorePageTitle();
    // 通知侧边导航立即刷新角标
    window.dispatchEvent(new Event('badge-refresh'));
  } catch (err: any) {
    // 处理 404：事件已被后端自动归档/删除
    if (err?.response?.status === 404) {
      ElMessage.warning('该预警已被系统自动处理');
      const currentId = currentEvent.value?.ID;
      if (currentId) {
        pendingAlerts.value = pendingAlerts.value.filter(a => a.ID !== currentId);
      }
      if (pendingAlerts.value.length > 0) {
        activeTabIndex.value = Math.min(activeTabIndex.value, pendingAlerts.value.length - 1);
        switchTab(activeTabIndex.value);
      } else {
        handleDialogVisible.value = false;
        useAlertStore().stopAlertSound();
      }
      await fetchEvents(true);
    } else {
      ElMessage.error('提交失败');
    }
  } finally {
    submitting.value = false;
  }
}

function handleMute(): void {
  useAlertStore().stopAlertSound();
  restorePageTitle();
  ElMessage.success('已消音');
}

async function handleManualTrigger(): Promise<void> {
  triggerLoading.value = true;
  try {
    const res = await request.post<{ code: number; message: string; scanned: number; triggered: number }>('/alert/manual-trigger');
    ElMessage.success(res?.message || '扫描完成');
    await fetchEvents(true);
  } catch {
    ElMessage.error('手动触发失败');
  } finally {
    triggerLoading.value = false;
  }
}

onMounted(async () => {
  await fetchEvents(false);
  unsubscribe = onDbChanged('处理事件', () => fetchEvents(true));
  // 降级轮询：每3秒自动刷新（有socket实时推送做保障）
  fallbackTimer = setInterval(() => fetchEvents(true), 3000);

  // 监听预警弹窗"前往处理"触发的自定义事件 —— 模拟点击"处理"按钮
  window.addEventListener('auto-open-handle-dialog', handleAutoOpenDialog);
});

/** 收到 socket 预警后自动打开处理弹窗（直接弹出，支持多条累积） */
function handleAutoOpenDialog(e: Event): void {
  const detail = (e as CustomEvent).detail;
  if (!detail) return;

  const newEvent: EventRow = {
    ID: detail.ID,
    店铺名称: detail.店铺名称 || '',
    名称: detail.名称 || '',
    商品ID: detail.商品ID || '',
    曝光量: detail.曝光量 ?? null,
    上一条曝光量: detail.上一条曝光量 ?? null,
    十二小时前曝光量: detail.十二小时前曝光量 ?? null,
    前一天总曝光量: detail.前一天总曝光量 ?? null,
    状态: detail.状态 || '待处理',
    处理情况: detail.处理情况 || '',
    备注: detail.备注 || '',
    接收时间: detail.接收时间 || '',
  };

  // 刷新表格确保数据同步
  fetchEvents(true).then(() => {
    // 优先用表格中的完整数据
    const match = eventRows.value.find(row => row.ID === detail.ID);
    const alertRow = match || newEvent;

    if (handleDialogVisible.value) {
      // 弹窗已打开 → 追加到队列（去重）
      if (!pendingAlerts.value.some(a => a.ID === alertRow.ID)) {
        pendingAlerts.value.push(alertRow);
      }
    } else {
      // 弹窗未打开 → 新建队列并打开
      pendingAlerts.value = [alertRow];
      activeTabIndex.value = 0;
      currentEvent.value = alertRow;
      handleForm.value = { 状态: '已刷单', 处理情况: alertRow.处理情况 || '' };
      productHistory.value = [];
      handleDialogVisible.value = true;
      fetchProductHistory(alertRow.商品ID);
    }
  });
}

/** 收到后端删除/归档事件通知，从 pendingAlerts 中移除对应条目 */
function handleRemovePendingAlert(e: Event): void {
  const detail = (e as CustomEvent).detail;
  if (!detail?.id) return;
  const removeId = detail.id;
  if (!pendingAlerts.value.some(a => a.ID === removeId)) return;

  pendingAlerts.value = pendingAlerts.value.filter(a => a.ID !== removeId);
  if (pendingAlerts.value.length === 0) {
    handleDialogVisible.value = false;
    useAlertStore().stopAlertSound();
  } else {
    activeTabIndex.value = Math.min(activeTabIndex.value, pendingAlerts.value.length - 1);
    switchTab(activeTabIndex.value);
  }
}

onUnmounted(() => {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  window.removeEventListener('auto-open-handle-dialog', handleAutoOpenDialog);
  window.removeEventListener('remove-pending-alert', handleRemovePendingAlert);
});
</script>

<style scoped>
.information-center {
  height: 100%;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-actions {
  display: flex;
  gap: 10px;
}

.pagination-wrap {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
}

.text-danger {
  color: #f56c6c;
  font-weight: 600;
}

:deep(.row-level2) {
  background-color: #fef0f0 !important;
}

:deep(.row-level1) {
  background-color: #fdf6ec !important;
}

:deep(.row-handled) {
  opacity: 0.6;
}

.alert-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid #ebeef5;
}

.alert-tab {
  display: flex;
  align-items: center;
  padding: 6px 12px;
  border-radius: 6px;
  background: #f5f7fa;
  cursor: pointer;
  font-size: 13px;
  color: #606266;
  transition: all 0.2s;
  border: 1px solid transparent;
}

.alert-tab:hover {
  background: #e8eaed;
}

.alert-tab.active {
  background: #ecf5ff;
  color: #409eff;
  border-color: #409eff;
  font-weight: 600;
}

.tab-label {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 767px) {
  .card-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .header-actions {
    flex-wrap: wrap;
    gap: 6px;
  }
  .pagination-wrap {
    justify-content: center;
  }
  .pagination-wrap :deep(.el-pagination) {
    flex-wrap: wrap;
    justify-content: center;
  }
}
</style>
