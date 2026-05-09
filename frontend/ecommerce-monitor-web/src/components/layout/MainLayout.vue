<template>
  <el-container class="main-layout">
    <!-- 移动端遮罩 -->
    <div v-if="isMobile && !sideCollapsed" class="mobile-overlay" @click="sideCollapsed = true"></div>
    <el-aside :width="sideWidth" :class="{ 'mobile-aside': isMobile, 'aside-open': isMobile && !sideCollapsed }">
      <SideNav :collapsed="sideCollapsed" />
    </el-aside>
    <el-container>
      <el-header height="60px">
        <TopBar :collapsed="sideCollapsed" @toggle-side="sideCollapsed = !sideCollapsed" />
      </el-header>
      <el-main>
        <router-view v-slot="{ Component }">
          <keep-alive>
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import SideNav from './SideNav.vue';
import TopBar from './TopBar.vue';

const sideCollapsed = ref(false);
const windowWidth = ref(window.innerWidth);

const isMobile = computed(() => windowWidth.value < 768);
const sideWidth = computed(() => {
  if (isMobile.value) return '200px';
  return sideCollapsed.value ? '64px' : '200px';
});

function onResize() {
  windowWidth.value = window.innerWidth;
  if (isMobile.value) sideCollapsed.value = true;
}

onMounted(() => {
  window.addEventListener('resize', onResize);
  if (isMobile.value) sideCollapsed.value = true;
});
onUnmounted(() => window.removeEventListener('resize', onResize));
</script>

<style scoped>
.main-layout {
  height: 100vh;
}

.el-aside {
  background-color: #304156;
  overflow-x: hidden;
  transition: width 0.3s;
}

.el-header {
  background-color: #fff;
  box-shadow: 0 1px 4px rgba(0, 21, 41, 0.08);
  display: flex;
  align-items: center;
  padding: 0 20px;
}

.el-main {
  background-color: #f0f2f5;
  padding: 20px;
}

.mobile-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 999;
}

.mobile-aside {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  z-index: 1000;
  transform: translateX(-100%);
  transition: transform 0.3s;
}

.mobile-aside.aside-open {
  transform: translateX(0);
}

@media (max-width: 767px) {
  .el-main {
    padding: 12px;
  }
  .el-header {
    padding: 0 12px;
  }
}
</style>
