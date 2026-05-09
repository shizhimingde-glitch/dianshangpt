import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { Alert } from '@/api';
import { ElMessage } from 'element-plus';
import { useLocalSettingsStore } from '@/stores/localSettings';

/** 新预警弹窗数据 */
export interface NewEventAlertData {
  title: string;
  message: string;
  shopName: string;
  productName: string;
  exposure?: number;
  remark: string;
  eventId?: number;
  timestamp: string;
}

export const useAlertStore = defineStore('alert', () => {
  const alerts = ref<Alert[]>([]);
  const showAlertModal = ref(false);
  const currentAlert = ref<Alert | null>(null);
  const audio = ref<HTMLAudioElement | null>(null);

  // 新预警弹窗状态
  const showEventPopup = ref(false);
  const currentEventAlert = ref<NewEventAlertData | null>(null);

  const unreadCount = computed(() => alerts.value.filter((a) => !a.read).length);

  function addAlert(alert: Alert): void {
    alerts.value.unshift(alert);
    currentAlert.value = alert;
    showAlertModal.value = true;
    playAlertSound();
    ElMessage.warning({
      message: alert.title,
      duration: 5000,
    });
  }

  /** 显示新预警事件弹窗（由 db:changed:处理事件 INSERT 触发） */
  function showNewEventAlert(data: NewEventAlertData): void {
    currentEventAlert.value = data;
    showEventPopup.value = true;
  }

  function closeEventPopup(): void {
    showEventPopup.value = false;
    currentEventAlert.value = null;
  }

  function markAsRead(id: string): void {
    const alert = alerts.value.find((a) => a.id === id);
    if (alert) {
      alert.read = true;
    }
  }

  function markAllAsRead(): void {
    alerts.value.forEach((a) => (a.read = true));
  }

  function deleteAlert(id: string): void {
    const index = alerts.value.findIndex((a) => a.id === id);
    if (index > -1) {
      alerts.value.splice(index, 1);
    }
  }

  function clearAll(): void {
    alerts.value = [];
  }

  function closeModal(): void {
    showAlertModal.value = false;
    currentAlert.value = null;
  }

  /** 使用 Web Audio API 生成蜂鸣声作为回退 */
  function playBeepFallback(): void {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const freqs = [880, 1100, 880];
      const beepDur = 0.12;
      const pauseDur = 0.08;
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.value = 0.3;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const start = ctx.currentTime + i * (beepDur + pauseDur);
        osc.start(start);
        osc.stop(start + beepDur);
      });
    } catch {
      // Web Audio API 也不可用，静默失败
    }
  }

  /** 使用 TTS 语音播报 */
  function playTTS(): void {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      playBeepFallback();
      return;
    }
    const utterance = new SpeechSynthesisUtterance('你有一条代办消息，请及时处理。');
    utterance.lang = 'zh-CN';
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  function playAlertSound(): void {
    const localSettings = useLocalSettingsStore();
    if (!localSettings.soundEnabled) return;

    const soundUrl = localSettings.customSoundUrl || '/sounds/tts-reminder.wav';

    // TTS 语音播报模式
    if (soundUrl === '__tts__') {
      playTTS();
      return;
    }

    if (!audio.value || audio.value.src !== new URL(soundUrl, window.location.origin).href) {
      audio.value = new Audio(soundUrl);
    }
    audio.value.loop = true;
    audio.value.currentTime = 0;
    audio.value.play().catch(() => {
      // 文件播放失败时，使用 Web Audio API 生成蜂鸣声
      playBeepFallback();
    });
  }

  function setAlerts(newAlerts: Alert[]): void {
    alerts.value = newAlerts;
  }

  function stopAlertSound(): void {
    if (audio.value) {
      audio.value.pause();
      audio.value.currentTime = 0;
      audio.value.loop = false;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }

  return {
    alerts,
    showAlertModal,
    currentAlert,
    showEventPopup,
    currentEventAlert,
    unreadCount,
    addAlert,
    showNewEventAlert,
    closeEventPopup,
    markAsRead,
    markAllAsRead,
    deleteAlert,
    clearAll,
    closeModal,
    setAlerts,
    playAlertSound,
    stopAlertSound,
  };
});
