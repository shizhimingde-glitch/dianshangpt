<template>
  <div class="user-management">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>用户管理</span>
          <el-button type="primary" size="small" @click="showRegisterDialog = true">
            <el-icon><Plus /></el-icon>
            新增用户
          </el-button>
        </div>
      </template>

      <el-table v-loading="loading" :data="users" stripe border size="small">
        <el-table-column prop="ID" label="ID" width="70" align="center" />
        <el-table-column prop="username" label="用户名" min-width="120" align="center" />
        <el-table-column prop="email" label="邮箱" min-width="160" align="center">
          <template #default="{ row }">{{ row.email || '-' }}</template>
        </el-table-column>
        <el-table-column prop="role" label="角色" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="row.role === 'admin' ? 'danger' : 'info'" size="small">
              {{ row.role === 'admin' ? '管理员' : '普通用户' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="orgName" label="所属组织" min-width="120" align="center">
          <template #default="{ row }">{{ getOrgName(row.organizationId) }}</template>
        </el-table-column>
        <el-table-column prop="FGC_CreateDate" label="注册时间" width="160" align="center">
          <template #default="{ row }">{{ formatTime(row.FGC_CreateDate) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEditDialog(row)">编辑</el-button>
            <el-button link type="danger" size="small" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新增用户弹窗 -->
    <el-dialog v-model="showRegisterDialog" title="新增用户" width="460px" destroy-on-close>
      <el-form label-width="80px">
        <el-form-item label="用户名">
          <el-input v-model="registerForm.username" placeholder="请输入用户名" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="registerForm.password" type="password" placeholder="请输入密码" show-password />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="registerForm.email" placeholder="可选" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="registerForm.role" style="width: 100%">
            <el-option label="普通用户" value="user" />
            <el-option label="管理员" value="admin" />
          </el-select>
        </el-form-item>
        <el-form-item label="所属组织">
          <el-select v-model="registerForm.organizationId" clearable placeholder="可选" style="width: 100%">
            <el-option v-for="org in organizations" :key="org.ID" :label="org.name" :value="org.ID" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showRegisterDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleRegister">确认</el-button>
      </template>
    </el-dialog>

    <!-- 编辑用户弹窗 -->
    <el-dialog v-model="showEditDialog" title="编辑用户" width="460px" destroy-on-close>
      <el-form label-width="80px">
        <el-form-item label="用户名">
          <el-input :model-value="editForm.username" disabled />
        </el-form-item>
        <el-form-item label="新密码">
          <el-input v-model="editForm.password" type="password" placeholder="留空不修改" show-password />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="editForm.email" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="editForm.role" style="width: 100%">
            <el-option label="普通用户" value="user" />
            <el-option label="管理员" value="admin" />
          </el-select>
        </el-form-item>
        <el-form-item label="所属组织">
          <el-select v-model="editForm.organizationId" clearable placeholder="可选" style="width: 100%">
            <el-option v-for="org in organizations" :key="org.ID" :label="org.name" :value="org.ID" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleEditSubmit">确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { Plus } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';

interface UserItem {
  ID: number;
  username: string;
  email: string;
  role: string;
  organizationId: number | null;
  FGC_CreateDate: string;
}

interface OrgItem {
  ID: number;
  name: string;
}

const loading = ref(false);
const submitting = ref(false);
const users = ref<UserItem[]>([]);
const organizations = ref<OrgItem[]>([]);
const showRegisterDialog = ref(false);
const showEditDialog = ref(false);
const editingUserId = ref<number | null>(null);

const registerForm = ref({ username: '', password: '', email: '', role: 'user', organizationId: null as number | null });
const editForm = ref({ username: '', password: '', email: '', role: 'user', organizationId: null as number | null });

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
}

function getOrgName(orgId: number | null): string {
  if (!orgId) return '-';
  const org = organizations.value.find(o => o.ID === orgId);
  return org ? org.name : '-';
}

function formatTime(val: string | undefined): string {
  if (!val) return '-';
  try {
    return new Date(val).toLocaleString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return '-'; }
}

async function fetchUsers(): Promise<void> {
  loading.value = true;
  try {
    const res = await fetch('/api/users', { headers: getAuthHeaders() });
    const json = await res.json();
    users.value = json.data || [];
  } catch {
    ElMessage.error('获取用户列表失败');
  } finally {
    loading.value = false;
  }
}

async function fetchOrganizations(): Promise<void> {
  try {
    const res = await fetch('/api/organizations', { headers: getAuthHeaders() });
    const json = await res.json();
    organizations.value = json.data || [];
  } catch {
    // silent
  }
}

async function handleRegister(): Promise<void> {
  if (!registerForm.value.username || !registerForm.value.password) {
    ElMessage.warning('请填写用户名和密码');
    return;
  }
  submitting.value = true;
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(registerForm.value),
    });
    const json = await res.json();
    if (res.ok) {
      ElMessage.success('注册成功');
      showRegisterDialog.value = false;
      registerForm.value = { username: '', password: '', email: '', role: 'user', organizationId: null };
      fetchUsers();
    } else {
      ElMessage.error(json.error || '注册失败');
    }
  } catch {
    ElMessage.error('操作失败');
  } finally {
    submitting.value = false;
  }
}

function openEditDialog(user: UserItem): void {
  editingUserId.value = user.ID;
  editForm.value = {
    username: user.username,
    password: '',
    email: user.email || '',
    role: user.role || 'user',
    organizationId: user.organizationId,
  };
  showEditDialog.value = true;
}

async function handleEditSubmit(): Promise<void> {
  if (!editingUserId.value) return;
  submitting.value = true;
  try {
    const body: any = {
      email: editForm.value.email,
      role: editForm.value.role,
      organizationId: editForm.value.organizationId,
    };
    if (editForm.value.password) body.password = editForm.value.password;
    const res = await fetch(`/api/users/${editingUserId.value}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(body),
    });
    if (res.ok) {
      ElMessage.success('更新成功');
      showEditDialog.value = false;
      fetchUsers();
    } else {
      const json = await res.json();
      ElMessage.error(json.error || '更新失败');
    }
  } catch {
    ElMessage.error('操作失败');
  } finally {
    submitting.value = false;
  }
}

async function handleDelete(user: UserItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定要删除用户"${user.username}"吗？`, '删除确认', {
      type: 'warning',
    });
    const res = await fetch(`/api/users/${user.ID}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      ElMessage.success('删除成功');
      fetchUsers();
    } else {
      const json = await res.json();
      ElMessage.error(json.error || '删除失败');
    }
  } catch {
    // 用户取消
  }
}

onMounted(() => {
  fetchUsers();
  fetchOrganizations();
});
</script>

<style scoped>
.user-management {
  height: 100%;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

@media (max-width: 767px) {
  .card-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
}
</style>
