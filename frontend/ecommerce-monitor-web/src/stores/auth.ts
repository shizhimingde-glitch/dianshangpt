import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api, type LoginParams } from '@/api';
import { ElMessage } from 'element-plus';
import router from '@/router';
import { initSocket, disconnectSocket } from '@/utils/socket';

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string>(localStorage.getItem('token') || '');
  const savedUserInfo = localStorage.getItem('userInfo');
  const userInfo = ref<{ id: string; username: string; nickname: string; role?: string; avatar?: string } | null>(
    savedUserInfo ? JSON.parse(savedUserInfo) : null
  );

  const isLoggedIn = computed(() => !!token.value);

  async function login(params: LoginParams): Promise<boolean> {
    try {
      const result = await api.login(params) as unknown as { token: string; user: { id: string; username: string; nickname: string; role?: string; avatar?: string } };
      token.value = result.token;
      userInfo.value = result.user;
      localStorage.setItem('token', result.token);
      localStorage.setItem('userInfo', JSON.stringify(result.user));
      ElMessage.success('登录成功');
      // 登录成功后立即初始化 Socket 连接
      initSocket();
      return true;
    } catch (error) {
      console.error('登录失败:', error);
      return false;
    }
  }

  function logout(): void {
    token.value = '';
    userInfo.value = null;
    localStorage.removeItem('token');
    localStorage.removeItem('userInfo');
    disconnectSocket();
    router.push('/login');
  }

  async function fetchUserInfo(): Promise<void> {
    if (!token.value) return;
    try {
      const result = await api.getUserInfo() as unknown as { id: string; username: string; nickname?: string; email?: string; role?: string; avatar?: string };
      userInfo.value = {
        id: String(result.id),
        username: result.username,
        nickname: result.nickname || result.username,
        role: result.role,
        avatar: result.avatar,
      };
      localStorage.setItem('userInfo', JSON.stringify(userInfo.value));
    } catch (error) {
      console.error('获取用户信息失败:', error);
    }
  }

  return {
    token,
    userInfo,
    isLoggedIn,
    login,
    logout,
    fetchUserInfo,
  };
});
