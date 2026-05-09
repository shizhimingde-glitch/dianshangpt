import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { Computer, Store, Product } from '@/api';

interface SyncStatus {
  lastSyncTime: string;
  status: 'idle' | 'syncing' | 'error' | 'connected' | 'disconnected' | 'connecting';
  message?: string;
}

export const useMonitorStore = defineStore('monitor', () => {
  const computerList = ref<Computer[]>([]);
  const storeList = ref<Store[]>([]);
  const productList = ref<Product[]>([]);
  const dbConnected = ref(false);
  const syncStatus = ref<SyncStatus>({
    lastSyncTime: '',
    status: 'connecting',
  });

  const onlineComputerCount = computed(
    () => computerList.value.filter((c) => c.status === 'online').length
  );

  const totalStoreCount = computed(() => storeList.value.length);

  const activeProductCount = computed(
    () => productList.value.filter((p) => p.status === '上架').length
  );

  function updateComputerList(data: Computer[] | Computer): void {
    if (Array.isArray(data)) {
      computerList.value = data;
    } else {
      const index = computerList.value.findIndex((c) => c.id === data.id);
      if (index > -1) {
        computerList.value[index] = data;
      } else {
        computerList.value.push(data);
      }
    }
  }

  function updateStoreList(data: Store[] | Store): void {
    if (Array.isArray(data)) {
      storeList.value = data;
    } else {
      const index = storeList.value.findIndex((s) => s.id === data.id);
      if (index > -1) {
        storeList.value[index] = data;
      } else {
        storeList.value.push(data);
      }
    }
  }

  function updateProductList(data: Product[] | Product): void {
    if (Array.isArray(data)) {
      productList.value = data;
    } else {
      const index = productList.value.findIndex((p) => p.id === data.id);
      if (index > -1) {
        productList.value[index] = data;
      } else {
        productList.value.push(data);
      }
    }
  }

  function updateSyncStatus(data: Partial<SyncStatus>): void {
    syncStatus.value = { ...syncStatus.value, ...data };
  }

  function updateDbStatus(connected: boolean): void {
    dbConnected.value = connected;
  }

  function setComputerList(data: Computer[]): void {
    computerList.value = data;
  }

  function setStoreList(data: Store[]): void {
    storeList.value = data;
  }

  function setProductList(data: Product[]): void {
    productList.value = data;
  }

  return {
    computerList,
    storeList,
    productList,
    syncStatus,
    dbConnected,
    onlineComputerCount,
    totalStoreCount,
    activeProductCount,
    updateComputerList,
    updateStoreList,
    updateProductList,
    updateSyncStatus,
    updateDbStatus,
    setComputerList,
    setStoreList,
    setProductList,
  };
});
