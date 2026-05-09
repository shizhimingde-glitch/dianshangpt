import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import request from '@/utils/request';

const STORAGE_KEY = 'local-settings';

interface NotificationSettings {
  autoSwitchToInfoCenter: boolean;
  soundEnabled: boolean;
  customSoundUrl: string;
  alertPopupEnabled: boolean;
}

const DEFAULTS: NotificationSettings = {
  autoSwitchToInfoCenter: true,
  soundEnabled: true,
  customSoundUrl: '/sounds/tts-reminder.wav',
  alertPopupEnabled: true,
};

function loadFromStorage(): NotificationSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULTS, ...parsed };
    }
  } catch {}
  return { ...DEFAULTS };
}

export const useLocalSettingsStore = defineStore('localSettings', () => {
  const saved = loadFromStorage();

  const autoSwitchToInfoCenter = ref(saved.autoSwitchToInfoCenter);
  const soundEnabled = ref(saved.soundEnabled);
  const customSoundUrl = ref(saved.customSoundUrl);
  const alertPopupEnabled = ref(saved.alertPopupEnabled);
  const loaded = ref(false);

  // 本地缓存同步
  function persistLocal() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      autoSwitchToInfoCenter: autoSwitchToInfoCenter.value,
      soundEnabled: soundEnabled.value,
      customSoundUrl: customSoundUrl.value,
      alertPopupEnabled: alertPopupEnabled.value,
    }));
  }

  // 从服务器加载设置
  async function loadFromServer(): Promise<void> {
    try {
      const res = await request.get<{ code: number; data: NotificationSettings }>('/notification-settings');
      const data = (res as any)?.data ?? res;
      if (data) {
        autoSwitchToInfoCenter.value = data.autoSwitchToInfoCenter ?? DEFAULTS.autoSwitchToInfoCenter;
        soundEnabled.value = data.soundEnabled ?? DEFAULTS.soundEnabled;
        customSoundUrl.value = data.customSoundUrl ?? DEFAULTS.customSoundUrl;
        alertPopupEnabled.value = data.alertPopupEnabled ?? DEFAULTS.alertPopupEnabled;
        persistLocal();
      }
    } catch {
      // 服务器不可达，使用本地缓存
    } finally {
      loaded.value = true;
    }
  }

  // 保存到服务器
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  function saveToServer(): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await request.post('/notification-settings', {
          autoSwitchToInfoCenter: autoSwitchToInfoCenter.value,
          soundEnabled: soundEnabled.value,
          customSoundUrl: customSoundUrl.value,
          alertPopupEnabled: alertPopupEnabled.value,
        });
      } catch {
        // 静默失败，本地已缓存
      }
    }, 500);
  }

  // 监听变化：同步写入本地缓存 + 防抖推送到服务器
  watch([autoSwitchToInfoCenter, soundEnabled, customSoundUrl, alertPopupEnabled], () => {
    persistLocal();
    if (loaded.value) saveToServer();
  }, { deep: true });

  return {
    autoSwitchToInfoCenter,
    soundEnabled,
    customSoundUrl,
    alertPopupEnabled,
    loaded,
    loadFromServer,
  };
});
