<template>
  <router-view />
  <AlertModal />
</template>

<script setup lang="ts">
import AlertModal from '@/components/common/AlertModal.vue';
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body,
#app {
  height: 100%;
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif;
}

/* ===== 全局响应式 ===== */

/* 对话框在小屏幕上自动缩至全宽 */
@media (max-width: 767px) {
  .el-dialog {
    --el-dialog-width: 92vw !important;
    width: 92vw !important;
    margin: 8vh auto !important;
  }
  .el-drawer {
    width: 100% !important;
  }
  .el-message-box {
    width: 90vw !important;
  }
  /* 表单标签在小屏上顶部排列 */
  .el-form--label-left .el-form-item__label,
  .el-form .el-form-item__label {
    float: none !important;
    display: block !important;
    text-align: left !important;
    padding: 0 0 4px 0 !important;
  }
  .el-form .el-form-item__content {
    margin-left: 0 !important;
  }
  /* 表格横向可滚动 */
  .el-table {
    width: 100% !important;
  }
  .el-table__body-wrapper {
    overflow-x: auto !important;
  }
}

/* 中等屏幕下对话框限宽 */
@media (min-width: 768px) and (max-width: 1024px) {
  .el-dialog {
    --el-dialog-width: min(90vw, 720px) !important;
    width: min(90vw, 720px) !important;
  }
}
</style>
