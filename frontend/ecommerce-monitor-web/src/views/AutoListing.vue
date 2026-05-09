<template>
  <div class="auto-listing">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- Tab 1: 自动上架列表 -->
      <el-tab-pane label="自动上架列表" name="listing">
        <el-table v-loading="listLoading" :data="displayList" style="width: 100%" stripe border>
          <el-table-column label="序号" width="70" align="center">
            <template #default="scope">
              {{ (listPage - 1) * listPageSize + scope.$index + 1 }}
            </template>
          </el-table-column>
          <el-table-column label="商品数据" min-width="120" align="center">
            <template #default="scope">
              <el-button type="primary" size="small" link @click="handleViewJson(scope.row)">
                查看数据
              </el-button>
            </template>
          </el-table-column>
          <el-table-column prop="product_name" label="产品名称" width="130" align="center" />
          <el-table-column prop="query_count" label="电脑数量" width="100" align="center" />
          <el-table-column label="获取链接时间" width="170" align="center">
            <template #default="scope">
              {{ formatDate(scope.row.received_at) }}
            </template>
          </el-table-column>
          <el-table-column label="状态" width="90" align="center">
            <template #default="scope">
              <el-tag :type="scope.row.status === 0 ? 'info' : 'success'" size="small">
                {{ scope.row.status === 0 ? '待处理' : '已处理' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="ip_address" label="客户端IP" width="140" align="center" />
          <el-table-column prop="user_agent" label="浏览器版本" min-width="150" show-overflow-tooltip align="center" />
          <el-table-column prop="request_id" label="操作ID" width="180" align="center" show-overflow-tooltip />
          <el-table-column prop="data_source" label="商品来源" width="100" align="center" />
          <el-table-column label="更新时间" width="170" align="center">
            <template #default="scope">
              {{ formatDate(scope.row.created_at) }}
            </template>
          </el-table-column>
          <el-table-column label="操作" width="80" align="center">
            <template #default="scope">
              <el-button type="danger" size="small" link @click="handleDeleteListing(scope.row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            v-model:current-page="listPage"
            v-model:page-size="listPageSize"
            :total="listTotal"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            background
          />
        </div>
      </el-tab-pane>

      <!-- Tab 2: 商品编码 -->
      <el-tab-pane label="商品编码" name="catalog">
        <div class="catalog-header">
          <el-button type="primary" size="small" @click="handleSetting">
            <el-icon><Setting /></el-icon>
            设置路径
          </el-button>
          <el-button type="primary" size="small" @click="handleAdd">
            <el-icon><Plus /></el-icon>
            新增商品
          </el-button>
        </div>

        <el-table v-loading="catalogLoading" :data="displayProducts" style="width: 100%" stripe border>
          <el-table-column label="序号" width="70" align="center">
            <template #default="scope">
              {{ (catalogPage - 1) * catalogPageSize + scope.$index + 1 }}
            </template>
          </el-table-column>
          <el-table-column prop="商品名称" label="商品名称" width="200" align="center" show-overflow-tooltip />
          <el-table-column label="商品编码" min-width="400" align="center" show-overflow-tooltip>
            <template #default="scope">
              <template v-if="scope.row.商品编码列表 && scope.row.商品编码列表.length > 0">
                <span v-for="(code, idx) in scope.row.商品编码列表" :key="idx">
                  <el-tag size="small" style="margin: 2px">{{ `编码${idx + 1}: ${code}` }}</el-tag>
                </span>
              </template>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="详情图" width="100" align="center">
            <template #default="scope">
              <el-button
                v-if="scope.row.详情图 && scope.row.详情图.length > 0"
                type="primary"
                size="small"
                link
                @click="handleViewImages(scope.row, 'detail')"
              >
                {{ getImageCount(scope.row.详情图) }}张
              </el-button>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="SKU图" width="100" align="center">
            <template #default="scope">
              <el-button
                v-if="scope.row.SKU图 && scope.row.SKU图.length > 0"
                type="success"
                size="small"
                link
                @click="handleViewImages(scope.row, 'sku')"
              >
                {{ getImageCount(scope.row.SKU图) }}张
              </el-button>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="150" align="center">
            <template #default="scope">
              <el-button type="primary" size="small" link @click="handleEdit(scope.row)">编辑</el-button>
              <el-button type="danger" size="small" link @click="handleDelete(scope.row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            v-model:current-page="catalogPage"
            v-model:page-size="catalogPageSize"
            :total="catalogTotal"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            background
          />
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- JSON预览弹窗 -->
    <el-dialog v-model="jsonDialogVisible" title="商品数据详情" width="800px">
      <pre class="json-preview">{{ jsonPreview }}</pre>
    </el-dialog>

    <!-- 商品编码 新增/编辑弹窗 -->
    <el-dialog v-model="catalogDialogVisible" :title="catalogDialogTitle" width="600px" :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="商品名称" prop="商品名称">
          <div style="display: flex; align-items: center; gap: 8px; width: 100%">
            <el-select
              v-if="!isCustomMode"
              v-model="form.商品名称"
              filterable
              placeholder="请选择商品名称"
              style="flex: 1"
              @change="handleProductNameChange"
            >
              <el-option
                v-for="name in productNameOptions"
                :key="name"
                :label="name"
                :value="name"
              />
            </el-select>
            <el-input
              v-else
              v-model="form.商品名称"
              placeholder="请输入商品名称"
              style="flex: 1"
            />
            <el-button :type="isCustomMode ? 'warning' : 'primary'" size="small" @click="toggleCustomMode">
              {{ isCustomMode ? '选择已有' : '自定义' }}
            </el-button>
          </div>
        </el-form-item>
        <!-- 动态商品编码列表 -->
        <template v-if="!isCustomMode">
          <el-form-item
            v-for="(code, idx) in form.商品编码列表"
            :key="'ro-' + idx"
            :label="`商品编码${idx + 1}`"
          >
            <el-input :model-value="code" disabled />
          </el-form-item>
        </template>
        <template v-else>
          <el-form-item
            v-for="(code, idx) in form.商品编码列表"
            :key="'rw-' + idx"
            :label="`商品编码${idx + 1}`"
            :required="idx === 0"
          >
            <div style="display: flex; align-items: center; gap: 8px; width: 100%">
              <el-input
                v-model="form.商品编码列表![idx]"
                :placeholder="idx === 0 ? `请输入商品编码${idx + 1}` : `商品编码${idx + 1}（选填）`"
                style="flex: 1"
              />
              <el-button
                v-if="idx > 0"
                type="danger"
                :icon="Delete"
                circle
                size="small"
                @click="form.商品编码列表!.splice(idx, 1)"
              />
            </div>
          </el-form-item>
          <el-form-item>
            <el-button type="primary" plain size="small" @click="form.商品编码列表!.push('')">
              <el-icon><Plus /></el-icon> 添加编码
            </el-button>
          </el-form-item>
        </template>
        <el-form-item label="详情图">
          <div class="upload-section">
            <el-upload
              class="upload-area"
              :before-upload="(file: any) => beforeUpload(file, 'detail')"
              :http-request="(options: any) => customUpload(options, 'detail')"
              :show-file-list="false"
              accept="image/*"
              multiple
            >
              <div class="upload-trigger">
                <el-icon><Plus /></el-icon>
                <span>点击上传</span>
              </div>
            </el-upload>
            <div v-if="form.详情图 && form.详情图.length > 0" class="image-preview-list">
              <div v-for="(img, index) in form.详情图" :key="index" class="image-preview-item" @click="previewImage(img)">
                <img :src="img" alt="详情图预览" />
                <div class="image-overlay">
                  <el-icon><ZoomIn /></el-icon>
                </div>
                <span class="remove-btn" @click.stop="removeImage('detail', index)">×</span>
              </div>
            </div>
          </div>
        </el-form-item>
        <el-form-item label="SKU图">
          <div class="upload-section">
            <el-upload
              class="upload-area"
              :before-upload="(file: any) => beforeUpload(file, 'sku')"
              :http-request="(options: any) => customUpload(options, 'sku')"
              :show-file-list="false"
              accept="image/*"
              multiple
            >
              <div class="upload-trigger">
                <el-icon><Plus /></el-icon>
                <span>点击上传</span>
              </div>
            </el-upload>
            <div v-if="form.SKU图 && form.SKU图.length > 0" class="image-preview-list">
              <div v-for="(img, index) in form.SKU图" :key="index" class="image-preview-item" @click="previewImage(img)">
                <img :src="img" alt="SKU图预览" />
                <div class="image-overlay">
                  <el-icon><ZoomIn /></el-icon>
                </div>
                <span class="remove-btn" @click.stop="removeImage('sku', index)">×</span>
              </div>
            </div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="catalogDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">确定</el-button>
      </template>
    </el-dialog>

    <!-- 路径设置弹窗 -->
    <el-dialog v-model="settingDialogVisible" title="设置路径" width="600px">
      <el-form :model="pathForm" label-width="100px">
        <el-form-item label="详情图">
          <el-input v-model="pathForm.detailPath" placeholder="请输入详情图存储路径" />
        </el-form-item>
        <el-form-item label="SKU图">
          <el-input v-model="pathForm.skuPath" placeholder="请输入SKU图存储路径" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="settingDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSavePaths" :loading="savingPaths">保存</el-button>
      </template>
    </el-dialog>

    <!-- 图片查看弹窗 -->
    <el-dialog v-model="imagesDialogVisible" :title="imagesTitle" width="800px">
      <div v-if="currentImages.length > 0" class="image-grid">
        <div v-for="(img, index) in currentImages" :key="index" class="image-item">
          <img :src="getImageUrl(img)" alt="" />
        </div>
      </div>
      <el-empty v-else description="暂无图片" />
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Plus, Setting, ZoomIn, Delete } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import { onDbChanged } from '@/utils/socket';

// ==================== 共用 ====================
const activeTab = ref('listing');

function formatDate(dateStr: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// ==================== Tab1: 自动上架列表 ====================
interface ProductJsonItem {
  id: number;
  json_data: string;
  query_count: number;
  received_at: string;
  status: number;
  ip_address: string;
  user_agent: string;
  request_id: string;
  data_source: string;
  created_at: string;
  product_name: string;
}

const listLoading = ref(false);
const dataList = ref<ProductJsonItem[]>([]);
const listPage = ref(1);
const listPageSize = ref(20);
const jsonDialogVisible = ref(false);
const jsonPreview = ref('');
let unsubscribe: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

const listTotal = computed(() => dataList.value.length);

const displayList = computed(() => {
  const start = (listPage.value - 1) * listPageSize.value;
  return dataList.value.slice(start, start + listPageSize.value);
});

function handleViewJson(row: ProductJsonItem): void {
  try {
    const parsed = JSON.parse(row.json_data);
    jsonPreview.value = JSON.stringify(parsed, null, 2);
  } catch {
    jsonPreview.value = row.json_data;
  }
  jsonDialogVisible.value = true;
}

async function handleDeleteListing(row: ProductJsonItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除该条记录吗？`, '删除确认', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    });
    const response = await fetch(`/api/auto-listing/${row.id}`, { method: 'DELETE' });
    if (response.ok) {
      ElMessage.success('删除成功');
      await fetchList();
    } else {
      ElMessage.error('删除失败');
    }
  } catch {
    // 用户取消
  }
}

async function fetchList(silent = false): Promise<void> {
  if (!silent) listLoading.value = true;
  try {
    const res = await fetch('/api/auto-listing');
    const result = await res.json();
    if (result.code === 200) {
      dataList.value = result.data || [];
    }
  } catch (error) {
    if (!silent) ElMessage.error('获取列表失败');
  } finally {
    if (!silent) listLoading.value = false;
  }
}

// ==================== Tab2: 商品编码 ====================
interface ProductItem {
  ID?: number;
  商品名称?: string;
  商品编码1?: string;
  商品编码2?: string;
  商品编码3?: string;
  商品编码列表?: string[];
  详情图?: string[];
  SKU图?: string[];
}

interface DictItem {
  ID: number;
  商品名称: string;
  商品编码: string;
}

const catalogLoading = ref(false);
const submitting = ref(false);
const savingPaths = ref(false);
const productList = ref<ProductItem[]>([]);
const dictList = ref<DictItem[]>([]);
const catalogPage = ref(1);
const catalogPageSize = ref(20);
const catalogDialogVisible = ref(false);
const settingDialogVisible = ref(false);
const imagesDialogVisible = ref(false);
const catalogDialogTitle = ref('新增商品');
const isEditMode = ref(false);
const editingId = ref<number | null>(null);
const formRef = ref<FormInstance>();
const currentImages = ref<string[]>([]);
const imagesTitle = ref('');
const codeRows = ref<DictItem[]>([]);
const isCustomMode = ref(false);

const pathForm = ref({
  detailPath: '',
  skuPath: '',
});

const form = ref<Partial<ProductItem>>({
  商品名称: '',
  商品编码列表: [''],
  详情图: [],
  SKU图: [],
});

const rules: FormRules = {
  商品名称: [{ required: true, message: '请输入或选择商品名称', trigger: ['change', 'blur'] }],
};

const catalogTotal = computed(() => productList.value.length);

const displayProducts = computed(() => {
  const start = (catalogPage.value - 1) * catalogPageSize.value;
  return productList.value.slice(start, start + catalogPageSize.value);
});

const productNameOptions = computed(() => {
  const names = new Set(dictList.value.map(d => d.商品名称));
  return Array.from(names);
});

function handleProductNameChange(name: string): void {
  const matched = dictList.value.filter(d => d.商品名称 === name);
  codeRows.value = matched;
  form.value.商品编码列表 = matched.map(d => d.商品编码);
}

function toggleCustomMode(): void {
  isCustomMode.value = !isCustomMode.value;
  form.value.商品名称 = '';
  form.value.商品编码列表 = [''];
  codeRows.value = [];
}

async function saveDictEntries(): Promise<void> {
  const name = form.value.商品名称;
  if (!name) return;
  const codes = (form.value.商品编码列表 || []).filter(c => c && c.trim());
  if (codes.length === 0) return;
  const entries = codes.map(code => ({ 商品名称: name, 商品编码: code }));
  try {
    await fetch('/api/product-dict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entries),
    });
    await fetchDict();
  } catch (error) {
    console.error('保存字典失败', error);
  }
}

async function fetchProducts(): Promise<void> {
  catalogLoading.value = true;
  try {
    const res = await fetch('/api/products-catalog');
    const result = await res.json();
    if (result.code === 200) {
      productList.value = result.data || [];
    }
  } catch (error) {
    ElMessage.error('获取商品列表失败');
  } finally {
    catalogLoading.value = false;
  }
}

async function fetchDict(): Promise<void> {
  try {
    const res = await fetch('/api/product-dict');
    const result = await res.json();
    if (result.code === 200) {
      dictList.value = result.data || [];
    }
  } catch (error) {
    console.error('获取产品编码字典失败', error);
  }
}

async function fetchImagePaths(): Promise<void> {
  try {
    const res = await fetch('/api/config/image-paths');
    const result = await res.json();
    if (result.code === 200) {
      pathForm.value = result.data;
    }
  } catch (error) {
    console.error('获取路径配置失败', error);
  }
}

async function handleAdd(): Promise<void> {
  catalogDialogTitle.value = '新增商品';
  isEditMode.value = false;
  editingId.value = null;
  codeRows.value = [];
  isCustomMode.value = false;
  form.value = { 商品名称: '', 商品编码列表: [''], 详情图: [], SKU图: [] };
  catalogDialogVisible.value = true;
}

function handleEdit(row: ProductItem): void {
  catalogDialogTitle.value = '编辑商品';
  isEditMode.value = true;
  editingId.value = row.ID || null;
  const rowData = { ...row };
  if (rowData.详情图 && Array.isArray(rowData.详情图)) {
    rowData.详情图 = rowData.详情图.map((img: string) => getImageUrl(img));
  }
  if (rowData.SKU图 && Array.isArray(rowData.SKU图)) {
    rowData.SKU图 = rowData.SKU图.map((img: string) => getImageUrl(img));
  }
  form.value = rowData;
  // 确保商品编码列表存在
  if (!form.value.商品编码列表 || form.value.商品编码列表.length === 0) {
    const codes: string[] = [];
    if (rowData.商品编码1) codes.push(rowData.商品编码1);
    if (rowData.商品编码2) codes.push(rowData.商品编码2);
    if (rowData.商品编码3) codes.push(rowData.商品编码3);
    form.value.商品编码列表 = codes.length > 0 ? codes : [''];
  }
  const matched = dictList.value.filter(d => d.商品名称 === row.商品名称);
  codeRows.value = matched;
  isCustomMode.value = matched.length === 0;
  catalogDialogVisible.value = true;
}

async function handleDelete(row: ProductItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除商品"${row.商品名称}"吗？`, '删除确认', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    });
    const response = await fetch(`/api/products-catalog/${row.ID}`, { method: 'DELETE' });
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

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return;
  await formRef.value.validate(async (valid) => {
    if (!valid) return;
    submitting.value = true;
    try {
      const url = isEditMode.value ? `/api/products-catalog/${editingId.value}` : '/api/products-catalog';
      const method = isEditMode.value ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form.value),
      });
      if (response.ok) {
        if (isCustomMode.value) await saveDictEntries();
        ElMessage.success(isEditMode.value ? '编辑成功' : '创建成功');
        catalogDialogVisible.value = false;
        await fetchProducts();
      } else {
        const data = await response.json();
        if (data.error && data.error.includes('商品名称已存在')) {
          try {
            await ElMessageBox.confirm('商品名称已存在，是否覆盖保存？', '重复名称', {
              confirmButtonText: '确定',
              cancelButtonText: '取消',
              type: 'warning',
            });
            const existingResponse = await fetch('/api/products-catalog').then(r => r.json());
            const existingProduct = existingResponse.data.find((p: ProductItem) => p.商品名称 === form.value.商品名称);
            if (existingProduct) {
              const overwriteResponse = await fetch(`/api/products-catalog/${existingProduct.ID}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form.value),
              });
              if (overwriteResponse.ok) {
                ElMessage.success('覆盖保存成功');
                catalogDialogVisible.value = false;
                await fetchProducts();
              } else {
                ElMessage.error('覆盖保存失败');
              }
            }
          } catch {
            // 用户取消
          }
        } else {
          ElMessage.error(isEditMode.value ? '编辑失败' : '创建失败');
        }
      }
    } catch (error) {
      ElMessage.error('操作失败');
    } finally {
      submitting.value = false;
    }
  });
}

function handleSetting(): void {
  fetchImagePaths();
  settingDialogVisible.value = true;
}

async function handleSavePaths(): Promise<void> {
  savingPaths.value = true;
  try {
    const response = await fetch('/api/config/image-paths', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pathForm.value),
    });
    if (response.ok) {
      ElMessage.success('保存成功');
      settingDialogVisible.value = false;
    } else {
      ElMessage.error('保存失败');
    }
  } catch (error) {
    ElMessage.error('保存失败');
  } finally {
    savingPaths.value = false;
  }
}

function beforeUpload(_file: any, _type: string): boolean {
  return true;
}

const MAX_IMAGE_SIZE = 3 * 1024 * 1024; // 3MB

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size <= MAX_IMAGE_SIZE) {
      const reader = new FileReader();
      reader.onload = (e: any) => resolve(e.target.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    ElMessage.info('图片超过3MB，正在自动压缩...');
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let width = img.width;
      let height = img.height;

      const tryCompress = (quality: number, scale: number): void => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) { reject(new Error('压缩失败')); return; }
            if (blob.size <= MAX_IMAGE_SIZE || (quality <= 0.1 && scale <= 0.3)) {
              const reader = new FileReader();
              reader.onload = (e: any) => {
                ElMessage.success(`图片已压缩: ${(file.size / 1024 / 1024).toFixed(1)}MB → ${(blob.size / 1024 / 1024).toFixed(1)}MB`);
                resolve(e.target.result);
              };
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            } else if (quality > 0.1) {
              tryCompress(quality - 0.1, scale);
            } else {
              tryCompress(0.7, scale - 0.2);
            }
          },
          'image/jpeg',
          quality
        );
      };
      tryCompress(0.9, 1);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片加载失败')); };
    img.src = url;
  });
}

async function customUpload(options: any, type: string): Promise<void> {
  const file = options.file;
  try {
    const base64 = await compressImage(file);
    if (type === 'detail') {
      if (!form.value.详情图) form.value.详情图 = [];
      form.value.详情图.push(base64);
    } else {
      if (!form.value.SKU图) form.value.SKU图 = [];
      form.value.SKU图.push(base64);
    }
    ElMessage.success('已添加图片，请点击确定保存');
  } catch (error) {
    ElMessage.error('图片处理失败');
    console.error(error);
  }
}

function getImageCount(images: string | string[] | undefined): number {
  if (!images) return 0;
  if (Array.isArray(images)) return images.length;
  return 1;
}

function removeImage(type: string, index: number): void {
  if (type === 'detail' && form.value.详情图) {
    form.value.详情图.splice(index, 1);
  } else if (type === 'sku' && form.value.SKU图) {
    form.value.SKU图.splice(index, 1);
  }
}

function previewImage(img: string): void {
  currentImages.value = [img];
  imagesTitle.value = '图片预览';
  imagesDialogVisible.value = true;
}

async function handleViewImages(row: ProductItem, type: string): Promise<void> {
  const images = type === 'detail' ? row.详情图 : row.SKU图;
  if (!images || images.length === 0) return;
  imagesTitle.value = type === 'detail' ? '详情图' : 'SKU图';
  currentImages.value = Array.isArray(images) ? images : [images];
  imagesDialogVisible.value = true;
}

function getImageUrl(imgPath: string): string {
  if (imgPath.startsWith('/api/images/')) return imgPath;
  return `/api/images/${imgPath}`;
}

// ==================== 生命周期 ====================
onMounted(async () => {
  await Promise.all([fetchList(), fetchProducts(), fetchDict()]);
  // 订阅 product_json_store 变更
  unsubscribe = onDbChanged('product_json_store', () => {
    fetchList(true);
  });
  fallbackTimer = setInterval(() => fetchList(true), 3000);
});

onUnmounted(() => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
});
</script>

<style scoped>
.auto-listing {
  height: 100%;
}

.catalog-header {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-bottom: 16px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.json-preview {
  background: #f5f7fa;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  padding: 16px;
  max-height: 60vh;
  overflow: auto;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.upload-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.upload-trigger {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 60px;
  height: 60px;
  border: 2px dashed #dcdfe6;
  border-radius: 8px;
  background: linear-gradient(135deg, #f5f7fa 0%, #e4e7ed 100%);
  color: #909399;
  cursor: pointer;
  transition: all 0.3s ease;
}

.upload-trigger:hover {
  border-color: #409eff;
  color: #409eff;
  background: linear-gradient(135deg, #ecf5ff 0%, #d9ecff 100%);
}

.upload-trigger .el-icon {
  font-size: 20px;
}

.upload-trigger span {
  font-size: 10px;
}

.image-preview-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.image-preview-item {
  position: relative;
  width: 100px;
  height: 100px;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  transition: all 0.3s ease;
}

.image-preview-item:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.15);
}

.image-preview-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.image-preview-item:hover .image-overlay {
  opacity: 1;
}

.image-overlay .el-icon {
  font-size: 28px;
  color: #fff;
}

.image-preview-item .remove-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  background: rgba(245, 108, 108, 0.9);
  color: #fff;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 14px;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.image-preview-item:hover .remove-btn {
  opacity: 1;
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
}

.image-item {
  border: 1px solid #ebeef5;
  border-radius: 8px;
  overflow: hidden;
  aspect-ratio: 1;
}

.image-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

@media (max-width: 767px) {
  .catalog-header {
    flex-wrap: wrap;
    justify-content: flex-start;
  }
  .image-grid {
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  }
}
</style>
