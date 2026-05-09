import request from '@/utils/request';

export interface LoginParams {
  username: string;
  password: string;
}

export interface LoginResult {
  token: string;
  user: {
    id: string;
    username: string;
    nickname: string;
    avatar?: string;
  };
}

export interface Computer {
  id: string;
  name: string;
  status: 'online' | 'offline';
  lastHeartbeat: string;
  taskCount: number;
  ID?: number;
  电脑编号?: string;
  自定义名称?: string;
  备注?: string;
  巡检时间?: string;
  店铺数量?: number;
  正常巡检数量?: number;
  巡检周期?: number;
  远程IP?: string;
  远程端口?: number;
  远程用户名?: string;
  远控协议?: string;
  启用远控?: boolean;
  远控备注?: string;
  远程密码已配置?: boolean;
  类型?: string;
}

export interface Store {
  id: string;
  name: string;
  platform: string;
  status: 'active' | 'inactive';
  productCount: number;
  lastSyncTime: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
  status: '上架' | '下架';
  storeId: string;
  updateTime: string;
}

export interface Alert {
  id: string;
  type: 'warning' | 'error' | 'info';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

export const api = {
  login: (params: LoginParams) => request.post<LoginResult>('/auth/login', params),

  logout: () => request.post('/auth/logout'),

  getComputerList: (threshold?: number) => request.get<Computer[]>('/computers', { params: threshold ? { threshold } : undefined }),

  updateComputer: (id: string | number, data: unknown) => request.put(`/computers/${id}`, data),

  getStoreList: () => request.get<Store[]>('/shops'),

  getProductList: (params?: { shopId?: string; status?: string; limit?: number }) =>
    request.get<Product[]>('/products', { params }),

  getAlertList: (params?: { read?: boolean }) => request.get<Alert[]>('/alerts', { params }),

  markAlertRead: (id: string) => request.put(`/alerts/${id}/read`),

  markAllAlertRead: () => request.put('/alerts/read-all'),

  deleteAlert: (id: string) => request.delete(`/alerts/${id}`),

  getAutoListingTasks: () => request.get('/auto-listing/tasks'),

  createAutoListingTask: (data: unknown) => request.post('/auto-listing/tasks', data),

  updateAutoListingTask: (id: string, data: unknown) => request.put(`/auto-listing/tasks/${id}`, data),

  deleteAutoListingTask: (id: string) => request.delete(`/auto-listing/tasks/${id}`),

  getHistoryList: (params?: { page?: number; pageSize?: number; startDate?: string; endDate?: string }) =>
    request.get('/history', { params }),

  getUserInfo: () => request.get('/auth/profile'),

  // 远程控制
  createRemoteSession: (computerId: string | number, data?: { width?: number; height?: number }) => request.post(`/computers/${computerId}/remote-session`, data),
  getRemoteSessionStatus: (token: string) => request.get(`/remote-sessions/${token}/status`),
  deleteRemoteSession: (token: string) => request.delete(`/remote-sessions/${token}`),
};
