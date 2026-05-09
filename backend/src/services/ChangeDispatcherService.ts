import { AppDataSource } from "../config/database";
import { 商品流量检测 } from "../entities/商品流量检测";
import { 自动化店铺列表 } from "../entities/自动化店铺列表";
import { 店铺流量检测 } from "../entities/店铺流量检测";
import { processTrafficAlert } from "./TrafficAlertService";
import logger from "../utils/logger";

/**
 * 数据变更分发服务
 *
 * 后端每隔 2 秒轮询 数据变更事件 表，消费未处理事件：
 * - 商品流量检测 INSERT → 触发预警计算 + 推送 socket
 * - 自动化店铺列表 INSERT/UPDATE → 同步到店铺流量检测（历史记录）
 * - 其他表变更 → 推送 socket 通知前端刷新
 *
 * 频道命名: db:changed:<表名>
 */

interface ChangeEvent {
  ID: number;
  表名: string;
  操作类型: string;
  主键值: string | null;
  变更时间: Date;
}

let pollingTimer: ReturnType<typeof setInterval> | null = null;
let isProcessing = false;

/** 安全获取 Socket.IO 实例，前端未连接时返回 null */
function tryGetIO() {
  try {
    const { getIO } = require("../socket");
    return getIO();
  } catch {
    return null;
  }
}

/** 消费一批变更事件 */
async function consumeEvents(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  try {
    if (!AppDataSource.isInitialized) return;

    // 取最多 100 条未消费事件
    const events: ChangeEvent[] = await AppDataSource.query(
      `SELECT TOP 100 ID, [表名], [操作类型], [主键值], [变更时间]
       FROM [dbo].[数据变更事件]
       WHERE [已消费] = 0
       ORDER BY ID ASC`
    );

    if (events.length === 0) return;

    const consumedIds: number[] = [];

    // 按表名分组去重，同一表在一批中只推一次
    const changedTables = new Set<string>();
    // 同商品ID取最大记录ID（只处理最新一条，跳过中间态）
    const trafficLatestByProduct = new Map<string, string>();
    // 自动化店铺列表的 INSERT/UPDATE 事件主键
    const storeEventIds: string[] = [];

    for (const evt of events) {
      consumedIds.push(evt.ID);
      changedTables.add(evt.表名);

      // 收集商品流量检测的 INSERT 事件，同商品仅保留最后一条
      if (evt.表名 === "商品流量检测" && evt.操作类型 === "INSERT" && evt.主键值) {
        trafficLatestByProduct.set(evt.主键值, evt.主键值);
      }

      // 收集自动化店铺列表的 INSERT/UPDATE 事件
      if (evt.表名 === "自动化店铺列表" && (evt.操作类型 === "INSERT" || evt.操作类型 === "UPDATE") && evt.主键值) {
        storeEventIds.push(evt.主键值);
      }
    }

    // ===== 处理商品流量检测预警（按商品ID去重，只处理最新记录） =====
    const trafficInsertIds = Array.from(trafficLatestByProduct.values());
    if (trafficInsertIds.length > 0) {
      const trafficRepo = AppDataSource.getRepository(商品流量检测);
      // 先查出所有记录，按商品ID分组取最大ID
      const records: 商品流量检测[] = [];
      for (const idStr of trafficInsertIds) {
        try {
          const record = await trafficRepo.findOne({ where: { ID: parseInt(idStr, 10) } as any });
          if (record) records.push(record);
        } catch (err) {
          logger.error(`查询流量记录失败 (ID=${idStr}):`, err);
        }
      }

      // 按商品ID分组，每个商品只保留ID最大的记录
      const latestByProduct = new Map<any, 商品流量检测>();
      for (const rec of records) {
        const pid = rec.商品ID;
        const existing = latestByProduct.get(pid);
        if (!existing || rec.ID > existing.ID) {
          latestByProduct.set(pid, rec);
        }
      }

      const io = tryGetIO();
      for (const [, record] of latestByProduct) {
        try {
          const result = await processTrafficAlert(record);
          if (result.triggered && result.eventRecord && io) {
            // 预警触发，推送预警事件给前端（前端未连接时跳过推送，不影响预警写入）
            io.emit("db:changed:处理事件", {
              type: "INSERT",
              data: result.eventRecord,
            });
          }
        } catch (err) {
          logger.error(`处理预警失败 (商品ID=${record.商品ID}):`, err);
        }
      }
    }

    // ===== 自动化店铺列表 → 同步到店铺流量检测（作为历史记录） =====
    if (storeEventIds.length > 0) {
      // 同一店铺去重，只取最后一个事件
      const uniqueStoreIds = [...new Set(storeEventIds)];
      const storeRepo = AppDataSource.getRepository(自动化店铺列表);
      const storeTrafficRepo = AppDataSource.getRepository(店铺流量检测);

      for (const idStr of uniqueStoreIds) {
        try {
          const store = await storeRepo.findOne({ where: { ID: parseInt(idStr, 10) } as any });
          if (store) {
            const trafficRecord = storeTrafficRepo.create({
              店铺名称: store.店铺名称 || "",
              检测时间: store.巡检时间 || new Date(),
              电脑编号: store.电脑编号 || "",
              总曝光量: store.总曝光量 || "",
              备注: store.备注 || "",
            });
            await storeTrafficRepo.save(trafficRecord);
            logger.info(`店铺流量同步：${store.店铺名称}，总曝光量=${store.总曝光量}`);
          }
        } catch (err) {
          logger.error(`店铺流量同步失败 (ID=${idStr}):`, err);
        }
      }
    }

    // ===== 向前端广播变更通知（Socket 不可用时跳过，不影响核心逻辑） =====
    const io = tryGetIO();
    if (io) {
      for (const tableName of changedTables) {
        if (tableName === "商品流量检测") continue;
        io.emit(`db:changed:${tableName}`, {
          table: tableName,
          timestamp: new Date().toISOString(),
        });
      }
    }

    // ===== 标记已消费 =====
    if (consumedIds.length > 0) {
      const idList = consumedIds.join(",");
      await AppDataSource.query(
        `UPDATE [dbo].[数据变更事件] SET [已消费] = 1 WHERE ID IN (${idList})`
      );
    }
  } catch (err) {
    logger.error("变更事件消费异常:", err);
  } finally {
    isProcessing = false;
  }
}

/** 启动变更分发轮询 */
export function startChangeDispatcher(intervalMs = 2000): void {
  if (pollingTimer) return;
  logger.info(`变更分发服务已启动，轮询间隔 ${intervalMs}ms`);
  pollingTimer = setInterval(consumeEvents, intervalMs);
}

/** 停止变更分发轮询 */
export function stopChangeDispatcher(): void {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
    logger.info("变更分发服务已停止");
  }
}

/** 清理已消费的旧事件（可定期调用） */
export async function cleanOldEvents(retainHours = 24): Promise<void> {
  try {
    await AppDataSource.query(
      `DELETE FROM [dbo].[数据变更事件]
       WHERE [已消费] = 1 AND [变更时间] < DATEADD(HOUR, -${retainHours}, GETDATE())`
    );
  } catch (err) {
    logger.error("清理旧变更事件失败:", err);
  }
}
