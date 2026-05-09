import { Router, Request, Response } from "express";
import { authController } from "../controllers/AuthController";
import { authMiddleware, AuthRequest } from "../middleware/auth";
import { AppDataSource } from "../config/database";
import { 自动化店铺列表 } from "../entities/自动化店铺列表";
import { 自动化电脑列表 } from "../entities/自动化电脑列表";
import { 商品列表 } from "../entities/商品列表";
import { 处理事件 } from "../entities/处理事件";
import { 店铺流量检测 } from "../entities/店铺流量检测";
import { 商品流量检测 } from "../entities/商品流量检测";
import { 自动上架 } from "../entities/自动上架";
import { alertService } from "../services/AlertService";
import { processTrafficAlert } from "../services/TrafficAlertService";
import { sendWxPush } from "../services/WxPushService";
import { 处理历史记录 } from "../entities/处理历史记录";
import { encryptGuacToken, GUAC_PORT, PORT, isGuacReady } from "../app";
import logger from "../utils/logger";
import bcrypt from "bcryptjs";
import { User } from "../entities/User";
import { Organization } from "../entities/Organization";
import { checkSchemaStatus, initializeSchema, initializeAdmin } from "../services/DatabaseInitService";
import { 客户端状态 } from "../entities/客户端状态";
import { 热更新任务 } from "../entities/热更新任务";
import { 系统配置 } from "../entities/系统配置";
import { 服务器电脑列表 } from "../entities/服务器电脑列表";

function sanitizeComputer(computer: 自动化电脑列表) {
  const { 远程密码密文, ...rest } = computer as 自动化电脑列表 & { 远程密码密文?: string };
  return {
    ...rest,
    远程密码已配置: Boolean(远程密码密文),
  };
}

const router = Router();

router.post("/auth/register", authController.register);
router.post("/auth/login", authController.login);
router.get("/auth/profile", authMiddleware, authController.getProfile);

// 验证管理员密码（供 Electron 看门狗/卸载使用，不需要JWT）
router.post("/auth/verify-admin", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ error: "数据库未连接" });
    }
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ error: "请输入密码" });
    }
    const userRepo = AppDataSource.getRepository(User);
    const admin = await userRepo.findOne({ where: { role: "admin" } });
    if (!admin) {
      return res.status(404).json({ error: "未找到管理员账户" });
    }
    const valid = await bcrypt.compare(password, admin.password);
    if (!valid) {
      return res.status(401).json({ error: "密码错误" });
    }
    res.json({ code: 200, message: "验证通过" });
  } catch (error) {
    logger.error("验证管理员密码失败:", error);
    res.status(500).json({ error: "验证失败" });
  }
});

// 重置管理员密码（供 Electron 管理界面使用，不需要JWT）
router.post("/auth/reset-admin-password", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ error: "数据库未连接" });
    }
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: "密码长度不能少于6位" });
    }
    const userRepo = AppDataSource.getRepository(User);
    let admin = await userRepo.findOne({ where: { role: "admin" } });
    if (!admin) {
      // 管理员不存在则创建
      const hashed = await bcrypt.hash(newPassword, 10);
      admin = userRepo.create({
        username: "admin",
        password: hashed,
        role: "admin",
        FGC_Creator: "system",
      });
      await userRepo.save(admin);
      return res.json({ code: 200, message: "管理员账户已创建" });
    }
    admin.password = await bcrypt.hash(newPassword, 10);
    await userRepo.save(admin);
    res.json({ code: 200, message: "管理员密码已重置" });
  } catch (error) {
    logger.error("重置管理员密码失败:", error);
    res.status(500).json({ error: "重置失败" });
  }
});

// ========== 数据库初始化 API ==========
router.get("/database/check-schema", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行此操作" });
    }
    const status = await checkSchemaStatus();
    res.json({ code: 200, data: status });
  } catch (error) {
    logger.error("检测数据库结构失败:", error);
    res.status(500).json({ error: "检测失败" });
  }
});

router.post("/database/initialize", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行此操作" });
    }
    // 1. 初始化表结构
    const schemaResult = await initializeSchema();
    if (!schemaResult.success) {
      return res.status(500).json({ error: schemaResult.message });
    }
    // 2. 初始化管理员账号
    const adminResult = await initializeAdmin();

    res.json({
      code: 200,
      message: "初始化完成",
      data: {
        schema: schemaResult.message,
        admin: adminResult.message,
      },
    });
  } catch (error) {
    logger.error("初始化数据库失败:", error);
    res.status(500).json({ error: "初始化失败" });
  }
});

router.get("/shops", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const shopRepository = AppDataSource.getRepository(自动化店铺列表);
    const productRepository = AppDataSource.getRepository(商品列表);
    const computerRepository = AppDataSource.getRepository(自动化电脑列表);
    const shops = await shopRepository.find();

    // 批量查询每个店铺的实际商品数量
    const productCounts = await productRepository
      .createQueryBuilder("p")
      .select("p.店铺名称", "shopName")
      .addSelect("COUNT(*)", "cnt")
      .groupBy("p.店铺名称")
      .getRawMany();
    const countMap = new Map<string, number>();
    for (const row of productCounts) {
      countMap.set(row.shopName, Number(row.cnt));
    }

    // 批量查询电脑自定义名称
    const computers = await computerRepository.find();
    const computerNameMap = new Map<string, string>();
    for (const c of computers) {
      if (c.电脑编号 && c.自定义名称) {
        computerNameMap.set(c.电脑编号, c.自定义名称);
      }
    }

    // 批量查询每个店铺的昨天曝光量和前天曝光量总和
    const exposureSums = await productRepository
      .createQueryBuilder("p")
      .select("p.店铺名称", "shopName")
      .addSelect("ISNULL(SUM(p.昨天曝光量), 0)", "yesterdaySum")
      .addSelect("ISNULL(SUM(p.前天曝光量), 0)", "dayBeforeSum")
      .groupBy("p.店铺名称")
      .getRawMany();
    const yesterdayMap = new Map<string, number>();
    const dayBeforeMap = new Map<string, number>();
    for (const row of exposureSums) {
      yesterdayMap.set(row.shopName, Number(row.yesterdaySum));
      dayBeforeMap.set(row.shopName, Number(row.dayBeforeSum));
    }

    // 覆盖商品数量为实际计数，填充电脑自定义名称，覆盖昨天/前天曝光量
    for (const shop of shops) {
      shop.商品数量 = countMap.get(shop.店铺名称) ?? 0;
      if (!shop.电脑自定义名称 && shop.电脑编号) {
        shop.电脑自定义名称 = computerNameMap.get(shop.电脑编号) || '';
      }
      shop.昨天总曝光 = yesterdayMap.get(shop.店铺名称) ?? 0;
      shop.前天总曝光量 = dayBeforeMap.get(shop.店铺名称) ?? 0;
    }

    res.json({ code: 200, data: shops });
  } catch (error) {
    logger.error("获取店铺列表失败:", error);
    res.status(500).json({ error: "获取店铺列表失败" });
  }
});

router.get("/computers", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const computerRepository = AppDataSource.getRepository(自动化电脑列表);
    const shopRepository = AppDataSource.getRepository(自动化店铺列表);
    const computers = await computerRepository.find();
    const shops = await shopRepository.find();

    // 统计逻辑
    const computerMap = new Map();
    for (const computer of computers) {
      computerMap.set(computer.电脑编号, computer);
      computer.店铺数量 = 0;
      computer.正常巡检数量 = 0;
    }
    const now = Date.now();
    // 从前端传入的在线阈值（分钟），默认60分钟
    const thresholdMinutes = Math.max(1, Math.min(1440, parseInt(req.query.threshold as string) || 60));
    const ONLINE_THRESHOLD = 1000 * 60 * thresholdMinutes;
    for (const shop of shops) {
      if (!shop.电脑编号) continue;
      const computer = computerMap.get(shop.电脑编号);
      if (!computer) continue;
      // 店铺数量：该电脑下所有店铺（无论是否在巡检）
      computer.店铺数量++;
      // 正常巡检数量：根据前端设置的在线阈值判断
      if (shop.巡检时间 && now - new Date(shop.巡检时间).getTime() < ONLINE_THRESHOLD) {
        computer.正常巡检数量++;
      }
    }
    res.json({ code: 200, data: computers.map(sanitizeComputer) });
  } catch (error) {
    logger.error("获取电脑列表失败:", error);
    res.status(500).json({ error: "获取电脑列表失败" });
  }
});

router.put("/computers/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const computerRepository = AppDataSource.getRepository(自动化电脑列表);
    const computer = await computerRepository.findOne({ where: { ID: Number(req.params.id) } });

    if (!computer) {
      return res.status(404).json({ error: "电脑不存在" });
    }

    const {
      自定义名称,
      备注,
      远程IP,
      远程端口,
      远程用户名,
      远程密码,
      远控协议,
      启用远控,
      远控备注,
    } = req.body;

    computer.自定义名称 = 自定义名称 ?? computer.自定义名称;
    computer.备注 = 备注 ?? computer.备注;
    computer.远程IP = 远程IP ?? computer.远程IP;
    computer.远程端口 = 远程端口 === undefined || 远程端口 === null || 远程端口 === ""
      ? computer.远程端口
      : Number(远程端口);
    computer.远程用户名 = 远程用户名 ?? computer.远程用户名;
    computer.远控协议 = 远控协议 ?? computer.远控协议 ?? "RDP";
    computer.启用远控 = 启用远控 === undefined ? computer.启用远控 : Boolean(启用远控);
    computer.远控备注 = 远控备注 ?? computer.远控备注;
    computer.FGC_LastModifier = req.user?.username || "system";
    computer.FGC_LastModifyDate = new Date();

    if (typeof 远程密码 === "string" && 远程密码.trim()) {
      computer.远程密码密文 = Buffer.from(远程密码, "utf8").toString("base64");
    }

    const savedComputer = await computerRepository.save(computer);
    res.json({ code: 200, data: sanitizeComputer(savedComputer), message: "保存成功" });
  } catch (error) {
    logger.error("更新电脑资料失败:", error);
    res.status(500).json({ error: "更新电脑资料失败" });
  }
});

router.delete("/computers/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行删除操作" });
    }
    const computerRepository = AppDataSource.getRepository(自动化电脑列表);
    const computer = await computerRepository.findOne({ where: { ID: Number(req.params.id) } });
    if (!computer) {
      return res.status(404).json({ error: "电脑不存在" });
    }
    await computerRepository.remove(computer);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除电脑失败:", error);
    res.status(500).json({ error: "删除电脑失败" });
  }
});

router.delete("/shops/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行删除操作" });
    }
    const shopRepository = AppDataSource.getRepository(自动化店铺列表);
    const shop = await shopRepository.findOne({ where: { ID: Number(req.params.id) } });
    if (!shop) {
      return res.status(404).json({ error: "店铺不存在" });
    }
    await shopRepository.remove(shop);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除店铺失败:", error);
    res.status(500).json({ error: "删除店铺失败" });
  }
});

router.get("/products", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const productRepository = AppDataSource.getRepository(商品列表);
    const { shopId, status, page = 1, limit = 20 } = req.query;
    const query = productRepository.createQueryBuilder("product");

    if (shopId) {
      query.where("product.店铺名称 = :shopId", { shopId });
    }
    if (status) {
      query.andWhere("product.商品状态 = :status", { status });
    }

    query.orderBy("product.ID", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [products, total] = await query.getManyAndCount();
    res.json({ code: 200, data: products, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    logger.error("获取商品列表失败:", error);
    res.status(500).json({ error: "获取商品列表失败" });
  }
});

router.get("/events", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const eventRepository = AppDataSource.getRepository(处理事件);
    const { shopId, page = 1, limit = 20 } = req.query;
    const query = eventRepository.createQueryBuilder("event");

    if (shopId) {
      query.where("event.店铺名称 = :shopId", { shopId });
    }

    query.orderBy("event.ID", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [events, total] = await query.getManyAndCount();
    res.json({ code: 200, data: events, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    logger.error("获取处理事件失败:", error);
    res.status(500).json({ error: "获取处理事件失败" });
  }
});

router.get("/alerts", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { shopId } = req.query;
    const alerts = await alertService.getAlerts(shopId as string);
    res.json({ code: 200, data: alerts });
  } catch (error) {
    logger.error("获取警报失败:", error);
    res.status(500).json({ error: "获取警报失败" });
  }
});

router.delete("/alerts", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { shopId } = req.query;
    await alertService.clearAlerts(shopId as string);
    res.json({ message: "警报已清除" });
  } catch (error) {
    logger.error("清除警报失败:", error);
    res.status(500).json({ error: "清除警报失败" });
  }
});

router.get("/health", (req: Request, res: Response) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

router.get("/history/store-traffic", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(店铺流量检测);
    const { page = 1, limit = 20, shopName, startDate, endDate } = req.query;
    const query = repository.createQueryBuilder("record");

    if (shopName) {
      query.where("record.店铺名称 LIKE :shopName", { shopName: `%${shopName}%` });
    }
    if (startDate) {
      query.andWhere("record.检测时间 >= :startDate", { startDate });
    }
    if (endDate) {
      query.andWhere("record.检测时间 <= :endDate", { endDate });
    }

    query.orderBy("record.检测时间", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [data, total] = await query.getManyAndCount();
    res.json({ code: 200, data, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    logger.error("获取店铺流量历史失败:", error);
    res.status(500).json({ error: "获取店铺流量历史失败" });
  }
});

router.get("/history/product-traffic", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(商品流量检测);
    const { page = 1, limit = 20, productName, shopName, startDate, endDate } = req.query;
    const query = repository.createQueryBuilder("record");

    if (productName) {
      query.where("record.商品名称 LIKE :productName", { productName: `%${productName}%` });
    }
    if (shopName) {
      query.andWhere("record.店铺名称 LIKE :shopName", { shopName: `%${shopName}%` });
    }
    if (startDate) {
      query.andWhere("record.巡检时间 >= :startDate", { startDate });
    }
    if (endDate) {
      query.andWhere("record.巡检时间 <= :endDate", { endDate });
    }

    query.orderBy("record.巡检时间", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [data, total] = await query.getManyAndCount();
    res.json({ code: 200, data, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    logger.error("获取商品流量历史失败:", error);
    res.status(500).json({ error: "获取商品流量历史失败" });
  }
});

router.get("/auto-listing/tasks", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(自动上架);
    const { page = 1, limit = 20, status } = req.query;
    const query = repository.createQueryBuilder("task");

    if (status) {
      query.where("task.状态 = :status", { status });
    }

    query.orderBy("task.ID", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [data, total] = await query.getManyAndCount();
    res.json({ code: 200, data, total, page: Number(page), limit: Number(limit) });
  } catch (error) {
    logger.error("获取自动上架任务失败:", error);
    res.status(500).json({ error: "获取自动上架任务失败" });
  }
});

router.post("/auto-listing/tasks", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(自动上架);
    const task = repository.create(req.body);
    const result = await repository.save(task);
    res.json({ success: true, data: result });
  } catch (error) {
    logger.error("创建自动上架任务失败:", error);
    res.status(500).json({ error: "创建自动上架任务失败" });
  }
});

router.put("/auto-listing/tasks/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(自动上架);
    const { id } = req.params;
    await repository.update(id, req.body);
    res.json({ success: true });
  } catch (error) {
    logger.error("更新自动上架任务失败:", error);
    res.status(500).json({ error: "更新自动上架任务失败" });
  }
});

router.delete("/auto-listing/tasks/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(自动上架);
    const { id } = req.params;
    await repository.delete(id);
    res.json({ success: true });
  } catch (error) {
    logger.error("删除自动上架任务失败:", error);
    res.status(500).json({ error: "删除自动上架任务失败" });
  }
});

// ========== 处理事件：更新并归档到历史记录 ==========
router.put("/events/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const eventRepo = AppDataSource.getRepository(处理事件);
    const historyRepo = AppDataSource.getRepository(处理历史记录);
    const { id } = req.params;
    const { 处理情况: handleResult, 状态: status } = req.body;
    const event = await eventRepo.findOne({ where: { ID: Number(id) } as any });
    if (!event) {
      res.status(404).json({ error: "事件不存在" });
      return;
    }
    if (handleResult !== undefined) event.处理情况 = handleResult;
    if (status !== undefined) event.状态 = status;

    // 已处理状态列表 → 移入历史记录并从处理事件中删除
    const doneStatuses = ["已刷单", "待观察", "已放弃", "知道了", "已处理"];
    if (doneStatuses.includes(event.状态)) {
      const history = historyRepo.create({
        名称: event.名称,
        商品ID: event.商品ID,
        状态: event.状态,
        备注: event.备注,
        曝光量: event.曝光量,
        处理情况: event.处理情况,
        接收时间: event.接收时间,
        十二小时前曝光量: event.十二小时前曝光量,
        上一条曝光量: event.上一条曝光量,
        前一天总曝光量: event.前一天总曝光量,
        当天成交数量: event.当天成交数量,
        当前余额: event.当前余额,
        店铺名称: event.店铺名称,
        待发货: event.待发货,
        待收货: event.待收货,
        处理时间: new Date(),
        原事件ID: event.ID,
      });
      await historyRepo.save(history);
      await eventRepo.delete(event.ID);
      // 直接通知前端处理事件变更，确保角标立即更新
      try {
        const { getIO } = require("../socket");
        getIO().emit("db:changed:处理事件", { type: "DELETE", table: "处理事件", timestamp: new Date().toISOString() });
      } catch (_) {}
      res.json({ code: 200, data: history, archived: true });
      return;
    }

    await eventRepo.save(event);
    // 非归档更新也通知前端刷新
    try {
      const { getIO } = require("../socket");
      getIO().emit("db:changed:处理事件", { type: "UPDATE", table: "处理事件", timestamp: new Date().toISOString() });
    } catch (_) {}
    res.json({ code: 200, data: event, archived: false });
  } catch (error) {
    logger.error("更新处理事件失败:", error);
    res.status(500).json({ error: "更新处理事件失败" });
  }
});

// ========== 手动触发预警扫描（基于商品列表全量扫描，使用批量SQL优化） ==========
router.post("/alert/manual-trigger", async (req: Request, res: Response) => {
  try {
    const config = require("../services/AlertConfigService");
    const alertConfig = await config.getAlertConfig();
    const eventRepo = AppDataSource.getRepository(处理事件);
    const historyRepo = AppDataSource.getRepository(处理历史记录);

    // 1. 用一条SQL批量获取所有商品及其最新流量数据
    const rows: any[] = await AppDataSource.query(`
      SELECT 
        p.ID, p.[商品ID], p.[商品名称], p.[店铺名称], p.[电脑编号],
        p.[曝光量], p.[昨天曝光量], p.[上一条曝光量], p.[十二小时前曝光量],
        p.[当前预警级别], p.[一级预警已触发], p.[二级预警已触发],
        t.[曝光量] AS [最新曝光量], t.[巡检时间] AS [最新巡检时间],
        prev.[曝光量] AS [上一条流量曝光量],
        t12_yesterday.[曝光量] AS [昨天流量曝光量],
        t12_dayBefore.[曝光量] AS [前天流量曝光量],
        t12_ago.[曝光量] AS [十二小时前记录曝光量]
      FROM [dbo].[商品列表] p
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量], r.[巡检时间], r.ID AS rID
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
        ORDER BY r.ID DESC
      ) t
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] AND r.ID < t.rID
        ORDER BY r.ID DESC
      ) prev
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
          AND r.[巡检时间] >= CAST(DATEADD(DAY, -1, CAST(ISNULL(t.[巡检时间], GETDATE()) AS DATE)) AS DATETIME)
          AND r.[巡检时间] < CAST(CAST(ISNULL(t.[巡检时间], GETDATE()) AS DATE) AS DATETIME)
        ORDER BY r.[巡检时间] DESC, r.ID DESC
      ) t12_yesterday
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
          AND r.[巡检时间] >= CAST(DATEADD(DAY, -2, CAST(ISNULL(t.[巡检时间], GETDATE()) AS DATE)) AS DATETIME)
          AND r.[巡检时间] < CAST(DATEADD(DAY, -1, CAST(ISNULL(t.[巡检时间], GETDATE()) AS DATE)) AS DATETIME)
        ORDER BY r.[巡检时间] DESC, r.ID DESC
      ) t12_dayBefore
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
          AND r.[巡检时间] <= DATEADD(HOUR, -12, ISNULL(t.[巡检时间], GETDATE()))
        ORDER BY r.[巡检时间] DESC, r.ID DESC
      ) t12_ago
    `);

    let triggered = 0;
    const scanned = rows.length;

    for (const row of rows) {
      const productId = row.商品ID;
      const productName = row.商品名称 || "";
      const shopName = row.店铺名称 || "";
      const currentExposure = row.最新曝光量 ?? row.曝光量 ?? 0;
      const prevExposure = row.上一条流量曝光量 ?? row.上一条曝光量 ?? 0;
      const yesterdayExposure = row.昨天流量曝光量 ?? row.昨天曝光量 ?? 0;
      const dayBeforeExposure = row.前天流量曝光量 ?? 0;
      const twelveHoursAgoExposure = row.十二小时前记录曝光量 ?? 0;
      // 计算十二小时前曝光量（差值）
      const inspectionHour = row.最新巡检时间 ? new Date(row.最新巡检时间).getHours() : new Date().getHours();
      let twelveHourExposure: number;
      if (inspectionHour >= 12) {
        twelveHourExposure = currentExposure - twelveHoursAgoExposure;
      } else {
        twelveHourExposure = currentExposure + yesterdayExposure - twelveHoursAgoExposure;
      }
      if (twelveHourExposure < 0) twelveHourExposure = 0;
      // 手动触发无视"已触发"标记，强制重新检测

      // 更新商品列表快照
      const updateFields: string[] = [];
      if (row.最新曝光量 != null) {
        updateFields.push(`[曝光量] = ${Number(currentExposure)}`);
      }
      if (row.上一条流量曝光量 != null) {
        updateFields.push(`[上一条曝光量] = ${Number(prevExposure)}`);
      }
      if (row.十二小时前流量曝光量 != null) {
        updateFields.push(`[十二小时前曝光量] = ${Number(twelveHourExposure)}`);
      }
      if (row.昨天流量曝光量 != null) {
        updateFields.push(`[昨天曝光量] = ${Number(yesterdayExposure)}`);
      }
      if (row.前天流量曝光量 != null) {
        updateFields.push(`[前天曝光量] = ${Number(dayBeforeExposure)}`);
      }
      if (row.最新巡检时间) {
        updateFields.push(`[巡检时间] = '${new Date(row.最新巡检时间).toISOString()}'`);
      }

      // 预警判断
      if (currentExposure < alertConfig.level1Threshold) {
        // 回落重置
        if (updateFields.length > 0 || row.当前预警级别 > 0) {
          updateFields.push("[当前预警级别] = 0", "[一级预警已触发] = 0", "[二级预警已触发] = 0");
          await AppDataSource.query(
            `UPDATE [dbo].[商品列表] SET ${updateFields.join(", ")} WHERE ID = @0`,
            [row.ID]
          );
        }
        continue;
      }

      let riseRate = 0;
      if (prevExposure > 0) {
        riseRate = (currentExposure - prevExposure) / prevExposure;
      }

      const isLevel2 = currentExposure > alertConfig.level2Threshold && prevExposure > 0 && riseRate >= alertConfig.level2RiseRate;
      const isLevel1 = !isLevel2 && currentExposure >= alertConfig.level1Threshold;

      let triggerLevel = 0;
      let remark = "";
      if (isLevel2) {
        triggerLevel = 2; remark = "重点关注";
        updateFields.push("[当前预警级别] = 2", "[二级预警已触发] = 1", "[一级预警已触发] = 0", "[最后预警时间] = GETDATE()");
      } else if (isLevel1) {
        triggerLevel = 1; remark = "重点观察";
        updateFields.push("[当前预警级别] = 1", "[一级预警已触发] = 1", "[二级预警已触发] = 0", "[最后预警时间] = GETDATE()");
      }

      // 更新商品列表
      if (updateFields.length > 0) {
        await AppDataSource.query(
          `UPDATE [dbo].[商品列表] SET ${updateFields.join(", ")} WHERE ID = @0`,
          [row.ID]
        );
      }

      // 旁路判断
      if (triggerLevel > 0 && await config.isBypassed(productName)) continue;
      if (triggerLevel === 0) continue;

      // 从自动化店铺列表获取经营数据
      const shopRepo = AppDataSource.getRepository(自动化店铺列表);
      const shop = await shopRepo.findOne({ where: { 店铺名称: shopName } as any });

      // 自动归档旧预警
      const oldEvents = await eventRepo.find({ where: { 商品ID: String(productId) } as any });
      for (const oldEvent of oldEvents) {
        const hist = historyRepo.create({
          名称: oldEvent.名称, 商品ID: oldEvent.商品ID, 状态: "已处理",
          备注: "自动处理", 曝光量: oldEvent.曝光量, 处理情况: "新预警触发，系统自动归档",
          接收时间: oldEvent.接收时间, 十二小时前曝光量: oldEvent.十二小时前曝光量,
          上一条曝光量: oldEvent.上一条曝光量, 前一天总曝光量: oldEvent.前一天总曝光量,
          当天成交数量: oldEvent.当天成交数量, 当前余额: oldEvent.当前余额,
          店铺名称: oldEvent.店铺名称, 待发货: oldEvent.待发货, 待收货: oldEvent.待收货,
          处理时间: new Date(), 原事件ID: oldEvent.ID,
        });
        await historyRepo.save(hist);
        await eventRepo.delete(oldEvent.ID);
      }

      // 写入新预警（从自动化店铺列表匹配经营数据）
      const newEvent = eventRepo.create({
        名称: productName, 商品ID: String(productId), 状态: "待处理",
        处理情况: "", 备注: remark, 曝光量: currentExposure,
        上一条曝光量: prevExposure, 十二小时前曝光量: twelveHourExposure,
        前一天总曝光量: yesterdayExposure, 店铺名称: shopName,
        接收时间: new Date(),
        当天成交数量: shop?.当天成交数量 ?? "",
        当前余额: shop?.当前余额 ?? "",
        待发货: shop?.待发货 ?? "",
        待收货: shop?.待收货 ?? "",
      });
      await eventRepo.save(newEvent);

      // 推送完整事件数据，让前端立即弹窗 + 自动切换
      try {
        const { getIO } = require("../socket");
        const io = getIO();
        logger.info(`[手动预警] 推送socket事件: 商品=${productName}, 店铺=${shopName}`);
        io.emit("db:changed:处理事件", { type: "INSERT", data: newEvent });
      } catch (emitErr) {
        logger.error("[手动预警] socket推送失败:", emitErr);
      }

      // 微信推送（异步，不阻塞）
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

      triggered++;
    }

    logger.info(`手动预警扫描完成：扫描${scanned}个商品，触发${triggered}条预警`);
    res.json({ code: 200, message: `扫描完成：共${scanned}个商品，触发${triggered}条预警`, scanned, triggered });
  } catch (error) {
    logger.error("手动预警触发失败:", error);
    res.status(500).json({ error: "手动预警触发失败" });
  }
});

// ========== 同步商品流量数据到商品列表 ==========
router.post("/products/sync-traffic", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    // 优化1：先将商品流量检测中涉及店铺的所有商品的当前曝光量归零，
    // 避免已下架（无新流量数据）的商品继续保留旧的曝光量值，误导用户判断。
    // 仅归零"对应店铺"的商品，不影响未在本次同步范围的店铺。
    await AppDataSource.query(`
      UPDATE p SET p.[曝光量] = 0
      FROM [dbo].[商品列表] p
      WHERE p.[店铺名称] IN (SELECT DISTINCT [店铺名称] FROM [dbo].[商品流量检测] WHERE [店铺名称] IS NOT NULL)
    `);

    // 一条SQL完成批量更新：从商品流量检测最新记录更新到商品列表
    await AppDataSource.query(`
      UPDATE p SET
        p.[曝光量] = t.[曝光量],
        p.[巡检时间] = t.[巡检时间],
        p.[上一条曝光量] = ISNULL(prev.[曝光量], p.[上一条曝光量]),
        p.[十二小时前曝光量] = CASE
          WHEN DATEPART(HOUR, t.[巡检时间]) >= 12
          THEN t.[曝光量]
          ELSE ISNULL(t12_yesterday.[曝光量], 0) + ISNULL(t.[曝光量], 0)
        END,
        p.[昨天曝光量] = ISNULL(t12_yesterday.[曝光量], p.[昨天曝光量]),
        p.[前天曝光量] = ISNULL(t12_dayBefore.[曝光量], p.[前天曝光量])
      FROM [dbo].[商品列表] p
      CROSS APPLY (
        SELECT TOP 1 r.[曝光量], r.[巡检时间], r.ID AS rID
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
        ORDER BY r.ID DESC
      ) t
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] AND r.ID < t.rID
        ORDER BY r.ID DESC
      ) prev
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
          AND r.[巡检时间] <= DATEADD(SECOND, -1, CAST(CAST(t.[巡检时间] AS DATE) AS DATETIME))
        ORDER BY r.[巡检时间] DESC
      ) t12_yesterday
      OUTER APPLY (
        SELECT TOP 1 r.[曝光量]
        FROM [dbo].[商品流量检测] r 
        WHERE r.[商品ID] = p.[商品ID] 
          AND r.[巡检时间] <= DATEADD(SECOND, -1, DATEADD(DAY, -1, CAST(CAST(t.[巡检时间] AS DATE) AS DATETIME)))
        ORDER BY r.[巡检时间] DESC
      ) t12_dayBefore
    `);
    res.json({ code: 200, message: "同步完成" });
  } catch (error) {
    logger.error("同步商品流量数据失败:", error);
    res.status(500).json({ error: "同步商品流量数据失败" });
  }
});

// ========== 处理历史记录查询 ==========
router.get("/event-history", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const historyRepo = AppDataSource.getRepository(处理历史记录);
    const { productId, page = 1, limit = 20 } = req.query;
    const query = historyRepo.createQueryBuilder("h");

    if (productId) {
      query.where("h.商品ID = :productId", { productId: String(productId) });
    }

    query.orderBy("h.ID", "DESC");
    query.skip((Number(page) - 1) * Number(limit));
    query.take(Number(limit));

    const [data, total] = await query.getManyAndCount();
    res.json({ code: 200, data, total });
  } catch (error) {
    logger.error("获取处理历史记录失败:", error);
    res.status(500).json({ error: "获取处理历史记录失败" });
  }
});

// ====== 远程控制会话 API ======

// 创建远控会话
router.post("/computers/:id/remote-session", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const computerRepository = AppDataSource.getRepository(自动化电脑列表);
    const computer = await computerRepository.findOne({ where: { ID: Number(req.params.id) } });

    if (!computer) {
      return res.status(404).json({ error: "电脑不存在" });
    }

    if (!isGuacReady()) {
      return res.status(503).json({ error: "远控网关未配置或未启动，请在 系统设置 > 远控网关配置 中设置 guacd 地址并重启服务" });
    }

    if (!computer.启用远控) {
      return res.status(400).json({ error: "该电脑未启用远控" });
    }

    if (!computer.远程IP || !computer.远程用户名 || !computer.远程密码密文) {
      return res.status(400).json({ error: "该电脑远控配置不完整，请先完善远程IP、用户名和密码" });
    }

    // 解码密码
    const password = Buffer.from(computer.远程密码密文, "base64").toString("utf8");

    // 从前端获取屏幕尺寸，默认 1920x1080
    const reqWidth = Math.max(800, Math.min(3840, Number(req.body?.width) || 1920));
    const reqHeight = Math.max(600, Math.min(2160, Number(req.body?.height) || 1080));

    // 生成加密 token，包含 RDP 连接参数
    const token = encryptGuacToken({
      connection: {
        type: (computer.远控协议 || "RDP").toLowerCase(),
        settings: {
          hostname: computer.远程IP,
          port: String(computer.远程端口 || 3389),
          width: String(reqWidth),
          height: String(reqHeight),
          dpi: "96",
          username: computer.远程用户名,
          password: password,
          security: "any",
          "ignore-cert": "true",
          "enable-wallpaper": "false",
          "enable-theming": "false",
          "enable-font-smoothing": "true",
          "enable-full-window-drag": "false",
          "enable-menu-animations": "false",
          "disable-audio": "true",
          "enable-printing": "false",
          "resize-method": "display-update",
          "color-depth": "16",
        },
      },
    });

    logger.info(`远控会话创建: 电脑=${computer.电脑编号}, IP=${computer.远程IP}:${computer.远程端口 || 3389}, 操作者=${req.user?.username}`);

    res.json({
      code: 200,
      data: {
        token,
        computerName: computer.自定义名称 || computer.电脑编号,
        protocol: computer.远控协议 || "RDP",
        wsPort: PORT,
        wsPath: "/guacamole",
      },
    });
  } catch (error) {
    logger.error("创建远控会话失败:", error);
    res.status(500).json({ error: "创建远控会话失败" });
  }
});

// 查询会话状态
router.get("/remote-sessions/:token/status", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.params;
    // TODO: 查询 Guacamole 会话实际状态
    res.json({
      code: 200,
      data: {
        token,
        status: "pending", // pending | active | closed | error
        message: "Guacamole 网关尚未部署",
      },
    });
  } catch (error) {
    logger.error("查询远控会话状态失败:", error);
    res.status(500).json({ error: "查询远控会话状态失败" });
  }
});

// 断开会话
router.delete("/remote-sessions/:token", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.params;
    // TODO: 调用 Guacamole API 断开连接
    logger.info(`远控会话断开请求: token=${token}, 用户=${req.user?.username}`);
    res.json({ code: 200, message: "会话已断开" });
  } catch (error) {
    logger.error("断开远控会话失败:", error);
    res.status(500).json({ error: "断开远控会话失败" });
  }
});

// ==================== 通知设置 ====================
router.get("/notification-settings", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { getConfig } = await import("../services/SystemConfigService");
    const { CONFIG_GROUPS } = await import("../services/SystemConfigService");
    const data = await getConfig(CONFIG_GROUPS.NOTIFICATION);
    res.json({ code: 200, data });
  } catch (error) {
    logger.error("获取通知设置失败:", error);
    res.status(500).json({ error: "获取通知设置失败" });
  }
});

router.post("/notification-settings", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { saveConfig } = await import("../services/SystemConfigService");
    const { CONFIG_GROUPS } = await import("../services/SystemConfigService");
    const result = await saveConfig(CONFIG_GROUPS.NOTIFICATION, req.body);
    if (result.success) {
      res.json({ code: 200, message: "通知设置已保存" });
    } else {
      res.status(500).json({ error: result.message || "保存失败" });
    }
  } catch (error) {
    logger.error("保存通知设置失败:", error);
    res.status(500).json({ error: "保存通知设置失败" });
  }
});

// ====== 组织架构管理 ======
router.get("/organizations", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgRepo = AppDataSource.getRepository(Organization);
    const orgs = await orgRepo.find({ order: { sortOrder: "ASC", ID: "ASC" } });
    res.json({ code: 200, data: orgs });
  } catch (error) {
    logger.error("获取组织架构失败:", error);
    res.status(500).json({ error: "获取组织架构失败" });
  }
});

router.post("/organizations", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可操作" });
    }
    const orgRepo = AppDataSource.getRepository(Organization);
    const org = orgRepo.create({
      name: req.body.name,
      parentId: req.body.parentId || null,
      description: req.body.description || "",
      sortOrder: req.body.sortOrder || 0,
      FGC_Creator: req.user?.username || "system",
    });
    const saved = await orgRepo.save(org);
    res.json({ code: 200, data: saved });
  } catch (error) {
    logger.error("创建组织失败:", error);
    res.status(500).json({ error: "创建组织失败" });
  }
});

router.put("/organizations/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可操作" });
    }
    const orgRepo = AppDataSource.getRepository(Organization);
    const org = await orgRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!org) return res.status(404).json({ error: "组织不存在" });
    org.name = req.body.name ?? org.name;
    org.parentId = req.body.parentId !== undefined ? req.body.parentId : org.parentId;
    org.description = req.body.description ?? org.description;
    org.sortOrder = req.body.sortOrder ?? org.sortOrder;
    org.FGC_LastModifier = req.user?.username || "system";
    const saved = await orgRepo.save(org);
    res.json({ code: 200, data: saved });
  } catch (error) {
    logger.error("更新组织失败:", error);
    res.status(500).json({ error: "更新组织失败" });
  }
});

router.delete("/organizations/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可操作" });
    }
    const orgRepo = AppDataSource.getRepository(Organization);
    const org = await orgRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!org) return res.status(404).json({ error: "组织不存在" });
    // 检查是否有子组织
    const children = await orgRepo.find({ where: { parentId: org.ID } });
    if (children.length > 0) {
      return res.status(400).json({ error: "该组织下还有子组织，请先删除子组织" });
    }
    await orgRepo.remove(org);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除组织失败:", error);
    res.status(500).json({ error: "删除组织失败" });
  }
});

// ====== 用户管理 ======
router.get("/users", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可查看用户列表" });
    }
    const userRepo = AppDataSource.getRepository(User);
    const users = await userRepo.find({ order: { ID: "ASC" } });
    // 不返回密码
    const safeUsers = users.map(u => ({
      ID: u.ID,
      username: u.username,
      email: u.email,
      role: u.role,
      organizationId: u.organizationId,
      FGC_CreateDate: u.FGC_CreateDate,
    }));
    res.json({ code: 200, data: safeUsers });
  } catch (error) {
    logger.error("获取用户列表失败:", error);
    res.status(500).json({ error: "获取用户列表失败" });
  }
});

router.put("/users/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可修改用户" });
    }
    const userRepo = AppDataSource.getRepository(User);
    const user = await userRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!user) return res.status(404).json({ error: "用户不存在" });
    if (req.body.role !== undefined) user.role = req.body.role;
    if (req.body.organizationId !== undefined) user.organizationId = req.body.organizationId;
    if (req.body.email !== undefined) user.email = req.body.email;
    if (req.body.password && req.body.password.trim()) {
      user.password = await bcrypt.hash(req.body.password, 10);
    }
    user.FGC_LastModifier = req.user?.username || "system";
    await userRepo.save(user);
    res.json({ code: 200, message: "更新成功" });
  } catch (error) {
    logger.error("更新用户失败:", error);
    res.status(500).json({ error: "更新用户失败" });
  }
});

router.delete("/users/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可删除用户" });
    }
    const userRepo = AppDataSource.getRepository(User);
    const user = await userRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!user) return res.status(404).json({ error: "用户不存在" });
    // 不允许删除自己
    if (String(user.ID) === req.user?.id) {
      return res.status(400).json({ error: "不能删除自己的账户" });
    }
    await userRepo.remove(user);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除用户失败:", error);
    res.status(500).json({ error: "删除用户失败" });
  }
});

// ========== 数据清理 ==========
router.post("/data-cleanup", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const days = Math.max(1, parseInt(req.body.retentionDays, 10) || 30);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const queries = [
      { sql: `DELETE FROM [处理历史记录] WHERE [处理时间] < @0`, params: [cutoffDate] },
      { sql: `DELETE FROM [数据变更事件] WHERE [变更时间] < @0`, params: [cutoffDate] },
      { sql: `DELETE FROM [商品流量检测] WHERE [巡检时间] < @0`, params: [cutoffDate] },
      { sql: `DELETE FROM [店铺流量检测] WHERE [检测时间] < @0`, params: [cutoffDate] },
    ];

    let totalDeleted = 0;
    for (const { sql, params } of queries) {
      try {
        const result = await AppDataSource.query(sql, params);
        totalDeleted += (result?.[0] || result?.rowsAffected || 0);
      } catch {
        // 表可能不存在，跳过
      }
    }

    res.json({ code: 200, message: `已清理 ${days} 天前的历史数据` });
  } catch (error) {
    logger.error("数据清理失败:", error);
    res.status(500).json({ code: 500, message: "数据清理失败" });
  }
});

// ========== 超级管理员密码 ==========
const SUPER_ADMIN_CONFIG_KEY = "超级管理员密码";
let superAdminFailCount = 0;
let superAdminLockUntil = 0;

// 设置超级管理员密码
router.post("/super-admin/set-password", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { password, currentPassword } = req.body;
    if (!password || password.length < 6) {
      return res.status(400).json({ error: "密码长度不能少于6位" });
    }
    const configRepo = AppDataSource.getRepository(系统配置);
    const existing = await configRepo.findOne({ where: { 配置分组: SUPER_ADMIN_CONFIG_KEY } });
    // 如果已存在超级管理员密码，需验证旧密码
    if (existing) {
      if (!currentPassword) {
        return res.status(400).json({ error: "请输入当前超级管理员密码" });
      }
      const oldHash = JSON.parse(existing.配置内容).hash;
      const valid = await bcrypt.compare(currentPassword, oldHash);
      if (!valid) {
        return res.status(401).json({ error: "当前密码错误" });
      }
    }
    const hash = await bcrypt.hash(password, 10);
    if (existing) {
      existing.配置内容 = JSON.stringify({ hash });
      await configRepo.save(existing);
    } else {
      const newConfig = configRepo.create({ 配置分组: SUPER_ADMIN_CONFIG_KEY, 配置内容: JSON.stringify({ hash }) });
      await configRepo.save(newConfig);
    }
    res.json({ code: 200, message: "超级管理员密码已设置" });
  } catch (error) {
    logger.error("设置超级管理员密码失败:", error);
    res.status(500).json({ error: "设置失败" });
  }
});

// 验证超级管理员密码
router.post("/super-admin/verify", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    // 防爆破
    if (Date.now() < superAdminLockUntil) {
      const wait = Math.ceil((superAdminLockUntil - Date.now()) / 1000);
      return res.status(429).json({ error: `操作过于频繁，请 ${wait} 秒后重试` });
    }
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: "请输入密码" });
    const configRepo = AppDataSource.getRepository(系统配置);
    const config = await configRepo.findOne({ where: { 配置分组: SUPER_ADMIN_CONFIG_KEY } });
    if (!config) return res.status(404).json({ error: "超级管理员密码未设置，请先设置" });
    const { hash } = JSON.parse(config.配置内容);
    const valid = await bcrypt.compare(password, hash);
    if (!valid) {
      superAdminFailCount++;
      if (superAdminFailCount >= 5) {
        superAdminLockUntil = Date.now() + 60000; // 锁定60秒
        superAdminFailCount = 0;
      }
      return res.status(401).json({ error: "密码错误" });
    }
    superAdminFailCount = 0;
    res.json({ code: 200, message: "验证通过" });
  } catch (error) {
    logger.error("验证超级管理员密码失败:", error);
    res.status(500).json({ error: "验证失败" });
  }
});

// 检查超级管理员密码是否已设置
router.get("/super-admin/status", async (_req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const configRepo = AppDataSource.getRepository(系统配置);
    const config = await configRepo.findOne({ where: { 配置分组: SUPER_ADMIN_CONFIG_KEY } });
    res.json({ code: 200, data: { hasPassword: !!config } });
  } catch (error) {
    res.status(500).json({ error: "查询失败" });
  }
});

// ========== 客户端状态管理 ==========

// 客户端注册 / 心跳
router.post("/clients/heartbeat", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { clientId, hostname, ip, publicIp, version, port } = req.body;
    if (!clientId) return res.status(400).json({ error: "缺少clientId" });
    const repo = AppDataSource.getRepository(客户端状态);
    let client = await repo.findOne({ where: { id: clientId } });
    if (client) {
      client.hostname = hostname || client.hostname;
      client.ip = ip || client.ip;
      client.public_ip = publicIp || client.public_ip;
      client.version = version || client.version;
      client.port = port || client.port;
      client.status = "online";
      client.last_online = new Date();
    } else {
      client = repo.create({
        id: clientId,
        hostname: hostname || "",
        ip: ip || "",
        public_ip: publicIp || "",
        version: version || "",
        port: port || 0,
        is_main: false,
        status: "online",
        last_online: new Date(),
      });
    }
    await repo.save(client);
    // 检查是否有待执行的更新任务
    const taskRepo = AppDataSource.getRepository(热更新任务);
    // 查找待处理的更新任务（pending 或 installing 状态）
    const pendingTask = await taskRepo.findOne({
      where: [
        { target_client_id: clientId, status: "pending" },
        { target_client_id: "all", status: "pending" },
        { target_client_id: clientId, status: "installing" },
        { target_client_id: "all", status: "installing" },
      ],
      order: { created_at: "DESC" },
    });

    // 如果客户端版本已 >= 目标版本，自动完成任务，不再下发更新
    let effectivePendingTask = pendingTask;
    if (pendingTask && version && pendingTask.target_version) {
      if (compareVersions(version, pendingTask.target_version) >= 0) {
        // 客户端已是最新或更高版本，标记任务完成
        try {
          pendingTask.status = "completed";
          pendingTask.result_message = `更新完成，当前版本 ${version}`;
          await taskRepo.save(pendingTask);
        } catch (_) {}
        effectivePendingTask = null;
      }
    }
    // installing 状态的任务不再下发给客户端（正在安装中，等待重启回报）
    if (effectivePendingTask && effectivePendingTask.status === "installing") {
      effectivePendingTask = null;
    }

    // 兼容旧版客户端：旧版main.js会在安装前就报告"completed"，导致结果消息停留在中间状态
    // 当客户端重启后心跳到达时，检查最近的已完成任务，更新为最终完成消息
    if (!effectivePendingTask && version) {
      try {
        const recentCompleted = await taskRepo.findOne({
          where: [
            { target_client_id: clientId, status: "completed" },
            { target_client_id: "all", status: "completed" },
          ],
          order: { created_at: "DESC" },
        });
        if (recentCompleted && recentCompleted.target_version &&
            compareVersions(version, recentCompleted.target_version) >= 0 &&
            recentCompleted.result_message && !recentCompleted.result_message.includes("更新完成")) {
          recentCompleted.result_message = `更新完成，当前版本 ${version}`;
          await taskRepo.save(recentCompleted);
        }
      } catch (_) {}
    }

    // 将相对路径转换为完整绝对URL，兼容老版本客户端（避免 "Invalid URL" 错误）
    let fullDownloadUrl = effectivePendingTask?.download_url || "";
    if (fullDownloadUrl && !fullDownloadUrl.startsWith("http")) {
      const serverPort = req.socket.localPort || process.env.PORT || "8888";
      fullDownloadUrl = `http://127.0.0.1:${serverPort}${fullDownloadUrl}`;
    }
    res.json({
      code: 200,
      data: {
        is_main: client.is_main,
        pendingUpdate: effectivePendingTask ? {
          taskId: effectivePendingTask.ID,
          targetVersion: effectivePendingTask.target_version,
          downloadUrl: fullDownloadUrl,
          packageHash: effectivePendingTask.package_hash,
        } : null,
      },
    });
  } catch (error) {
    logger.error("客户端心跳失败:", error);
    res.status(500).json({ error: "心跳失败" });
  }
});

// 获取所有客户端列表（仅主程序可见）
router.get("/clients", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const repo = AppDataSource.getRepository(客户端状态);
    // 标记超过2分钟没心跳的为离线
    await repo
      .createQueryBuilder()
      .update(客户端状态)
      .set({ status: "offline" })
      .where("status = :s AND last_online < :t", {
        s: "online",
        t: new Date(Date.now() - 120000),
      })
      .execute();
    const clients = await repo.find({ where: { status: "online" }, order: { is_main: "DESC", last_online: "DESC" } });
    res.json({ code: 200, data: clients });
  } catch (error) {
    logger.error("获取客户端列表失败:", error);
    res.status(500).json({ error: "获取客户端列表失败" });
  }
});

// 切换为主程序
router.post("/clients/set-main", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { clientId, version } = req.body;
    if (!clientId) return res.status(400).json({ error: "缺少clientId" });
    const repo = AppDataSource.getRepository(客户端状态);
    // 检查版本约束：本机版本 >= 所有在线客户端最高版本
    const allClients = await repo.find({ where: { status: "online" } });
    for (const c of allClients) {
      if (c.id !== clientId && c.version && version) {
        if (compareVersions(c.version, version) > 0) {
          return res.status(400).json({
            error: `版本不满足：客户端 ${c.hostname}(${c.ip}) 版本 ${c.version} 高于您的 ${version}，请先升级到最新版本`,
          });
        }
      }
    }
    // 取消所有其他主程序标记
    await repo.createQueryBuilder().update(客户端状态).set({ is_main: false }).where("id != :id", { id: clientId }).execute();
    // 设为主程序
    await repo.createQueryBuilder().update(客户端状态).set({ is_main: true }).where("id = :id", { id: clientId }).execute();
    res.json({ code: 200, message: "已切换为主程序" });
  } catch (error) {
    logger.error("切换主程序失败:", error);
    res.status(500).json({ error: "切换失败" });
  }
});

// 取消主程序
router.post("/clients/unset-main", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { clientId } = req.body;
    if (!clientId) return res.status(400).json({ error: "缺少clientId" });
    const repo = AppDataSource.getRepository(客户端状态);
    await repo.createQueryBuilder().update(客户端状态).set({ is_main: false }).where("id = :id", { id: clientId }).execute();
    res.json({ code: 200, message: "已取消主程序状态" });
  } catch (error) {
    logger.error("取消主程序失败:", error);
    res.status(500).json({ error: "操作失败" });
  }
});

// ========== 热更新 ==========

// 创建热更新任务（主程序调用）
router.post("/hot-update/create-task", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { senderClientId, targetClientIds, targetVersion, downloadUrl, packageHash } = req.body;
    if (!senderClientId || !targetVersion || !downloadUrl) {
      return res.status(400).json({ error: "缺少必要参数" });
    }
    // 验证发送者是主程序
    const clientRepo = AppDataSource.getRepository(客户端状态);
    const sender = await clientRepo.findOne({ where: { id: senderClientId } });
    if (!sender || !sender.is_main) {
      return res.status(403).json({ error: "仅主程序可以下发热更新" });
    }
    const taskRepo = AppDataSource.getRepository(热更新任务);
    const targets: string[] = targetClientIds && targetClientIds.length > 0 ? targetClientIds : ["all"];
    const tasks = [];
    for (const targetId of targets) {
      const task = taskRepo.create({
        target_client_id: targetId,
        target_version: targetVersion,
        download_url: downloadUrl,
        package_hash: packageHash || "",
        status: "pending",
        sender_client_id: senderClientId,
      });
      tasks.push(task);
    }
    await taskRepo.save(tasks);
    res.json({ code: 200, message: `已创建 ${tasks.length} 个更新任务`, data: { taskCount: tasks.length } });
  } catch (error) {
    logger.error("创建热更新任务失败:", error);
    res.status(500).json({ error: "创建失败" });
  }
});

// 撤回/删除更新任务
router.post("/hot-update/cancel-task", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { taskId } = req.body;
    if (!taskId) return res.status(400).json({ error: "缺少taskId" });
    const taskRepo = AppDataSource.getRepository(热更新任务);
    const task = await taskRepo.findOne({ where: { ID: taskId } });
    if (!task) return res.status(404).json({ error: "任务不存在" });
    await taskRepo.remove(task);
    logger.info(`更新任务 ${taskId} 已被撤回删除`);
    res.json({ code: 200, message: `任务 ${taskId} 已撤回` });
  } catch (error) {
    logger.error("撤回更新任务失败:", error);
    res.status(500).json({ error: "撤回失败" });
  }
});

// 更新任务状态（客户端回报）
router.post("/hot-update/report", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const { taskId, clientId, status, message } = req.body;
    const taskRepo = AppDataSource.getRepository(热更新任务);
    // 如果是 target_client_id = "all" 的任务，查找并更新
    let task = await taskRepo.findOne({ where: { ID: taskId } });
    if (!task) {
      return res.status(404).json({ error: "任务不存在" });
    }
    task.status = status || task.status;
    task.result_message = message || task.result_message;
    await taskRepo.save(task);
    res.json({ code: 200, message: "状态已更新" });
  } catch (error) {
    logger.error("更新任务状态失败:", error);
    res.status(500).json({ error: "更新失败" });
  }
});

// 获取更新任务列表
router.get("/hot-update/tasks", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) return res.status(503).json({ error: "数据库未连接" });
    const taskRepo = AppDataSource.getRepository(热更新任务);
    const tasks = await taskRepo.find({ order: { created_at: "DESC" }, take: 100 });
    res.json({ code: 200, data: tasks });
  } catch (error) {
    res.status(500).json({ error: "获取失败" });
  }
});

// 版本号比较工具函数 (semver: 1.0.0 < 2.0.0)
function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map(Number);
  const pb = b.replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

// ========== 服务器电脑管理 ==========

function sanitizeServerComputer(sc: 服务器电脑列表) {
  const { 远程密码密文, ...rest } = sc as 服务器电脑列表 & { 远程密码密文?: string };
  return { ...rest, 远程密码已配置: Boolean(远程密码密文) };
}

// 获取服务器电脑列表
router.get("/server-computers", authMiddleware, async (_req: AuthRequest, res: Response) => {
  try {
    const repo = AppDataSource.getRepository(服务器电脑列表);
    const list = await repo.find({ order: { ID: "DESC" } });
    res.json({ code: 200, data: list.map(sanitizeServerComputer) });
  } catch (error) {
    logger.error("获取服务器电脑列表失败:", error);
    res.status(500).json({ error: "获取服务器电脑列表失败" });
  }
});

// 添加服务器电脑
router.post("/server-computers", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可添加服务器电脑" });
    }
    const repo = AppDataSource.getRepository(服务器电脑列表);
    const { 电脑名称, 备注, 远程IP, 远程端口, 远程用户名, 远程密码, 远控协议, 启用远控, 远控备注 } = req.body;
    if (!电脑名称 || !电脑名称.trim()) {
      return res.status(400).json({ error: "电脑名称不能为空" });
    }
    const sc = repo.create({
      电脑名称: 电脑名称.trim(),
      备注: 备注 || null,
      远程IP: 远程IP || null,
      远程端口: 远程端口 ? Number(远程端口) : null,
      远程用户名: 远程用户名 || null,
      远程密码密文: 远程密码 ? Buffer.from(远程密码, "utf8").toString("base64") : null,
      远控协议: 远控协议 || "RDP",
      启用远控: Boolean(启用远控),
      远控备注: 远控备注 || null,
      FGC_Creator: req.user?.username || "system",
      FGC_CreateDate: new Date(),
      FGC_LastModifier: req.user?.username || "system",
      FGC_LastModifyDate: new Date(),
    } as any);
    const saved: any = await repo.save(sc);
    res.json({ code: 200, data: sanitizeServerComputer(saved), message: "添加成功" });
  } catch (error) {
    logger.error("添加服务器电脑失败:", error);
    res.status(500).json({ error: "添加服务器电脑失败" });
  }
});

// 更新服务器电脑
router.put("/server-computers/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可编辑服务器电脑" });
    }
    const repo = AppDataSource.getRepository(服务器电脑列表);
    const sc = await repo.findOne({ where: { ID: Number(req.params.id) } });
    if (!sc) return res.status(404).json({ error: "服务器电脑不存在" });

    const { 电脑名称, 备注, 远程IP, 远程端口, 远程用户名, 远程密码, 远控协议, 启用远控, 远控备注 } = req.body;
    sc.电脑名称 = 电脑名称 ?? sc.电脑名称;
    sc.备注 = 备注 ?? sc.备注;
    sc.远程IP = 远程IP ?? sc.远程IP;
    sc.远程端口 = 远程端口 === undefined || 远程端口 === null || 远程端口 === "" ? sc.远程端口 : Number(远程端口);
    sc.远程用户名 = 远程用户名 ?? sc.远程用户名;
    sc.远控协议 = 远控协议 ?? sc.远控协议 ?? "RDP";
    sc.启用远控 = 启用远控 === undefined ? sc.启用远控 : Boolean(启用远控);
    sc.远控备注 = 远控备注 ?? sc.远控备注;
    sc.FGC_LastModifier = req.user?.username || "system";
    sc.FGC_LastModifyDate = new Date();

    if (typeof 远程密码 === "string" && 远程密码.trim()) {
      sc.远程密码密文 = Buffer.from(远程密码, "utf8").toString("base64");
    }

    const saved = await repo.save(sc);
    res.json({ code: 200, data: sanitizeServerComputer(saved), message: "保存成功" });
  } catch (error) {
    logger.error("更新服务器电脑失败:", error);
    res.status(500).json({ error: "更新服务器电脑失败" });
  }
});

// 删除服务器电脑
router.delete("/server-computers/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可删除服务器电脑" });
    }
    const repo = AppDataSource.getRepository(服务器电脑列表);
    const sc = await repo.findOne({ where: { ID: Number(req.params.id) } });
    if (!sc) return res.status(404).json({ error: "服务器电脑不存在" });
    await repo.remove(sc);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除服务器电脑失败:", error);
    res.status(500).json({ error: "删除服务器电脑失败" });
  }
});

// 创建服务器电脑远控会话
router.post("/server-computers/:id/remote-session", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const repo = AppDataSource.getRepository(服务器电脑列表);
    const sc = await repo.findOne({ where: { ID: Number(req.params.id) } });
    if (!sc) return res.status(404).json({ error: "服务器电脑不存在" });

    if (!isGuacReady()) {
      return res.status(503).json({ error: "远控网关未配置或未启动，请在 系统设置 > 远控网关配置 中设置 guacd 地址并重启服务" });
    }
    if (!sc.启用远控) {
      return res.status(400).json({ error: "该电脑未启用远控" });
    }
    if (!sc.远程IP || !sc.远程用户名 || !sc.远程密码密文) {
      return res.status(400).json({ error: "远控配置不完整，请先完善远程IP、用户名和密码" });
    }

    const password = Buffer.from(sc.远程密码密文, "base64").toString("utf8");
    const reqWidth = Math.max(800, Math.min(3840, Number(req.body?.width) || 1920));
    const reqHeight = Math.max(600, Math.min(2160, Number(req.body?.height) || 1080));

    const token = encryptGuacToken({
      connection: {
        type: (sc.远控协议 || "RDP").toLowerCase(),
        settings: {
          hostname: sc.远程IP,
          port: String(sc.远程端口 || 3389),
          width: String(reqWidth),
          height: String(reqHeight),
          dpi: "96",
          username: sc.远程用户名,
          password,
          security: "any",
          "ignore-cert": "true",
          "enable-wallpaper": "false",
          "enable-theming": "false",
          "enable-font-smoothing": "true",
          "enable-full-window-drag": "false",
          "enable-menu-animations": "false",
          "disable-audio": "true",
          "enable-printing": "false",
          "resize-method": "display-update",
          "color-depth": "16",
        },
      },
    });

    logger.info(`服务器电脑远控会话: 名称=${sc.电脑名称}, IP=${sc.远程IP}:${sc.远程端口 || 3389}, 操作者=${req.user?.username}`);

    res.json({
      code: 200,
      data: {
        token,
        computerName: sc.电脑名称,
        protocol: sc.远控协议 || "RDP",
        wsPort: PORT,
        wsPath: "/guacamole",
      },
    });
  } catch (error) {
    logger.error("创建服务器电脑远控会话失败:", error);
    res.status(500).json({ error: "创建远控会话失败" });
  }
});

// 电脑列表 → 服务器电脑 切换
router.post("/computers/:id/transfer-to-server", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行切换操作" });
    }
    const computerRepo = AppDataSource.getRepository(自动化电脑列表);
    const computer = await computerRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!computer) return res.status(404).json({ error: "电脑不存在" });

    // 检查是否有关联店铺
    const shopRepo = AppDataSource.getRepository(自动化店铺列表);
    const shopCount = await shopRepo.count({ where: { 电脑编号: computer.电脑编号 } });
    if (shopCount > 0) {
      return res.status(400).json({ error: `该电脑关联了 ${shopCount} 个店铺，不能转为服务器电脑。请先解除店铺关联。` });
    }

    // 创建服务器电脑记录
    const serverRepo = AppDataSource.getRepository(服务器电脑列表);
    const sc = serverRepo.create({
      电脑名称: (computer.自定义名称 || computer.电脑编号 || "").trim() || "未命名",
      备注: computer.备注 || null,
      远程IP: computer.远程IP || null,
      远程端口: computer.远程端口 || null,
      远程用户名: computer.远程用户名 || null,
      远程密码密文: computer.远程密码密文 || null,
      远控协议: computer.远控协议 || "RDP",
      启用远控: Boolean(computer.启用远控),
      远控备注: computer.远控备注 || null,
      FGC_Creator: req.user?.username || "system",
      FGC_CreateDate: new Date(),
      FGC_LastModifier: req.user?.username || "system",
      FGC_LastModifyDate: new Date(),
    } as any);
    const saved: any = await serverRepo.save(sc);

    // 删除原电脑记录
    await computerRepo.remove(computer);

    logger.info(`电脑切换为服务器电脑: ${computer.电脑编号} → 服务器电脑 ID=${saved.ID}, 操作者=${req.user?.username}`);
    res.json({ code: 200, data: sanitizeServerComputer(saved), message: "已转为服务器电脑" });
  } catch (error) {
    logger.error("电脑转服务器电脑失败:", error);
    res.status(500).json({ error: "切换失败" });
  }
});

// 服务器电脑 → 电脑列表 切换
router.post("/server-computers/:id/transfer-to-computer", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "仅管理员可执行切换操作" });
    }
    const serverRepo = AppDataSource.getRepository(服务器电脑列表);
    const sc = await serverRepo.findOne({ where: { ID: Number(req.params.id) } });
    if (!sc) return res.status(404).json({ error: "服务器电脑不存在" });

    // 检查电脑编号是否冲突
    const computerRepo = AppDataSource.getRepository(自动化电脑列表);
    const computerName = (sc.电脑名称 || "").trim() || "未命名";
    const existing = await computerRepo.findOne({ where: { 电脑编号: computerName } });
    if (existing) {
      return res.status(400).json({ error: `电脑列表中已存在编号为"${computerName}"的电脑，请先修改服务器电脑名称后再切换` });
    }

    // 创建电脑记录
    const newComputer = computerRepo.create({
      电脑编号: computerName,
      自定义名称: sc.电脑名称 || null,
      备注: sc.备注 || null,
      远程IP: sc.远程IP || null,
      远程端口: sc.远程端口 || null,
      远程用户名: sc.远程用户名 || null,
      远程密码密文: sc.远程密码密文 || null,
      远控协议: sc.远控协议 || "RDP",
      启用远控: Boolean(sc.启用远控),
      远控备注: sc.远控备注 || null,
      店铺数量: 0,
      正常巡检数量: 0,
      FGC_Creator: req.user?.username || "system",
      FGC_CreateDate: new Date(),
      FGC_LastModifier: req.user?.username || "system",
      FGC_LastModifyDate: new Date(),
    } as any);
    const saved: any = await computerRepo.save(newComputer);

    // 删除原服务器电脑记录
    await serverRepo.remove(sc);

    logger.info(`服务器电脑切换为电脑: ${sc.电脑名称} → 电脑 ID=${saved.ID}, 操作者=${req.user?.username}`);
    res.json({ code: 200, data: sanitizeComputer(saved), message: "已转为普通电脑" });
  } catch (error) {
    logger.error("服务器电脑转电脑失败:", error);
    res.status(500).json({ error: "切换失败" });
  }
});

// ==================== 拼多多开放平台 API 配置与同步 ====================
import { encryptSecret, maskSecret, decryptSecret } from "../utils/cryptoUtil";
import {
  startPddApiScheduler,
  stopPddApiScheduler,
  syncMallInfoOnce,
  syncGoodsOnce,
  syncOrdersOnce,
  syncTradeListOnce,
  testConnectionWithStore,
  getLastSyncStatus,
  loadDecryptedConfig,
} from "../services/PddApiSyncService";

// 读取配置（密钥脱敏返回）
router.get("/pdd-api/config", authMiddleware, async (_req: AuthRequest, res: Response) => {
  try {
    const { getConfig, CONFIG_GROUPS } = await import("../services/SystemConfigService");
    const raw = (await getConfig(CONFIG_GROUPS.PDD_API)) as any;
    // 解密后脱敏
    const safeStoreTokens: Record<string, string> = {};
    if (raw.storeTokens) {
      for (const k of Object.keys(raw.storeTokens)) {
        safeStoreTokens[k] = maskSecret(decryptSecret(raw.storeTokens[k] || ""));
      }
    }
    res.json({
      code: 200,
      data: {
        ...raw,
        client_secret: maskSecret(decryptSecret(raw.client_secret || "")),
        access_token: maskSecret(decryptSecret(raw.access_token || "")),
        storeTokens: safeStoreTokens,
        // 同时返回是否已配置（前端可据此显示"已配置/未配置"）
        client_secret_configured: !!decryptSecret(raw.client_secret || ""),
        access_token_configured: !!decryptSecret(raw.access_token || ""),
      },
    });
  } catch (e: any) {
    logger.error("读取PDD API配置失败:", e);
    res.status(500).json({ error: "读取配置失败" });
  }
});

// 保存配置（敏感字段加密存库；占位符（****）保持不变）
router.post("/pdd-api/config", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { getConfig, saveConfig, CONFIG_GROUPS } = await import("../services/SystemConfigService");
    const incoming = req.body || {};
    const old = (await getConfig(CONFIG_GROUPS.PDD_API)) as any;

    // 校验：开启时必须有 client_id + 至少一个 access_token
    if (incoming.enabled) {
      if (!incoming.client_id) {
        return res.status(400).json({ error: "启用 API 模式必须填写 client_id" });
      }
    }

    // client_secret：值含 **** 表示未改动 → 保留旧密文
    const clientSecretEnc = (incoming.client_secret && !String(incoming.client_secret).includes("****"))
      ? encryptSecret(String(incoming.client_secret))
      : (old.client_secret || "");
    const accessTokenEnc = (incoming.access_token && !String(incoming.access_token).includes("****"))
      ? encryptSecret(String(incoming.access_token))
      : (old.access_token || "");

    // storeTokens 同样规则
    const storeTokensEnc: Record<string, string> = {};
    const newTokens = incoming.storeTokens || {};
    const oldTokens = old.storeTokens || {};
    for (const k of Object.keys(newTokens)) {
      const v = String(newTokens[k] || "");
      if (!v) continue;
      if (v.includes("****") && oldTokens[k]) {
        storeTokensEnc[k] = oldTokens[k];
      } else {
        storeTokensEnc[k] = encryptSecret(v);
      }
    }

    const merged = {
      ...old,
      ...incoming,
      client_secret: clientSecretEnc,
      access_token: accessTokenEnc,
      storeTokens: storeTokensEnc,
    };

    const r = await saveConfig(CONFIG_GROUPS.PDD_API, merged);
    if (!r.success) return res.status(500).json({ error: r.message || "保存失败" });

    // 重启调度器以应用新配置
    try { stopPddApiScheduler(); await startPddApiScheduler(); } catch (e) { logger.error("重启PDD API调度器失败:", e); }

    res.json({ code: 200, message: "拼多多API配置已保存" });
  } catch (e: any) {
    logger.error("保存PDD API配置失败:", e);
    res.status(500).json({ error: "保存配置失败: " + (e?.message || e) });
  }
});

// 测试连接：可选 storeName 用于测某个店铺的 access_token
router.post("/pdd-api/test-connection", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { storeName } = req.body || {};
    const r = await testConnectionWithStore(storeName);
    if (r.success) res.json({ code: 200, message: r.message, data: r.data });
    else res.status(400).json({ code: 400, message: r.message });
  } catch (e: any) {
    res.status(500).json({ error: "测试失败: " + (e?.message || e) });
  }
});

// 手动触发某模块同步
router.post("/pdd-api/sync/:module", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const cfg = await loadDecryptedConfig();
    if (!cfg.enabled) return res.status(400).json({ error: "API 模式未启用" });
    const m = req.params.module;
    let r: any;
    if (m === "mall-info") r = await syncMallInfoOnce();
    else if (m === "goods") r = await syncGoodsOnce();
    else if (m === "orders") r = await syncOrdersOnce();
    else if (m === "trade-list") r = await syncTradeListOnce();
    else return res.status(400).json({ error: "未知同步模块: " + m });
    res.json({ code: 200, data: r, message: "同步完成" });
  } catch (e: any) {
    logger.error("PDD API手动同步失败:", e);
    res.status(500).json({ error: "同步失败: " + (e?.message || e) });
  }
});

// 查询最近一次同步状态
router.get("/pdd-api/sync-status", authMiddleware, async (_req: AuthRequest, res: Response) => {
  res.json({ code: 200, data: getLastSyncStatus() });
});

export default router;
