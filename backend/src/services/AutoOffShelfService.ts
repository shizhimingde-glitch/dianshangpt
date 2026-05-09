import { AppDataSource } from "../config/database";
import { 商品列表 } from "../entities/商品列表";
import { 下架商品 } from "../entities/下架商品";
import { 处理历史记录 } from "../entities/处理历史记录";
import { getConfig, CONFIG_GROUPS } from "./SystemConfigService";
import { offShelfGoodsViaApi } from "./PddApiSyncService";
import logger from "../utils/logger";
import { LessThan } from "typeorm";

interface AutoOffShelfConfig {
  enabled: boolean;
  daysThreshold: number;
  dailyRunTime: string; // "HH:MM"
  // 低曝光连续自动下架
  lowExposureEnabled: boolean;
  lowExposureDays: number; // 1-3
  lowExposureThreshold: number;
}

let timer: NodeJS.Timeout | null = null;
let lastRunDate: string = ""; // 记录已执行过的日期 YYYY-MM-DD，避免重复执行

/**
 * 执行自动下架逻辑：
 *   规则1（巡检超时）：巡检时间距今 ≥ daysThreshold 天
 *   规则2（低曝光连续，可选）：连续 N 天（N=1..3）曝光量 < lowExposureThreshold
 *     - N=1：仅当前曝光量
 *     - N=2：当前曝光量 + 昨天曝光量
 *     - N=3：当前曝光量 + 昨天曝光量 + 前天曝光量
 *     - 新商品历史字段为 NULL 时跳过（B方案：保守不误伤）
 * 两条规则命中的候选合并去重；备注按命中规则生成。
 */
export async function runAutoOffShelf(manual = false): Promise<{ total: number; offShelfCount: number; skipped: number }> {
  const cfg = (await getConfig(CONFIG_GROUPS.AUTO_OFFSHELF)) as AutoOffShelfConfig;
  // 两条规则至少一条启用才执行（manual 模式无视 enabled，但子规则各自的启用开关仍然生效）
  if (!manual && !cfg.enabled) {
    return { total: 0, offShelfCount: 0, skipped: 0 };
  }

  const days = Math.max(1, Math.floor(Number(cfg.daysThreshold) || 3));
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  const lowDays = Math.min(3, Math.max(1, Math.floor(Number(cfg.lowExposureDays) || 3)));
  const lowThreshold = Math.max(0, Math.floor(Number(cfg.lowExposureThreshold) || 30));

  const productRepo = AppDataSource.getRepository(商品列表);
  const offShelfRepo = AppDataSource.getRepository(下架商品);
  const historyRepo = AppDataSource.getRepository(处理历史记录);

  // —— 规则1 候选 ——
  const rule1List = await productRepo.find({ where: { 巡检时间: LessThan(cutoff) } });

  // —— 规则2 候选 ——
  let rule2List: 商品列表[] = [];
  if (cfg.lowExposureEnabled) {
    const qb = productRepo.createQueryBuilder("p").where("p.曝光量 < :t", { t: lowThreshold });
    if (lowDays >= 2) {
      qb.andWhere("p.昨天曝光量 IS NOT NULL AND p.昨天曝光量 < :t", { t: lowThreshold });
    }
    if (lowDays >= 3) {
      qb.andWhere("p.前天曝光量 IS NOT NULL AND p.前天曝光量 < :t", { t: lowThreshold });
    }
    rule2List = await qb.getMany();
  }

  // —— 合并候选并记录命中规则（用于备注）——
  const candidateMap = new Map<number, { product: 商品列表; rule1: boolean; rule2: boolean }>();
  for (const p of rule1List) {
    if (!p.商品ID) continue;
    candidateMap.set(Number(p.商品ID), { product: p, rule1: true, rule2: false });
  }
  for (const p of rule2List) {
    if (!p.商品ID) continue;
    const key = Number(p.商品ID);
    const existing = candidateMap.get(key);
    if (existing) existing.rule2 = true;
    else candidateMap.set(key, { product: p, rule1: false, rule2: true });
  }

  let offShelfCount = 0;
  let skipped = 0;

  for (const { product, rule1, rule2 } of candidateMap.values()) {
    try {
      if (!product.商品ID || !product.店铺名称) {
        skipped++;
        continue;
      }

      // 组装备注
      const reasons: string[] = [];
      if (rule1) reasons.push(`巡检时间超过${days}天未更新`);
      if (rule2) reasons.push(`连续${lowDays}天曝光量 < ${lowThreshold}`);
      let remark = `${reasons.join("；")}，系统自动下架`;

      // 若启用了 PDD API 模式且开启了 API 下架，则在 PDD 平台真正下架（失败不影响本地下架记录）
      try {
        const apiResult = await offShelfGoodsViaApi(product.店铺名称, Number(product.商品ID));
        if (apiResult.success) {
          remark += `；API 下架成功`;
        } else if (apiResult.message && !apiResult.message.includes("未启用")) {
          remark += `；API 下架失败: ${apiResult.message}`;
          logger.warn(`PDD API 下架失败 商品ID=${product.商品ID} ${apiResult.message}`);
        }
      } catch (apiErr: any) {
        logger.error(`调用 PDD API 下架异常 商品ID=${product.商品ID}:`, apiErr?.message || apiErr);
      }

      // 去重：若下架商品表已存在相同 (店铺名称, 商品ID)，跳过
      const exists = await offShelfRepo.findOne({
        where: { 店铺名称: product.店铺名称, 商品ID: Number(product.商品ID) },
      });
      if (exists) {
        // 即便已存在，也应该从商品列表里删除（与手动下架一致）
        await productRepo.delete({ 商品ID: Number(product.商品ID) });
        skipped++;
        continue;
      }

      // 写入下架商品
      const newItem = offShelfRepo.create({
        店铺名称: product.店铺名称,
        商品ID: Number(product.商品ID),
        状态: "已下架",
      });
      await offShelfRepo.save(newItem);

      // 从商品列表删除
      await productRepo.delete({ 商品ID: Number(product.商品ID) });

      // 写入处理历史记录（留痕）
      const historyItem = historyRepo.create({
        名称: product.商品名称,
        商品ID: String(product.商品ID),
        店铺名称: product.店铺名称,
        状态: "已下架",
        处理情况: "自动下架",
        备注: remark,
        曝光量: product.曝光量,
        上一条曝光量: product.上一条曝光量,
        十二小时前曝光量: product.十二小时前曝光量,
        接收时间: product.巡检时间,
        处理时间: new Date(),
      });
      await historyRepo.save(historyItem);

      offShelfCount++;
    } catch (err) {
      logger.error(`自动下架商品失败 商品ID=${product.商品ID}:`, err);
      skipped++;
    }
  }

  logger.info(
    `自动下架执行完成: 规则1候选${rule1List.length}条，规则2候选${rule2List.length}条，合并${candidateMap.size}条，已下架${offShelfCount}条，跳过${skipped}条（超时阈值${days}天；低曝光${cfg.lowExposureEnabled ? `启用 ${lowDays}天/${lowThreshold}` : "未启用"}）${manual ? " [手动]" : ""}`
  );

  return { total: candidateMap.size, offShelfCount, skipped };
}

/**
 * 每分钟检查一次是否到达预设执行时间，到了就触发一次。同一天只执行一次。
 */
async function tick(): Promise<void> {
  try {
    const cfg = (await getConfig(CONFIG_GROUPS.AUTO_OFFSHELF)) as AutoOffShelfConfig;
    if (!cfg.enabled) return;

    const now = new Date();
    const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    if (lastRunDate === today) return;

    const [h, m] = String(cfg.dailyRunTime || "03:00").split(":").map(Number);
    if (isNaN(h) || isNaN(m)) return;

    if (now.getHours() === h && now.getMinutes() === m) {
      lastRunDate = today;
      await runAutoOffShelf(false);
    }
  } catch (err) {
    logger.error("自动下架定时检查失败:", err);
  }
}

/**
 * 启动定时调度器：每 60 秒检查一次
 */
export function startAutoOffShelfScheduler(): void {
  if (timer) return;
  timer = setInterval(tick, 60 * 1000);
  logger.info("自动下架调度器已启动（每分钟检查）");
}

export function stopAutoOffShelfScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
