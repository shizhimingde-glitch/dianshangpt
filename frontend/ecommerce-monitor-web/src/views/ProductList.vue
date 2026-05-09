<template>
  <div class="product-list">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>商品列表</span>
          <div class="header-actions">
            <el-select v-model="filterStatus" placeholder="筛选状态" clearable style="width: 120px">
              <el-option label="全部" value="" />
              <el-option label="上架" value="上架" />
              <el-option label="下架" value="下架" />
            </el-select>
            <el-button type="primary" size="small" @click="handleRefresh">
              <el-icon><Refresh /></el-icon>
              刷新
            </el-button>
          </div>
        </div>
      </template>

      <el-table v-loading="loading" :data="displayProducts" style="width: 100%" stripe border size="small">
        <el-table-column label="序号" width="70" align="center" show-overflow-tooltip>
          <template #default="scope">
            {{ (currentPage - 1) * pageSize + scope.$index + 1 }}
          </template>
        </el-table-column>
        <el-table-column prop="店铺名称" label="店铺名称" min-width="150" align="center">
          <template #default="scope">
            <el-tooltip :content="`电脑编号: ${scope.row.电脑编号 || '-'}`" placement="top">
              <span>{{ scope.row.店铺名称 }}</span>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column prop="商品名称" label="产品名称" min-width="300" align="center" show-overflow-tooltip />
        <el-table-column prop="商品ID" label="商品ID" width="120" align="center" show-overflow-tooltip />
        <el-table-column prop="曝光量" label="曝光量" width="100" align="center" show-overflow-tooltip />
        <el-table-column prop="昨天曝光量" label="昨天曝光量" width="100" align="center" show-overflow-tooltip />
        <el-table-column prop="前天曝光量" label="前天曝光量" width="100" align="center" show-overflow-tooltip />
        <el-table-column prop="上架时间" label="上架时间" width="160" align="center" show-overflow-tooltip>
          <template #default="scope">
            {{ formatTime(scope.row.上架时间) }}
          </template>
        </el-table-column>
        <el-table-column prop="商品状态" label="商品状态" width="100" align="center">
          <template #default="scope">
            <el-tag :type="scope.row.商品状态 === '销售中' || scope.row.商品状态 === '上架' ? 'success' : 'info'">
              {{ scope.row.商品状态 || '未知' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="巡检时间" label="巡检时间" width="160" align="center" show-overflow-tooltip>
          <template #default="scope">
            {{ formatTime(scope.row.巡检时间) }}
          </template>
        </el-table-column>
        <el-table-column prop="备注" label="备注" width="100" align="center" show-overflow-tooltip />
        <el-table-column label="操作" width="120" align="center" fixed="right">
          <template #default="scope">
            <template v-if="getOperationType(scope.row).type === 'offshelf'">
              <el-button type="danger" size="small" link @click="handleMoveToOffShelf(scope.row)">
                {{ getOperationType(scope.row).text }}
              </el-button>
            </template>
            <template v-else-if="getOperationType(scope.row).type === 'brush'">
              <el-button type="warning" size="small" link @click="handleMoveToPendingBrush(scope.row)">
                {{ getOperationType(scope.row).text }}
              </el-button>
            </template>
            <template v-else>
              <span style="color: #67c23a;">{{ getOperationType(scope.row).text }}</span>
            </template>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next, jumper"
          background
          @current-change="fetchProducts"
          @size-change="() => { currentPage = 1; fetchProducts(); }"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogTitle"
      width="900px"
      :close-on-click-modal="false"
      class="product-dialog"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="120px">
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="电脑编号" prop="电脑编号">
              <el-input v-model="form.电脑编号" placeholder="请输入电脑编号" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="店铺名称" prop="店铺名称">
              <el-input v-model="form.店铺名称" placeholder="请输入店铺名称" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="商品名称" prop="商品名称">
              <el-input v-model="form.商品名称" placeholder="请输入商品名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="商品ID" prop="商品ID">
              <el-input v-model="form.商品ID" placeholder="请输入商品ID" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="20">
          <el-col :span="8">
            <el-form-item label="曝光量">
              <el-input v-model="form.曝光量" placeholder="请输入曝光量" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="昨天曝光量">
              <el-input v-model="form.昨天曝光量" placeholder="请输入昨天曝光量" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="前天曝光量">
              <el-input v-model="form.前天曝光量" placeholder="请输入前天曝光量" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="上架时间">
              <el-date-picker v-model="form.上架时间" type="datetime" placeholder="选择上架时间" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="商品状态">
              <el-select v-model="form.商品状态" placeholder="请选择商品状态" style="width: 100%">
                <el-option label="上架" value="上架" />
                <el-option label="下架" value="下架" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="备注">
          <el-input v-model="form.备注" type="textarea" placeholder="请输入备注" />
        </el-form-item>

        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="刷单状态">
              <el-input v-model="form.刷单状态" placeholder="请输入刷单状态" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="巡检时间">
              <el-date-picker v-model="form.巡检时间" type="datetime" placeholder="选择巡检时间" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, reactive } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { api } from '@/api';
import request from '@/utils/request';
import { onDbChanged } from '@/utils/socket';

interface ProductItem {
  ID?: number;
  商品ID?: number;
  电脑编号?: string;
  店铺名称?: string;
  商品名称?: string;
  曝光量?: number;
  昨天曝光量?: number;
  前天曝光量?: number;
  巡检时间?: string | Date;
  刷单状态?: string;
  上架时间?: string | Date;
  商品状态?: string;
  备注?: string;
}

const loading = ref(false);
const submitting = ref(false);
const productList = ref<ProductItem[]>([]);
const brushedProductIds = ref<Set<number>>(new Set());
const filterStatus = ref('');
const currentPage = ref(1);
const pageSize = ref(20);
const dialogVisible = ref(false);
const dialogTitle = ref('编辑商品');
const formRef = ref<FormInstance>();
const isEdit = ref(false);
const editingId = ref<number | null>(null);
const total = ref(0);

const displayProducts = computed(() => productList.value);

function getOperationType(row: ProductItem): { type: string; text: string } {
  if (brushedProductIds.value.has(row.商品ID!)) {
    return { type: 'brushed', text: '已刷单' };
  }

  const 前天曝光量 = row.前天曝光量 ?? 0;
  const 昨天曝光量 = row.昨天曝光量 ?? 0;
  const 曝光量 = row.曝光量 ?? 0;

  if (前天曝光量 < 30 && 昨天曝光量 < 30 && 曝光量 < 30) {
    return { type: 'offshelf', text: '下架' };
  }

  return { type: 'brush', text: '刷单' };
}

const getEmptyForm = (): Partial<ProductItem> => ({
  电脑编号: '',
  店铺名称: '',
  商品名称: '',
  商品ID: undefined,
  曝光量: undefined,
  昨天曝光量: undefined,
  前天曝光量: undefined,
  上架时间: '',
  商品状态: '',
  备注: '',
  刷单状态: '',
  巡检时间: '',
});

const form = reactive<Partial<ProductItem>>(getEmptyForm());

const rules: FormRules = {
  店铺名称: [{ required: true, message: '请输入店铺名称', trigger: 'blur' }],
  商品名称: [{ required: true, message: '请输入商品名称', trigger: 'blur' }],
};

function formatTime(timestamp: string | Date | undefined): string {
  if (!timestamp) return '-';
  try {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN');
  } catch {
    return '-';
  }
}

async function fetchProducts() {
  try {
    const params: Record<string, any> = { page: currentPage.value, limit: pageSize.value };
    if (filterStatus.value) params.status = filterStatus.value;
    const res = await api.getProductList(params);
    if (Array.isArray(res)) {
      productList.value = res;
    } else if (res.data) {
      productList.value = res.data;
      total.value = (res as any).total ?? res.data.length;
    }
  } catch (error) {
    console.error('获取商品列表失败:', error);
    ElMessage.error('获取商品列表失败');
  }
}

function handleRefresh(): void {
  loading.value = true;
  // 先同步流量数据到商品列表，再刷新
  request.post('/products/sync-traffic').then(() => {
    return fetchProducts();
  }).catch(() => {
    return fetchProducts();
  }).finally(() => {
    loading.value = false;
    ElMessage.success('刷新成功');
  });
}

function handleEdit(row: ProductItem): void {
  dialogTitle.value = '编辑商品';
  isEdit.value = true;
  editingId.value = row.ID || null;
  Object.assign(form, getEmptyForm(), row);
  dialogVisible.value = true;
}

async function handleDelete(row: ProductItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除商品"${row.商品名称}"吗？`, '删除确认', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    });

    const response = await fetch(`/api/products/${row.ID}`, {
      method: 'DELETE',
    });

    if (response.ok) {
      ElMessage.success('删除成功');
      await fetchProducts();
    } else {
      ElMessage.error('删除失败');
    }
  } catch {
    // 用户取消
  }
}

async function handleMoveToOffShelf(row: ProductItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确认下架此商品？`,
      '下架确认',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    );

    const response = await fetch('/api/products/move-to-offshelf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 店铺名称: row.店铺名称, 商品ID: row.商品ID }),
    });

    if (response.ok) {
      ElMessage.success('已添加到下架商品列表');
      await fetchProducts();
    } else {
      ElMessage.error('操作失败');
    }
  } catch {
    // 用户取消
  }
}

async function handleMoveToPendingBrush(row: ProductItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确认对此商品进行刷单？`,
      '刷单确认',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' }
    );

    const response = await fetch('/api/products/move-to-pending-brush', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 店铺名称: row.店铺名称, 商品ID: row.商品ID }),
    });

    if (response.ok) {
      ElMessage.success('已添加到待刷单列表和已刷单列表');
      brushedProductIds.value.add(row.商品ID!);
    } else {
      ElMessage.error('操作失败');
    }
  } catch {
    // 用户取消
  }
}

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid) => {
    if (!valid) return;

    submitting.value = true;

    try {
      const url = isEdit.value ? `/api/products/${editingId.value}` : '/api/products';
      const method = isEdit.value ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      if (response.ok) {
        ElMessage.success(isEdit.value ? '编辑成功' : '创建成功');
        dialogVisible.value = false;
        await fetchProducts();
      } else {
        ElMessage.error(isEdit.value ? '编辑失败' : '创建失败');
      }
    } catch (error) {
      ElMessage.error('操作失败');
    } finally {
      submitting.value = false;
    }
  });
}

let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  loading.value = true;
  await fetchProducts();
  loading.value = false;
  unsubscribe = onDbChanged('商品列表', () => {
    fetchProducts();
  });
  fallbackTimer = setInterval(() => fetchProducts(), 3000);
});

onUnmounted(() => {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});
</script>

<style scoped>
.product-list {
  height: 100%;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 15px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

:deep(.product-dialog .el-dialog__body) {
  max-height: 60vh;
  overflow-y: auto;
}

@media (max-width: 767px) {
  .card-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .header-actions {
    flex-wrap: wrap;
    gap: 8px;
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
