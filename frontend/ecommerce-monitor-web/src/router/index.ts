import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import MainLayout from '@/components/layout/MainLayout.vue';
import { useAuthStore } from '@/stores/auth';

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { requiresAuth: false },
  },
  {
    path: '/remote-control/:computerId',
    name: 'RemoteControl',
    component: () => import('@/views/RemoteControl.vue'),
    meta: { requiresAuth: true, title: '远程控制' },
  },
  {
    path: '/',
    component: MainLayout,
    redirect: '/information',
    meta: { requiresAuth: true },
    children: [
      {
        path: '/information',
        name: 'InformationCenter',
        component: () => import('@/views/InformationCenter.vue'),
        meta: { title: '信息处理中心' },
      },
      {
        path: '/auto-listing',
        name: 'AutoListing',
        component: () => import('@/views/AutoListing.vue'),
        meta: { title: '自动上架' },
      },
      {
        path: '/devices',
        name: 'DeviceOverview',
        component: () => import('@/views/DeviceOverview.vue'),
        meta: { title: '设备总览' },
      },
      {
        path: '/product',
        name: 'ProductList',
        component: () => import('@/views/ProductList.vue'),
        meta: { title: '商品列表' },
      },
      {
        path: '/history',
        name: 'History',
        component: () => import('@/views/History.vue'),
        meta: { title: '历史记录' },
      },
      {
        path: '/config',
        name: 'DatabaseConfig',
        component: () => import('@/views/DatabaseConfig.vue'),
        meta: { title: '系统设置' },
      },
      {
        path: '/users',
        name: 'UserManagement',
        component: () => import('@/views/UserManagement.vue'),
        meta: { title: '用户管理' },
      },
      {
        path: '/organizations',
        name: 'OrganizationStructure',
        component: () => import('@/views/OrganizationStructure.vue'),
        meta: { title: '组织架构' },
      },
    ],
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to, _from, next) => {
  const token = localStorage.getItem('token');
  if (to.meta.requiresAuth !== false && !token) {
    next('/login');
  } else if (to.path === '/login' && token) {
    next('/');
  } else {
    // 有 token 但 userInfo 为空时自动刷新用户信息
    if (token) {
      const authStore = useAuthStore();
      if (!authStore.userInfo) {
        await authStore.fetchUserInfo().catch(() => {});
      }
    }
    next();
  }
});

export default router;
