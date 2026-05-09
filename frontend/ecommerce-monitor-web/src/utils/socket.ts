import { io, Socket } from 'socket.io-client';
import { h } from 'vue';
import { useAlertStore } from '@/stores/alert';
import { useMonitorStore } from '@/stores/monitor';
import { ElNotification } from 'element-plus';
import { markAlertSeen } from '@/utils/alertWatcher';

let socket: Socket | null = null;
let router: any = null;
let healthTimer: ReturnType<typeof setInterval> | null = null;
let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

// 延迟监听器队列：在 socket 未就绪时缓存，socket 就绪后自动注册
const pendingListeners: { event: string; callback: (...args: any[]) => void }[] = [];

/** 设置路由实例，供自动页面切换使用 */
export function setRouter(r: any): void {
  router = r;
}

export function initSocket(url: string = import.meta.env.VITE_SOCKET_URL || window.location.origin): Socket {
  // 如果已存在 socket（不管是否连接），直接返回，避免重复创建
  if (socket) {
    return socket;
  }

  socket = io(url, {
    transports: ['polling'],
    upgrade: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    console.log('Socket.IO 连接成功');
    // 连接成功，清除断连延迟计时器
    if (disconnectTimer) { clearTimeout(disconnectTimer); disconnectTimer = null; }
    const monitorStore = useMonitorStore();
    monitorStore.updateSyncStatus({ status: 'connected', lastSyncTime: new Date().toLocaleTimeString('zh-CN', { hour12: false }) });
    // 连接/重连时都会收到服务器推送的 db-status，无需额外请求
  });

  socket.on('reconnect', () => {
    console.log('Socket.IO 重连成功');
    if (disconnectTimer) { clearTimeout(disconnectTimer); disconnectTimer = null; }
    const monitorStore = useMonitorStore();
    monitorStore.updateSyncStatus({ status: 'connected', lastSyncTime: new Date().toLocaleTimeString('zh-CN', { hour12: false }) });
  });

  socket.on('disconnect', () => {
    console.log('Socket.IO 连接断开');
    // 延迟 10 秒再更新状态，避免短暂断连导致 UI 闪烁
    // 如果在 10 秒内重连成功，connect 事件会清除此计时器
    if (!disconnectTimer) {
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        const monitorStore = useMonitorStore();
        if (!socket?.connected) {
          monitorStore.updateSyncStatus({ status: 'disconnected' });
        }
      }, 10000);
    }
  });

  socket.on('connect_error', (error) => {
    console.warn('Socket.IO 连接错误 (重连中...):', error.message);
    // 不立即更新状态为 error，Socket.IO 自动重连机制会处理
    // 只有持续断连超过 10 秒（由 disconnect 延迟处理）才会显示断开状态
  });

  socket.on('alert', (data) => {
    const alertStore = useAlertStore();
    alertStore.addAlert(data);
  });

  socket.on('computer-update', (data) => {
    const monitorStore = useMonitorStore();
    monitorStore.updateComputerList(data);
  });

  socket.on('store-update', (data) => {
    const monitorStore = useMonitorStore();
    monitorStore.updateStoreList(data);
  });

  socket.on('product-update', (data) => {
    const monitorStore = useMonitorStore();
    monitorStore.updateProductList(data);
  });

  socket.on('sync-status', (data) => {
    const monitorStore = useMonitorStore();
    monitorStore.updateSyncStatus(data);
  });

  socket.on('db-status', (data: { connected: boolean }) => {
    const monitorStore = useMonitorStore();
    monitorStore.updateDbStatus(data.connected);
  });

  // ====== 全局监听：新预警事件 → 直接打开处理弹窗 + 声音 ======
  socket.on('db:changed:处理事件', (data: any) => {
    console.log('[预警] socket事件到达:', JSON.stringify(data).substring(0, 300));

    // 处理 DELETE/UPDATE 类型：通知前端移除已归档的事件
    if (data && data.type && data.type !== 'INSERT') {
      const d = data.data || {};
      if (d.ID) {
        window.dispatchEvent(new CustomEvent('remove-pending-alert', { detail: { id: d.ID, type: data.type } }));
      }
      return;
    }

    // 只对 INSERT 类型触发
    if (!(data && data.type === 'INSERT')) {
      console.log('[预警] 非INSERT类型，已忽略');
      return;
    }

    const d = data.data || {};

    // 标记到 alertWatcher 的已知列表，防止 HTTP 轮询重复触发
    if (d.ID) markAlertSeen(d.ID);

    // 修改网页标题指示流量通知到达
    document.title = `📈 新流量通知!`;
    const shopName = d.店铺名称 || '未知店铺';
    const productName = d.名称 || '未知商品';
    const exposure = d.曝光量 ?? '-';
    const isLevel2 = d.备注 === '重点关注';

    // 1. 播放声音（最前面，用户能立刻听到）
    try { useAlertStore().playAlertSound(); } catch (e) { console.error('[预警] 声音失败:', e); }

    // 2. 自动切换到信息处理中心
    try {
      const currentPath = router?.currentRoute?.value?.path;
      if (currentPath && currentPath !== '/information' && currentPath !== '/login') {
        router.push('/information');
      }
    } catch (e) { console.error('[预警] 切换页面失败:', e); }

    // 3. 直接派发事件，让 InformationCenter 打开处理弹窗（支持多条累积标签页）
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('auto-open-handle-dialog', { detail: d }));
    }, 300);

    // 4. ElNotification 角落通知（多个预警时会叠加显示）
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
    } catch (e) { console.error('[预警] ElNotification失败:', e); }
  });

  // 注册之前缓存的延迟监听器
  if (pendingListeners.length > 0) {
    for (const { event, callback } of pendingListeners) {
      socket.on(event, callback);
    }
    pendingListeners.length = 0;
  }

  // 启动健康检查轮询（作为 socket 的可靠备用方案）
  startHealthPoll();

  // 立即执行一次健康检查，加速首次状态展示
  setTimeout(() => {
    fetch('/api/health').then(r => r.ok ? r.json() : Promise.reject()).then(json => {
      const monitorStore = useMonitorStore();
      monitorStore.updateDbStatus(json.data?.database ?? false);
      if (monitorStore.syncStatus.status !== 'connected' && socket?.connected) {
        monitorStore.updateSyncStatus({ status: 'connected', lastSyncTime: new Date().toLocaleTimeString('zh-CN', { hour12: false }) });
      }
    }).catch(() => {});
  }, 500);

  return socket;
}

/** 健康检查轮询：每 8 秒通过 HTTP 请求获取服务器和数据库状态 */
function startHealthPoll(): void {
  if (healthTimer) return;
  healthTimer = setInterval(async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const json = await res.json();
        const monitorStore = useMonitorStore();
        // 更新数据库连接状态
        monitorStore.updateDbStatus(json.data?.database ?? false);
        // 服务器可达 → 同步状态一定是正常的（HTTP 比 socket 更可靠）
        if (monitorStore.syncStatus.status !== 'connected') {
          monitorStore.updateSyncStatus({ status: 'connected', lastSyncTime: new Date().toLocaleTimeString('zh-CN', { hour12: false }) });
        }
        // socket 断开时尝试重连
        if (socket && !socket.connected) {
          socket.connect();
        }
      }
    } catch {
      // 服务不可达 → 标记为断连
      const monitorStore = useMonitorStore();
      if (monitorStore.syncStatus.status === 'connected') {
        monitorStore.updateSyncStatus({ status: 'error' });
      }
      monitorStore.updateDbStatus(false);
    }
  }, 8000);
}

export function getSocket(): Socket | null {
  return socket;
}

export function disconnectSocket(): void {
  if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
  if (disconnectTimer) { clearTimeout(disconnectTimer); disconnectTimer = null; }
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function emit(event: string, data?: unknown): void {
  if (socket?.connected) {
    socket.emit(event, data);
  }
}

/** 监听数据库变更事件，返回取消监听函数。即使 socket 尚未初始化也能注册 */
export function onDbChanged(tableName: string, callback: (data: unknown) => void): () => void {
  const eventName = `db:changed:${tableName}`;
  const s = getSocket();
  if (s) {
    s.on(eventName, callback);
  } else {
    // socket 尚未创建，放入待注册队列
    pendingListeners.push({ event: eventName, callback });
  }
  return () => {
    const s2 = getSocket();
    if (s2) {
      s2.off(eventName, callback);
    }
  };
}
