<template>
  <el-menu
    :default-active="activeIndex"
    class="side-nav"
    background-color="#304156"
    text-color="#bfcbd9"
    active-text-color="#409eff"
    :router="true"
    :collapse="collapsed"
  >
    <div class="logo">
      <h2 v-if="!collapsed">电商监控系统</h2>
      <el-icon v-else :size="24" color="#fff"><Monitor /></el-icon>
    </div>
    <el-menu-item index="/information">
      <el-icon><Message /></el-icon>
      <el-badge :value="unprocessedEventCount" :max="99" :hidden="unprocessedEventCount === 0" class="nav-badge">
        <span>信息处理中心</span>
      </el-badge>
    </el-menu-item>
    <el-menu-item index="/auto-listing">
      <el-icon><Sell /></el-icon>
      <span>自动上架</span>
    </el-menu-item>
    <el-menu-item index="/devices">
      <el-icon><Monitor /></el-icon>
      <el-badge :value="offlineStoreCount" :max="99" :hidden="offlineStoreCount === 0" class="nav-badge">
        <span>设备总览</span>
      </el-badge>
    </el-menu-item>
    <el-menu-item index="/product">
      <el-icon><Goods /></el-icon>
      <span>商品列表</span>
    </el-menu-item>
    <el-menu-item index="/history">
      <el-icon><Clock /></el-icon>
      <span>历史记录</span>
    </el-menu-item>
    <el-menu-item index="/config">
      <el-icon><Setting /></el-icon>
      <span>系统设置</span>
    </el-menu-item>
    <el-menu-item v-if="isAdmin" index="/users">
      <el-icon><User /></el-icon>
      <span>用户管理</span>
    </el-menu-item>
    <el-menu-item v-if="isAdmin" index="/organizations">
      <el-icon><OfficeBuilding /></el-icon>
      <span>组织架构</span>
    </el-menu-item>
    <div class="version-info" v-if="!collapsed">
      <span>v{{ serverVersion }}</span>
    </div>
  </el-menu>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { Message, Sell, Monitor, Goods, Files, Clock, Setting, User, OfficeBuilding } from '@element-plus/icons-vue';
import { api } from '@/api';
import { onDbChanged } from '@/utils/socket';
import { useSettingsStore } from '@/stores/settings';
import { useAuthStore } from '@/stores/auth';
import { storeToRefs } from 'pinia';

const route = useRoute();
const activeIndex = computed(() => route.path);

const props = defineProps<{ collapsed?: boolean }>();

const authStore = useAuthStore();
const isAdmin = computed(() => authStore.userInfo?.role === 'admin');

const settingsStore = useSettingsStore();
const { thresholdMinutes } = storeToRefs(settingsStore);

const offlineStoreCount = ref(0);
const unprocessedEventCount = ref(0);
const serverVersion = ref('');
let unsubscribe: (() => void) | null = null;
let unsubscribeEvents: (() => void) | null = null;
let unsubscribeComputers: (() => void) | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;

async function fetchOfflineCount(): Promise<void> {
  try {
    const res = await api.getStoreList();
    const stores: any[] = Array.isArray(res) ? res : (res as any).data || [];
    const now = Date.now();
    const threshold = thresholdMinutes.value * 60 * 1000;
    offlineStoreCount.value = stores.filter(s => {
      if (!s.巡检时间) return true;
      return now - new Date(s.巡检时间).getTime() >= threshold;
    }).length;
  } catch {
    // 静默失败
  }
}

async function fetchUnprocessedCount(): Promise<void> {
  try {
    const token = localStorage.getItem('token');
    const res = await fetch('/api/events', {
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
    });
    const result = await res.json();
    const events: any[] = result.data || result || [];
    unprocessedEventCount.value = Array.isArray(events) ? events.length : 0;
  } catch {
    // 静默失败
  }
}

async function fetchServerVersion(): Promise<void> {
  try {
    const res = await fetch('/api/health');
    const result = await res.json();
    if (result?.data?.version) {
      serverVersion.value = result.data.version;
    }
  } catch {
    // 静默失败
  }
}

onMounted(() => {
  fetchOfflineCount();
  fetchUnprocessedCount();
  fetchServerVersion();
  unsubscribe = onDbChanged('自动化店铺列表', () => {
    fetchOfflineCount();
  });
  unsubscribeComputers = onDbChanged('自动化电脑列表', () => {
    fetchOfflineCount();
  });
  unsubscribeEvents = onDbChanged('处理事件', () => {
    fetchUnprocessedCount();
  });
  // 监听信息处理中心处理事件后的即时刷新通知
  window.addEventListener('badge-refresh', fetchUnprocessedCount);
  // 降级轮询：每3秒自动刷新角标（有socket实时+badge-refresh即时刷新做保障）
  fallbackTimer = setInterval(() => {
    fetchOfflineCount();
    fetchUnprocessedCount();
  }, 3000);
});

onUnmounted(() => {
  if (unsubscribe) { unsubscribe(); unsubscribe = null; }
  if (unsubscribeEvents) { unsubscribeEvents(); unsubscribeEvents = null; }
  if (unsubscribeComputers) { unsubscribeComputers(); unsubscribeComputers = null; }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
  window.removeEventListener('badge-refresh', fetchUnprocessedCount);
});
</script>

<style scoped>
.side-nav {
  height: 100%;
  border-right: none;
  transition: width 0.3s;
}

.side-nav:not(.el-menu--collapse) {
  width: 200px;
}

.logo {
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #2b3a4a;
}

.logo h2 {
  color: #fff;
  font-size: 16px;
  margin: 0;
  white-space: nowrap;
}

.el-menu-item {
  height: 50px;
  line-height: 50px;
}

.el-menu-item:hover {
  background-color: #263445 !important;
}

.nav-badge {
  line-height: normal;
}

.nav-badge :deep(.el-badge__content) {
  font-size: 11px;
  padding: 0 5px;
  height: 18px;
  line-height: 18px;
  border-radius: 9px;
  top: -4px;
  right: -4px;
}

.version-info {
  position: absolute;
  bottom: 8px;
  left: 0;
  right: 0;
  text-align: center;
  color: #5a6d82;
  font-size: 12px;
  pointer-events: none;
}
</style>
