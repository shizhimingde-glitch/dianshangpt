<template>
  <div class="product-catalog">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>商品编码</span>
          <div class="header-actions">
  商品编码1: '',
  商品编码2: '',
  商品编码3: '',
  详情图: [],
  SKU图: [],
});

const rules: FormRules = {
  商品名称: [{ required: true, message: '请输入或选择商品名称', trigger: ['change', 'blur'] }],
};

const total = computed(() => productList.value.length);

const displayProducts = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return productList.value.slice(start, start + pageSize.value);
});

const productNameOptions = computed(() => {
  const names = new Set(dictList.value.map(d => d.商品名称));
  return Array.from(names);
});

function handleProductNameChange(name: string): void {
  const matched = dictList.value.filter(d => d.商品名称 === name);
  codeRows.value = matched.slice(0, 3);
  form.value.商品编码1 = codeRows.value[0]?.商品编码 || '';
  form.value.商品编码2 = codeRows.value[1]?.商品编码 || '';
  form.value.商品编码3 = codeRows.value[2]?.商品编码 || '';
}

function toggleCustomMode(): void {
  isCustomMode.value = !isCustomMode.value;
  // Reset fields when switching mode
  form.value.商品名称 = '';
  form.value.商品编码1 = '';
  form.value.商品编码2 = '';
  form.value.商品编码3 = '';
  codeRows.value = [];
}

async function saveDictEntries(): Promise<void> {
  const name = form.value.商品名称;
  if (!name) return;
  const entries: { 商品名称: string; 商品编码: string }[] = [];
  if (form.value.商品编码1) entries.push({ 商品名称: name, 商品编码: form.value.商品编码1 });
  if (form.value.商品编码2) entries.push({ 商品名称: name, 商品编码: form.value.商品编码2 });
  if (form.value.商品编码3) entries.push({ 商品名称: name, 商品编码: form.value.商品编码3 });
  if (entries.length === 0) return;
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
  loading.value = true;
  try {
    const res = await fetch('/api/products-catalog');
    const result = await res.json();
    if (result.code === 200) {
      productList.value = result.data || [];
    }
  } catch (error) {
    ElMessage.error('获取商品列表失败');
  } finally {
    loading.value = false;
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
  dialogTitle.value = '新增商品';
  isEdit.value = false;
  editingId.value = null;
  codeRows.value = [];
  isCustomMode.value = false;
  form.value = {
    商品名称: '',
    商品编码1: '',
    商品编码2: '',
    商品编码3: '',
    详情图: [],
    SKU图: [],
  };
  dialogVisible.value = true;
}

function handleEdit(row: ProductItem): void {
  dialogTitle.value = '编辑商品';
  isEdit.value = true;
  editingId.value = row.ID || null;
  const rowData = { ...row };
  if (rowData.详情图 && Array.isArray(rowData.详情图)) {
    rowData.详情图 = rowData.详情图.map((img: string) => getImageUrl(img));
  }
  if (rowData.SKU图 && Array.isArray(rowData.SKU图)) {
    rowData.SKU图 = rowData.SKU图.map((img: string) => getImageUrl(img));
  }
  form.value = rowData;
  // Restore codeRows for display
  const matched = dictList.value.filter(d => d.商品名称 === row.商品名称);
  codeRows.value = matched.slice(0, 3);
  isCustomMode.value = matched.length === 0;
  dialogVisible.value = true;
}

async function handleDelete(row: ProductItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除商品"${row.商品名称}"吗？`, '删除确认', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning',
    });

    const response = await fetch(`/api/products-catalog/${row.ID}`, {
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

async function handleSubmit(): Promise<void> {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid) => {
    if (!valid) return;

    submitting.value = true;

    try {
      const url = isEdit.value ? `/api/products-catalog/${editingId.value}` : '/api/products-catalog';
      const method = isEdit.value ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form.value),
      });

      if (response.ok) {
        // If custom mode, save dict entries
        if (isCustomMode.value) {
          await saveDictEntries();
        }
        ElMessage.success(isEdit.value ? '编辑成功' : '创建成功');
        dialogVisible.value = false;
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
                dialogVisible.value = false;
                await fetchProducts();
              } else {
                ElMessage.error('覆盖保存失败');
              }
            }
          } catch {
            // 用户取消
          }
        } else {
          ElMessage.error(isEdit.value ? '编辑失败' : '创建失败');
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

function beforeUpload(file: any, type: string): boolean {
  return true;
}

async function customUpload(options: any, type: string): Promise<void> {
  const file = options.file;
  const reader = new FileReader();
  reader.onload = async (e: any) => {
    const base64 = e.target.result;
    if (type === 'detail') {
      if (!form.value.详情图) form.value.详情图 = [];
      form.value.详情图.push(base64);
    } else {
      if (!form.value.SKU图) form.value.SKU图 = [];
      form.value.SKU图.push(base64);
    }
    ElMessage.success('已添加图片，请点击确定保存');
  };
  reader.readAsDataURL(file);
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
  if (imgPath.startsWith('/api/images/')) {
    return imgPath;
  }
  return `/api/images/${imgPath}`;
}

onMounted(() => {
  fetchProducts();
  fetchDict();
});
</script>

<style scoped>
.product-catalog {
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

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.upload-area {
  display: inline-block;
}

.image-preview {
  margin-top: 8px;
  max-width: 200px;
}

.image-preview img {
  width: 100%;
  border-radius: 4px;
  border: 1px solid #ddd;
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

.uploaded-info {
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

.path-input-wrapper {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.path-input-wrapper .el-input {
  flex: 1;
}

.folder-input {
  display: none;
}
</style>
