import { AppDataSource } from "../config/database";
import { 商品列表 } from "../entities/商品列表";
import { 商品流量检测 } from "../entities/商品流量检测";
import { 处理事件 } from "../entities/处理事件";
import { 处理历史记录 } from "../entities/处理历史记录";
import { 自动化店铺列表 } from "../entities/自动化店铺列表";
import { getAlertConfig, isBypassed } from "./AlertConfigService";
import { sendWxPush } from "./WxPushService";
import logger from "../utils/logger";

/**
 * 预警计算服务
 * 
 * 在商品流量检测新增记录后调用，完成：
 * 1. 更新商品列表当前态 + 预警态
 * 2. 判断是否触发一级/二级预警
 * 3. 命中旁路关键词时跳过写处理事件
 * 4. 触发时写入处理事件并返回事件数据
 */

export interface AlertResult {
  triggered: boolean;
  level: 0 | 1 | 2;
  eventRecord?: 处理事件;
}

export async function processTrafficAlert(latestRecord: 商品流量检测): Promise<AlertResult> {
  const productId = latestRecord.商品ID;
  const productName = latestRecord.商品名称 || "";
  const shopName = latestRecord.店铺名称 || "";
  const currentExposure = latestRecord.曝光量 || 0;
  const inspectionTime = latestRecord.巡检时间 || new Date();

  const config = await getAlertConfig();

  // ========== 1. 查询上一条同商品ID记录 ==========
  const trafficRepo = AppDataSource.getRepository(商品流量检测);
  const prevRecord = await trafficRepo
    .createQueryBuilder("r")
    .where("r.商品ID = :pid", { pid: productId })
    .andWhere("r.ID < :currentId", { currentId: latestRecord.ID })
    .orderBy("r.ID", "DESC")
    .getOne();

  const prevExposure = prevRecord?.曝光量 ?? 0;

  // ========== 2. 查询历史曝光数据 ==========
  const inspectionHour = inspectionTime.getHours();

  // 当天 00:00:00
  const todayStart = new Date(inspectionTime);
  todayStart.setHours(0, 0, 0, 0);

  // 昨天的时间范围
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);
  const yesterdayEnd = new Date(todayStart);
  yesterdayEnd.setMilliseconds(-1); // 昨天 23:59:59.999

  // 前天的时间范围
  const dayBeforeStart = new Date(yesterdayStart);
  dayBeforeStart.setDate(dayBeforeStart.getDate() - 1);
  const dayBeforeEnd = new Date(yesterdayStart);
  dayBeforeEnd.setMilliseconds(-1); // 前天 23:59:59.999

  // 12小时前的时间点
  const twelveHoursAgo = new Date(inspectionTime.getTime() - 12 * 60 * 60 * 1000);

  // (2) 昨天曝光量：昨天（前一天日期范围内）最后一条记录的曝光量
  const yesterdayRecord = await trafficRepo
    .createQueryBuilder("r")
    .where("r.商品ID = :pid", { pid: productId })
    .andWhere("r.巡检时间 >= :start", { start: yesterdayStart })
    .andWhere("r.巡检时间 <= :end", { end: yesterdayEnd })
    .orderBy("r.巡检时间", "DESC")
    .addOrderBy("r.ID", "DESC")
    .getOne();
  const yesterdayExposure = yesterdayRecord?.曝光量 ?? 0;

  // (5) 前天曝光量：前天（前两天日期范围内）最后一条记录的曝光量
  const dayBeforeYesterdayRecord = await trafficRepo
    .createQueryBuilder("r")
    .where("r.商品ID = :pid", { pid: productId })
    .andWhere("r.巡检时间 >= :start", { start: dayBeforeStart })
    .andWhere("r.巡检时间 <= :end", { end: dayBeforeEnd })
    .orderBy("r.巡检时间", "DESC")
    .addOrderBy("r.ID", "DESC")
    .getOne();
  const dayBeforeYesterdayExposure = dayBeforeYesterdayRecord?.曝光量 ?? 0;

  // (4) 十二小时前曝光量：查找12小时前时间点之前的最后一条记录
  const twelveHoursAgoRecord = await trafficRepo
    .createQueryBuilder("r")
    .where("r.商品ID = :pid", { pid: productId })
    .andWhere("r.巡检时间 <= :cutoff", { cutoff: twelveHoursAgo })
    .orderBy("r.巡检时间", "DESC")
    .addOrderBy("r.ID", "DESC")
    .getOne();
  const twelveHoursAgoExposure = twelveHoursAgoRecord?.曝光量 ?? 0;

  // 计算十二小时前曝光量（差值）
  let twelveHourExposure: number;
  if (inspectionHour >= 12) {
    // 超过12点：当前曝光量 - 12小时前最后一条曝光量
    twelveHourExposure = currentExposure - twelveHoursAgoExposure;
  } else {
    // 12点之前（跨天）：当前曝光量 + 昨天最后一条曝光量 - 12小时前最后一条曝光量
    twelveHourExposure = currentExposure + yesterdayExposure - twelveHoursAgoExposure;
  }
  if (twelveHourExposure < 0) twelveHourExposure = 0;

  // ========== 3. 更新商品列表当前态 ==========
  const productRepo = AppDataSource.getRepository(商品列表);
  let product = await productRepo.findOne({ where: { 商品ID: productId } as any });

  if (!product) {
    logger.warn(`商品列表中未找到商品ID=${productId}，跳过预警`);
    return { triggered: false, level: 0 };
  }

  const eventRepo = AppDataSource.getRepository(处理事件);

  // 更新快照字段
  product.曝光量 = currentExposure;
  product.巡检时间 = inspectionTime;
  product.上一条曝光量 = prevExposure;
  product.十二小时前曝光量 = twelveHourExposure;
  product.昨天曝光量 = yesterdayExposure;
  product.前天曝光量 = dayBeforeYesterdayExposure;

  // ========== 4. 预警状态跃迁判断 ==========
  // 回落重置：曝光量低于一级阈值时清零所有触发状态
  if (currentExposure < config.level1Threshold) {
    product.当前预警级别 = 0;
    product.一级预警已触发 = false;
    product.二级预警已触发 = false;
    await productRepo.save(product);
    return { triggered: false, level: 0 };
  }

  // 计算增长率
  let riseRate = 0;
  if (prevExposure > 0) {
    riseRate = (currentExposure - prevExposure) / prevExposure;
  }

  // 判断二级预警（优先级高于一级）
  const isLevel2 =
    currentExposure > config.level2Threshold &&
    prevExposure > 0 &&
    riseRate >= config.level2RiseRate;

  // 判断一级预警
  const isLevel1 =
    !isLevel2 &&
    currentExposure >= config.level1Threshold;

  // 同时满足一级和二级条件时，只触发二级
  let triggerLevel: 0 | 1 | 2 = 0;
  let remark = "";

  if (isLevel2) {
    triggerLevel = 2;
    remark = "重点关注";
    product.当前预警级别 = 2;
    product.二级预警已触发 = true;
    product.一级预警已触发 = false; // 二级触发时清除一级标志
    product.最后预警时间 = new Date();
  } else if (isLevel1) {
    triggerLevel = 1;
    remark = "重点观察";
    product.当前预警级别 = 1;
    product.一级预警已触发 = true;
    product.二级预警已触发 = false; // 一级触发时清除二级标志
    product.最后预警时间 = new Date();
  }

  // 保存商品列表更新（无论是否触发都要保存快照）
  await productRepo.save(product);

  // ========== 5. 旁路判断 ==========
  if (triggerLevel > 0 && await isBypassed(productName)) {
    logger.info(`商品[${productName}](ID:${productId})命中旁路关键词，跳过写处理事件`);
    return { triggered: false, level: 0 };
  }

  // ========== 6. 自动归档同商品旧预警 + 写入新处理事件 ==========
  if (triggerLevel === 0) {
    return { triggered: false, level: 0 };
  }

  // 从店铺表取经营数据
  const shopRepo = AppDataSource.getRepository(自动化店铺列表);
  const shop = await shopRepo.findOne({ where: { 店铺名称: shopName } as any });

  const historyRepo = AppDataSource.getRepository(处理历史记录);

  // 自动归档：同商品ID的旧预警 → 移到历史记录
  const existingEvents = await eventRepo.find({ where: { 商品ID: String(productId) } as any });
  for (const oldEvent of existingEvents) {
    const history = historyRepo.create({
      名称: oldEvent.名称,
      商品ID: oldEvent.商品ID,
      状态: "已处理",
      备注: "自动处理",
      曝光量: oldEvent.曝光量,
      处理情况: "新预警触发，系统自动归档",
      接收时间: oldEvent.接收时间,
      十二小时前曝光量: oldEvent.十二小时前曝光量,
      上一条曝光量: oldEvent.上一条曝光量,
      前一天总曝光量: oldEvent.前一天总曝光量,
      当天成交数量: oldEvent.当天成交数量,
      当前余额: oldEvent.当前余额,
      店铺名称: oldEvent.店铺名称,
      待发货: oldEvent.待发货,
      待收货: oldEvent.待收货,
      处理时间: new Date(),
      原事件ID: oldEvent.ID,
    });
    await historyRepo.save(history);
    await eventRepo.delete(oldEvent.ID);
    logger.info(`自动归档旧预警：商品ID=${productId}，旧事件ID=${oldEvent.ID}`);
  }

  const newEvent = eventRepo.create({
    名称: productName,
    商品ID: String(productId),
    状态: "待处理",
    处理情况: "",
    备注: remark,
    曝光量: currentExposure,
    上一条曝光量: prevExposure,
    十二小时前曝光量: twelveHourExposure,
    前一天总曝光量: yesterdayExposure,
    店铺名称: shopName,
    接收时间: new Date(),
    当天成交数量: shop?.当天成交数量 ?? "",
    当前余额: shop?.当前余额 ?? "",
    待发货: shop?.待发货 ?? "",
    待收货: shop?.待收货 ?? "",
  });

  const savedEvent = await eventRepo.save(newEvent);
  logger.info(`预警触发：商品[${productName}](ID:${productId}) ${triggerLevel}级预警，事件ID=${savedEvent.ID}`);

  // 同步发送微信推送（异步，不阻塞主流程）
  sendWxPush({
    商品ID: String(productId),
    店铺名称: shopName,
    商品名称: productName,
    曝光量: currentExposure,
    上一条曝光量: prevExposure,
    十二小时前曝光量: twelveHourExposure,
    前一天总曝光量: yesterdayExposure,
    当天成交量: shop?.当天成交数量 ?? "",
    待发货: shop?.待发货 ?? "",
    待收货: shop?.待收货 ?? "",
    当前余额: shop?.当前余额 ?? "",
    备注: remark,
    接收时间: new Date(),
  }).catch((err) => logger.error("微信推送异常:", err));

  return { triggered: true, level: triggerLevel, eventRecord: savedEvent };
}
