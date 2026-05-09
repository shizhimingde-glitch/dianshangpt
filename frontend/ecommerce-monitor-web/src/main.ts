import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import App from './App.vue';
import router from './router';
import { initSocket, setRouter } from './utils/socket';
import { startAlertWatcher, setAlertWatcherRouter } from './utils/alertWatcher';
import { useLocalSettingsStore } from './stores/localSettings';

const app = createApp(App);
const pinia = createPinia();

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}

app.use(pinia);
app.use(router);
app.use(ElementPlus, {
  locale: zhCn,
});

app.mount('#app');

// 设置路由实例供 socket 自动页面切换使用（必须在 initSocket 之前）
setRouter(router);
setAlertWatcherRouter(router);

if (localStorage.getItem('token')) {
  initSocket();
  startAlertWatcher();
  // 从服务器加载通知设置
  const localSettings = useLocalSettingsStore();
  localSettings.loadFromServer();
}
