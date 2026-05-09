<template>
  <div class="history">
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="店铺流量检测" name="store">
        <StoreTrafficHistory />
      </el-tab-pane>
      <el-tab-pane label="商品流量检测" name="product" lazy>
        <ProductTrafficHistory />
      </el-tab-pane>
      <el-tab-pane label="处理历史记录" name="history" lazy>
        <ProcessHistory />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import StoreTrafficHistory from './StoreTrafficHistory.vue';
import ProductTrafficHistory from './ProductTrafficHistory.vue';
import ProcessHistory from './ProcessHistory.vue';

const activeTab = ref('store');
</script>

<style scoped>
.history {
  height: 100%;
}
</style>
