<template>
  <div class="data-table">
    <el-table
      v-loading="loading"
      :data="data"
      :stripe="stripe"
      :border="border"
      :height="height"
      style="width: 100%"
      @selection-change="handleSelectionChange"
    >
      <el-table-column v-if="showSelection" type="selection" width="55" />
      <el-table-column
        v-for="column in columns"
        :key="column.prop"
        :prop="column.prop"
        :label="column.label"
        :width="column.width"
        :min-width="column.minWidth"
        :align="column.align || 'left'"
        :fixed="column.fixed"
      >
        <template v-if="column.slot" #default="scope">
          <slot :name="column.slot" :row="scope.row" :$index="scope.$index" />
        </template>
      </el-table-column>
      <el-table-column v-if="showActions" label="操作" :width="actionsWidth" fixed="right">
        <template #default="scope">
          <slot name="actions" :row="scope.row" :$index="scope.$index" />
        </template>
      </el-table-column>
    </el-table>

    <div v-if="showPagination" class="pagination">
      <el-pagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="pageSizes"
        :layout="paginationLayout"
        background
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

interface Column {
  prop: string;
  label: string;
  width?: number | string;
  minWidth?: number | string;
  align?: 'left' | 'center' | 'right';
  fixed?: 'left' | 'right';
  slot?: string;
}

interface Props {
  data: unknown[];
  columns: Column[];
  loading?: boolean;
  stripe?: boolean;
  border?: boolean;
  height?: number | string;
  showSelection?: boolean;
  showActions?: boolean;
  actionsWidth?: number | string;
  showPagination?: boolean;
  total?: number;
  page?: number;
  pageSize?: number;
  pageSizes?: number[];
  paginationLayout?: string;
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  stripe: true,
  border: true,
  height: undefined,
  showSelection: false,
  showActions: true,
  actionsWidth: 150,
  showPagination: true,
  total: 0,
  page: 1,
  pageSize: 20,
  pageSizes: () => [10, 20, 50, 100],
  paginationLayout: 'total, sizes, prev, pager, next, jumper',
});

const emit = defineEmits<{
  (e: 'selection-change', selection: unknown[]): void;
  (e: 'page-change', page: number): void;
  (e: 'size-change', size: number): void;
  (e: 'update:page', page: number): void;
  (e: 'update:pageSize', size: number): void;
}>();

const currentPage = ref(props.page);
const pageSize = ref(props.pageSize);

watch(
  () => props.page,
  (val) => {
    currentPage.value = val;
  }
);

watch(
  () => props.pageSize,
  (val) => {
    pageSize.value = val;
  }
);

function handleSelectionChange(selection: unknown[]): void {
  emit('selection-change', selection);
}

function handlePageChange(page: number): void {
  emit('update:page', page);
  emit('page-change', page);
}

function handleSizeChange(size: number): void {
  emit('update:pageSize', size);
  emit('size-change', size);
}
</script>

<style scoped>
.data-table {
  width: 100%;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}
</style>
