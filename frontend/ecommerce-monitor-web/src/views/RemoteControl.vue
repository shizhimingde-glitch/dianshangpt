<template>
  <div class="remote-control-page">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-button text @click="handleBack">
          <el-icon :size="18"><ArrowLeft /></el-icon>
          返回
        </el-button>
        <el-divider direction="vertical" />
        <div class="computer-info">
          <span class="computer-name">{{ computerName }}</span>
          <span class="computer-id">{{ computerNumber }}</span>
        </div>
        <el-tag
          :type="connectionStatusType"
          size="small"
          effect="dark"
          round
        >
          {{ connectionStatusText }}
        </el-tag>
      </div>
      <div class="toolbar-right">
        <el-button
          :icon="RefreshRight"
          size="small"
          :disabled="connectionStatus === 'connecting'"
          @click="handleReconnect"
        >
          重连
        </el-button>
        <el-button
          :icon="FullScreen"
          size="small"
          @click="handleFullscreen"
        >
          全屏
        </el-button>
        <el-button
          :icon="SwitchButton"
          size="small"
          type="danger"
          :disabled="connectionStatus === 'disconnected'"
          @click="handleDisconnect"
        >
          断开
        </el-button>
      </div>
    </div>

    <!-- 远程桌面画布区域 -->
    <div class="canvas-area" ref="canvasAreaRef">
      <div v-if="connectionStatus === 'disconnected'" class="canvas-placeholder">
        <el-icon :size="64" color="#909399"><Monitor /></el-icon>
        <p class="placeholder-title">远程桌面</p>
        <p class="placeholder-desc">{{ computerName }} ({{ remoteIP }}:{{ remotePort }})</p>
        <el-button type="primary" size="large" @click="handleConnect">
          连接
        </el-button>
      </div>
      <div v-else-if="connectionStatus === 'connecting'" class="canvas-placeholder">
        <el-icon :size="64" color="#409EFF" class="is-loading"><Loading /></el-icon>
        <p class="placeholder-title">正在连接...</p>
        <p class="placeholder-desc">{{ remoteIP }}:{{ remotePort }} ({{ remoteProtocol }})</p>
      </div>
      <div v-else-if="connectionStatus === 'error'" class="canvas-placeholder">
        <el-icon :size="64" color="#F56C6C"><CircleCloseFilled /></el-icon>
        <p class="placeholder-title">连接失败</p>
        <p class="placeholder-desc">{{ errorMessage }}</p>
        <el-button type="primary" size="large" @click="handleConnect">重试</el-button>
      </div>
      <!-- Guacamole 画布将挂载在此 -->
      <div
        v-show="connectionStatus === 'connected'"
        ref="displayRef"
        class="guacamole-display"
      ></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  ArrowLeft,
  Monitor,
  RefreshRight,
  FullScreen,
  SwitchButton,
  Loading,
  CircleCloseFilled,
} from '@element-plus/icons-vue';
import { api } from '@/api';
import Guacamole from 'guacamole-common-js';

const route = useRoute();
const router = useRouter();

const computerId = computed(() => route.params.computerId as string);
const isServerComputer = computed(() => computerId.value.startsWith('server-'));
const realId = computed(() => isServerComputer.value ? computerId.value.replace('server-', '') : computerId.value);
const computerName = ref('');
const computerNumber = ref('');
const remoteIP = ref('');
const remotePort = ref(3389);
const remoteProtocol = ref('RDP');
const errorMessage = ref('');

const connectionStatus = ref<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');

const canvasAreaRef = ref<HTMLDivElement>();
const displayRef = ref<HTMLDivElement>();

let guacClient: Guacamole.Client | null = null;
let guacKeyboard: Guacamole.Keyboard | null = null;
let guacMouse: Guacamole.Mouse | null = null;
let lastMouseSendTime = 0;
const MOUSE_THROTTLE_MS = 8; // ~120fps节流，减少发送量但保持流畅

const connectionStatusText = computed(() => {
  const map: Record<string, string> = {
    disconnected: '未连接',
    connecting: '连接中',
    connected: '已连接',
    error: '连接失败',
  };
  return map[connectionStatus.value];
});

const connectionStatusType = computed(() => {
  const map: Record<string, string> = {
    disconnected: 'info',
    connecting: 'warning',
    connected: 'success',
    error: 'danger',
  };
  return map[connectionStatus.value] as 'info' | 'warning' | 'success' | 'danger';
});

async function loadComputerInfo(): Promise<void> {
  try {
    if (isServerComputer.value) {
      // 服务器电脑：从 /api/server-computers 获取
      const token = localStorage.getItem('token');
      const resp = await fetch('/api/server-computers', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const result = await resp.json();
      const list: any[] = result?.data ?? [];
      const computer = list.find((c: any) => String(c.ID) === String(realId.value));
      if (!computer) {
        ElMessage.error('未找到该服务器电脑信息');
        router.push('/devices');
        return;
      }
      computerName.value = computer.电脑名称 || '';
      computerNumber.value = '';
      remoteIP.value = computer.远程IP || '';
      remotePort.value = computer.远程端口 || 3389;
      remoteProtocol.value = computer.远控协议 || 'RDP';
      if (!computer.远程IP || !computer.远程用户名) {
        ElMessage.warning('该电脑远控配置不完整，请先编辑完善');
      }
    } else {
      const res = await api.getComputerList();
      const list: any[] = (res as any)?.data ?? res ?? [];
      const computer = list.find((c: any) => String(c.ID) === String(computerId.value));
      if (!computer) {
        ElMessage.error('未找到该电脑信息');
        router.push('/devices');
        return;
      }
      computerName.value = computer.自定义名称 || computer.电脑编号 || '';
      computerNumber.value = computer.电脑编号 || '';
      remoteIP.value = computer.远程IP || '';
      remotePort.value = computer.远程端口 || 3389;
      remoteProtocol.value = computer.远控协议 || 'RDP';
      if (!computer.远程IP || !computer.远程用户名) {
        ElMessage.warning('该电脑远控配置不完整，请先编辑完善');
      }
    }
  } catch {
    ElMessage.error('加载电脑信息失败');
  }
}

function handleBack(): void {
  router.push('/devices');
}

function getGuacWsUrl(wsPort: number, wsPath?: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;
  const p = wsPath || '/guacamole';
  return `${protocol}//${host}:${wsPort}${p}`;
}

function cleanupGuacamole(): void {
  if (guacKeyboard) {
    guacKeyboard.onkeydown = null;
    guacKeyboard.onkeyup = null;
    guacKeyboard = null;
  }
  if (guacMouse) {
    guacMouse.onmousedown = null;
    guacMouse.onmouseup = null;
    guacMouse.onmousemove = null;
    guacMouse = null;
  }
  if (guacClient) {
    guacClient.disconnect();
    guacClient = null;
  }
  if (displayRef.value) {
    displayRef.value.innerHTML = '';
  }
}

function fitDisplay(): void {
  if (!guacClient || !canvasAreaRef.value) return;
  const display = guacClient.getDisplay();
  const containerWidth = canvasAreaRef.value.clientWidth;
  const containerHeight = canvasAreaRef.value.clientHeight;
  const displayWidth = display.getWidth();
  const displayHeight = display.getHeight();
  if (displayWidth && displayHeight) {
    const scale = Math.min(containerWidth / displayWidth, containerHeight / displayHeight);
    display.scale(scale);
    // 居中显示
    const element = display.getElement();
    const scaledW = displayWidth * scale;
    const scaledH = displayHeight * scale;
    element.style.marginLeft = `${Math.max(0, (containerWidth - scaledW) / 2)}px`;
    element.style.marginTop = `${Math.max(0, (containerHeight - scaledH) / 2)}px`;
  }
}

async function handleConnect(): Promise<void> {
  if (!remoteIP.value) {
    ElMessage.warning('远程 IP 未配置');
    return;
  }
  connectionStatus.value = 'connecting';
  errorMessage.value = '';

  try {
    // 1. 从后端获取加密 token（传递屏幕尺寸以设置 RDP 分辨率）
    const screenW = canvasAreaRef.value?.clientWidth || window.innerWidth;
    const screenH = canvasAreaRef.value?.clientHeight || (window.innerHeight - 48);
    const dpr = window.devicePixelRatio || 1;
    const sessionData = { width: Math.round(screenW * dpr), height: Math.round(screenH * dpr) };
    let res: any;
    if (isServerComputer.value) {
      const token = localStorage.getItem('token');
      const resp = await fetch(`/api/server-computers/${realId.value}/remote-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(sessionData),
      });
      res = { data: await resp.json() };
    } else {
      res = await api.createRemoteSession(computerId.value, sessionData);
    }
    const session = res?.data?.data ?? res?.data ?? res;
    const token = session?.token;
    const wsPort = session?.wsPort;
    const wsPath = session?.wsPath;

    if (!token || !wsPort) {
      connectionStatus.value = 'error';
      errorMessage.value = '获取远控会话失败';
      return;
    }

    // 2. 建立 Guacamole WebSocket 连接（与主服务器共享端口，使用 /guacamole 路径）
    const wsUrl = getGuacWsUrl(wsPort, wsPath);
    const tunnel = new Guacamole.WebSocketTunnel(wsUrl);
    guacClient = new Guacamole.Client(tunnel);
    // 保存 token 供 connect 时传递
    const connectData = 'token=' + encodeURIComponent(token);

    // 3. 监听状态变化
    guacClient.onstatechange = (state: number) => {
      switch (state) {
        case 1: // CONNECTING
        case 2: // WAITING
          connectionStatus.value = 'connecting';
          break;
        case 3: // CONNECTED
          connectionStatus.value = 'connected';
          ElMessage.success('远程桌面已连接');
          nextTick(() => fitDisplay());
          break;
        case 4: // DISCONNECTING
          connectionStatus.value = 'connecting';
          break;
        case 5: // DISCONNECTED
          connectionStatus.value = 'disconnected';
          break;
      }
    };

    guacClient.onerror = (status: Guacamole.Status) => {
      const msg = status?.message || '未知错误';
      connectionStatus.value = 'error';
      errorMessage.value = `连接错误: ${msg}`;
    };

    // 4. 挂载显示元素
    await nextTick();
    const displayElement = guacClient.getDisplay().getElement();
    if (displayRef.value) {
      displayRef.value.innerHTML = '';
      displayRef.value.appendChild(displayElement);
    }

    // 隐藏远程光标（避免双光标和残影），只用本地系统光标
    guacClient.getDisplay().showCursor(false);
    // 拦截光标更新：每次服务器发来 cursor 指令后 Client 会自动 showCursor(true)，
    // 我们通过 oncursor 回调立即再隐藏
    const origOncursor = guacClient.oncursor;
    guacClient.oncursor = function(canvas: any, x: number, y: number) {
      if (origOncursor) origOncursor(canvas, x, y);
      guacClient!.getDisplay().showCursor(false);
    };

    // 5. 绑定键盘事件
    guacKeyboard = new Guacamole.Keyboard(document);
    guacKeyboard.onkeydown = (keysym: number) => {
      guacClient?.sendKeyEvent(true, keysym);
      return false;
    };
    guacKeyboard.onkeyup = (keysym: number) => {
      guacClient?.sendKeyEvent(false, keysym);
    };

    // 6. 绑定鼠标事件（节流 mousemove，点击即时发送）
    if (displayRef.value) {
      guacMouse = new Guacamole.Mouse(displayRef.value);

      const sendMouse = (mouseState: Guacamole.Mouse.State) => {
        guacClient?.sendMouseState(mouseState);
      };

      guacMouse.onmousedown = guacMouse.onmouseup = (mouseState: Guacamole.Mouse.State) => {
        sendMouse(mouseState); // 点击/释放不节流
      };

      guacMouse.onmousemove = (mouseState: Guacamole.Mouse.State) => {
        const now = performance.now();
        if (now - lastMouseSendTime >= MOUSE_THROTTLE_MS) {
          lastMouseSendTime = now;
          sendMouse(mouseState);
        }
      };
    }

    // 7. 监听窗口大小变化自适应
    guacClient.getDisplay().onresize = () => {
      fitDisplay();
    };

    // 8. 连接（token 通过 connect 参数传递，WebSocketTunnel 会拼接到 URL query string）
    guacClient.connect(connectData);

  } catch (e: any) {
    connectionStatus.value = 'error';
    errorMessage.value = e?.response?.data?.error || e?.message || '连接失败';
  }
}

function handleReconnect(): void {
  cleanupGuacamole();
  connectionStatus.value = 'disconnected';
  nextTick(() => handleConnect());
}

function handleDisconnect(): void {
  cleanupGuacamole();
  connectionStatus.value = 'disconnected';
}

function handleFullscreen(): void {
  const el = canvasAreaRef.value;
  if (!el) return;
  if (!document.fullscreenElement) {
    el.requestFullscreen().then(() => fitDisplay()).catch(() => {
      ElMessage.warning('浏览器不支持全屏');
    });
  } else {
    document.exitFullscreen().then(() => fitDisplay());
  }
}

// 窗口大小变化时重新适配
function onResize(): void {
  fitDisplay();
}

onMounted(() => {
  loadComputerInfo();
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  cleanupGuacamole();
});
</script>

<style scoped>
.remote-control-page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #1a1a2e;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 16px;
  background: #16213e;
  border-bottom: 1px solid #0f3460;
  flex-shrink: 0;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.toolbar-left .el-button {
  color: #e0e0e0;
}

.toolbar-left .el-divider {
  border-color: #0f3460;
}

.toolbar-right {
  display: flex;
  gap: 8px;
}

.computer-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.computer-name {
  color: #e0e0e0;
  font-size: 14px;
  font-weight: 600;
}

.computer-id {
  color: #8a8a9a;
  font-size: 11px;
}

.canvas-area {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
}

.canvas-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}

.placeholder-title {
  color: #e0e0e0;
  font-size: 20px;
  margin: 0;
}

.placeholder-desc {
  color: #8a8a9a;
  font-size: 13px;
  margin: 0;
}

.guacamole-display {
  width: 100%;
  height: 100%;
  cursor: default;
}

/* 隐藏 Guacamole 生成的软件光标层，避免残影 */
.guacamole-display :deep(div[style*="cursor"]) {
  visibility: hidden !important;
}

.is-loading {
  animation: rotate 1.5s linear infinite;
}

@keyframes rotate {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
