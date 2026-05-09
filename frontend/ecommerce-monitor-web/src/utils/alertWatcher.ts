/**
 * 全局预警轮询器 —— 独立于 Socket，通过 HTTP 轮询检测新预警事件
 * 即使 WebSocket 完全不工作，也能弹窗 + 声音 + 切页
 */
import { h } from 'vue';
import { ElNotification } from 'element-plus';
import { useAlertStore } from '@/stores/alert';

/** 恢复页面标题到正常状态 */
export function restorePageTitle(): void {
  document.title = '电商监控系统';
}

let pollTimer: ReturnType<typeof setInterval> | null = null;
let knownIds: Set<number> = new Set();
let router: any = null;
let initialized = false;

/** 外部标记某个事件 ID 已经处理（socket触发时调用，避免 HTTP 轮询重复弹窗） */
export function markAlertSeen(id: number): void {
  knownIds.add(id);
}

export function setAlertWatcherRouter(r: any): void {
  router = r;
}

export function startAlertWatcher(): void {
  if (pollTimer) return;

  // 首次加载：获取当前已有事件 ID，避免旧事件触发弹窗
  fetchLatestEvents(true);

  pollTimer = setInterval(() => {
    fetchLatestEvents(false);
  }, 5000);
}

export function stopAlertWatcher(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  knownIds.clear();
  initialized = false;
}

async function fetchLatestEvents(isInit: boolean): Promise<void> {
  try {
    const token = localStorage.getItem('token');
    if (!token) return;

    const res = await fetch('/api/events?page=1&limit=10', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;

    const json = await res.json();
    const rows: any[] = Array.isArray(json.data) ? json.data : [];

    if (isInit) {
      // 初始化阶段：只记录 ID，不触发弹窗
      rows.forEach(r => { if (r.ID) knownIds.add(r.ID); });
      initialized = true;
      return;
    }

    if (!initialized) return;

    // 检测新事件
    const doneStatuses = ['已刷单', '待观察', '已放弃', '知道了', '已处理'];
    for (const row of rows) {
      if (!row.ID || knownIds.has(row.ID)) continue;
      knownIds.add(row.ID);

      // 跳过已处理的事件
      if (doneStatuses.includes(row.状态)) continue;

      // 发现新的待处理事件 → 触发弹窗 + 声音 + 切页
      triggerAlert(row);
    }
  } catch {
    // 静默失败
  }
}

function triggerAlert(d: any): void {
  const shopName = d.店铺名称 || '未知店铺';
  const productName = d.名称 || '未知商品';
  const exposure = d.曝光量 ?? '-';
  const isLevel2 = d.备注 === '重点关注';

  // 修改网页标题指示流量通知到达
  document.title = `📈 新流量通知!`;

  // 1. 播放声音
  try { useAlertStore().playAlertSound(); } catch (e) { console.error('[alertWatcher] 声音失败:', e); }

  // 2. 自动切换到信息处理中心
  try {
    const currentPath = router?.currentRoute?.value?.path;
    if (currentPath && currentPath !== '/information' && currentPath !== '/login') {
      router.push('/information');
    }
  } catch (e) { console.error('[alertWatcher] 切换页面失败:', e); }

  // 3. 直接派发事件，让 InformationCenter 打开处理弹窗（支持多条累积标签页）
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('auto-open-handle-dialog', { detail: d }));
  }, 300);

  // 4. 角落通知
  try {
    ElNotification({
      title: isLevel2 ? '🔥 流量飙升' : '📈 流量关注',
      message: h('div', {}, [
        h('div', {}, `店铺: ${shopName}`),
        h('div', {}, `商品: ${productName}`),
        h('div', {}, `曝光量: ${exposure}`),
      ]),
      type: isLevel2 ? 'success' : 'info',
      duration: 15000,
      position: 'top-right',
    });
  } catch (e) { console.error('[alertWatcher] 通知失败:', e); }
}
