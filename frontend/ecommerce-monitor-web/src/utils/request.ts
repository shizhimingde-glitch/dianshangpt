import axios from 'axios';
import type { AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig, AxiosResponse } from 'axios';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth';
import router from '@/router';

const service: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

service.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const authStore = useAuthStore();
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

service.interceptors.response.use(
  (response: AxiosResponse) => {
    const res = response.data;
    if (res.code && res.code !== 200) {
      ElMessage.error(res.message || '请求失败');
      if (res.code === 401) {
        const authStore = useAuthStore();
        authStore.logout();
        router.push('/login');
      }
      return Promise.reject(new Error(res.message || '请求失败'));
    }
    return response.data;
  },
  (error) => {
    if (error.response) {
      const serverMsg = error.response.data?.error || error.response.data?.message;
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      switch (error.response.status) {
        case 401:
          if (isLoginRequest) {
            ElMessage.error(serverMsg || '用户名或密码错误');
          } else {
            ElMessage.error('登录已过期，请重新登录');
            const authStore = useAuthStore();
            authStore.logout();
            router.push('/login');
          }
          break;
        case 403:
          ElMessage.error('没有权限访问');
          break;
        case 404:
          ElMessage.error('请求的资源不存在');
          break;
        case 500:
          ElMessage.error(serverMsg || '服务器内部错误');
          break;
        case 503:
          ElMessage.error(serverMsg || '服务暂不可用');
          break;
        default:
          ElMessage.error(serverMsg || '请求失败');
      }
    } else if (error.request) {
      ElMessage.error('网络连接失败，请检查网络');
    } else {
      ElMessage.error('请求配置错误');
    }
    return Promise.reject(error);
  }
);

export default service;

export const request = service;

export function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return service.get(url, config) as Promise<T>;
}

export function post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return service.post(url, data, config) as Promise<T>;
}

export function put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return service.put(url, data, config) as Promise<T>;
}

export function del<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return service.delete(url, config) as Promise<T>;
}
