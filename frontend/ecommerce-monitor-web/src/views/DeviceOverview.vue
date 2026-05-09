<template>
  <div class="device-overview">
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="电脑列表" name="computer">
        <ComputerList />
      </el-tab-pane>
      <el-tab-pane label="店铺列表" name="store" lazy>
        <StoreList />
      </el-tab-pane>
      <el-tab-pane label="服务器电脑" name="server" lazy>
        <ServerComputerList />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import ComputerList from './ComputerList.vue';
import StoreList from './StoreList.vue';
import ServerComputerList from './ServerComputerList.vue';

const activeTab = ref('computer');
</script>

<style scoped>
.device-overview {
  height: 100%;
}
</style>
