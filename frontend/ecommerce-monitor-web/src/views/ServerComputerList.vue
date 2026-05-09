<template>
  <div class="server-computer-list">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>服务器电脑</span>
          <div class="header-info">
            <el-tag type="info">总计: {{ computerList.length }}</el-tag>
            <el-button type="primary" size="small" @click="handleRefresh">
              <el-icon><Refresh /></el-icon>
              刷新
            </el-button>
            <el-button v-if="isAdmin" type="success" size="small" @click="handleAdd">
              <el-icon><Plus /></el-icon>
              添加
            </el-button>
          </div>
        </div>
      </template>

      <div class="computer-grid" v-if="computerList.length > 0">
        <div
          v-for="computer in computerList"
          :key="computer.ID"
          class="computer-card"
          :class="{ 'has-remote': hasRemoteConfig(computer) }"
        >
          <div class="card-top">
            <div class="card-top-left">
              <div class="computer-icon" :class="hasRemoteConfig(computer) ? 'configured' : 'unconfigured'">
                <el-icon :size="16"><Monitor /></el-icon>
              </div>
              <div class="card-title">
                <span class="computer-name">{{ computer.电脑名称 }}</span>
                <span class="remote-config-status" :class="hasRemoteConfig(computer) ? 'configured' : 'missing'">
                  {{ hasRemoteConfig(computer) ? '远控已配置' : '远控未配置' }}
                </span>
              </div>
            </div>
            <div class="card-top-right">
              <el-icon
                v-if="isAdmin"
                class="delete-icon"
                :size="16"
                @click.stop="handleDelete(computer)"
              ><Delete /></el-icon>
            </div>
          </div>

          <div class="card-info">
            <div class="info-row" v-if="computer.远程IP">
              <span class="info-label">IP:</span>
              <span class="info-value">{{ computer.远程IP }}:{{ computer.远程端口 || 3389 }}</span>
            </div>
            <div class="info-row" v-if="computer.远控协议">
              <span class="info-label">协议:</span>
              <span class="info-value">{{ computer.远控协议 }}</span>
            </div>
            <div class="info-row" v-if="computer.备注">
              <span class="info-label">备注:</span>
              <span class="info-value">{{ computer.备注 }}</span>
            </div>
          </div>

          <div class="card-bottom">
            <span class="create-time">
              <el-icon :size="12"><Clock /></el-icon>
              {{ formatTime(computer.FGC_CreateDate) }}
            </span>
            <div class="card-actions" @click.stop>
              <el-button v-if="isAdmin" type="primary" size="small" link @click="handleEdit(computer)">编辑</el-button>
              <el-button
                v-if="isAdmin"
                type="warning"
                size="small"
                link
                @click="handleTransferToComputer(computer)"
              >
                转电脑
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

      <el-empty v-else-if="!loading" description="暂无服务器电脑，点击右上角添加" />
      <div v-else class="loading-placeholder">正在加载...</div>
    </el-card>

    <!-- 添加/编辑抽屉 -->
    <el-drawer v-model="showEditDrawer" :title="isEditing ? '编辑服务器电脑' : '添加服务器电脑'" size="520px" destroy-on-close>
      <el-form label-width="100px" class="computer-edit-form">
        <div class="form-section-title">基础资料</div>
        <el-form-item label="电脑名称" required>
          <el-input v-model="editForm.电脑名称" placeholder="请输入电脑名称" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="editForm.备注" type="textarea" :rows="2" placeholder="请输入备注" />
        </el-form-item>

        <div class="form-section-title">远控配置</div>
        <el-form-item label="远程IP">
          <el-input v-model="editForm.远程IP" placeholder="请输入远程IP地址" />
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
          <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { Refresh, Monitor, Clock, Plus, Delete } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { useAuthStore } from '@/stores/auth';

interface ServerComputer {
  ID: number;
  电脑名称: string;
  备注?: string;
  远程IP?: string;
  远程端口?: number;
  远程用户名?: string;
  远控协议?: string;
  启用远控?: boolean;
  远控备注?: string;
  远程密码已配置?: boolean;
  FGC_CreateDate?: string | Date;
  FGC_LastModifyDate?: string | Date;
}

const router = useRouter();
const authStore = useAuthStore();
const isAdmin = computed(() => authStore.userInfo?.role === 'admin');

const loading = ref(false);
const computerList = ref<ServerComputer[]>([]);
const showEditDrawer = ref(false);
const isEditing = ref(false);
const saving = ref(false);
const editTargetId = ref<number | null>(null);

const editForm = ref({
  电脑名称: '',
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

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function hasRemoteConfig(computer: ServerComputer): boolean {
  return Boolean(computer.远程IP && computer.远程用户名 && computer.远程密码已配置 && computer.启用远控);
}

function formatTime(timestamp: string | Date | undefined): string {
  if (!timestamp) return '-';
  try {
    return new Date(timestamp).toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    return '-';
  }
}

async function fetchList(silent = false): Promise<void> {
  if (!silent) loading.value = true;
  try {
    const res = await fetch('/api/server-computers', { headers: getAuthHeaders() });
    const result = await res.json();
    if (result.code === 200) {
      computerList.value = result.data || [];
    }
  } catch (error) {
    if (!silent) ElMessage.error('获取服务器电脑列表失败');
  } finally {
    if (!silent) loading.value = false;
  }
}

function handleRefresh(): void {
  fetchList().then(() => ElMessage.success('刷新成功'));
}

function handleAdd(): void {
  isEditing.value = false;
  editTargetId.value = null;
  editForm.value = {
    电脑名称: '', 备注: '', 远程IP: '', 远程端口: 3389, 远程用户名: '', 远程密码: '',
    远程密码已配置: false, 远控协议: 'RDP', 启用远控: false, 远控备注: '',
  };
  showEditDrawer.value = true;
}

function handleEdit(computer: ServerComputer): void {
  isEditing.value = true;
  editTargetId.value = computer.ID;
  editForm.value = {
    电脑名称: computer.电脑名称 || '',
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

async function handleSave(): Promise<void> {
  if (!editForm.value.电脑名称.trim()) {
    ElMessage.warning('电脑名称不能为空');
    return;
  }
  if (editForm.value.启用远控) {
    if (!editForm.value.远程IP.trim()) { ElMessage.warning('启用远控前请先填写远程IP'); return; }
    if (!editForm.value.远程用户名.trim()) { ElMessage.warning('启用远控前请先填写远程用户名'); return; }
    if (!editForm.value.远程密码已配置 && !editForm.value.远程密码.trim()) { ElMessage.warning('启用远控前请先填写远程密码'); return; }
  }

  saving.value = true;
  try {
    const url = isEditing.value ? `/api/server-computers/${editTargetId.value}` : '/api/server-computers';
    const method = isEditing.value ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(editForm.value),
    });
    const result = await res.json();
    if (res.ok && result.code === 200) {
      showEditDrawer.value = false;
      await fetchList();
      ElMessage.success(isEditing.value ? '保存成功' : '添加成功');
    } else {
      ElMessage.error(result.error || '操作失败');
    }
  } catch {
    ElMessage.error('操作失败');
  } finally {
    saving.value = false;
  }
}

async function handleDelete(computer: ServerComputer): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要删除服务器电脑"${computer.电脑名称}"吗？此操作不可撤销。`,
      '删除确认',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' },
    );
    const res = await fetch(`/api/server-computers/${computer.ID}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      ElMessage.success('删除成功');
      fetchList();
    } else {
      const data = await res.json();
      ElMessage.error(data.error || '删除失败');
    }
  } catch {
    // 用户取消
  }
}

function handleRemoteControl(computer: ServerComputer): void {
  if (!hasRemoteConfig(computer)) {
    ElMessage.warning('请先编辑电脑并完善远控配置');
    return;
  }
  // 使用 server- 前缀区分服务器电脑
  router.push(`/remote-control/server-${computer.ID}`);
}

async function handleTransferToComputer(computer: ServerComputer): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要将服务器电脑"${computer.电脑名称}"转为普通电脑吗？转换后将从服务器电脑列表中移除。`,
      '切换确认',
      { confirmButtonText: '确定切换', cancelButtonText: '取消', type: 'warning' }
    );
    const res = await fetch(`/api/server-computers/${computer.ID}/transfer-to-computer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    });
    const result = await res.json();
    if (res.ok && result.code === 200) {
      ElMessage.success('已转为普通电脑');
      fetchList();
    } else {
      ElMessage.error(result.error || '切换失败');
    }
  } catch {
    // 用户取消
  }
}

let fallbackTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  await fetchList();
  fallbackTimer = setInterval(() => fetchList(true), 10000);
});

onUnmounted(() => {
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});
</script>

<style scoped>
.server-computer-list {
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

.computer-card.has-remote::before {
  background: linear-gradient(90deg, #409eff, #79bbff);
}

.computer-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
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

.computer-icon.configured {
  background: linear-gradient(135deg, #409eff, #79bbff);
  box-shadow: 0 2px 8px rgba(64, 158, 255, 0.3);
}

.computer-icon.unconfigured {
  background: linear-gradient(135deg, #909399, #b1b3b8);
}

.card-title {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.computer-name {
  font-size: 13px;
  font-weight: 600;
  color: #1a1a2e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.3;
}

.remote-config-status {
  font-size: 11px;
  line-height: 1.3;
}

.remote-config-status.configured {
  color: #409eff;
}

.remote-config-status.missing {
  color: #e6a23c;
}

.card-info {
  background: linear-gradient(135deg, #f8f9fb 0%, #f0f2f5 100%);
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 10px;
}

.info-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.8;
}

.info-label {
  color: #909399;
  flex-shrink: 0;
}

.info-value {
  color: #606266;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.create-time {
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
