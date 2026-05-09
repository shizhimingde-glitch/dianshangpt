<template>
  <div class="top-bar">
    <div class="left">
      <el-icon class="collapse-btn" :size="20" @click="$emit('toggle-side')">
        <Fold v-if="!collapsed" /><Expand v-else />
      </el-icon>
      <el-breadcrumb separator="/" class="breadcrumb-nav">
        <el-breadcrumb-item :to="{ path: '/' }">首页</el-breadcrumb-item>
        <el-breadcrumb-item v-if="route.path !== '/'">{{ currentTitle }}</el-breadcrumb-item>
      </el-breadcrumb>
    </div>
    <div class="right">
      <div class="sync-status">
        <el-tag :type="syncStatusType" size="small">
          {{ syncStatusText }}
        </el-tag>
        <el-tag :type="monitorStore.dbConnected ? 'success' : 'danger'" size="small">
          {{ monitorStore.dbConnected ? '数据库正常' : '数据库未连接' }}
        </el-tag>
        <span v-if="monitorStore.syncStatus.lastSyncTime" class="sync-time">
          最后同步: {{ monitorStore.syncStatus.lastSyncTime }}
        </span>
      </div>
      <el-badge :value="alertStore.unreadCount" :hidden="alertStore.unreadCount === 0" :max="99">
        <el-button circle @click="goToInformation">
          <el-icon><Bell /></el-icon>
        </el-button>
      </el-badge>
      <div class="user-info">
        <el-dropdown @command="handleCommand">
          <span class="user-dropdown">
            <el-avatar :size="32" src="https://cube.elemecdn.com/0/88/03b0d39583f48206768a7534e55bcpng.png" />
            <span class="username">{{ authStore.userInfo?.nickname || authStore.userInfo?.username || '用户' }}</span>
            <el-icon><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="profile">个人中心</el-dropdown-item>
              <el-dropdown-item command="settings">设置</el-dropdown-item>
              <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>

    <!-- 个性化设置弹窗 -->
    <el-dialog v-model="settingsDialogVisible" title="通知与提醒设置" width="520px" class="responsive-dialog" destroy-on-close>
      <el-form label-width="140px">
        <el-divider content-position="left">页面行为</el-divider>
        <el-form-item label="新预警自动切换页面">
          <el-switch v-model="localSettings.autoSwitchToInfoCenter" />
          <span style="margin-left: 8px; color: #909399; font-size: 12px;">新预警时自动跳转到信息处理中心</span>
        </el-form-item>
        <el-form-item label="新预警弹窗提醒">
          <el-switch v-model="localSettings.alertPopupEnabled" />
          <span style="margin-left: 8px; color: #909399; font-size: 12px;">收到新预警时弹出预警处理窗口</span>
        </el-form-item>

        <el-divider content-position="left">声音提醒</el-divider>
        <el-form-item label="声音提醒">
          <el-switch v-model="localSettings.soundEnabled" />
        </el-form-item>
        <el-form-item label="提醒音效" v-if="localSettings.soundEnabled">
          <el-select v-model="localSettings.customSoundUrl" placeholder="选择音效" style="width: 100%">
            <el-option-group label="预设铃声">
              <el-option label="📢 叮咚提示（默认）" value="/sounds/tts-reminder.wav" />
              <el-option label="🔔 经典三连响" value="/sounds/classic-beep.wav" />
              <el-option label="📻 对讲机双音" value="/sounds/walkie-talkie.wav" />
              <el-option label="🚨 警报渐强" value="/sounds/rising-alarm.wav" />
              <el-option label="⚡ 急促连响" value="/sounds/urgent-beeps.wav" />
              <el-option label="🎵 柔和琴声" value="/sounds/gentle-chime.wav" />
            </el-option-group>
            <el-option-group label="语音播报">
              <el-option label="🗣️ 语音：你有一条代办消息，请及时处理" value="__tts__" />
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item v-if="localSettings.soundEnabled">
          <el-button size="small" @click="testSound">
            <el-icon><VideoPlay /></el-icon>
            试听音效
          </el-button>
          <el-upload
            style="display: inline-block; margin-left: 8px;"
            :show-file-list="false"
            :before-upload="handleSoundUpload"
            accept="audio/*"
          >
            <el-button size="small" type="primary">上传自定义音效</el-button>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="settingsDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Bell, ArrowDown, VideoPlay, Fold, Expand } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth';
import { useAlertStore } from '@/stores/alert';
import { useMonitorStore } from '@/stores/monitor';
import { useLocalSettingsStore } from '@/stores/localSettings';

defineProps<{ collapsed?: boolean }>();
defineEmits(['toggle-side']);

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const alertStore = useAlertStore();
const monitorStore = useMonitorStore();
const localSettings = useLocalSettingsStore();

const settingsDialogVisible = ref(false);

const menuTitles: Record<string, string> = {
  '/information': '信息处理中心',
  '/auto-listing': '自动上架',
  '/devices': '设备总览',
  '/computer': '电脑列表',
  '/store': '店铺列表',
  '/product': '商品列表',
  '/history': '历史记录',
  '/config': '系统设置',
};

const currentTitle = computed(() => menuTitles[route.path] || '');

const syncStatusType = computed(() => {
  switch (monitorStore.syncStatus.status) {
    case 'connected':
      return 'success';
    case 'syncing':
      return 'warning';
    case 'disconnected':
    case 'error':
      return 'danger';
    default:
      return 'info';
  }
});

const syncStatusText = computed(() => {
  switch (monitorStore.syncStatus.status) {
    case 'connected':
      return '已连接';
    case 'syncing':
      return '同步中...';
    case 'disconnected':
      return '已断开';
    case 'error':
      return '连接失败';
    default:
      return '连接中...';
  }
});

function goToInformation(): void {
  router.push('/information');
}

function handleCommand(command: string): void {
  switch (command) {
    case 'logout':
      authStore.logout();
      break;
    case 'profile':
      ElMessage.info('个人中心功能开发中');
      break;
    case 'settings':
      settingsDialogVisible.value = true;
      break;
  }
}

function handleSoundUpload(file: File): boolean {
  const url = URL.createObjectURL(file);
  localSettings.customSoundUrl = url;
  ElMessage.success('已设置自定义音效');
  return false; // 阻止默认上传
}

function testSound(): void {
  const url = localSettings.customSoundUrl || '/sounds/tts-reminder.wav';
  if (url === '__tts__') {
    // TTS 试听
    if ('speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance('你有一条代办消息，请及时处理');
      utter.lang = 'zh-CN';
      utter.rate = 1;
      window.speechSynthesis.speak(utter);
    } else {
      ElMessage.warning('当前浏览器不支持语音播报');
    }
    return;
  }
  const audio = new Audio(url);
  audio.play().catch(() => {
    ElMessage.warning('音效播放失败，请尝试其他铃声');
  });
}
</script>

<style scoped>
.top-bar {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.collapse-btn {
  cursor: pointer;
  color: #606266;
  flex-shrink: 0;
}

.collapse-btn:hover {
  color: #409eff;
}

.right {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-shrink: 0;
}

.sync-status {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sync-time {
  font-size: 12px;
  color: #909399;
}

.user-info {
  margin-left: 10px;
}

.user-dropdown {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.username {
  font-size: 14px;
  color: #303133;
}

@media (max-width: 767px) {
  .right {
    gap: 10px;
  }
  .sync-status {
    display: none;
  }
  .breadcrumb-nav {
    display: none;
  }
  .username {
    display: none;
  }
  .user-info {
    margin-left: 0;
  }
}

@media (max-width: 1024px) {
  .sync-time {
    display: none;
  }
}
</style>
