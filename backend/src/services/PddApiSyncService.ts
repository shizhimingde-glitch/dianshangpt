import { AppDataSource } from "../config/database";
import { 商品列表 } from "../entities/商品列表";
import { 自动化店铺列表 } from "../entities/自动化店铺列表";
import { 处理事件 } from "../entities/处理事件";
import { 下架商品 } from "../entities/下架商品";
import { getConfig, CONFIG_GROUPS, saveConfig } from "./SystemConfigService";
import { decryptSecret } from "../utils/cryptoUtil";
import { callPddApi, PddApiCredentials, testPddConnection } from "./PddApiClientService";
import logger from "../utils/logger";

/**
 * PDD API 同步业务层
 * 该服务负责：
 *  - 把 PDD 开放平台 API 数据落到本项目的业务表（商品列表/自动化店铺列表/处理事件）
 *  - 提供后台周期性调度（按 GUI 配置的间隔）
 *  - 提供"按店铺触发上下架"的统一入口（供自动下架/手动操作复用）
 *  - 提供"测试连接"
 *
 * 重要约束：
 *  - 曝光量、当前余额等 PDD 没有开放 API 的字段，本服务一律不修改，仍由插件维护。
 *  - 多店账号通过 storeTokens[店铺名称] 提供 access_token；找不到时用全局 access_token。
 */

interface PddApiConfig {
  enabled: boolean;
  client_id: string;
  client_secret: string;       // 数据库中是密文
  access_token: string;        // 数据库中是密文
  storeTokens: Record<string, string>; // 数据库中 value 是密文
  syncMallInfo: boolean;
  syncGoods: boolean;
  syncOrders: boolean;
  syncTradeList: boolean;
  apiOffShelfEnabled: boolean;
  intervalGoodsMin: number;
  intervalOrdersMin: number;
  intervalMallInfoMin: number;
  intervalTradeListMin: number;
  ordersDaysBack: number;
  gateway: string;
}

let timers: NodeJS.Timeout[] = [];
let lastSyncStatus: Record<string, { time: string; success: boolean; message: string }> = {};

function recordSync(name: string, success: boolean, message: string) {
  lastSyncStatus[name] = { time: new Date().toLocaleString("zh-CN"), success, message };
}

export function getLastSyncStatus() {
  return lastSyncStatus;
}

/**
 * 读取并解密配置；返回明文凭证。
 */
export async function loadDecryptedConfig(): Promise<PddApiConfig> {
  const raw = (await getConfig(CONFIG_GROUPS.PDD_API)) as any;
  const decryptedTokens: Record<string, string> = {};
  if (raw.storeTokens && typeof raw.storeTokens === "object") {
    for (const k of Object.keys(raw.storeTokens)) {
      decryptedTokens[k] = decryptSecret(raw.storeTokens[k] || "");
    }
  }
  return {
    enabled: !!raw.enabled,
    client_id: String(raw.client_id || ""),
    client_secret: decryptSecret(String(raw.client_secret || "")),
    access_token: decryptSecret(String(raw.access_token || "")),
    storeTokens: decryptedTokens,
    syncMallInfo: raw.syncMallInfo !== false,
    syncGoods: raw.syncGoods !== false,
    syncOrders: raw.syncOrders !== false,
    syncTradeList: !!raw.syncTradeList,
    apiOffShelfEnabled: raw.apiOffShelfEnabled !== false,
    intervalGoodsMin: Math.max(1, Number(raw.intervalGoodsMin) || 30),
    intervalOrdersMin: Math.max(1, Number(raw.intervalOrdersMin) || 10),
    intervalMallInfoMin: Math.max(1, Number(raw.intervalMallInfoMin) || 60),
    intervalTradeListMin: Math.max(1, Number(raw.intervalTradeListMin) || 60),
    ordersDaysBack: Math.max(1, Math.min(30, Number(raw.ordersDaysBack) || 1)),
    gateway: String(raw.gateway || "https://gw-api.pinduoduo.com/api/router"),
  };
}

function buildCred(cfg: PddApiConfig, storeName?: string): PddApiCredentials {
  const token = (storeName && cfg.storeTokens[storeName]) || cfg.access_token;
  return {
    client_id: cfg.client_id,
    client_secret: cfg.client_secret,
    access_token: token,
  };
}

/* ===================== 测试连接 ===================== */
export async function testConnectionWithStore(storeName?: string) {
  const cfg = await loadDecryptedConfig();
  if (!cfg.client_id || !cfg.client_secret) {
    return { success: false, message: "请先填写 client_id 与 client_secret" };
  }
  const cred = buildCred(cfg, storeName);
  if (!cred.access_token) {
    return { success: false, message: "缺少 access_token（请填写默认 access_token 或指定店铺的 token）" };
  }
  const r = await testPddConnection({ ...cred });
  if (r.success) {
    const mallId = r.data?.mall_info?.mall_id || r.data?.mall_id || "-";
    const mallName = r.data?.mall_info?.mall_name || r.data?.mall_name || "-";
    return { success: true, message: `连接成功：店铺 ${mallName}（mall_id=${mallId}）`, data: r.data };
  }
  return { success: false, message: `${r.errorCode || ""} ${r.errorMsg || "调用失败"}` };
}

/* ===================== 同步：店铺信息 ===================== */
/**
 * 拉取每个有 access_token 的店铺的基本信息，回写到 自动化店铺列表（按店铺名称匹配）。
 * 仅更新：营业执照名称（用 mall_name）、备注追加 mall_id；不动曝光相关字段。
 */
export async function syncMallInfoOnce(): Promise<{ updated: number; failed: number }> {
  const cfg = await loadDecryptedConfig();
  let updated = 0, failed = 0;
  const repo = AppDataSource.getRepository(自动化店铺列表);
  const tasks: Array<{ store?: string; token: string }> = [];
  if (cfg.access_token) tasks.push({ token: cfg.access_token });
  for (const k of Object.keys(cfg.storeTokens)) tasks.push({ store: k, token: cfg.storeTokens[k] });

  for (const t of tasks) {
    try {
      const r = await callPddApi(
        { client_id: cfg.client_id, client_secret: cfg.client_secret, access_token: t.token },
        { type: "pdd.mall.info.get", params: {}, gateway: cfg.gateway }
      );
      if (!r.success) { failed++; continue; }
      const info = r.data?.mall_info || r.data || {};
      const mallId = info.mall_id;
      const mallName = info.mall_name;
      if (!mallId || !mallName) { failed++; continue; }
      // 优先按 t.store 匹配；否则按 mall_name 匹配
      let target = t.store ? await repo.findOne({ where: { 店铺名称: t.store } }) : null;
      if (!target) target = await repo.findOne({ where: { 店铺名称: mallName } });
      if (target) {
        target.营业执照名称 = mallName;
        await repo.save(target);
        updated++;
      } else {
        // 不主动新增，避免与插件抓取的店铺记录冲突
      }
    } catch (e: any) {
      logger.error("[PDD API] 同步店铺信息失败:", e?.message || e);
      failed++;
    }
  }
  recordSync("mallInfo", failed === 0, `更新${updated}店铺，失败${failed}`);
  return { updated, failed };
}

/* ===================== 同步：商品列表 ===================== */
/**
 * 调用 pdd.goods.list.get 翻页拉取所有商品，并 upsert 到 商品列表。
 * 仅维护：商品ID/商品名称/上架时间/商品状态/店铺名称 + 巡检时间(本次同步时间)。
 * 严禁修改：曝光量/昨天曝光量/前天曝光量/当前预警级别 等插件维护字段。
 */
export async function syncGoodsOnce(): Promise<{ inserted: number; updated: number; failed: number }> {
  const cfg = await loadDecryptedConfig();
  let inserted = 0, updated = 0, failed = 0;
  const repo = AppDataSource.getRepository(商品列表);
  const storeRepo = AppDataSource.getRepository(自动化店铺列表);

  const tasks: Array<{ storeName: string; token: string }> = [];
  // 按 storeTokens 优先；没有就用默认 token + 通过 mall.info 反查店铺名
  for (const k of Object.keys(cfg.storeTokens)) tasks.push({ storeName: k, token: cfg.storeTokens[k] });
  if (tasks.length === 0 && cfg.access_token) {
    // 通过 mall.info 取主店店名
    const mi = await callPddApi(
      { client_id: cfg.client_id, client_secret: cfg.client_secret, access_token: cfg.access_token },
      { type: "pdd.mall.info.get", params: {}, gateway: cfg.gateway }
    );
    const name = mi.data?.mall_info?.mall_name || mi.data?.mall_name || "未知店铺";
    tasks.push({ storeName: name, token: cfg.access_token });
  }

  const now = new Date();

  for (const t of tasks) {
    try {
      let page = 1;
      const pageSize = 100;
      let totalPages = 1;
      do {
        const r = await callPddApi(
          { client_id: cfg.client_id, client_secret: cfg.client_secret, access_token: t.token },
          {
            type: "pdd.goods.list.get",
            params: { page, page_size: pageSize },
            gateway: cfg.gateway,
          }
        );
        if (!r.success) { failed++; break; }
        const list: any[] = r.data?.goods_list || r.data?.goods_list_get_response?.goods_list || [];
        const total = Number(r.data?.total_count || 0);
        totalPages = Math.max(1, Math.ceil(total / pageSize));

        for (const g of list) {
          const goodsId = Number(g.goods_id);
          if (!goodsId) continue;
          let item = await repo.findOne({ where: { 商品ID: goodsId } });
          if (item) {
            item.商品名称 = g.goods_name ?? item.商品名称;
            item.店铺名称 = t.storeName;
            item.巡检时间 = now;
            // is_onsale: 1上架 0下架
            item.商品状态 = g.is_onsale === 0 ? "已下架" : (g.is_onsale === 1 ? "在售" : item.商品状态);
            await repo.save(item);
            updated++;
          } else {
            const ent = repo.create({
              店铺名称: t.storeName,
              商品ID: goodsId,
              商品名称: g.goods_name || "",
              巡检时间: now,
              商品状态: g.is_onsale === 0 ? "已下架" : "在售",
            });
            await repo.save(ent);
            inserted++;
          }
        }
        page++;
      } while (page <= totalPages && page <= 100); // 上限保护

      // 更新店铺的"商品数量/上架数量/上架更新时间"
      const store = await storeRepo.findOne({ where: { 店铺名称: t.storeName } });
      if (store) {
        const totalQ = await repo.count({ where: { 店铺名称: t.storeName } });
        const onSaleQ = await repo
          .createQueryBuilder("p")
          .where("p.店铺名称 = :n AND p.商品状态 = :s", { n: t.storeName, s: "在售" })
          .getCount();
        store.商品数量 = totalQ;
        store.上架数量 = onSaleQ;
        store.上架更新时间 = now;
        await storeRepo.save(store);
      }
    } catch (e: any) {
      logger.error(`[PDD API] 同步商品失败 store=${t.storeName}:`, e?.message || e);
      failed++;
    }
  }

  recordSync("goods", failed === 0, `新增${inserted}，更新${updated}，失败${failed}`);
  return { inserted, updated, failed };
}

/* ===================== 同步：订单（处理事件聚合字段） ===================== */
/**
 * 调用 pdd.erp.order.list.get 拉取最近 N 天订单，按"店铺名称 + 商品ID"聚合：
 *   - 当天成交数量：今天 pay_time 的订单数
 *   - 待发货：pdd_order_status 待发货状态计数
 *   - 待收货：pdd_order_status 已发货未收货计数
 * 然后写入/更新 处理事件 的对应字段（不影响曝光量/当前余额）。
 *
 * 注意：处理事件本身是"按预警事件"插入的；这里只更新现存事件的当天成交数量/待发货/待收货
 *       字段（最近 N 天内的事件），保证用户在事件详情中看到接近实时的数据。
 */
export async function syncOrdersOnce(): Promise<{ stores: number; updated: number; failed: number }> {
  const cfg = await loadDecryptedConfig();
  let storesDone = 0, updated = 0, failed = 0;
  const eventRepo = AppDataSource.getRepository(处理事件);

  const tasks: Array<{ storeName: string; token: string }> = [];
  for (const k of Object.keys(cfg.storeTokens)) tasks.push({ storeName: k, token: cfg.storeTokens[k] });
  if (tasks.length === 0 && cfg.access_token) tasks.push({ storeName: "_default_", token: cfg.access_token });

  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const fromTime = new Date(); fromTime.setDate(fromTime.getDate() - cfg.ordersDaysBack);

  for (const t of tasks) {
    try {
      const aggToday: Map<string, number> = new Map();    // 商品ID -> 今日成交单数
      const aggPending: Map<string, number> = new Map();  // 待发货
      const aggShipping: Map<string, number> = new Map(); // 待收货

      let page = 1;
      const pageSize = 100;
      let total = 0;
      do {
        const r = await callPddApi(
          { client_id: cfg.client_id, client_secret: cfg.client_secret, access_token: t.token },
          {
            type: "pdd.erp.order.list.get",
            params: {
              page, page_size: pageSize,
              start_pay_time: Math.floor(fromTime.getTime() / 1000),
              end_pay_time: Math.floor(Date.now() / 1000),
            },
            gateway: cfg.gateway,
          }
        );
        if (!r.success) { failed++; break; }
        const list: any[] = r.data?.order_list || r.data?.order_list_get_response?.order_list || [];
        total = Number(r.data?.total || r.data?.total_count || list.length);
        for (const o of list) {
          const status = Number(o.pdd_order_status ?? o.order_status ?? -1);
          const payTime = Number(o.pay_time || 0) * 1000;
          const items: any[] = o.item_list || o.order_item_list || (o.goods_id ? [{ goods_id: o.goods_id }] : []);
          for (const it of items) {
            const gid = String(it.goods_id || "");
            if (!gid) continue;
            // 今日成交
            if (payTime >= todayStart.getTime()) {
              aggToday.set(gid, (aggToday.get(gid) || 0) + 1);
            }
            // PDD 状态约定：1=待发货，2=已发货待收货，3=已签收/已完成
            if (status === 1) aggPending.set(gid, (aggPending.get(gid) || 0) + 1);
            else if (status === 2) aggShipping.set(gid, (aggShipping.get(gid) || 0) + 1);
          }
        }
        if (list.length < pageSize) break;
        page++;
      } while (page <= 100);

      // 更新最近 N 天内的处理事件
      const since = new Date(); since.setDate(since.getDate() - cfg.ordersDaysBack);
      const events = await eventRepo
        .createQueryBuilder("e")
        .where("e.接收时间 >= :since", { since })
        .andWhere(t.storeName !== "_default_" ? "e.店铺名称 = :n" : "1=1", { n: t.storeName })
        .getMany();
      for (const ev of events) {
        if (!ev.商品ID) continue;
        const gid = String(ev.商品ID);
        const today = aggToday.get(gid) || 0;
        const pend = aggPending.get(gid) || 0;
        const ship = aggShipping.get(gid) || 0;
        ev.当天成交数量 = String(today);
        ev.待发货 = String(pend);
        ev.待收货 = String(ship);
        await eventRepo.save(ev);
        updated++;
      }
      storesDone++;
    } catch (e: any) {
      logger.error(`[PDD API] 同步订单失败 store=${t.storeName}:`, e?.message || e);
      failed++;
    }
  }

  recordSync("orders", failed === 0, `店铺${storesDone}，更新事件${updated}，失败${failed}`);
  return { stores: storesDone, updated, failed };
}

/* ===================== 同步：资金流水（仅展示用，可选） ===================== */
export async function syncTradeListOnce(): Promise<{ count: number; failed: number }> {
  const cfg = await loadDecryptedConfig();
  let count = 0, failed = 0;
  const tokens = Object.values(cfg.storeTokens);
  if (tokens.length === 0 && cfg.access_token) tokens.push(cfg.access_token);
  for (const tk of tokens) {
    try {
      const r = await callPddApi(
        { client_id: cfg.client_id, client_secret: cfg.client_secret, access_token: tk },
        { type: "pdd.servicemarket.tradelist.get", params: { page: 1, page_size: 50 }, gateway: cfg.gateway }
      );
      if (!r.success) { failed++; continue; }
      const list: any[] = r.data?.trade_list || r.data?.list || [];
      count += list.length;
    } catch { failed++; }
  }
  recordSync("tradeList", failed === 0, `获取${count}条流水，失败${failed}`);
  return { count, failed };
}

/* ===================== 上下架（供自动下架/手动下架复用） ===================== */
/**
 * 在 PDD 平台真正下架一个商品。
 *  - 当 PDD_API.apiOffShelfEnabled = true 时被调用。
 *  - 失败不抛错，仅返回 success=false，由调用方决定是否仍保留本地下架记录。
 */
export async function offShelfGoodsViaApi(storeName: string, goodsId: number): Promise<{ success: boolean; message: string }> {
  const cfg = await loadDecryptedConfig();
  if (!cfg.enabled) return { success: false, message: "API 模式未启用" };
  if (!cfg.apiOffShelfEnabled) return { success: false, message: "API 下架开关未启用" };
  const cred = buildCred(cfg, storeName);
  if (!cred.access_token) return { success: false, message: `店铺 ${storeName} 未配置 access_token` };
  const r = await callPddApi(cred, {
    type: "pdd.goods.sale.status.set",
    params: { goods_id: goodsId, is_onsale: 0 },
    gateway: cfg.gateway,
  });
  if (r.success) return { success: true, message: "PDD 平台下架成功" };
  return { success: false, message: `${r.errorCode || ""} ${r.errorMsg || "下架失败"}` };
}

export async function onShelfGoodsViaApi(storeName: string, goodsId: number): Promise<{ success: boolean; message: string }> {
  const cfg = await loadDecryptedConfig();
  if (!cfg.enabled) return { success: false, message: "API 模式未启用" };
  const cred = buildCred(cfg, storeName);
  if (!cred.access_token) return { success: false, message: `店铺 ${storeName} 未配置 access_token` };
  const r = await callPddApi(cred, {
    type: "pdd.goods.sale.status.set",
    params: { goods_id: goodsId, is_onsale: 1 },
    gateway: cfg.gateway,
  });
  if (r.success) return { success: true, message: "PDD 平台上架成功" };
  return { success: false, message: `${r.errorCode || ""} ${r.errorMsg || "上架失败"}` };
}

/* ===================== 调度器 ===================== */
function clearTimers() {
  for (const t of timers) clearInterval(t);
  timers = [];
}

/**
 * 启动后台调度：按 GUI 配置的间隔分别同步商品/订单/店铺/流水。
 * 每次重新调度前会清掉旧定时器；配置变更后调用方应再次调用本函数。
 */
export async function startPddApiScheduler(): Promise<void> {
  clearTimers();
  const cfg = await loadDecryptedConfig();
  if (!cfg.enabled) {
    logger.info("[PDD API] 调度器未启用");
    return;
  }
  if (!cfg.client_id || !cfg.client_secret) {
    logger.warn("[PDD API] 调度器未启动：缺少 client_id/client_secret");
    return;
  }

  const guard = (name: string, fn: () => Promise<any>) => async () => {
    try {
      logger.info(`[PDD API] 开始同步 ${name}`);
      await fn();
    } catch (e: any) {
      logger.error(`[PDD API] 同步 ${name} 异常:`, e?.message || e);
    }
  };

  if (cfg.syncMallInfo) {
    timers.push(setInterval(guard("店铺信息", syncMallInfoOnce), cfg.intervalMallInfoMin * 60 * 1000));
  }
  if (cfg.syncGoods) {
    timers.push(setInterval(guard("商品列表", syncGoodsOnce), cfg.intervalGoodsMin * 60 * 1000));
  }
  if (cfg.syncOrders) {
    timers.push(setInterval(guard("订单数据", syncOrdersOnce), cfg.intervalOrdersMin * 60 * 1000));
  }
  if (cfg.syncTradeList) {
    timers.push(setInterval(guard("资金流水", syncTradeListOnce), cfg.intervalTradeListMin * 60 * 1000));
  }
  logger.info(
    `[PDD API] 调度器已启动: mallInfo=${cfg.syncMallInfo}/${cfg.intervalMallInfoMin}m, ` +
    `goods=${cfg.syncGoods}/${cfg.intervalGoodsMin}m, ` +
    `orders=${cfg.syncOrders}/${cfg.intervalOrdersMin}m, ` +
    `trade=${cfg.syncTradeList}/${cfg.intervalTradeListMin}m`
  );
}

export function stopPddApiScheduler(): void {
  clearTimers();
}
