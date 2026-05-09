<template>
  <div class="org-structure">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>组织架构</span>
          <el-button type="primary" size="small" @click="openAddDialog(null)">
            <el-icon><Plus /></el-icon>
            新增顶级组织
          </el-button>
        </div>
      </template>

      <el-tree
        v-loading="loading"
        :data="treeData"
        :props="{ label: 'name', children: 'children' }"
        node-key="ID"
        default-expand-all
        :expand-on-click-node="false"
      >
        <template #default="{ node, data }">
          <div class="tree-node">
            <span>{{ data.name }}</span>
            <span class="tree-actions">
              <el-button link type="primary" size="small" @click="openAddDialog(data)">添加子级</el-button>
              <el-button link type="primary" size="small" @click="openEditDialog(data)">编辑</el-button>
              <el-button link type="danger" size="small" @click="handleDelete(data)">删除</el-button>
            </span>
          </div>
        </template>
      </el-tree>

      <el-empty v-if="!loading && treeData.length === 0" description="暂无组织数据" />
    </el-card>

    <!-- 新增/编辑弹窗 -->
    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑组织' : '新增组织'" width="420px" destroy-on-close>
      <el-form label-width="80px">
        <el-form-item label="组织名称">
          <el-input v-model="form.name" placeholder="请输入组织名称" />
        </el-form-item>
        <el-form-item label="上级组织">
          <el-select v-model="form.parentId" clearable placeholder="无（顶级组织）" style="width: 100%">
            <el-option v-for="org in flatOrgs" :key="org.ID" :label="org.name" :value="org.ID" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="可选" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sortOrder" :min="0" :max="999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { Plus } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';

interface OrgItem {
  ID: number;
  name: string;
  parentId: number | null;
  description: string;
  sortOrder: number;
  children?: OrgItem[];
}

const loading = ref(false);
const submitting = ref(false);
const dialogVisible = ref(false);
const isEdit = ref(false);
const editingId = ref<number | null>(null);
const flatOrgs = ref<OrgItem[]>([]);

const form = ref({ name: '', parentId: null as number | null, description: '', sortOrder: 0 });

const treeData = computed(() => buildTree(flatOrgs.value));

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

function buildTree(list: OrgItem[]): OrgItem[] {
  const map = new Map<number, OrgItem>();
  const roots: OrgItem[] = [];
  list.forEach(item => {
    map.set(item.ID, { ...item, children: [] });
  });
  map.forEach(item => {
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children!.push(item);
    } else {
      roots.push(item);
    }
  });
  return roots;
}

async function fetchOrgs(): Promise<void> {
  loading.value = true;
  try {
    const res = await fetch('/api/organizations', { headers: getAuthHeaders() });
    const json = await res.json();
    flatOrgs.value = json.data || [];
  } catch {
    ElMessage.error('获取组织架构失败');
  } finally {
    loading.value = false;
  }
}

function openAddDialog(parent: OrgItem | null): void {
  isEdit.value = false;
  editingId.value = null;
  form.value = { name: '', parentId: parent ? parent.ID : null, description: '', sortOrder: 0 };
  dialogVisible.value = true;
}

function openEditDialog(org: OrgItem): void {
  isEdit.value = true;
  editingId.value = org.ID;
  form.value = { name: org.name, parentId: org.parentId, description: org.description || '', sortOrder: org.sortOrder || 0 };
  dialogVisible.value = true;
}

async function handleSubmit(): Promise<void> {
  if (!form.value.name.trim()) {
    ElMessage.warning('请输入组织名称');
    return;
  }
  submitting.value = true;
  try {
    const url = isEdit.value ? `/api/organizations/${editingId.value}` : '/api/organizations';
    const method = isEdit.value ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(form.value),
    });
    if (res.ok) {
      ElMessage.success(isEdit.value ? '更新成功' : '创建成功');
      dialogVisible.value = false;
      fetchOrgs();
    } else {
      const json = await res.json();
      ElMessage.error(json.error || '操作失败');
    }
  } catch {
    ElMessage.error('操作失败');
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(org: OrgItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除组织"${org.name}"吗？`, '删除确认', { type: 'warning' });
    const res = await fetch(`/api/organizations/${org.ID}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      ElMessage.success('删除成功');
      fetchOrgs();
    } else {
      const json = await res.json();
      ElMessage.error(json.error || '删除失败');
    }
  } catch {
    // 用户取消
  }
}

onMounted(() => {
  fetchOrgs();
});
</script>

<style scoped>
.org-structure {
  height: 100%;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding-right: 20px;
}
.tree-actions {
  margin-left: 16px;
}

@media (max-width: 767px) {
  .card-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .tree-node {
    padding-right: 8px;
  }
  .tree-actions {
    margin-left: 8px;
  }
}
</style>
