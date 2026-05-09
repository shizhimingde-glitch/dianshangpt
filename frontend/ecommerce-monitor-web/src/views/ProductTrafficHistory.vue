<template>
  <div class="product-traffic-history">
    <div class="tab-toolbar">
      <el-input v-model="searchName" placeholder="搜索商品/店铺名称" clearable style="width: 180px" />
      <div class="date-picker-wrap">
        <el-date-picker v-model="dateRange" type="daterange" range-separator="-"
          start-placeholder="开始日期" end-placeholder="结束日期" value-format="YYYY-MM-DD" format="MM/DD"
          :editable="false" />
      </div>
      <el-button type="primary" size="small" @click="handleSearch"><el-icon><Search /></el-icon>搜索</el-button>
      <el-button size="small" @click="handleRefresh"><el-icon><Refresh /></el-icon>刷新</el-button>
    </div>
    <el-table v-loading="loading" :data="list" style="width: 100%" stripe border size="small">
      <el-table-column label="序号" width="60" align="center">
        <template #default="scope">{{ (currentPage - 1) * pageSize + scope.$index + 1 }}</template>
      </el-table-column>
      <el-table-column prop="店铺名称" label="店铺名称" min-width="130" show-overflow-tooltip align="center">
        <template #default="{ row }">
          <el-tooltip :content="'电脑编号: ' + (row.电脑编号 || '-')" placement="top">
            <span style="cursor: pointer; border-bottom: 1px dashed #909399">{{ row.店铺名称 || '-' }}</span>
          </el-tooltip>
        </template>
      </el-table-column>
      <el-table-column prop="商品名称" label="商品名称" min-width="180" show-overflow-tooltip align="center" />
      <el-table-column prop="商品ID" label="商品ID" width="110" align="center" />
      <el-table-column prop="曝光量" label="曝光量" width="90" align="center" />
      <!-- 备注列移到最后 -->
      <el-table-column prop="巡检时间" label="巡检时间" width="160" align="center">
        <template #default="{ row }">{{ formatTime(row.巡检时间) }}</template>
      </el-table-column>
      <el-table-column prop="备注" label="备注" min-width="150" show-overflow-tooltip align="center" />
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
const dateRange = ref<[string, string] | null>(null);
const currentPage = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<any[]>([]);
let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  fetchData();
  unsubscribe = onDbChanged('商品流量检测', () => fetchData());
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
    if (searchName.value) {
      params.set('productName', searchName.value);
      params.set('shopName', searchName.value);
    }
    if (dateRange.value) {
      params.set('startDate', dateRange.value[0]);
      params.set('endDate', dateRange.value[1]);
    }
    const res = await fetch(`/api/history/product-traffic?${params.toString()}`, { headers: getAuthHeaders() });
    const result = await res.json();
    if (result.code === 200 || result.data) {
      list.value = result.data;
      total.value = result.total || 0;
    }
  } catch (error) {
    console.error('获取商品流量数据失败:', error);
    ElMessage.error('获取数据失败');
  } finally {
    loading.value = false;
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
  dateRange.value = null;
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
.date-picker-wrap {
  width: 240px;
  flex-shrink: 0;
}
.date-picker-wrap :deep(.el-date-editor) {
  width: 100% !important;
  max-width: 240px !important;
}
.date-picker-wrap :deep(.el-range-input) {
  font-size: 12px;
}
.date-picker-wrap :deep(.el-range-separator) {
  font-size: 12px;
  padding: 0 4px;
  flex: none;
}
:deep(.compact-date-picker .el-range-input) {
  font-size: 12px;
}
:deep(.compact-date-picker .el-range-separator) {
  padding: 0 2px;
  flex: none;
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
  .date-picker-wrap {
    width: 100%;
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
