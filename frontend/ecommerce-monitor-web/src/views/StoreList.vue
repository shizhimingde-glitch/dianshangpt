<template>
  <div class="store-list">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>店铺列表</span>
          <div class="header-info">
            <el-tag type="success">活跃: {{ activeStoreCount }}</el-tag>
            <el-tag type="danger">离线: {{ storeList.length - activeStoreCount }}</el-tag>
            <el-tag type="info">总计: {{ storeList.length }}</el-tag>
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

      <div class="store-grid" v-if="storeList.length > 0">
        <div
          v-for="store in storeList"
          :key="store.店铺名称 || store.ID || store.id"
          class="store-card"
          :class="{ 'is-active': isActive(store) }"
        >
          <div class="card-top">
            <div class="card-top-left">
              <div class="store-icon" :class="isActive(store) ? 'active' : 'inactive'">
                <el-icon :size="16"><Shop /></el-icon>
              </div>
              <div class="card-title">
                <span class="store-name">{{ store.店铺名称 }}</span>
                <el-tooltip :content="`电脑编号: ${store.电脑编号 || '-'}`" placement="top">
                  <span class="store-subtitle">{{ store.电脑自定义名称 || store.营业执照名称 || '-' }}</span>
                </el-tooltip>
              </div>
            </div>
            <div class="card-top-right">
              <el-icon
                v-if="isAdmin && !isActive(store)"
                class="delete-icon"
                :size="16"
                @click.stop="handleDeleteStore(store)"
              ><Delete /></el-icon>
              <el-tag :type="isActive(store) ? 'success' : 'info'" size="small" effect="dark" round>
                {{ isActive(store) ? '营业中' : '已停用' }}
              </el-tag>
            </div>
          </div>

          <div class="card-stats">
            <div class="stat-item">
              <span class="stat-num">{{ store.商品数量 || 0 }}</span>
              <span class="stat-text">商品</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num success">{{ store.当天成交数量 || 0 }}</span>
              <span class="stat-text">成交</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num warning">{{ store.待发货 || 0 }}</span>
              <span class="stat-text">待发</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num">{{ store.待收货 || 0 }}</span>
              <span class="stat-text">待收</span>
            </div>
            <div class="stat-divider"></div>
            <div class="stat-item">
              <span class="stat-num accent">{{ store.当前余额 || 0 }}</span>
              <span class="stat-text">余额</span>
            </div>
          </div>

          <div class="card-exposure">
            <el-tooltip placement="top">
              <template #content>
                <div>昨天曝光: {{ store.昨天总曝光 || 0 }}</div>
                <div>前天曝光: {{ store.前天曝光 || store.前天总曝光量 || 0 }}</div>
              </template>
              <div class="exposure-row">
                <span class="exposure-label">曝光</span>
                <span class="exposure-value">{{ store.总曝光量 || 0 }}</span>
              </div>
            </el-tooltip>
          </div>

          <div class="card-bottom">
            <span class="heartbeat-time">
              <el-icon :size="12"><Clock /></el-icon>
              {{ formatTime(store.巡检时间) }}
            </span>
            <div class="card-actions" @click.stop>
              <el-button type="primary" size="small" link @click="handleViewStore(store)">资料</el-button>
              <el-button type="success" size="small" link @click="handleViewProducts(store)">商品</el-button>
            </div>
          </div>
        </div>
      </div>

      <el-empty v-else-if="!loading" description="暂无店铺数据" />
      <div v-else class="loading-placeholder">正在加载店铺数据...</div>
    </el-card>

    <el-dialog v-model="showSettings" title="店铺列表设置" width="400px">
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
            巡检时间在 {{ thresholdMinutes }} 分钟内判定为营业中
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSettings = false">取消</el-button>
        <el-button type="primary" @click="saveSettings">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showStoreDialog" title="店铺资料" width="700px">
      <el-form v-if="selectedStore" :model="editForm" label-width="100px">
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="店铺名称">
              <el-input v-model="editForm.店铺名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="电脑编号">
              <el-input v-model="editForm.电脑编号" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="自定义名称">
              <el-input v-model="editForm.自定义名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="营业执照">
              <el-input v-model="editForm.营业执照名称" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="法人">
              <el-input v-model="editForm.法人" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="店铺手机号">
              <el-input v-model="editForm.店铺手机号" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="客服账号">
              <el-input v-model="editForm.客服账号" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="客服密码">
              <el-input v-model="editForm.客服密码" type="password" show-password />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="商品数量">
              <el-input-number v-model="editForm.商品数量" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上架数量">
              <el-input-number v-model="editForm.上架数量" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="当天成交">
              <el-input v-model="editForm.当天成交数量" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="当前余额">
              <el-input v-model="editForm.当前余额" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="待发货">
              <el-input v-model="editForm.待发货" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="待收货">
              <el-input v-model="editForm.待收货" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="总曝光量">
              <el-input v-model="editForm.总曝光量" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="巡检周期">
              <el-input-number v-model="editForm.巡检周期" :min="0" style="width: 100%" /> 分钟
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="昨天曝光">
              <el-input-number v-model="editForm.昨天总曝光" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="前天曝光">
              <el-input-number v-model="editForm.前天总曝光量" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="巡检时间">
              <el-date-picker v-model="editForm.巡检时间" type="datetime" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="上架更新">
              <el-date-picker v-model="editForm.上架更新时间" type="datetime" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="备注">
          <el-input v-model="editForm.备注" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="营业执照">
          <el-upload
            class="upload-demo"
            action="/api/stores/upload"
            :data="{ field: '营业执照', storeId: selectedStore.ID }"
            :on-success="handleUploadSuccess"
            :on-error="handleUploadError"
            :file-list="businessLicenseList"
          >
            <el-button size="small" type="primary">上传营业执照</el-button>
            <template #tip>
              <div class="el-upload__tip">支持 jpg、png、pdf 格式</div>
            </template>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showStoreDialog = false">取消</el-button>
        <el-button type="primary" @click="handleSaveStore" :loading="savingStore">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="showProductsDialog" title="商品列表" width="1200px" destroy-on-close>
      <el-table v-loading="productsLoading" :data="displayProducts" style="margin-top: 10px" stripe border>
         <el-table-column label="序号" width="70" align="center" show-overflow-tooltip>
           <template #default="scope">
             {{ (productsCurrentPage - 1) * productsPageSize + scope.$index + 1 }}
           </template>
         </el-table-column>
         <el-table-column prop="店铺名称" label="店铺名称" min-width="150" align="center" />
         <el-table-column prop="商品名称" label="产品名称" min-width="200" align="center" show-overflow-tooltip />
         <el-table-column prop="商品ID" label="商品ID" width="120" align="center" show-overflow-tooltip />
         <el-table-column prop="曝光量" label="曝光量" width="100" align="center" show-overflow-tooltip />
         <el-table-column prop="昨天曝光量" label="昨天曝光量" width="100" align="center" show-overflow-tooltip />
         <el-table-column prop="前天曝光量" label="前天曝光量" width="100" align="center" show-overflow-tooltip />
         <el-table-column prop="商品状态" label="商品状态" width="100" align="center">
           <template #default="scope">
             <el-tag :type="scope.row.商品状态 === '销售中' || scope.row.商品状态 === '上架' ? 'success' : 'info'">
               {{ scope.row.商品状态 || '未知' }}
             </el-tag>
           </template>
         </el-table-column>
         <el-table-column label="操作" width="120" align="center">
           <template #default="scope">
             <template v-if="getStoreOperationType(scope.row).type === 'offshelf'">
               <el-button type="danger" size="small" link @click="handleStoreMoveToOffShelf(scope.row)">
                 {{ getStoreOperationType(scope.row).text }}
               </el-button>
             </template>
             <template v-else-if="getStoreOperationType(scope.row).type === 'brush'">
               <el-button type="warning" size="small" link @click="handleStoreMoveToPendingBrush(scope.row)">
                 {{ getStoreOperationType(scope.row).text }}
               </el-button>
             </template>
             <template v-else>
               <span style="color: #67c23a;">{{ getStoreOperationType(scope.row).text }}</span>
             </template>
           </template>
         </el-table-column>
       </el-table>
       <div class="pagination" style="justify-content: flex-end; margin-top: 10px;">
         <el-pagination
           v-model:current-page="productsCurrentPage"
           v-model:page-size="productsPageSize"
           :total="filteredProducts.length"
           :page-sizes="[10, 20, 50, 100]"
           layout="prev, pager, next"
           background
           small
         />
       </div>
       <template #footer>
         <el-button @click="showProductsDialog = false">关闭</el-button>
       </template>
     </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Refresh, Shop, Clock, Setting, Delete } from '@element-plus/icons-vue';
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

interface StoreItem {
  ID?: number;
  店铺名称?: string;
  营业执照名称?: string;
  巡检时间?: string | Date;
  商品数量?: number;
  当天成交数量?: string;
  待发货?: string;
  待收货?: string;
  总曝光量?: string;
  昨天总曝光?: number;
  前天曝光?: number;
  状态?: string;
  电脑编号?: string;
  电脑自定义名称?: string;
  营业执照?: string;
  法人?: string;
  店铺手机号?: string;
  客服账号?: string;
  客服密码?: string;
  当前余额?: string;
  巡检周期?: number;
  上架数量?: number;
  上架更新时间?: string | Date;
  id?: string;
  name?: string;
  platform?: string;
  status?: string;
  lastSyncTime?: string;
}

const loading = ref(false);
const storeList = ref<StoreItem[]>([]);
const showSettings = ref(false);
const showStoreDialog = ref(false);
const showProductsDialog = ref(false);
const selectedStore = ref<StoreItem | null>(null);
const productList = ref<any[]>([]);
const productsLoading = ref(false);
const brushedProductIds = ref<Set<number>>(new Set());
const productsCurrentPage = ref(1);
const productsPageSize = ref(20);
const savingStore = ref(false);
const businessLicenseList = ref<any[]>([]);

const editForm = ref<any>({});

const filteredProducts = computed(() => {
  if (!selectedStore.value) return productList.value;
  return productList.value.filter(p => p.店铺名称 === selectedStore.value?.店铺名称);
});

const displayProducts = computed(() => {
  const start = (productsCurrentPage.value - 1) * productsPageSize.value;
  return filteredProducts.value.slice(start, start + productsPageSize.value);
});

function getStoreOperationType(row: any): { type: string; text: string } {
  if (brushedProductIds.value.has(row.商品ID)) {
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

const activeStoreCount = computed(() => {
  return storeList.value.filter((s) => isActive(s)).length;
});

let unsubscribe: (() => void) | null = null;
let unsubscribeProducts: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

function isActive(store: StoreItem): boolean {
  if (!store.巡检时间) return false;
  const lastTime = new Date(store.巡检时间).getTime();
  const now = Date.now();
  const threshold = thresholdMinutes.value * 60 * 1000;
  return now - lastTime < threshold;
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

async function fetchStores() {
  try {
    const res = await api.getStoreList();
    if (Array.isArray(res)) {
      storeList.value = res;
    } else if (res.data) {
      storeList.value = res.data;
    }
  } catch (error) {
    console.error('获取店铺列表失败:', error);
  }
}

function handleRefresh(): void {
  loading.value = true;
  fetchStores().finally(() => {
    loading.value = false;
    ElMessage.success('刷新成功');
  });
}

function handleSilentRefresh(): void {
  fetchStores();
}

async function handleDeleteStore(store: StoreItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定要删除店铺"${store.店铺名称 || store.ID}"吗？此操作不可撤销。`,
      '删除确认',
      { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' }
    );
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/shops/${store.ID}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      ElMessage.success('删除成功');
      fetchStores();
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
}

onMounted(async () => {
  loading.value = true;
  await fetchStores();
  loading.value = false;

  unsubscribe = onDbChanged('自动化店铺列表', () => {
    handleSilentRefresh();
  });
  // 商品列表变更时也刷新店铺数据（更新商品数量）
  unsubscribeProducts = onDbChanged('商品列表', () => {
    handleSilentRefresh();
  });
  fallbackTimer = setInterval(() => handleSilentRefresh(), 3000);
});

onUnmounted(() => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  if (unsubscribeProducts) {
    unsubscribeProducts();
    unsubscribeProducts = null;
  }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});

function handleView(row: StoreItem): void {
  console.log('查看店铺:', row);
}

function handleSync(row: StoreItem): void {
  ElMessage.success(`开始同步店铺: ${row.店铺名称}`);
}

function handleViewStore(store: StoreItem): void {
  selectedStore.value = store;
  editForm.value = { ...store };
  businessLicenseList.value = store.营业执照 ? [{ name: store.营业执照, url: store.营业执照 }] : [];
  showStoreDialog.value = true;
}

function handleViewProducts(store: StoreItem): void {
  selectedStore.value = store;
  showProductsDialog.value = true;
  fetchProducts(store);
}

async function fetchProducts(store: StoreItem): Promise<void> {
  productsLoading.value = true;
  try {
    const res = await api.getProductList({ shopId: store.店铺名称, limit: 9999 });
    if (Array.isArray(res)) {
      productList.value = res;
    } else if (res.data) {
      productList.value = res.data;
    }
  } catch (error) {
    console.error('获取商品列表失败:', error);
    ElMessage.error('获取商品列表失败');
  } finally {
    productsLoading.value = false;
  }
}

async function handleStoreMoveToOffShelf(row: any): Promise<void> {
  try {
    await ElMessageBox.confirm('确认下架此商品？', '下架确认', {
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning',
    });

    const response = await fetch('/api/products/move-to-offshelf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 店铺名称: row.店铺名称, 商品ID: row.商品ID }),
    });

    if (response.ok) {
      ElMessage.success('已添加到下架商品列表');
      await fetchProducts(selectedStore.value!);
    } else {
      ElMessage.error('操作失败');
    }
  } catch {
    // 用户取消
  }
}

async function handleStoreMoveToPendingBrush(row: any): Promise<void> {
  try {
    await ElMessageBox.confirm('确认对此商品进行刷单？', '刷单确认', {
      confirmButtonText: '确认',
      cancelButtonText: '取消',
      type: 'warning',
    });

    const response = await fetch('/api/products/move-to-pending-brush', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 店铺名称: row.店铺名称, 商品ID: row.商品ID }),
    });

    if (response.ok) {
      ElMessage.success('已添加到待刷单列表和已刷单列表');
      brushedProductIds.value.add(row.商品ID);
      await fetchProducts(selectedStore.value!);
    } else {
      ElMessage.error('操作失败');
    }
  } catch {
    // 用户取消
  }
}

function handleRefreshProducts(): void {
  if (selectedStore.value) {
    fetchProducts(selectedStore.value);
    ElMessage.success('商品列表已刷新');
  }
}

function handleEditStore(): void {
  if (selectedStore.value) {
    ElMessage.info(`编辑店铺: ${selectedStore.value.店铺名称}`);
  }
}

async function handleSaveStore(): Promise<void> {
  if (!selectedStore.value) return;
  savingStore.value = true;
  try {
    const response = await fetch(`/api/stores/${selectedStore.value.ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editForm.value),
    });

    if (response.ok) {
      ElMessage.success('保存成功');
      showStoreDialog.value = false;
      await fetchStores();
    } else {
      ElMessage.error('保存失败');
    }
  } catch (error) {
    ElMessage.error('保存失败');
  } finally {
    savingStore.value = false;
  }
}

function handleUploadSuccess(response: any, file: any): void {
  ElMessage.success('上传成功');
  if (response.data) {
    editForm.value.营业执照 = response.data;
  }
}

function handleUploadError(err: any, file: any): void {
  ElMessage.error('上传失败');
}
</script>

<style scoped>
.store-list {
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

.store-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}

.store-card {
  background: #fff;
  border-radius: 14px;
  padding: 14px;
  position: relative;
  border: 1px solid rgba(0, 0, 0, 0.06);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;
}

.store-card::before {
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

.store-card.is-active::before {
  background: linear-gradient(90deg, #67c23a, #95d475);
}

.store-card:hover {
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

.store-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  flex-shrink: 0;
}

.store-icon.active {
  background: linear-gradient(135deg, #67c23a, #95d475);
  box-shadow: 0 2px 8px rgba(103, 194, 58, 0.3);
}

.store-icon.inactive {
  background: linear-gradient(135deg, #909399, #b1b3b8);
}

.card-title {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.store-name {
  font-size: 13px;
  font-weight: 600;
  color: #1a1a2e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.3;
}

.store-subtitle {
  font-size: 11px;
  color: #a8abb2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  line-height: 1.3;
}

.store-subtitle:hover {
  color: #409eff;
}

.card-stats {
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #f8f9fb 0%, #f0f2f5 100%);
  border-radius: 10px;
  padding: 10px 0;
  margin-bottom: 8px;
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
  font-size: 15px;
  font-weight: 700;
  color: #303133;
  font-feature-settings: 'tnum';
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.stat-num.success {
  color: #67c23a;
}

.stat-num.warning {
  color: #e6a23c;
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

.card-exposure {
  background: linear-gradient(135deg, rgba(64, 158, 255, 0.06) 0%, rgba(103, 194, 58, 0.06) 100%);
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 10px;
}

.exposure-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
}

.exposure-label {
  font-size: 11px;
  color: #409eff;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.store-card.is-active .exposure-label {
  color: #67c23a;
}

.exposure-value {
  font-size: 15px;
  font-weight: 700;
  color: #409eff;
  font-feature-settings: 'tnum';
}

.store-card.is-active .exposure-value {
  color: #67c23a;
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
}
</style>
