import { defineStore } from 'pinia';
import { ref } from 'vue';

const DEFAULT_THRESHOLD = 60;

export const useSettingsStore = defineStore('settings', () => {
  const thresholdMinutes = ref(DEFAULT_THRESHOLD);
  let loaded = false;

  async function loadThreshold() {
    try {
      const res = await fetch('/api/config/device-threshold');
      const json = await res.json();
      if (json.code === 200 && json.data) {
        thresholdMinutes.value = json.data.onlineThreshold ?? DEFAULT_THRESHOLD;
      }
      loaded = true;
    } catch {
      // 降级：使用默认值
    }
  }

  async function setThreshold(minutes: number) {
    const val = Math.max(1, Math.min(1440, minutes));
    thresholdMinutes.value = val;
    try {
      await fetch('/api/config/device-threshold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onlineThreshold: val }),
      });
    } catch {
      // ignore
    }
  }

  // 初始化时自动加载
  if (!loaded) {
    loadThreshold();
  }

  return { thresholdMinutes, setThreshold, loadThreshold };
});
