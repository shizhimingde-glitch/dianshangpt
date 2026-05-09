<template>
  <div class="computer-list">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>电脑列表</span>
          <div class="header-info">
            <el-tag type="success">在线: {{ onlineCount }}</el-tag>
            <el-tag type="info">总计: {{ computerList.length }}</el-tag>
            <el-button type="primary" size="small" @click="handleRefresh">
              <el-icon><Refresh /></el-icon>
              刷新
            </el-button>
            <el-button size="small" @click="showSettings = true">
              <el-icon><Setting /></el-icon>
              设置
            </el-button>
          </div>
        </div>
      </template>

      <div class="computer-grid" v-if="computerList.length > 0">
        <div
          v-for="computer in computerList"
          :key="computer.ID || computer.电脑编号 || computer.id"
          class="computer-card"
          :class="{ 'is-online': isOnline(computer), 'is-offline': !isOnline(computer) }"
        >
          <div class="card-top">
            <div class="card-top-left">
              <div class="computer-icon" :class="isOnline(computer) ? 'online' : 'offline'">
                <el-icon :size="16"><Monitor /></el-icon>
              </div>
              <div class="card-title">
                  <div class="computer-name-line">
                    <span class="computer-name">{{ computer.自定义名称 || computer.电脑编号 || computer.name }}</span>
                    <span v-if="computer.类型" class="computer-type">({{ computer.类型 }})</span>
                  </div>
                  <span class="computer-id">{{ computer.电脑编号 || computer.id }}</span>
                  <span class="remote-config-status" :class="hasRemoteConfig(computer) ? 'configured' : 'missing'">
                    {{ hasRemoteConfig(computer) ? '远控已配置' : '远控未配置' }}
                  </span>
              </div>
            </div>
            <div class="card-top-right">
              <el-icon
                v-if="isAdmin && !isOnline(computer)"
                class="delete-icon"
                :size="16"
                @click.stop="handleDeleteComputer(computer)"
              ><Delete /></el-icon>
              <el-tag :type="isOnline(computer) ? 'success' : 'danger'" size="small" effect="dark" round>
                {{ isOnline(computer) ? '在线' : '离线' }}
              </el-tag>
            </div>
          </div>

          <div class="card-stats">
            <div class="stat-item">
              <span class="stat-num">{{ getShopCount(computer) }}</span>
              <span class="stat-text">店铺</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num success">{{ getNormalCheckCount(computer) }}</span>
              <span class="stat-text">巡检</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num accent">{{ thresholdMinutes }}m</span>
              <span class="stat-text">周期</span>
            </div>
          </div>

          <div class="card-bottom">
            <span class="heartbeat-time">
              <el-icon :size="12"><Clock /></el-icon>
              {{ formatTime(computer.巡检时间) }}
            </span>
            <div class="card-actions" @click.stop>
              <el-button type="primary" size="small" link @click="handleShowShops(computer)">店铺列表</el-button>
              <el-button type="primary" size="small" link @click="handleEdit(computer)">编辑</el-button>
              <el-button
                v-if="isAdmin && !isOnline(computer) && getShopCount(computer) === 0"
                type="warning"
                size="small"
                link
                @click="handleTransferToServer(computer)"
              >
                转服务器
              </el-button>
              <el-button
                type="info"
                size="small"
                link
                @click="handleRemoteControl(computer)"
              >
                控制
              </el-button>
            </div>
          </div>
        </div>
      </div>

      <el-empty v-else-if="!loading" description="暂无电脑数据" />
      <div v-else class="loading-placeholder">正在加载电脑数据...</div>
    </el-card>

    <el-dialog v-model="showSettings" title="电脑列表设置" width="400px">
      <el-form label-width="120px">
        <el-form-item label="在线阈值">
          <el-input-number
            v-model="thresholdMinutes"
            :min="1"
            :max="1440"
            controls-position="right"
          />
          <span style="margin-left: 10px; color: #909399">分钟</span>
          <div style="color: #909399; font-size: 12px; margin-top: 5px">
            巡检时间在 {{ thresholdMinutes }} 分钟内判定为在线
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSettings = false">取消</el-button>
        <el-button type="primary" @click="saveSettings">保存</el-button>
      </template>
    </el-dialog>

    <!-- 店铺列表弹窗 -->
    <el-dialog v-model="showShopDialog" :title="'店铺列表 - ' + currentComputerName" width="700px" destroy-on-close>
      <el-table v-loading="shopLoading" :data="shopList" stripe border size="small" style="width: 100%">
        <el-table-column label="序号" width="60" align="center">
          <template #default="scope">{{ scope.$index + 1 }}</template>
        </el-table-column>
        <el-table-column prop="店铺名称" label="店铺名称" min-width="180" show-overflow-tooltip />
        <el-table-column prop="巡检时间" label="最后一次巡检时间" width="160" align="center">
          <template #default="{ row }">{{ formatTime(row.巡检时间) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-tag :type="isShopOnline(row) ? 'success' : 'danger'" size="small">
              {{ isShopOnline(row) ? '在线' : '离线' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="备注" label="备注" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">{{ row.备注 || '-' }}</template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="showShopDialog = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="showEditDrawer" :title="'编辑电脑资料 - ' + editForm.电脑编号" size="520px" destroy-on-close>
      <el-form label-width="100px" class="computer-edit-form">
        <div class="form-section-title">基础资料</div>
        <el-form-item label="电脑编号">
          <el-input v-model="editForm.电脑编号" disabled />
        </el-form-item>
        <el-form-item label="自定义名称">
          <el-input v-model="editForm.自定义名称" placeholder="请输入电脑自定义名称" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="editForm.备注" type="textarea" :rows="2" placeholder="请输入备注" />
        </el-form-item>

        <div class="form-section-title">远控资料</div>
        <el-form-item label="远程IP">
          <el-input v-model="editForm.远程IP" placeholder="请输入腾讯云内网 IP" />
        </el-form-item>
        <el-form-item label="远程端口">
          <el-input-number v-model="editForm.远程端口" :min="1" :max="65535" controls-position="right" />
        </el-form-item>
        <el-form-item label="远程用户名">
          <el-input v-model="editForm.远程用户名" placeholder="请输入远程用户名" />
        </el-form-item>
        <el-form-item :label="editForm.远程密码已配置 ? '远程密码(留空不改)' : '远程密码'">
          <el-input v-model="editForm.远程密码" type="password" show-password placeholder="请输入远程密码" />
        </el-form-item>
        <el-form-item label="远控协议">
          <el-select v-model="editForm.远控协议" style="width: 100%">
            <el-option label="RDP" value="RDP" />
          </el-select>
        </el-form-item>
        <el-form-item label="启用远控">
          <el-switch v-model="editForm.启用远控" />
        </el-form-item>
        <el-form-item label="远控备注">
          <el-input v-model="editForm.远控备注" type="textarea" :rows="2" placeholder="请输入远控备注" />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="drawer-footer">
          <el-button @click="showEditDrawer = false">取消</el-button>
          <el-button type="primary" :loading="editSaving" @click="handleSaveEdit">保存</el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { Refresh, Monitor, Clock, Setting, Delete } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api } from '@/api';
import { onDbChanged } from '@/utils/socket';
import { useSettingsStore } from '@/stores/settings';
import { useAuthStore } from '@/stores/auth';
import { storeToRefs } from 'pinia';

const settingsStore = useSettingsStore();
const { thresholdMinutes } = storeToRefs(settingsStore);
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.userInfo?.role === 'admin');

// 获取电脑的店铺数量（优先 shopCount 字段，其次 店铺数量 字段，否则 0）
function getShopCount(computer: any) {
  if (typeof computer.shopCount === 'number') return computer.shopCount;
  if (typeof computer.店铺数量 === 'number') return computer.店铺数量;
  return 0;
}

// 获取电脑的正常巡检数量（优先 normalCount 字段，其次 正常巡检数量 字段，否则 0）
function getNormalCheckCount(computer: any) {
  if (typeof computer.normalCount === 'number') return computer.normalCount;
  if (typeof computer.正常巡检数量 === 'number') return computer.正常巡检数量;
  return 0;
}

interface ComputerItem {
  ID?: number;
  电脑编号?: string;
  自定义名称?: string;
  巡检时间?: string | Date;
  店铺数量?: number;
  正常巡检数量?: number;
  备注?: string;
  巡检周期?: number;
  远程IP?: string;
  远程端口?: number;
  远程用户名?: string;
  远控协议?: string;
  启用远控?: boolean;
  远控备注?: string;
  远程密码已配置?: boolean;
  id?: string;
  name?: string;
  lastHeartbeat?: string;
  taskCount?: number;
  ipAddress?: string;
  normalCount?: number;
  shopCount?: number;
  类型?: string;
}

const loading = ref(false);
const router = useRouter();
const computerList = ref<ComputerItem[]>([]);
const showSettings = ref(false);

const showShopDialog = ref(false);
const shopLoading = ref(false);
const shopList = ref<any[]>([]);
const currentComputerName = ref('');
const showEditDrawer = ref(false);
const editSaving = ref(false);
const editTargetId = ref<number | null>(null);
const editForm = ref({
  电脑编号: '',
  自定义名称: '',
  备注: '',
  远程IP: '',
  远程端口: 3389,
  远程用户名: '',
  远程密码: '',
  远程密码已配置: false,
  远控协议: 'RDP',
  启用远控: false,
  远控备注: '',
});

const onlineCount = computed(() => {
  return computerList.value.filter((c) => isOnline(c)).length;
});

let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

function isOnline(computer: ComputerItem): boolean {
  if (!computer.巡检时间) return false;
  const lastTime = new Date(computer.巡检时间).getTime();
  const now = Date.now();
  const threshold = thresholdMinutes.value * 60 * 1000;
  return now - lastTime < threshold;
}

function hasRemoteConfig(computer: ComputerItem): boolean {
  return Boolean(
    computer.远程IP &&
    computer.远程用户名 &&
    computer.远程密码已配置 &&
    computer.启用远控
  );
}

function formatTime(timestamp: string | Date | undefined): string {
  if (!timestamp) return '-';
  try {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return '-';
  }
}

async function fetchComputers() {
  try {
    const res = await api.getComputerList(thresholdMinutes.value);
    if (Array.isArray(res)) {
      computerList.value = res;
    } else if (res.data) {
      computerList.value = res.data;
    }
  } catch (error) {
    console.error('获取电脑列表失败:', error);
  }
}

function handleRefresh(): void {
  loading.value = true;
  fetchComputers().finally(() => {
    loading.value = false;
    ElMessage.success('刷新成功');
  });
}

function handleSilentRefresh(): void {
  fetchComputers();
}

async function handleDeleteComputer(computer: ComputerItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要删除电脑"${computer.自定义名称 || computer.电脑编号}"吗？此操作不可撤销。`,
      '删除确认',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' }
    );
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/computers/${computer.ID}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      ElMessage.success('删除成功');
      fetchComputers();
    } else {
      const data = await res.json();
      ElMessage.error(data.error || '删除失败');
    }
  } catch {
    // 用户取消
  }
}

function saveSettings() {
  settingsStore.setThreshold(thresholdMinutes.value);
  showSettings.value = false;
  ElMessage.success('设置已保存');
  fetchComputers();
}

onMounted(async () => {
  loading.value = true;
  await fetchComputers();
  loading.value = false;

  unsubscribe = onDbChanged('自动化电脑列表', () => {
    handleSilentRefresh();
  });
  fallbackTimer = setInterval(() => handleSilentRefresh(), 3000);
});

onUnmounted(() => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});

function handleView(row: ComputerItem): void {
  console.log('查看电脑:', row);
}

function handleToggle(row: ComputerItem): void {
  console.log('切换电脑状态:', row);
}

async function handleShowShops(computer: ComputerItem): Promise<void> {
  const computerNo = computer.电脑编号 || computer.id || '';
  currentComputerName.value = computer.自定义名称 || computerNo;
  showShopDialog.value = true;
  shopLoading.value = true;
  shopList.value = [];
  try {
    const res = await api.getStoreList();
    const allShops = Array.isArray(res) ? res : (res.data || []);
    shopList.value = allShops.filter((s: any) => s.电脑编号 === computerNo);
  } catch (error) {
    console.error('获取店铺列表失败:', error);
    ElMessage.error('获取店铺列表失败');
  } finally {
    shopLoading.value = false;
  }
}

function handleEdit(computer: ComputerItem): void {
  editTargetId.value = computer.ID || null;
  editForm.value = {
    电脑编号: computer.电脑编号 || computer.id || '',
    自定义名称: computer.自定义名称 || '',
    备注: computer.备注 || '',
    远程IP: computer.远程IP || '',
    远程端口: computer.远程端口 || 3389,
    远程用户名: computer.远程用户名 || '',
    远程密码: '',
    远程密码已配置: Boolean(computer.远程密码已配置),
    远控协议: computer.远控协议 || 'RDP',
    启用远控: Boolean(computer.启用远控),
    远控备注: computer.远控备注 || '',
  };
  showEditDrawer.value = true;
}

async function handleSaveEdit(): Promise<void> {
  if (!editTargetId.value) {
    ElMessage.error('缺少电脑 ID，无法保存');
    return;
  }

  if (editForm.value.启用远控) {
    if (!editForm.value.远程IP.trim()) {
      ElMessage.warning('启用远控前请先填写远程IP');
      return;
    }
    if (!editForm.value.远程用户名.trim()) {
      ElMessage.warning('启用远控前请先填写远程用户名');
      return;
    }
    if (!editForm.value.远程密码已配置 && !editForm.value.远程密码.trim()) {
      ElMessage.warning('启用远控前请先填写远程密码');
      return;
    }
  }

  editSaving.value = true;
  try {
    await api.updateComputer(editTargetId.value, {
      自定义名称: editForm.value.自定义名称,
      备注: editForm.value.备注,
      远程IP: editForm.value.远程IP,
      远程端口: editForm.value.远程端口,
      远程用户名: editForm.value.远程用户名,
      远程密码: editForm.value.远程密码,
      远控协议: editForm.value.远控协议,
      启用远控: editForm.value.启用远控,
      远控备注: editForm.value.远控备注,
    });
    showEditDrawer.value = false;
    await fetchComputers();
    ElMessage.success('电脑资料已保存');
  } catch (error) {
    console.error('保存电脑资料失败:', error);
  } finally {
    editSaving.value = false;
  }
}

function isShopOnline(shop: any): boolean {
  if (!shop.巡检时间) return false;
  const lastTime = new Date(shop.巡检时间).getTime();
  const now = Date.now();
  const threshold = thresholdMinutes.value * 60 * 1000;
  return now - lastTime < threshold;
}

function handleRemoteControl(computer: ComputerItem): void {
  if (!hasRemoteConfig(computer)) {
    ElMessage.warning('请先编辑电脑资料并完善远控配置');
    return;
  }
  const id = computer.ID || computer.id;
  router.push(`/remote-control/${id}`);
}

async function handleTransferToServer(computer: ComputerItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要将电脑"${computer.自定义名称 || computer.电脑编号}"转为服务器电脑吗？转换后将从电脑列表中移除。`,
      '切换确认',
      { confirmButtonText: '确定切换', cancelButtonText: '取消', type: 'warning' }
    );
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/computers/${computer.ID}/transfer-to-server`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const result = await res.json();
    if (res.ok && result.code === 200) {
      ElMessage.success('已转为服务器电脑');
      fetchComputers();
    } else {
      ElMessage.error(result.error || '切换失败');
    }
  } catch {
    // 用户取消
  }
}
</script>

<style scoped>
.computer-list {
  height: 100%;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-info {
  display: flex;
  align-items: center;
  gap: 15px;
}

.computer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}

.computer-card {
  background: #fff;
  border-radius: 14px;
  padding: 14px;
  position: relative;
  border: 1px solid rgba(0, 0, 0, 0.06);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}

.computer-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  border-radius: 14px 14px 0 0;
  background: linear-gradient(90deg, #c0c4cc, #dcdfe6);
  transition: background 0.3s;
}

.computer-card.is-online::before {
  background: linear-gradient(90deg, #67c23a, #95d475);
}

.computer-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
}

.computer-card.is-offline {
  opacity: 0.7;
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.card-top-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.card-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.delete-icon {
  color: #f56c6c;
  cursor: pointer;
  transition: color 0.2s;
}

.delete-icon:hover {
  color: #e63e3e;
}

.computer-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  flex-shrink: 0;
}

.computer-icon.online {
  background: linear-gradient(135deg, #67c23a, #95d475);
  box-shadow: 0 2px 8px rgba(103, 194, 58, 0.3);
}

.computer-icon.offline {
  background: linear-gradient(135deg, #909399, #b1b3b8);
}

.card-title {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.computer-name-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.computer-name {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1a1a2e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.3;
}

.computer-id {
  font-size: 11px;
  color: #a8abb2;
  font-feature-settings: 'tnum';
  line-height: 1.3;
}

.computer-type {
  flex-shrink: 0;
  font-size: 10px;
  color: #909399;
  line-height: 1.2;
  white-space: nowrap;
}

.remote-config-status {
  font-size: 11px;
  line-height: 1.3;
}

.remote-config-status.configured {
  color: #67c23a;
}

.remote-config-status.missing {
  color: #e6a23c;
}

.card-stats {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #f8f9fb 0%, #f0f2f5 100%);
  border-radius: 10px;
  padding: 10px 0;
  margin-bottom: 10px;
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  flex: 1;
}

.stat-divider {
  width: 1px;
  height: 24px;
  background: linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.08), transparent);
}

.stat-num {
  font-size: 16px;
  font-weight: 700;
  color: #303133;
  font-feature-settings: 'tnum';
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.stat-num.success {
  color: #67c23a;
}

.stat-num.accent {
  color: #409eff;
}

.stat-text {
  font-size: 10px;
  color: #a8abb2;
  font-weight: 500;
  letter-spacing: 0.5px;
}

.card-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.heartbeat-time {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: #c0c4cc;
}

.card-actions {
  display: flex;
  gap: 4px;
}

.loading-placeholder {
  text-align: center;
  padding: 40px;
  color: #909399;
}

.computer-edit-form {
  padding-right: 12px;
}

.form-section-title {
  margin-bottom: 14px;
  font-size: 13px;
  font-weight: 600;
  color: #303133;
}

.drawer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 767px) {
  .card-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .header-info {
    flex-wrap: wrap;
    gap: 8px;
  }
  .computer-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .card-actions {
    flex-wrap: wrap;
  }
}
</style>
