<template>
  <div class="process-history">
    <div class="tab-toolbar">
      <el-input v-model="searchName" placeholder="搜索商品ID" clearable style="width: 180px" />
      <el-button type="primary" size="small" @click="handleSearch"><el-icon><Search /></el-icon>搜索</el-button>
      <el-button size="small" @click="handleRefresh"><el-icon><Refresh /></el-icon>刷新</el-button>
    </div>
    <el-table v-loading="loading" :data="list" style="width: 100%" stripe border size="small">
      <el-table-column label="序号" width="60" align="center">
        <template #default="scope">{{ (currentPage - 1) * pageSize + scope.$index + 1 }}</template>
      </el-table-column>
      <el-table-column prop="店铺名称" label="店铺名称" min-width="120" show-overflow-tooltip align="center" />
      <el-table-column prop="名称" label="商品名称" min-width="180" show-overflow-tooltip align="center" />
      <el-table-column prop="商品ID" label="商品ID" width="110" align="center" />
      <el-table-column prop="曝光量" label="曝光量" width="90" align="center" />
      <el-table-column prop="上一条曝光量" label="上一条曝光量" width="110" align="center">
        <template #default="{ row }">{{ row.上一条曝光量 ?? '-' }}</template>
      </el-table-column>
      <el-table-column prop="十二小时前曝光量" label="前12h曝光量" width="110" align="center">
        <template #default="{ row }">{{ row.十二小时前曝光量 ?? '-' }}</template>
      </el-table-column>
      <el-table-column prop="状态" label="状态" width="90" align="center">
        <template #default="{ row }">
          <el-tag :type="getStatusTagType(row.状态)" size="small">{{ row.状态 }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="处理情况" label="处理情况" min-width="120" show-overflow-tooltip align="center">
        <template #default="{ row }">{{ row.处理情况 || '-' }}</template>
      </el-table-column>
      <!-- 备注列移到最后 -->
      <el-table-column prop="处理时间" label="处理时间" width="160" align="center">
        <template #default="{ row }">{{ formatTime(row.处理时间) }}</template>
      </el-table-column>
      <el-table-column prop="接收时间" label="原接收时间" width="160" align="center">
        <template #default="{ row }">{{ formatTime(row.接收时间) }}</template>
      </el-table-column>
      <el-table-column prop="备注" label="备注" width="100" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.备注 === '重点关注'" type="danger" size="small">重点关注</el-tag>
          <el-tag v-else-if="row.备注 === '重点观察'" type="warning" size="small">重点观察</el-tag>
          <span v-else>{{ row.备注 || '-' }}</span>
        </template>
      </el-table-column>
    </el-table>
    <div class="pagination">
      <el-pagination v-model:current-page="currentPage" v-model:page-size="pageSize"
        :total="total" :page-sizes="[10, 20, 50, 100]" layout="total, sizes, prev, pager, next, jumper"
        background @current-change="fetchData" @size-change="fetchData" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { Search, Refresh } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { onDbChanged } from '@/utils/socket';

const loading = ref(false);
const searchName = ref('');
const currentPage = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<any[]>([]);
let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  fetchData();
  unsubscribe = onDbChanged('处理历史记录', () => fetchData());
  fallbackTimer = setInterval(() => fetchData(), 5000);
});

onUnmounted(() => {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { 'Authorization': `Bearer ${token}` } : {};
}

async function fetchData(): Promise<void> {
  loading.value = true;
  try {
    const params = new URLSearchParams();
    params.set('page', currentPage.value.toString());
    params.set('limit', pageSize.value.toString());
    if (searchName.value) params.set('productId', searchName.value);
    const res = await fetch(`/api/event-history?${params.toString()}`, { headers: getAuthHeaders() });
    const result = await res.json();
    if (result.code === 200 || result.data) {
      list.value = result.data;
      total.value = result.total || 0;
    }
  } catch (error) {
    console.error('获取处理历史数据失败:', error);
    ElMessage.error('获取数据失败');
  } finally {
    loading.value = false;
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

function formatTime(timestamp: string | Date | undefined): string {
  if (!timestamp) return '-';
  try {
    return new Date(timestamp).toLocaleString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch { return '-'; }
}

function handleSearch(): void {
  currentPage.value = 1;
  fetchData();
}

function handleRefresh(): void {
  searchName.value = '';
  currentPage.value = 1;
  fetchData();
}
</script>

<style scoped>
.tab-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

@media (max-width: 767px) {
  .tab-toolbar {
    flex-wrap: wrap;
  }
  .pagination {
    justify-content: center;
  }
  .pagination :deep(.el-pagination) {
    flex-wrap: wrap;
    justify-content: center;
  }
}
</style>
