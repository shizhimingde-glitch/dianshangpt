<template>
  <div class="login-page">
    <!-- 动态背景 -->
    <div class="bg-layer">
      <div class="bg-circle c1"></div>
      <div class="bg-circle c2"></div>
      <div class="bg-circle c3"></div>
    </div>

    <div class="login-wrapper">
      <!-- 左侧品牌区 -->
      <div class="brand-side">
        <div class="brand-content">
          <div class="brand-icon">
            <el-icon :size="56"><Monitor /></el-icon>
          </div>
          <h1 class="brand-title">电商监控系统</h1>
          <p class="brand-desc">实时数据监控 · 智能预警分析 · 多店铺集中管理</p>
          <div class="brand-features">
            <div class="feature-item">
              <el-icon :size="18"><DataLine /></el-icon>
              <span>实时流量监控</span>
            </div>
            <div class="feature-item">
              <el-icon :size="18"><Bell /></el-icon>
              <span>智能预警推送</span>
            </div>
            <div class="feature-item">
              <el-icon :size="18"><Connection /></el-icon>
              <span>远程设备控制</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧登录区 -->
      <div class="form-side">
        <div class="form-content">
          <h2 class="form-title">欢迎登录</h2>
          <p class="form-subtitle">请输入您的账号信息</p>

          <el-form ref="formRef" :model="form" :rules="rules" size="large" @keyup.enter="handleLogin">
            <el-form-item prop="username">
              <el-input
                v-model="form.username"
                placeholder="请输入用户名"
                prefix-icon="User"
                clearable
              />
            </el-form-item>
            <el-form-item prop="password">
              <el-input
                v-model="form.password"
                type="password"
                placeholder="请输入密码"
                prefix-icon="Lock"
                show-password
                clearable
              />
            </el-form-item>

            <div class="form-options">
              <el-checkbox v-model="rememberPassword">记住密码</el-checkbox>
            </div>

            <el-form-item>
              <el-button
                type="primary"
                :loading="loading"
                class="login-btn"
                @click="handleLogin"
              >
                {{ loading ? '登录中...' : '登 录' }}
              </el-button>
            </el-form-item>
          </el-form>

          <div class="form-footer">
            <span class="footer-text">© 2026 电商监控系统 v1.0</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { ElMessage } from 'element-plus';
import { Monitor, DataLine, Bell, Connection } from '@element-plus/icons-vue';
import type { FormInstance, FormRules } from 'element-plus';
import { initSocket } from '@/utils/socket';
import { useLocalSettingsStore } from '@/stores/localSettings';

const REMEMBER_KEY = 'login-remember';

const router = useRouter();
const authStore = useAuthStore();
const formRef = ref<FormInstance>();
const loading = ref(false);
const rememberPassword = ref(false);

const form = reactive({
  username: '',
  password: '',
});

const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码长度至少为6位', trigger: 'blur' },
  ],
};

onMounted(() => {
  loadRemembered();
});

function loadRemembered(): void {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      form.username = saved.username || '';
      form.password = saved.password || '';
      rememberPassword.value = true;
    }
  } catch {
    // ignore
  }
}

function saveRemembered(): void {
  if (rememberPassword.value) {
    localStorage.setItem(REMEMBER_KEY, JSON.stringify({
      username: form.username,
      password: form.password,
    }));
  } else {
    localStorage.removeItem(REMEMBER_KEY);
  }
}

async function handleLogin(): Promise<void> {
  if (!formRef.value) return;

  await formRef.value.validate(async (valid) => {
    if (valid) {
      loading.value = true;
      try {
        const success = await authStore.login(form);
        if (success) {
          saveRemembered();
          // 登录成功后初始化 Socket 连接
          initSocket();
          // 从服务器加载通知设置
          const localSettings = useLocalSettingsStore();
          localSettings.loadFromServer();
          router.push('/');
        }
      } catch {
        // 错误已由 request.ts 拦截器处理
      } finally {
        loading.value = false;
      }
    }
  });
}
</script>

<style scoped>
.login-page {
  height: 100vh;
  width: 100vw;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0f172a;
  overflow: hidden;
  position: relative;
}

/* 动态背景圆 */
.bg-layer {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.bg-circle {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.35;
  animation: float 8s ease-in-out infinite;
}

.c1 {
  width: 600px;
  height: 600px;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  top: -15%;
  left: -10%;
  animation-delay: 0s;
}

.c2 {
  width: 500px;
  height: 500px;
  background: linear-gradient(135deg, #3b82f6, #06b6d4);
  bottom: -20%;
  right: -8%;
  animation-delay: -3s;
}

.c3 {
  width: 350px;
  height: 350px;
  background: linear-gradient(135deg, #ec4899, #f43f5e);
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  animation-delay: -5s;
}

@keyframes float {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-30px) scale(1.05); }
}

/* 登录卡片容器 */
.login-wrapper {
  display: flex;
  width: 860px;
  min-height: 480px;
  background: rgba(30, 41, 59, 0.65);
  backdrop-filter: blur(24px) saturate(1.4);
  border-radius: 20px;
  border: 1px solid rgba(148, 163, 184, 0.15);
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.4);
  overflow: hidden;
  position: relative;
  z-index: 1;
}

/* 左侧品牌区 */
.brand-side {
  flex: 1;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.25), rgba(139, 92, 246, 0.2));
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
  border-right: 1px solid rgba(148, 163, 184, 0.1);
}

.brand-content {
  text-align: center;
  color: #e2e8f0;
}

.brand-icon {
  width: 90px;
  height: 90px;
  margin: 0 auto 20px;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  border-radius: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  box-shadow: 0 8px 24px rgba(99, 102, 241, 0.35);
}

.brand-title {
  font-size: 24px;
  font-weight: 700;
  margin: 0 0 10px;
  background: linear-gradient(to right, #c7d2fe, #e0e7ff);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.brand-desc {
  font-size: 13px;
  color: #94a3b8;
  margin: 0 0 28px;
  line-height: 1.6;
}

.brand-features {
  display: flex;
  flex-direction: column;
  gap: 14px;
  text-align: left;
  margin: 0 auto;
  max-width: 180px;
}

.feature-item {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: #cbd5e1;
}

.feature-item .el-icon {
  color: #818cf8;
}

/* 右侧表单区 */
.form-side {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.form-content {
  width: 100%;
  max-width: 320px;
}

.form-title {
  font-size: 26px;
  font-weight: 700;
  color: #f1f5f9;
  margin: 0 0 6px;
}

.form-subtitle {
  font-size: 14px;
  color: #64748b;
  margin: 0 0 30px;
}

/* 表单输入框深色主题 */
.form-side :deep(.el-input__wrapper) {
  background: rgba(51, 65, 85, 0.6);
  border: 1px solid rgba(148, 163, 184, 0.15);
  box-shadow: none;
  border-radius: 10px;
  height: 44px;
  transition: all 0.25s;
}

.form-side :deep(.el-input__wrapper:hover) {
  border-color: rgba(99, 102, 241, 0.4);
}

.form-side :deep(.el-input__wrapper.is-focus) {
  border-color: #6366f1;
  box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15);
}

.form-side :deep(.el-input__inner) {
  color: #e2e8f0;
}

.form-side :deep(.el-input__inner::placeholder) {
  color: #64748b;
}

.form-side :deep(.el-input__prefix .el-icon) {
  color: #94a3b8;
}

.form-side :deep(.el-form-item__error) {
  color: #f87171;
}

/* 记住密码行 */
.form-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 22px;
}

.form-options :deep(.el-checkbox__label) {
  color: #94a3b8;
  font-size: 13px;
}

.form-options :deep(.el-checkbox__inner) {
  background: rgba(51, 65, 85, 0.6);
  border-color: rgba(148, 163, 184, 0.25);
}

.form-options :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: #6366f1;
  border-color: #6366f1;
}

/* 登录按钮 */
.login-btn {
  width: 100%;
  height: 44px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 4px;
  border-radius: 10px;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  border: none;
  box-shadow: 0 4px 16px rgba(99, 102, 241, 0.35);
  transition: all 0.3s;
}

.login-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 24px rgba(99, 102, 241, 0.5);
}

.login-btn:active {
  transform: translateY(0);
}

/* 底部信息 */
.form-footer {
  text-align: center;
  margin-top: 28px;
}

.footer-text {
  font-size: 12px;
  color: #475569;
}

/* 响应式：小屏隐藏左侧 */
@media (max-width: 768px) {
  .login-wrapper {
    width: 92%;
    min-height: auto;
  }
  .brand-side {
    display: none;
  }
}
</style>
