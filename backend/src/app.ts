import "reflect-metadata";
import express, { Application } from "express";
import cors from "cors";
import { createServer } from "http";
import crypto from "crypto";
import { config } from "dotenv";
import { initializeDatabase, reconnectDatabase, AppDataSource, DbConfig, isDbReady } from "./config/database";
import { initializeSocket, getIO } from "./socket";
import { errorHandler } from "./middleware/errorHandler";
import routes from "./routes";
import logger from "./utils/logger";
import bcrypt from "bcryptjs";
import sql from "mssql";
import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { 自动化店铺列表 } from "./entities/自动化店铺列表";
import { 自动化电脑列表 } from "./entities/自动化电脑列表";
import { 商品列表 } from "./entities/商品列表";
import { 自动上架 } from "./entities/自动上架";
import { 下架商品 } from "./entities/下架商品";
import { 待刷单列表 } from "./entities/待刷单列表";
import { 已刷单列表 } from "./entities/已刷单列表";
import { 产品编码目录 } from "./entities/产品编码目录";
import { 产品编码字典 } from "./entities/产品编码字典";
import { 处理事件 } from "./entities/处理事件";
import { ProductJsonStore } from "./entities/ProductJsonStore";
import { 店铺流量检测 } from "./entities/店铺流量检测";
import { startChangeDispatcher } from "./services/ChangeDispatcherService";
import { startAutoOffShelfScheduler, runAutoOffShelf } from "./services/AutoOffShelfService";
import { startPddApiScheduler } from "./services/PddApiSyncService";
import { getAlertConfig, saveAlertConfig } from "./services/AlertConfigService";
import { getConfig, saveConfig, CONFIG_GROUPS, ensureSystemConfigTable } from "./services/SystemConfigService";

config();

const PORT = parseInt(process.env.PORT || "8888", 10);
const GUAC_PORT = parseInt(process.env.GUAC_PORT || "8081", 10);
const GUAC_ENCRYPTION_KEY = process.env.GUAC_KEY || "PddMonitorGuacKey2026Secret!K32B"; // exactly 32 bytes for AES-256

const app: Application = express();
const httpServer = createServer(app);

app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

initializeSocket(httpServer);

// 健康检查接口（无需认证和数据库，用于前端状态轮询）
const pkg = require("../package.json");
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ code: 200, data: { server: true, database: dbConnected, timestamp: new Date().toISOString(), version: pkg.version } });
});

// 全局数据库就绪检查中间件：配置/认证/guacd 路由放行，数据路由需要 DB 就绪
app.use("/api", (req: Request, res: Response, next: Function) => {
  const bypassPaths = ["/api/config", "/api/auth", "/api/guacd", "/api/restart", "/api/health", "/api/clients/heartbeat", "/api/hot-update/download", "/api/hot-update/report", "/api/publisher-config", "/api/publisher"];
  const isBypass = bypassPaths.some((p) => req.originalUrl.startsWith(p));
  if (isBypass || isDbReady()) {
    return next();
  }
  res.status(503).json({ code: 503, message: "数据库未就绪，请在系统设置中检查数据库配置" });
});

app.use("/api", routes);

// 热更新包下载端点（不需要鉴权，从共享数据库读取）
app.get("/api/hot-update/download", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ error: "数据库未连接" });
    }
    // 从数据库读取最新的更新包
    const rows = await AppDataSource.query(
      `SELECT TOP 1 [package_data], [package_hash], [package_size], [version] FROM [热更新包] ORDER BY [ID] DESC`
    );
    if (!rows || rows.length === 0 || !rows[0].package_data) {
      return res.status(404).json({ error: "没有可用的更新包" });
    }
    const pkg = rows[0];
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", "attachment; filename=update-package.zip");
    if (pkg.package_size) res.setHeader("Content-Length", pkg.package_size);
    res.end(pkg.package_data);
  } catch (e: any) {
    logger.error("下载更新包失败:", e);
    res.status(500).json({ error: "下载失败: " + e.message });
  }
});

// 热更新包上传端点（主程序上传更新包到共享数据库）
app.post("/api/hot-update/upload-package", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ error: "数据库未连接" });
    }
    // 从本地文件读取更新包再存入数据库
    const configDir = path.join(__dirname, "..", "config");
    const infoPath = path.join(configDir, "update-package-info.json");
    if (!fs.existsSync(infoPath)) {
      return res.status(404).json({ error: "没有可用的更新包信息" });
    }
    const info = JSON.parse(fs.readFileSync(infoPath, "utf-8"));
    if (!info.zipPath || !fs.existsSync(info.zipPath)) {
      return res.status(404).json({ error: "更新包文件不存在" });
    }
    const fileData = fs.readFileSync(info.zipPath);
    // 清理旧包，只保留最新一个
    await AppDataSource.query(`DELETE FROM [热更新包]`);
    // 插入新包
    await AppDataSource.query(
      `INSERT INTO [热更新包] ([version], [package_data], [package_hash], [package_size]) VALUES (@0, @1, @2, @3)`,
      [info.version || "unknown", fileData, info.hash || "", info.size || fileData.length]
    );
    logger.info(`热更新包已上传到数据库: ${(fileData.length / 1024 / 1024).toFixed(2)} MB, version=${info.version}`);
    res.json({ code: 200, message: "更新包已上传", size: fileData.length });
  } catch (e: any) {
    logger.error("上传更新包失败:", e);
    res.status(500).json({ error: "上传失败: " + e.message });
  }
});

// 生产环境：托管前端静态文件
const publicPath = path.join(__dirname, "..", "public");
if (fs.existsSync(publicPath)) {
  // HTML文件禁止缓存，确保每次都加载最新版本；JS/CSS等带hash的资源可长期缓存
  app.use((req: Request, res: Response, next: Function) => {
    if (req.path === '/' || req.path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });
  app.use(express.static(publicPath));
}

const configPath = path.join(__dirname, "..", "config.json");

function loadConfigFromFile(): Record<string, string> {
  try {
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(data);
    }
  } catch (e) {
    console.error("加载配置文件失败:", e);
  }
  return {};
}

function saveConfigToFile(configData: Record<string, string>): void {
  try {
    fs.writeFileSync(configPath, JSON.stringify(configData, null, 2));
    logger.info("配置已保存到文件");
  } catch (e) {
    console.error("保存配置文件失败:", e);
  }
}

const fileConfig = loadConfigFromFile();

const dbConfigCache: Record<string, string> = {
  "db.host": fileConfig["db.host"] || process.env.DB_HOST || "134.175.217.135",
  "db.port": fileConfig["db.port"] || process.env.DB_PORT || "1433",
  "db.database": fileConfig["db.database"] || process.env.DB_DATABASE || "pdd",
  "db.username": fileConfig["db.username"] || process.env.DB_USERNAME || "sa",
  "db.password": fileConfig["db.password"] || process.env.DB_PASSWORD || "",
};

let dbConnected = false;

export const isDbConnected = (): boolean => dbConnected;

async function testDbConnection(configs: Record<string, string>): Promise<{ success: boolean; message: string }> {
  const host = configs["db.host"] || "localhost";
  const port = configs["db.port"] || "1433";
  const database = configs["db.database"] || "pdd";
  const username = configs["db.username"] || "sa";
  const password = configs["db.password"] || "";

  const connectionConfig: sql.config = {
    server: host,
    port: parseInt(port, 10),
    database: database,
    user: username,
    password: password,
    options: {
      encrypt: false,
      trustServerCertificate: true,
      port: parseInt(port, 10),
    },
  };

  try {
    const pool = new sql.ConnectionPool(connectionConfig);
    await pool.connect();
    pool.close();
    return { success: true, message: "数据库连接成功！" };
  } catch (error: unknown) {
    const err = error as { message?: string };
    return { success: false, message: err.message || "连接失败" };
  }
}

const configRouter = Router();

configRouter.get("/list", (req: Request, res: Response) => {
  const allConfig = loadConfigFromFile();
  res.json({
    code: 200,
    data: {
      ...dbConfigCache,
      "guacd.host": allConfig["guacd.host"] || "",
      "guacd.port": allConfig["guacd.port"] || "4822",
    },
    message: "success",
  });
});

configRouter.post("/save", async (req: Request, res: Response) => {
  try {
    const configs = req.body;
    Object.assign(dbConfigCache, configs);

    saveConfigToFile(dbConfigCache);

    const dbConfig: DbConfig = {
      dbType: "mssql",
      host: configs["db.host"],
      port: parseInt(configs["db.port"], 10),
      database: configs["db.database"],
      username: configs["db.username"],
      password: configs["db.password"],
      encrypt: false,
      trustServerCertificate: true,
    };

    const connected = await reconnectDatabase(dbConfig);
    if (connected) {
      logger.info("数据库连接成功");
      // 停止自动重试
      if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
      await onDbConnected();
      dbConnected = true;
      // 保存服务端口到数据库系统配置
      if (configs["server.port"]) {
        saveConfig(CONFIG_GROUPS.SERVER, { port: configs["server.port"] }).catch(() => {});
      }
      res.json({ code: 200, message: "配置已保存，数据库连接成功！" });
    } else {
      dbConnected = false;
      try { const { getIO } = require("./socket"); getIO().emit("db-status", { connected: false }); } catch (_) {}
      // 尝试获取详细错误信息
      let errDetail = "数据库连接失败，请检查用户名和密码";
      try {
        const testResult = await testDbConnection(configs);
        if (!testResult.success) errDetail = testResult.message;
      } catch (_) {}
      res.status(500).json({ code: 500, message: errDetail });
    }
  } catch (error: unknown) {
    const err = error as { message?: string };
    dbConnected = false;
    res.status(500).json({ code: 500, message: "保存失败：" + (err.message || "未知错误") });
  }
});

configRouter.post("/test-connection", async (req: Request, res: Response) => {
  try {
    const configs = req.body;
    const result = await testDbConnection(configs);
    if (result.success) {
      res.json({ code: 200, message: result.message });
    } else {
      res.status(500).json({ code: 500, message: result.message });
    }
  } catch (error: unknown) {
    const err = error as { message?: string };
    res.status(500).json({ code: 500, message: "测试失败：" + (err.message || "未知错误") });
  }
});

// --- 服务端口配置（独立保存到数据库） ---
configRouter.get("/server-port", async (req: Request, res: Response) => {
  try {
    const cfg = await getConfig(CONFIG_GROUPS.SERVER) as any;
    res.json({ code: 200, data: cfg });
  } catch (e: any) {
    res.json({ code: 200, data: { port: process.env.PORT || "8888" } });
  }
});

configRouter.post("/server-port", async (req: Request, res: Response) => {
  try {
    const { port } = req.body;
    if (!port) return res.status(400).json({ code: 400, message: "缺少端口参数" });
    await saveConfig(CONFIG_GROUPS.SERVER, { port: String(port) });
    // 同步到 .env.production
    const envProdPath = path.join(__dirname, "..", ".env.production");
    if (fs.existsSync(envProdPath)) {
      let envContent = fs.readFileSync(envProdPath, "utf-8");
      envContent = envContent.replace(/^PORT=\d+/m, `PORT=${port}`);
      fs.writeFileSync(envProdPath, envContent, "utf-8");
    }
    res.json({ code: 200, message: "服务端口已保存" });
  } catch (e: any) {
    res.status(500).json({ code: 500, message: e.message });
  }
});

// --- 数据保留天数配置（读写数据库） ---
configRouter.get("/retention", async (req: Request, res: Response) => {
  try {
    const cfg = await getConfig(CONFIG_GROUPS.RETENTION) as any;
    res.json({ code: 200, data: cfg });
  } catch (e: any) {
    res.json({ code: 200, data: { retentionDays: 30, autoCleanup: false } });
  }
});

configRouter.post("/retention", async (req: Request, res: Response) => {
  try {
    const { retentionDays, autoCleanup } = req.body;
    await saveConfig(CONFIG_GROUPS.RETENTION, {
      retentionDays: Math.max(1, parseInt(retentionDays, 10) || 30),
      autoCleanup: !!autoCleanup,
    });
    res.json({ code: 200, message: "数据保留设置已保存" });
  } catch (e: any) {
    res.status(500).json({ code: 500, message: e.message });
  }
});

// --- 数据库表结构检查与修复 ---
configRouter.get("/check-db", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ code: 503, message: "数据库未连接" });
    }
    const result = await checkDatabaseSchema();
    res.json({ code: 200, data: result });
  } catch (e: any) {
    res.status(500).json({ code: 500, message: "检查失败：" + (e.message || "未知错误") });
  }
});

configRouter.post("/repair-db", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ code: 503, message: "数据库未连接" });
    }
    const result = await repairDatabaseSchema();
    res.json({ code: 200, data: result });
  } catch (e: any) {
    res.status(500).json({ code: 500, message: "修复失败：" + (e.message || "未知错误") });
  }
});

app.use("/api/config", configRouter);

// guacd 远控网关配置
app.post("/api/guacd/save", async (req: Request, res: Response) => {
  try {
    const { host, port } = req.body;
    // 同时保存到 config.json（guacd 启动时需要）和数据库
    const allConfig = loadConfigFromFile();
    allConfig["guacd.host"] = host || "";
    allConfig["guacd.port"] = String(port || 4822);
    Object.assign(dbConfigCache, {
      "db.host": allConfig["db.host"] || dbConfigCache["db.host"],
      "db.port": allConfig["db.port"] || dbConfigCache["db.port"],
      "db.database": allConfig["db.database"] || dbConfigCache["db.database"],
      "db.username": allConfig["db.username"] || dbConfigCache["db.username"],
      "db.password": allConfig["db.password"] || dbConfigCache["db.password"],
    });
    saveConfigToFile(allConfig);
    // 保存到数据库
    await saveConfig(CONFIG_GROUPS.GUACD, { host: host || "", port: String(port || 4822) });
    logger.info(`guacd 配置已保存: ${host}:${port}`);
    res.json({ code: 200, message: "guacd 配置已保存，重启服务后生效" });
  } catch (error: unknown) {
    const err = error as { message?: string };
    res.status(500).json({ code: 500, message: "保存失败：" + (err.message || "未知错误") });
  }
});

app.post("/api/guacd/test", async (req: Request, res: Response) => {
  const { host, port } = req.body;
  if (!host) {
    return res.status(400).json({ code: 400, message: "请输入 guacd 地址" });
  }
  const net = require("net");
  const socket = new net.Socket();
  const targetPort = parseInt(port, 10) || 4822;
  let responded = false;

  socket.setTimeout(5000);
  socket.connect(targetPort, host, () => {
    if (!responded) {
      responded = true;
      socket.destroy();
      res.json({ code: 200, message: `guacd (${host}:${targetPort}) 连接成功！` });
    }
  });
  socket.on("error", (err: any) => {
    if (!responded) {
      responded = true;
      socket.destroy();
      res.status(500).json({ code: 500, message: `无法连接 guacd (${host}:${targetPort}): ${err.message}` });
    }
  });
  socket.on("timeout", () => {
    if (!responded) {
      responded = true;
      socket.destroy();
      res.status(500).json({ code: 500, message: `连接 guacd (${host}:${targetPort}) 超时` });
    }
  });
});

app.get("/api/guacd/status", async (req: Request, res: Response) => {
  const guacdConfig = await getConfig(CONFIG_GROUPS.GUACD) as { host: string; port: string };
  const host = guacdConfig.host || "";
  const port = guacdConfig.port || "4822";
  res.json({
    code: 200,
    data: {
      configured: Boolean(host),
      host,
      port,
      running: isGuacReady(),
    },
  });
});

app.post("/api/restart", async (req: Request, res: Response) => {
  res.json({ code: 200, message: "服务正在重载配置，请稍候..." });
  logger.info("收到重启请求，正在重载配置...");

  try {
    // 1. 重新加载配置文件
    const savedConfig = loadConfigFromFile();
    Object.assign(dbConfigCache, savedConfig);

    // 2. 重连数据库
    if (savedConfig["db.password"]) {
      const dbConfig: DbConfig = {
        dbType: "mssql",
        host: savedConfig["db.host"],
        port: parseInt(savedConfig["db.port"], 10),
        database: savedConfig["db.database"],
        username: savedConfig["db.username"],
        password: savedConfig["db.password"],
        encrypt: false,
        trustServerCertificate: true,
      };
      const connected = await reconnectDatabase(dbConfig);
      if (connected) {
        logger.info("重载：数据库重连成功");
        if (retryTimer) { clearInterval(retryTimer); retryTimer = null; }
        await onDbConnected();
        dbConnected = true;
      } else {
        dbConnected = false;
        logger.warn("重载：数据库重连失败");
        try { const { getIO } = require("./socket"); getIO().emit("db-status", { connected: false }); } catch (_) {}
      }
    }

    // 3. 重启 Guacamole 代理
    if (guacServerInstance) {
      try {
        guacServerInstance.close && guacServerInstance.close();
      } catch (e) {
        // ignore
      }
      guacServerInstance = null;
    }
    await startGuacamoleServer();

    logger.info("服务配置重载完成");
  } catch (error) {
    logger.error("重载配置失败:", error);
  }
});

app.put("/api/stores/:id", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const shopRepository = AppDataSource.getRepository(自动化店铺列表);
    const { id } = req.params;
    await shopRepository.update(id, req.body);

    // 同步写入店铺流量检测表作为历史记录
    try {
      const updatedShop = await shopRepository.findOne({ where: { ID: Number(id) } });
      if (updatedShop) {
        const trafficRepo = AppDataSource.getRepository(店铺流量检测);
        const trafficRecord = trafficRepo.create({
          店铺名称: updatedShop.店铺名称 || '',
          电脑编号: updatedShop.电脑编号 || '',
          总曝光量: updatedShop.总曝光量 || '',
          检测时间: updatedShop.巡检时间 || new Date(),
          FGC_Creator: 'system',
        });
        await trafficRepo.save(trafficRecord);
      }
    } catch (trafficErr) {
      logger.warn("写入店铺流量检测历史失败:", trafficErr);
    }

    res.json({ code: 200, message: "更新成功" });
  } catch (error) {
    logger.error("更新店铺失败:", error);
    res.status(500).json({ error: "更新失败" });
  }
});

app.post("/api/stores/upload", async (req: Request, res: Response) => {
  try {
    const base64Data = req.body.file;
    const { field, storeId } = req.body;

    if (!base64Data) {
      return res.status(400).json({ code: 400, message: "没有上传文件" });
    }

    const buffer = Buffer.from(base64Data, "base64");
    const fileName = `${Date.now()}-${field}-${storeId}`;
    const filePath = path.join(__dirname, "../uploads", fileName);

    if (!fs.existsSync(path.join(__dirname, "../uploads"))) {
      fs.mkdirSync(path.join(__dirname, "../uploads"), { recursive: true });
    }

    fs.writeFileSync(filePath, buffer);
    res.json({ code: 200, data: fileName, message: "上传成功" });
  } catch (error) {
    logger.error("上传文件失败:", error);
    res.status(500).json({ error: "上传失败" });
  }
});

app.get("/api/images/*", async (req: Request, res: Response) => {
  try {
    const imgPath = req.params[0];
    const decodedImgPath = decodeURIComponent(imgPath).replace(/\//g, path.sep);
    const basePaths = await getConfig(CONFIG_GROUPS.IMAGE_PATHS) as { detailPath: string; skuPath: string };

    const detailImgFullPath = path.resolve(basePaths.detailPath, decodedImgPath);
    const skuImgFullPath = path.resolve(basePaths.skuPath, decodedImgPath);

    // Path traversal protection
    if (!detailImgFullPath.startsWith(path.resolve(basePaths.detailPath)) &&
        !skuImgFullPath.startsWith(path.resolve(basePaths.skuPath))) {
      return res.status(403).json({ error: "非法路径" });
    }

    if (detailImgFullPath.startsWith(path.resolve(basePaths.detailPath)) && fs.existsSync(detailImgFullPath)) {
      res.sendFile(detailImgFullPath);
    } else if (skuImgFullPath.startsWith(path.resolve(basePaths.skuPath)) && fs.existsSync(skuImgFullPath)) {
      res.sendFile(skuImgFullPath);
    } else {
      res.status(404).json({ error: "图片不存在" });
    }
  } catch (error) {
    logger.error("获取图片失败:", error);
    res.status(500).json({ error: "获取图片失败" });
  }
});

// 产品编码字典 API
app.get("/api/product-dict", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码字典);
    const items = await repository.find();
    res.json({ code: 200, data: items });
  } catch (error) {
    logger.error("获取产品编码字典失败:", error);
    res.status(500).json({ error: "获取失败" });
  }
});

app.post("/api/product-dict", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码字典);
    const items: { 商品名称: string; 商品编码: string }[] = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "请提供有效的字典数据" });
    }
    const entities = items.map(item => repository.create({
      商品名称: item.商品名称,
      商品编码: item.商品编码,
    }));
    const result = await repository.save(entities);
    res.json({ code: 200, data: result, message: "添加成功" });
  } catch (error) {
    logger.error("添加产品编码字典失败:", error);
    res.status(500).json({ error: "添加失败" });
  }
});

app.get("/api/products-catalog", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码目录);
    const items = await repository.find();
    const formattedItems = items.map(item => {
      // 优先使用新的 商品编码列表 字段，回退到旧的 商品编码1/2/3
      let 商品编码列表: string[] = [];
      if (item.商品编码列表) {
        try { 商品编码列表 = JSON.parse(item.商品编码列表); } catch { 商品编码列表 = []; }
      }
      if (商品编码列表.length === 0) {
        if (item.商品编码1) 商品编码列表.push(item.商品编码1);
        if (item.商品编码2) 商品编码列表.push(item.商品编码2);
        if (item.商品编码3) 商品编码列表.push(item.商品编码3);
      }
      return {
        ...item,
        商品编码列表,
        详情图: item.详情图 ? JSON.parse(item.详情图) : [],
        SKU图: item.SKU图 ? JSON.parse(item.SKU图) : []
      };
    });
    res.json({ code: 200, data: formattedItems });
  } catch (error) {
    logger.error("获取产品编码目录失败:", error);
    res.status(500).json({ error: "获取失败" });
  }
});

app.post("/api/products-catalog", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码目录);
    const itemData: any = { ...req.body };

    const basePaths = await getConfig(CONFIG_GROUPS.IMAGE_PATHS) as { detailPath: string; skuPath: string };

    if (!basePaths.detailPath || !basePaths.skuPath) {
      return res.status(400).json({ error: "图片路径配置无效，请检查配置文件" });
    }

    const existingProduct = await repository.findOne({ where: { 商品名称: itemData.商品名称 } });
    if (existingProduct) {
      return res.status(400).json({ error: "商品名称已存在，请使用其他名称" });
    }

    const productName = itemData.商品名称 || `temp_${Date.now()}`;

    const detailImageCount = itemData.详情图 ? (Array.isArray(itemData.详情图) ? itemData.详情图.length : 1) : 0;
    const skuImageCount = itemData.SKU图 ? (Array.isArray(itemData.SKU图) ? itemData.SKU图.length : 1) : 0;

    const detailPending: { base64: string; targetPath: string; fileName: string }[] = [];
    const skuPending: { base64: string; targetPath: string; fileName: string }[] = [];

    const prepareImages = (images: any, basePath: string, prefix: string, target: typeof detailPending) => {
      if (!images) return;
      const imageArray = Array.isArray(images) ? images : [images];
      for (let i = 0; i < imageArray.length; i++) {
        const img = imageArray[i];
        if (img && typeof img === 'string' && img.startsWith("data:")) {
          const productFolder = path.join(basePath, productName);
          const fileName = `${Date.now()}_${prefix}_${i}.png`;
          target.push({ base64: img.split(",")[1], targetPath: productFolder, fileName });
        }
      }
    };

    prepareImages(itemData.详情图, basePaths.detailPath, 'detail', detailPending);
    prepareImages(itemData.SKU图, basePaths.skuPath, 'sku', skuPending);

    const pendingImages = [...detailPending, ...skuPending];
    const detailPaths = detailPending.map(img => path.join(productName, img.fileName));
    const skuPaths = skuPending.map(img => path.join(productName, img.fileName));

    itemData.详情图 = JSON.stringify(detailPaths);
    itemData.SKU图 = JSON.stringify(skuPaths);

    // 处理商品编码列表：前端传数组，后端存 JSON 字符串，同时兼容写入旧字段
    if (Array.isArray(itemData.商品编码列表)) {
      const codes = itemData.商品编码列表.filter((c: string) => c && c.trim());
      itemData.商品编码列表 = JSON.stringify(codes);
      itemData.商品编码1 = codes[0] || null;
      itemData.商品编码2 = codes[1] || null;
      itemData.商品编码3 = codes[2] || null;
    }

    const newItem = repository.create(itemData);
    const result = await repository.save(newItem);

    for (const img of pendingImages) {
      if (!fs.existsSync(img.targetPath)) {
        fs.mkdirSync(img.targetPath, { recursive: true });
      }
      const buffer = Buffer.from(img.base64, "base64");
      fs.writeFileSync(path.join(img.targetPath, img.fileName), buffer);
    }

    res.json({ code: 200, data: result, message: "创建成功" });
  } catch (error) {
    logger.error("创建产品失败:", error);
    res.status(500).json({ error: "创建失败" });
  }
});

app.put("/api/products-catalog/:id", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码目录);
    const { id } = req.params;
    const itemData: any = { ...req.body };

    const basePaths = await getConfig(CONFIG_GROUPS.IMAGE_PATHS) as { detailPath: string; skuPath: string };

    if (!basePaths.detailPath || !basePaths.skuPath) {
      return res.status(400).json({ error: "图片路径配置无效，请检查配置文件" });
    }

    const existingProduct = await repository.findOne({ where: { ID: parseInt(id) } });
    const oldProductName = existingProduct?.商品名称 || '';

    const productName = itemData.商品名称 || `temp_${Date.now()}`;

    if (oldProductName && oldProductName !== productName) {
      const oldDetailFolder = path.join(basePaths.detailPath, oldProductName);
      const oldSkuFolder = path.join(basePaths.skuPath, oldProductName);
      if (fs.existsSync(oldDetailFolder)) {
        fs.rmSync(oldDetailFolder, { recursive: true, force: true });
      }
      if (fs.existsSync(oldSkuFolder)) {
        fs.rmSync(oldSkuFolder, { recursive: true, force: true });
      }
    }

    const newDetailImages: string[] = [];
    const existingDetailImages: string[] = [];
    const newSkuImages: string[] = [];
    const existingSkuImages: string[] = [];

    if (itemData.详情图 && Array.isArray(itemData.详情图)) {
      for (const img of itemData.详情图) {
        if (img && typeof img === 'string') {
          if (img.startsWith("data:")) {
            newDetailImages.push(img);
          } else if (img.startsWith("/api/images/")) {
            existingDetailImages.push(img.replace("/api/images/", "").replace(/\\/g, "/"));
          }
        }
      }
    }

    if (itemData.SKU图 && Array.isArray(itemData.SKU图)) {
      for (const img of itemData.SKU图) {
        if (img && typeof img === 'string') {
          if (img.startsWith("data:")) {
            newSkuImages.push(img);
          } else if (img.startsWith("/api/images/")) {
            existingSkuImages.push(img.replace("/api/images/", "").replace(/\\/g, "/"));
          }
        }
      }
    }

    const pendingImages: { base64: string; targetPath: string; fileName: string }[] = [];

    for (let i = 0; i < newDetailImages.length; i++) {
      const img = newDetailImages[i];
      const fileName = `${Date.now()}_detail_${i}.png`;
      pendingImages.push({ 
        base64: img.split(",")[1], 
        targetPath: path.join(basePaths.detailPath, productName), 
        fileName 
      });
    }

    for (let i = 0; i < newSkuImages.length; i++) {
      const img = newSkuImages[i];
      const fileName = `${Date.now()}_sku_${i}.png`;
      pendingImages.push({ 
        base64: img.split(",")[1], 
        targetPath: path.join(basePaths.skuPath, productName), 
        fileName 
      });
    }

    const newDetailPaths = pendingImages
      .filter(p => p.targetPath.includes(basePaths.detailPath))
      .map(img => `${productName}/${img.fileName}`.replace(/\\/g, "/"));

    const newSkuPaths = pendingImages
      .filter(p => p.targetPath.includes(basePaths.skuPath))
      .map(img => `${productName}/${img.fileName}`.replace(/\\/g, "/"));

    const allDetailPaths = [...existingDetailImages, ...newDetailPaths];
    const allSkuPaths = [...existingSkuImages, ...newSkuPaths];

    itemData.详情图 = JSON.stringify(allDetailPaths);
    itemData.SKU图 = JSON.stringify(allSkuPaths);

    // 处理商品编码列表
    if (Array.isArray(itemData.商品编码列表)) {
      const codes = itemData.商品编码列表.filter((c: string) => c && c.trim());
      itemData.商品编码列表 = JSON.stringify(codes);
      itemData.商品编码1 = codes[0] || null;
      itemData.商品编码2 = codes[1] || null;
      itemData.商品编码3 = codes[2] || null;
    }

    const { ID, ...updateData } = itemData;
    await repository.update(id, updateData);

    for (const img of pendingImages) {
      if (!fs.existsSync(img.targetPath)) {
        fs.mkdirSync(img.targetPath, { recursive: true });
      }
      const buffer = Buffer.from(img.base64, "base64");
      fs.writeFileSync(path.join(img.targetPath, img.fileName), buffer);
    }

    res.json({ code: 200, message: "更新成功" });
  } catch (error) {
    logger.error("更新产品失败:", error);
    res.status(500).json({ error: "更新失败" });
  }
});

app.delete("/api/products-catalog/:id", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(产品编码目录);
    const { id } = req.params;

    const product = await repository.findOne({ where: { ID: parseInt(id) } });

    if (product) {
      const basePaths = await getConfig(CONFIG_GROUPS.IMAGE_PATHS) as { detailPath: string; skuPath: string };

      const productFolder = product.商品名称;
      const detailFolder = path.join(basePaths.detailPath, productFolder);
      const skuFolder = path.join(basePaths.skuPath, productFolder);

      if (fs.existsSync(detailFolder)) {
        fs.rmSync(detailFolder, { recursive: true, force: true });
      }
      if (fs.existsSync(skuFolder)) {
        fs.rmSync(skuFolder, { recursive: true, force: true });
      }
    }

    await repository.delete(id);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除产品失败:", error);
    res.status(500).json({ error: "删除失败" });
  }
});

app.get("/api/config/image-paths", async (req: Request, res: Response) => {
  try {
    const data = await getConfig(CONFIG_GROUPS.IMAGE_PATHS);
    res.json({ code: 200, data });
  } catch (error) {
    res.status(500).json({ error: "获取配置失败" });
  }
});

app.post("/api/config/image-paths", async (req: Request, res: Response) => {
  try {
    await saveConfig(CONFIG_GROUPS.IMAGE_PATHS, req.body);
    const operator = (req as any).user?.username || req.headers['x-operator'] || '未知用户';
    await logConfigOperation(operator as string, '图片路径配置', JSON.stringify(req.body));
    res.json({ code: 200, message: "保存成功" });
  } catch (error) {
    logger.error("保存图片路径配置失败:", error);
    res.status(500).json({ error: "保存失败" });
  }
});

app.post("/api/upload-image", async (req: Request, res: Response) => {
  try {
    const { imageData, productCode, imageType } = req.body;

    if (!imageData || !productCode || !imageType) {
      return res.status(400).json({ code: 400, message: "缺少必要参数" });
    }

    const basePaths = await getConfig(CONFIG_GROUPS.IMAGE_PATHS) as { detailPath: string; skuPath: string };

    const basePath = imageType === "detail" ? basePaths.detailPath : basePaths.skuPath;
    if (!basePath) {
      return res.status(400).json({ code: 400, message: "请先设置图片存储路径" });
    }

    const productFolder = path.join(basePath, productCode);
    if (!fs.existsSync(productFolder)) {
      fs.mkdirSync(productFolder, { recursive: true });
    }

    const buffer = Buffer.from(imageData, "base64");
    const fileName = `${Date.now()}.png`;
    const filePath = path.join(productFolder, fileName);
    fs.writeFileSync(filePath, buffer);

    const relativePath = path.join(productCode, fileName);
    res.json({ code: 200, data: relativePath, message: "上传成功" });
  } catch (error) {
    logger.error("上传图片失败:", error);
    res.status(500).json({ error: "上传失败" });
  }
});

app.get("/api/auto-listing", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(ProductJsonStore);
    const items = await repository.find({ order: { created_at: "DESC" } });
    // 排序：先按创建日期降序，再将电脑数量为0的放到最后
    items.sort((a, b) => {
      const aZero = (a.query_count === 0 || a.query_count === null) ? 1 : 0;
      const bZero = (b.query_count === 0 || b.query_count === null) ? 1 : 0;
      if (aZero !== bZero) return aZero - bZero;
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bTime - aTime;
    });
    res.json({ code: 200, data: items });
  } catch (error) {
    logger.error("获取自动上架列表失败:", error);
    res.status(500).json({ error: "获取自动上架列表失败" });
  }
});

app.delete("/api/auto-listing/:id", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const repository = AppDataSource.getRepository(ProductJsonStore);
    const { id } = req.params;
    const result = await repository.delete(Number(id));
    if (result.affected === 0) {
      return res.status(404).json({ error: "记录不存在" });
    }
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除自动上架记录失败:", error);
    res.status(500).json({ error: "删除失败" });
  }
});

app.post("/api/products/move-to-offshelf", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const { 店铺名称, 商品ID } = req.body;
    const offShelfRepository = AppDataSource.getRepository(下架商品);
    const newItem = offShelfRepository.create({
      店铺名称,
      商品ID,
      状态: "已下架",
    });
    await offShelfRepository.save(newItem);

    const productRepository = AppDataSource.getRepository(商品列表);
    await productRepository.delete({ 商品ID: Number(商品ID) });

    res.json({ code: 200, message: "已添加到下架商品列表" });
  } catch (error) {
    logger.error("添加到下架商品列表失败:", error);
    res.status(500).json({ error: "添加失败" });
  }
});

app.post("/api/products/move-to-pending-brush", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const { 店铺名称, 商品ID } = req.body;

    const pendingBrushRepository = AppDataSource.getRepository(待刷单列表);
    const pendingItem = pendingBrushRepository.create({
      店铺名称,
      商品ID,
      状态: "待刷单",
    });
    await pendingBrushRepository.save(pendingItem);

    const brushedRepository = AppDataSource.getRepository(已刷单列表);
    const brushedItem = brushedRepository.create({
      店铺名称,
      商品ID,
      状态: "待刷单",
    });
    await brushedRepository.save(brushedItem);

    res.json({ code: 200, message: "已添加到待刷单列表和已刷单列表" });
  } catch (error) {
    logger.error("添加到待刷单列表失败:", error);
    res.status(500).json({ error: "添加失败" });
  }
});

app.delete("/api/products/:id", async (req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const productRepository = AppDataSource.getRepository(商品列表);
    const { id } = req.params;
    await productRepository.delete(id);
    res.json({ code: 200, message: "删除成功" });
  } catch (error) {
    logger.error("删除商品失败:", error);
    res.status(500).json({ error: "删除失败" });
  }
});

// ===== 预警配置 API =====
app.get("/api/alert-config", async (req: Request, res: Response) => {
  try {
    const config = await getAlertConfig();
    res.json({ code: 200, data: config });
  } catch (error) {
    logger.error("获取预警配置失败:", error);
    res.status(500).json({ error: "获取预警配置失败" });
  }
});

app.post("/api/alert-config", async (req: Request, res: Response) => {
  try {
    const saved = await saveAlertConfig(req.body);
    const operator = (req as any).user?.username || req.headers['x-operator'] || '未知用户';
    await logConfigOperation(operator as string, '流量预警配置', JSON.stringify(req.body));
    res.json({ code: 200, data: saved, message: "预警配置已保存" });
  } catch (error) {
    logger.error("保存预警配置失败:", error);
    res.status(500).json({ error: "保存预警配置失败" });
  }
});

// ===== 微信推送配置 API =====
import { getWxPushConfig, saveWxPushConfig, TEMPLATE_VARIABLES } from "./services/WxPushConfigService";
import { testWxPush } from "./services/WxPushService";

app.get("/api/wx-push-config", async (req: Request, res: Response) => {
  try {
    const config = await getWxPushConfig();
    res.json({ code: 200, data: config, variables: TEMPLATE_VARIABLES });
  } catch (error) {
    logger.error("获取微信推送配置失败:", error);
    res.status(500).json({ error: "获取微信推送配置失败" });
  }
});

app.post("/api/wx-push-config", async (req: Request, res: Response) => {
  try {
    const saved = await saveWxPushConfig(req.body);
    const operator = (req as any).user?.username || req.headers['x-operator'] || '未知用户';
    await logConfigOperation(operator as string, '微信推送配置', JSON.stringify(req.body));
    res.json({ code: 200, data: saved, message: "微信推送配置已保存" });
  } catch (error) {
    logger.error("保存微信推送配置失败:", error);
    res.status(500).json({ error: "保存微信推送配置失败" });
  }
});

app.post("/api/wx-push-config/test", async (req: Request, res: Response) => {
  try {
    const { url, wxid, fileDir, path: filePath, contentTemplate } = req.body;
    if (!url || !wxid) {
      res.status(400).json({ error: "接口地址和微信号不能为空" });
      return;
    }
    const result = await testWxPush({
      url,
      wxid,
      fileDir: fileDir || "",
      path: filePath || "",
      contentTemplate: contentTemplate || "",
    });
    res.json({ code: result.success ? 200 : 500, message: result.message });
  } catch (error) {
    logger.error("测试微信推送失败:", error);
    res.status(500).json({ error: "测试微信推送失败" });
  }
});

// ===== 设备在线阈值配置 API =====
app.get("/api/config/device-threshold", async (req: Request, res: Response) => {
  try {
    const data = await getConfig(CONFIG_GROUPS.DEVICE_THRESHOLD);
    res.json({ code: 200, data });
  } catch (error) {
    logger.error("获取设备阈值配置失败:", error);
    res.status(500).json({ error: "获取设备阈值配置失败" });
  }
});

app.post("/api/config/device-threshold", async (req: Request, res: Response) => {
  try {
    await saveConfig(CONFIG_GROUPS.DEVICE_THRESHOLD, req.body);
    const operator = (req as any).user?.username || req.headers['x-operator'] || '未知用户';
    await logConfigOperation(operator as string, '设备在线阈值', JSON.stringify(req.body));
    res.json({ code: 200, message: "设备阈值配置已保存" });
  } catch (error) {
    logger.error("保存设备阈值配置失败:", error);
    res.status(500).json({ error: "保存失败" });
  }
});

// ====== 自动下架配置 ======
app.get("/api/config/auto-offshelf", async (_req: Request, res: Response) => {
  try {
    const data = await getConfig(CONFIG_GROUPS.AUTO_OFFSHELF);
    res.json({ code: 200, data });
  } catch (error) {
    logger.error("获取自动下架配置失败:", error);
    res.status(500).json({ error: "获取自动下架配置失败" });
  }
});

app.post("/api/config/auto-offshelf", async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const cfg = {
      enabled: !!body.enabled,
      daysThreshold: Math.max(1, Math.floor(Number(body.daysThreshold) || 3)),
      dailyRunTime: String(body.dailyRunTime || "03:00"),
      lowExposureEnabled: !!body.lowExposureEnabled,
      lowExposureDays: Math.min(3, Math.max(1, Math.floor(Number(body.lowExposureDays) || 3))),
      lowExposureThreshold: Math.max(0, Math.floor(Number(body.lowExposureThreshold) || 30)),
    };
    await saveConfig(CONFIG_GROUPS.AUTO_OFFSHELF, cfg);
    const operator = (req as any).user?.username || req.headers['x-operator'] || '未知用户';
    await logConfigOperation(operator as string, '自动下架配置', JSON.stringify(cfg));
    res.json({ code: 200, message: "自动下架配置已保存" });
  } catch (error) {
    logger.error("保存自动下架配置失败:", error);
    res.status(500).json({ error: "保存失败" });
  }
});

app.post("/api/auto-offshelf/run-now", async (_req: Request, res: Response) => {
  if (!dbConnected) {
    return res.status(500).json({ error: "数据库未连接" });
  }
  try {
    const result = await runAutoOffShelf(true);
    res.json({ code: 200, message: `执行完成：候选${result.total}条，已下架${result.offShelfCount}条，跳过${result.skipped}条`, data: result });
  } catch (error) {
    logger.error("手动执行自动下架失败:", error);
    res.status(500).json({ error: "执行失败" });
  }
});

// ====== 系统配置编辑锁 ======
interface ConfigLock {
  user: string;
  timestamp: number;
}
const configLocks = new Map<string, ConfigLock>();
const CONFIG_LOCK_TIMEOUT = 30000; // 30秒自动释放

function isLockValid(lock: ConfigLock): boolean {
  return Date.now() - lock.timestamp < CONFIG_LOCK_TIMEOUT;
}

app.post("/api/config/lock", (req: Request, res: Response) => {
  const { group, user } = req.body;
  if (!group || !user) {
    return res.status(400).json({ code: 400, message: "缺少 group 或 user 参数" });
  }
  const existing = configLocks.get(group);
  if (existing && isLockValid(existing) && existing.user !== user) {
    return res.json({ code: 409, locked: true, lockedBy: existing.user, message: `用户 ${existing.user} 正在配置中，暂不可编辑` });
  }
  configLocks.set(group, { user, timestamp: Date.now() });
  try { getIO().emit("config:lock-changed", { group, locked: true, user }); } catch (_) {}
  res.json({ code: 200, locked: false, message: "已获取编辑锁" });
});

app.post("/api/config/unlock", (req: Request, res: Response) => {
  const { group, user } = req.body;
  if (!group) {
    return res.status(400).json({ code: 400, message: "缺少 group 参数" });
  }
  const existing = configLocks.get(group);
  if (existing && existing.user === user) {
    configLocks.delete(group);
    try { getIO().emit("config:lock-changed", { group, locked: false, user: null }); } catch (_) {}
  }
  res.json({ code: 200, message: "已释放编辑锁" });
});

app.get("/api/config/lock-status", (req: Request, res: Response) => {
  const group = req.query.group as string;
  if (!group) {
    return res.status(400).json({ code: 400, message: "缺少 group 参数" });
  }
  const existing = configLocks.get(group);
  if (existing && isLockValid(existing)) {
    return res.json({ code: 200, locked: true, lockedBy: existing.user });
  }
  // 清除过期锁
  if (existing) configLocks.delete(group);
  res.json({ code: 200, locked: false, lockedBy: null });
});

// ====== 配置操作日志 ======
app.get("/api/config/operation-logs", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.json({ code: 200, data: [] });
    }
    const logs = await AppDataSource.query(
      `SELECT TOP 100 * FROM [dbo].[配置操作日志] ORDER BY [操作时间] DESC`
    );
    res.json({ code: 200, data: logs });
  } catch {
    res.json({ code: 200, data: [] });
  }
});

// ====== 数据清理：按天数清理旧数据 ======
app.post("/api/data-cleanup", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ code: 503, message: "数据库未就绪" });
    }
    const { retentionDays } = req.body;
    const days = Math.max(1, parseInt(retentionDays, 10) || 30);
    const results: Record<string, number> = {};

    // 清理处理历史记录
    const r1 = await AppDataSource.query(
      `DELETE FROM [dbo].[处理历史记录] WHERE [处理时间] < DATEADD(DAY, -@0, GETDATE())`,
      [days]
    );
    results["处理历史记录"] = r1?.[0] ?? 0;

    // 清理数据变更事件
    const r2 = await AppDataSource.query(
      `DELETE FROM [dbo].[数据变更事件] WHERE [变更时间] < DATEADD(DAY, -@0, GETDATE())`,
      [days]
    );
    results["数据变更事件"] = r2?.[0] ?? 0;

    // 清理商品流量检测
    try {
      const r3 = await AppDataSource.query(
        `DELETE FROM [dbo].[商品流量检测] WHERE [巡检时间] < DATEADD(DAY, -@0, GETDATE())`,
        [days]
      );
      results["商品流量检测"] = r3?.[0] ?? 0;
    } catch (_) {}

    // 清理店铺流量检测
    try {
      const r4 = await AppDataSource.query(
        `DELETE FROM [dbo].[店铺流量检测] WHERE [检测时间] < DATEADD(DAY, -@0, GETDATE())`,
        [days]
      );
      results["店铺流量检测"] = r4?.[0] ?? 0;
    } catch (_) {}

    // 清理配置操作日志
    try {
      await AppDataSource.query(
        `DELETE FROM [dbo].[配置操作日志] WHERE [操作时间] < DATEADD(DAY, -@0, GETDATE())`,
        [days]
      );
    } catch (_) {}

    logger.info(`数据清理完成：保留${days}天内数据`);
    res.json({ code: 200, message: `清理完成，已删除${days}天前的旧数据`, results });
  } catch (error: unknown) {
    const err = error as { message?: string };
    logger.error("数据清理失败:", error);
    res.status(500).json({ code: 500, message: "清理失败：" + (err.message || "未知错误") });
  }
});

// ====== 测试预警触发（供EXE桌面端调用，无需认证） ======
app.post("/api/test-trigger-alert", async (req: Request, res: Response) => {
  try {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ code: 503, message: "数据库未就绪" });
    }
    const eventRepo = AppDataSource.getRepository(处理事件);

    // 创建一条测试预警事件
    const testEvent = eventRepo.create({
      名称: "【测试】预警功能测试商品",
      商品ID: "TEST-" + Date.now(),
      状态: "待处理",
      处理情况: "",
      备注: "重点关注",
      曝光量: 999,
      上一条曝光量: 100,
      十二小时前曝光量: 50,
      前一天总曝光量: 200,
      店铺名称: "测试店铺",
      接收时间: new Date(),
      当天成交数量: "10",
      当前余额: "1000.00",
      待发货: "5",
      待收货: "3",
    });
    await eventRepo.save(testEvent);

    // 手动推送完整事件数据，让前端立即弹窗 + 自动切换
    try {
      const io = getIO();
      const connectedCount = io.engine?.clientsCount ?? io.sockets?.sockets?.size ?? '?';
      logger.info(`[测试预警] 正在推送socket事件，当前连接客户端数: ${connectedCount}`);
      io.emit("db:changed:处理事件", { type: "INSERT", data: testEvent });
      logger.info("[测试预警] socket事件已推送");
    } catch (emitErr) {
      logger.error("[测试预警] socket推送失败:", emitErr);
    }

    logger.info("测试预警已触发");
    res.json({ code: 200, message: "测试预警已发送，请检查前端是否收到通知" });
  } catch (error: unknown) {
    const err = error as { message?: string };
    logger.error("测试预警触发失败:", error);
    res.status(500).json({ code: 500, message: "触发失败：" + (err.message || "未知错误") });
  }
});

// ====== 数据库表结构检查与修复 ======
interface SchemaCheckItem {
  tableName: string;
  exists: boolean;
  missingColumns: string[];
  entityColumnCount: number;
  dbColumnCount: number;
}

function mapTypeOrmTypeToMssql(col: any): string {
  const t = (col.type || "").toString().toLowerCase();
  const len = col.length || 0;
  if (t === "nvarchar" || t === "string") return `NVARCHAR(${len || 500})`;
  if (t === "bigint") return "BIGINT";
  if (t === "int" || t === "integer") return "INT";
  if (t === "float" || t === "double") return "FLOAT";
  if (t === "bit" || t === "boolean") return "BIT";
  if (t === "datetime") return "DATETIME";
  if (t === "datetime2") return "DATETIME2";
  if (t === "text" || t === "ntext") return "TEXT";
  if (t === "tinyint") return "TINYINT";
  if (t === "timestamp") return ""; // TIMESTAMP/rowversion 不能通过 ALTER TABLE ADD 添加
  if (t === "nvarchar(max)" || (t === "nvarchar" && len === 0)) return "NVARCHAR(500)";
  return `NVARCHAR(500)`;
}

async function checkDatabaseSchema(): Promise<{ tables: SchemaCheckItem[]; totalMissing: number }> {
  const queryRunner = AppDataSource.createQueryRunner();
  const tables: SchemaCheckItem[] = [];
  let totalMissing = 0;

  try {
    for (const metadata of AppDataSource.entityMetadatas) {
      const tableName = metadata.tableName;
      const entityCols = metadata.columns.map((c: any) => c.databaseName);

      const tableExists = await queryRunner.query(
        `SELECT OBJECT_ID(N'${tableName}', N'U') AS id`
      );

      if (!tableExists[0]?.id) {
        tables.push({ tableName, exists: false, missingColumns: entityCols, entityColumnCount: entityCols.length, dbColumnCount: 0 });
        totalMissing++;
        continue;
      }

      const existingCols = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @0`,
        [tableName]
      );
      const colSet = new Set(existingCols.map((c: any) => c.COLUMN_NAME));
      const missingCols = entityCols.filter((c: string) => !colSet.has(c));

      tables.push({
        tableName,
        exists: true,
        missingColumns: missingCols,
        entityColumnCount: entityCols.length,
        dbColumnCount: existingCols.length,
      });
      if (missingCols.length > 0) totalMissing++;
    }
  } finally {
    await queryRunner.release();
  }

  return { tables, totalMissing };
}

async function repairDatabaseSchema(): Promise<{ repaired: string[]; errors: string[] }> {
  const repaired: string[] = [];
  const errors: string[] = [];

  // 1. 先运行所有已有的 ensure 函数（它们包含正确的业务逻辑）
  try {
    await onDbConnected();
    repaired.push("执行了内置表结构初始化");
  } catch (e: any) {
    errors.push("内置初始化失败: " + e.message);
  }

  // 2. 检查是否还有遗漏的表或字段
  const queryRunner = AppDataSource.createQueryRunner();
  try {
    for (const metadata of AppDataSource.entityMetadatas) {
      const tableName = metadata.tableName;
      const tableExists = await queryRunner.query(
        `SELECT OBJECT_ID(N'${tableName}', N'U') AS id`
      );

      if (!tableExists[0]?.id) {
        // 表不存在，用 metadata 生成 CREATE TABLE
        try {
          const colDefs: string[] = [];
          let hasPrimary = false;
          for (const col of metadata.columns) {
            const c = col as any;
            const colName = c.databaseName;
            const typeStr = (c.type || "").toString().toLowerCase();

            if (typeStr === "timestamp") {
              colDefs.push(`[${colName}] TIMESTAMP NOT NULL`);
              continue;
            }

            let sqlType = mapTypeOrmTypeToMssql(c);
            let parts = `[${colName}] ${sqlType}`;

            if (c.isPrimary) {
              hasPrimary = true;
              if (c.isGenerated && c.generationStrategy === "increment") {
                parts += " IDENTITY(1,1) NOT NULL PRIMARY KEY";
              } else {
                parts += " NOT NULL PRIMARY KEY";
              }
            } else {
              if (c.isNullable !== false) parts += " NULL";
              else parts += " NOT NULL";
              if (c.default !== undefined && c.default !== null) {
                const def = String(c.default);
                if (def.toUpperCase().includes("GETDATE") || def.toUpperCase().includes("(")) {
                  parts += ` DEFAULT ${def}`;
                } else {
                  parts += ` DEFAULT ${def}`;
                }
              }
            }
            colDefs.push(parts);
          }

          const createSql = `CREATE TABLE [dbo].[${tableName}] (\n  ${colDefs.join(",\n  ")}\n)`;
          await queryRunner.query(createSql);
          repaired.push(`创建表 [${tableName}]`);
          logger.info(`自动修复：创建表 [${tableName}]`);
        } catch (e: any) {
          errors.push(`创建表 [${tableName}] 失败: ${e.message}`);
          logger.error(`自动修复创建表 [${tableName}] 失败:`, e);
        }
      } else {
        // 表存在，检查缺失列
        const existingCols = await queryRunner.query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @0`,
          [tableName]
        );
        const colSet = new Set(existingCols.map((c: any) => c.COLUMN_NAME));

        for (const col of metadata.columns) {
          const c = col as any;
          if (colSet.has(c.databaseName)) continue;
          const typeStr = (c.type || "").toString().toLowerCase();
          if (typeStr === "timestamp") continue; // TIMESTAMP 列不能添加

          try {
            const sqlType = mapTypeOrmTypeToMssql(c);
            let alterSql = `ALTER TABLE [${tableName}] ADD [${c.databaseName}] ${sqlType}`;
            if (c.isNullable !== false) alterSql += " NULL";
            else alterSql += " NULL"; // 新增列强制nullable以兼容已有数据
            if (c.default !== undefined && c.default !== null) {
              alterSql += ` DEFAULT ${c.default}`;
            }
            await queryRunner.query(alterSql);
            repaired.push(`[${tableName}] 添加列 [${c.databaseName}]`);
            logger.info(`自动修复：[${tableName}] 添加列 [${c.databaseName}]`);
          } catch (e: any) {
            errors.push(`[${tableName}] 添加列 [${c.databaseName}] 失败: ${e.message}`);
          }
        }
      }
    }
  } finally {
    await queryRunner.release();
  }

  return { repaired, errors };
}

// ===== 版本发布工具 API =====
import http from "http";
import https from "https";
import { authMiddleware, AuthRequest } from "./middleware/auth";

const PUBLISHER_CONFIG_PATH = path.join(__dirname, "..", "config", "publisher-config.json");

function loadPublisherConfig(): { server_url: string; server_token: string; file_server_url: string } {
  try {
    if (fs.existsSync(PUBLISHER_CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(PUBLISHER_CONFIG_PATH, "utf-8"));
    }
  } catch (e) {
    logger.warn("读取发布配置失败:", e);
  }
  return { server_url: "http://134.175.217.135:5000", server_token: "", file_server_url: "http://134.175.217.135:3002" };
}

function savePublisherConfig(cfg: { server_url: string; server_token: string; file_server_url: string }): void {
  const dir = path.dirname(PUBLISHER_CONFIG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(PUBLISHER_CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf-8");
}

/** 通用 HTTP 请求代理到外部 CURD 服务器 */
function proxyRequest(method: string, url: string, token: string, body?: any, rawBody?: Buffer, contentType?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === "https:";
    const mod = isHttps ? https : http;
    const postData = rawBody || (body ? JSON.stringify(body) : undefined);
    const opts: http.RequestOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method,
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": contentType || "application/json",
      },
      timeout: 60000,
    };
    if (postData) {
      (opts.headers as Record<string, string>)["Content-Length"] = Buffer.byteLength(postData).toString();
    }
    const req = mod.request(opts, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf-8");
        try {
          resolve({ status: res.statusCode || 500, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode || 500, data: raw });
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("请求超时")); });
    if (postData) req.write(postData);
    req.end();
  });
}

function requireAdmin(req: AuthRequest, res: Response): boolean {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "需要管理员权限" });
    return false;
  }
  return true;
}

function nowStr(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

// --- 发布配置管理 ---

app.get("/api/publisher-config", authMiddleware, (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  // 脱敏返回 token
  const masked = cfg.server_token
    ? cfg.server_token.slice(0, 4) + "****" + cfg.server_token.slice(-4)
    : "";
  res.json({ code: 200, data: { ...cfg, server_token_masked: masked, server_token: cfg.server_token } });
});

app.post("/api/publisher-config", authMiddleware, (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const { server_url, server_token, file_server_url } = req.body;
  savePublisherConfig({ server_url: server_url || "", server_token: server_token || "", file_server_url: file_server_url || "" });
  res.json({ code: 200, message: "发布配置已保存" });
});

app.post("/api/publisher-config/test", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const { server_url, server_token, file_server_url } = req.body;
  const results: { api: boolean; fileServer: boolean; apiMsg: string; fileMsg: string } = {
    api: false, fileServer: false, apiMsg: "", fileMsg: "",
  };
  // 测试 CURD API
  try {
    const r = await proxyRequest("GET", `${server_url}/api/curd/工具版本发布/list?size=1`, server_token);
    results.api = r.status === 200;
    results.apiMsg = results.api ? "API 服务器连接成功" : `API 服务器返回 ${r.status}`;
  } catch (e: any) {
    results.apiMsg = `API 服务器连接失败: ${e.message}`;
  }
  // 测试文件服务器
  try {
    const r = await proxyRequest("GET", `${file_server_url}/list`, server_token);
    results.fileServer = r.status === 200;
    results.fileMsg = results.fileServer ? "文件服务器连接成功" : `文件服务器返回 ${r.status}`;
  } catch (e: any) {
    results.fileMsg = `文件服务器连接失败: ${e.message}`;
  }
  res.json({ code: 200, data: results });
});

// --- 代理查询端点 ---

app.get("/api/publisher/versions", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  try {
    const toolType = req.query.tool_type as string || "";
    const size = req.query.size || "50";
    let url = `${cfg.server_url}/api/curd/工具版本发布/list?size=${size}&sort=ID&order=desc`;
    if (toolType) url += `&工具类型=${encodeURIComponent(toolType)}`;
    const r = await proxyRequest("GET", url, cfg.server_token);
    res.json({ code: 200, data: r.data?.data || r.data?.list || [] });
  } catch (e: any) {
    res.status(500).json({ error: `查询版本失败: ${e.message}` });
  }
});

app.get("/api/publisher/latest-version", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  try {
    const toolType = req.query.tool_type as string;
    if (!toolType) return res.status(400).json({ error: "缺少 tool_type 参数" });
    const url = `${cfg.server_url}/api/curd/工具版本发布/list?size=50&sort=ID&order=desc&工具类型=${encodeURIComponent(toolType)}`;
    const r = await proxyRequest("GET", url, cfg.server_token);
    const list = r.data?.data || r.data?.list || [];
    // 找版本号最大的
    let latest: any = null;
    for (const item of list) {
      if (!latest || (item.版本号 || "") > (latest.版本号 || "")) {
        latest = item;
      }
    }
    res.json({ code: 200, data: latest });
  } catch (e: any) {
    res.status(500).json({ error: `查询最新版本失败: ${e.message}` });
  }
});

app.get("/api/publisher/publish-logs", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  try {
    const toolType = req.query.tool_type as string || "";
    const size = req.query.size || "50";
    let url = `${cfg.server_url}/api/curd/发布操作日志/list?size=${size}&sort=ID&order=desc`;
    if (toolType) url += `&工具类型=${encodeURIComponent(toolType)}`;
    const r = await proxyRequest("GET", url, cfg.server_token);
    res.json({ code: 200, data: r.data?.data || r.data?.list || [] });
  } catch (e: any) {
    res.status(500).json({ error: `查询发布日志失败: ${e.message}` });
  }
});

app.get("/api/publisher/devices", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  try {
    const size = req.query.size || "500";
    const url = `${cfg.server_url}/api/curd/插件设备/list?size=${size}`;
    const r = await proxyRequest("GET", url, cfg.server_token);
    res.json({ code: 200, data: r.data?.data || r.data?.list || [] });
  } catch (e: any) {
    res.status(500).json({ error: `查询设备列表失败: ${e.message}` });
  }
});

app.get("/api/publisher/packages", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  try {
    const pluginName = req.query.plugin_name as string || "";
    const size = req.query.size || "50";
    let url = `${cfg.server_url}/api/curd/插件热更新包/list?size=${size}&sort=ID&order=desc`;
    if (pluginName) url += `&插件名称=${encodeURIComponent(pluginName)}`;
    const r = await proxyRequest("GET", url, cfg.server_token);
    res.json({ code: 200, data: r.data?.data || r.data?.list || [] });
  } catch (e: any) {
    res.status(500).json({ error: `查询更新包失败: ${e.message}` });
  }
});

// --- EXE 发布 ---

// 为大文件上传单独创建一个 100MB limit 的 raw body parser
const rawBodyParser = express.raw({ type: "application/octet-stream", limit: "100mb" });

app.post("/api/publisher/publish-exe", authMiddleware, rawBodyParser, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  const toolType = req.headers["x-tool-type"] as string;
  const version = req.headers["x-version"] as string;
  const description = decodeURIComponent((req.headers["x-description"] as string) || "");
  const force = req.headers["x-force"] === "true";
  const operator = (req as AuthRequest).user?.username || "unknown";

  if (!toolType || !version) {
    return res.status(400).json({ error: "缺少 tool_type 或 version" });
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: "未收到文件数据" });
  }

  const fileBuffer = req.body as Buffer;
  const fileHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");
  const fileSize = fileBuffer.length;
  const fileName = `${toolType}_v${version}.exe`;

  try {
    // 1. 上传到文件服务器
    const uploadUrl = `${cfg.file_server_url}/upload?filename=${encodeURIComponent(fileName)}`;
    const uploadResult = await proxyRequest("POST", uploadUrl, cfg.server_token, undefined, fileBuffer, "application/octet-stream");
    if (uploadResult.status !== 200) {
      return res.status(500).json({ error: `文件服务器上传失败: ${JSON.stringify(uploadResult.data)}` });
    }
    const downloadUrl = uploadResult.data?.download_url || uploadResult.data?.url || `${cfg.file_server_url}/files/${fileName}`;

    // 2. 记录版本到 CURD
    const versionData = {
      工具类型: toolType,
      版本号: version,
      下载地址: downloadUrl,
      文件哈希: fileHash,
      文件大小: fileSize,
      更新说明: description || `v${version}`,
      发布人: operator,
      是否强制: force ? "是" : "否",
      状态: "已发布",
      发布时间: nowStr(),
    };
    const versionResult = await proxyRequest("POST", `${cfg.server_url}/api/curd/工具版本发布/add`, cfg.server_token, versionData);

    // 3. 记录发布日志
    const logData = {
      工具类型: toolType,
      版本号: version,
      动作: "发布EXE",
      结果: "成功",
      操作人: operator,
      详情: `文件: ${fileName}, 大小: ${(fileSize / 1024 / 1024).toFixed(2)}MB, 哈希: ${fileHash.slice(0, 16)}...`,
      操作时间: nowStr(),
    };
    await proxyRequest("POST", `${cfg.server_url}/api/curd/发布操作日志/add`, cfg.server_token, logData);

    res.json({
      code: 200,
      message: "EXE 发布成功",
      data: { download_url: downloadUrl, file_hash: fileHash, file_size: fileSize, version },
    });
  } catch (e: any) {
    logger.error("EXE 发布失败:", e);
    // 记录失败日志
    try {
      await proxyRequest("POST", `${cfg.server_url}/api/curd/发布操作日志/add`, cfg.server_token, {
        工具类型: toolType, 版本号: version, 动作: "发布EXE", 结果: "失败", 操作人: operator, 详情: e.message, 操作时间: nowStr(),
      });
    } catch {}
    res.status(500).json({ error: `发布失败: ${e.message}` });
  }
});

// --- 插件发布 ---

const INSPECTION_PLUGIN_FILES = [
  "manifest.json",
  "background/service-worker.js",
  "content/scraper.js",
  "config/default-selectors.js",
  "libs/api.js", "libs/crypto.js", "libs/db.js", "libs/hot-update.js", "libs/logger.js", "libs/ws-client.js",
  "popup/popup.html", "popup/popup.js", "popup/popup.css",
  "icons/icon16.png", "icons/icon48.png", "icons/icon128.png",
];

const BINARY_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".ico", ".bmp", ".webp", ".woff", ".woff2", ".ttf", ".eot"]);

app.post("/api/publisher/publish-plugin", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  const { tool_type, description, force, auto_create_tasks, zip_base64 } = req.body;
  const operator = (req as AuthRequest).user?.username || "unknown";

  if (!tool_type || !zip_base64) {
    return res.status(400).json({ error: "缺少 tool_type 或 zip_base64" });
  }

  const tmpDir = path.join(__dirname, "..", "tmp", `plugin-${Date.now()}`);
  const zipPath = path.join(tmpDir, "plugin.zip");

  try {
    // 1. 解压ZIP
    fs.mkdirSync(tmpDir, { recursive: true });
    const zipBuffer = Buffer.from(zip_base64, "base64");
    fs.writeFileSync(zipPath, zipBuffer);

    // 使用内置 zlib 解压 — 需要做一个简单的 ZIP 解压
    // @ts-ignore
    const AdmZip = await import("adm-zip").catch(() => null);
    let files: Map<string, Buffer>;

    if (AdmZip) {
      const zip = new AdmZip.default(zipPath);
      files = new Map();
      const entries = zip.getEntries();
      for (const entry of entries) {
        if (!entry.isDirectory) {
          // 去掉第一层目录前缀（如果有的话）
          let entryName = entry.entryName.replace(/\\/g, "/");
          // 如果所有文件都在同一个顶层文件夹下，去掉前缀
          files.set(entryName, entry.getData());
        }
      }
    } else {
      // 备用：手动解压（简单场景下使用 Node.js zlib）
      // 由于没有 adm-zip，尝试使用 child_process 调用系统 tar/unzip
      const { execSync } = await import("child_process");
      const extractDir = path.join(tmpDir, "extracted");
      fs.mkdirSync(extractDir, { recursive: true });
      try {
        execSync(`powershell -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force"`, { timeout: 30000 });
      } catch (e: any) {
        return res.status(500).json({ error: `解压ZIP失败: ${e.message}` });
      }
      // 读取解压后的文件
      files = new Map();
      function readDirRecursive(dir: string, prefix: string = "") {
        const items = fs.readdirSync(dir);
        for (const item of items) {
          const fullPath = path.join(dir, item);
          const relPath = prefix ? `${prefix}/${item}` : item;
          if (fs.statSync(fullPath).isDirectory()) {
            readDirRecursive(fullPath, relPath);
          } else {
            files!.set(relPath, fs.readFileSync(fullPath));
          }
        }
      }
      readDirRecursive(extractDir);
    }

    // 检测并去掉统一的顶层目录前缀
    const allPaths = Array.from(files.keys());
    if (allPaths.length > 0) {
      const firstSlash = allPaths[0].indexOf("/");
      if (firstSlash > 0) {
        const prefix = allPaths[0].substring(0, firstSlash + 1);
        const allHavePrefix = allPaths.every(p => p.startsWith(prefix));
        if (allHavePrefix) {
          const newFiles = new Map<string, Buffer>();
          for (const [k, v] of files) {
            newFiles.set(k.substring(prefix.length), v);
          }
          files = newFiles;
        }
      }
    }

    // 2. 读取 manifest.json 获取版本号
    const manifestBuf = files.get("manifest.json");
    if (!manifestBuf) {
      return res.status(400).json({ error: "ZIP包中未找到 manifest.json" });
    }
    const manifest = JSON.parse(manifestBuf.toString("utf-8"));
    const version = manifest.version;
    if (!version) {
      return res.status(400).json({ error: "manifest.json 中未找到 version 字段" });
    }
    const pluginName = tool_type;

    // 3. 生成 JSON 格式 full_package
    const isInspection = tool_type === "自动巡检插件";
    const whitelist = isInspection ? new Set(INSPECTION_PLUGIN_FILES) : null;

    const fileContents: Record<string, string> = {};
    let fileCount = 0;
    for (const [fpath, buf] of files) {
      if (whitelist && !whitelist.has(fpath)) continue;
      const ext = path.extname(fpath).toLowerCase();
      if (BINARY_EXTS.has(ext)) {
        fileContents[fpath] = "base64:" + buf.toString("base64");
      } else {
        fileContents[fpath] = buf.toString("utf-8");
      }
      fileCount++;
    }

    const fullPackage = JSON.stringify({ type: "full_package", files: fileContents });
    const packageHash = crypto.createHash("sha256").update(fullPackage).digest("hex");

    // 4. 上传JSON包到CURD
    const existingPkgs = await proxyRequest("GET",
      `${cfg.server_url}/api/curd/插件热更新包/list?size=50&插件名称=${encodeURIComponent(pluginName)}`,
      cfg.server_token
    );
    const pkgList = existingPkgs.data?.data || existingPkgs.data?.list || [];
    const existingPkg = pkgList.find((p: any) => p.版本号 === version);

    const pkgData: any = {
      版本号: version,
      文件内容: fullPackage,
      文件哈希: packageHash,
      更新说明: description || `v${version} 发布`,
      创建时间: nowStr(),
    };
    if (pluginName) pkgData.插件名称 = pluginName;

    if (existingPkg) {
      pkgData.ID = existingPkg.ID;
      await proxyRequest("POST", `${cfg.server_url}/api/curd/插件热更新包/update`, cfg.server_token, pkgData);
    } else {
      await proxyRequest("POST", `${cfg.server_url}/api/curd/插件热更新包/add`, cfg.server_token, pkgData);
    }

    // 5. 上传ZIP到文件服务器
    let downloadUrl = "";
    try {
      const zipFileName = `${pluginName}_v${version}.zip`;
      const uploadUrl = `${cfg.file_server_url}/upload?filename=${encodeURIComponent(zipFileName)}`;
      const uploadResult = await proxyRequest("POST", uploadUrl, cfg.server_token, undefined, zipBuffer, "application/octet-stream");
      downloadUrl = uploadResult.data?.download_url || uploadResult.data?.url || "";
    } catch (e: any) {
      logger.warn("ZIP上传到文件服务器失败(非致命):", e.message);
    }

    // 6. 记录版本到CURD
    const versionData = {
      工具类型: pluginName,
      版本号: version,
      下载地址: downloadUrl,
      文件哈希: packageHash,
      文件大小: Buffer.byteLength(fullPackage),
      更新说明: description || `v${version}`,
      发布人: operator,
      是否强制: force ? "是" : "否",
      状态: "已发布",
      发布时间: nowStr(),
    };
    await proxyRequest("POST", `${cfg.server_url}/api/curd/工具版本发布/upsert`, cfg.server_token, versionData);

    // 7. 记录发布日志
    await proxyRequest("POST", `${cfg.server_url}/api/curd/发布操作日志/add`, cfg.server_token, {
      工具类型: pluginName, 版本号: version, 动作: "发布插件", 结果: "成功",
      操作人: operator, 详情: `文件数: ${fileCount}, 哈希: ${packageHash.slice(0, 16)}...`, 操作时间: nowStr(),
    });

    // 8. 可选：自动创建更新任务
    let taskCount = 0;
    if (auto_create_tasks) {
      try {
        const taskResult = await createUpdateTasks(cfg, version, pluginName);
        taskCount = taskResult;
      } catch (e: any) {
        logger.warn("自动创建更新任务失败:", e.message);
      }
    }

    res.json({
      code: 200,
      message: "插件发布成功",
      data: { version, file_count: fileCount, hash: packageHash, download_url: downloadUrl, task_count: taskCount },
    });
  } catch (e: any) {
    logger.error("插件发布失败:", e);
    try {
      await proxyRequest("POST", `${cfg.server_url}/api/curd/发布操作日志/add`, cfg.server_token, {
        工具类型: tool_type, 版本号: "unknown", 动作: "发布插件", 结果: "失败", 操作人: operator, 详情: e.message, 操作时间: nowStr(),
      });
    } catch {}
    res.status(500).json({ error: `插件发布失败: ${e.message}` });
  } finally {
    // 清理临时文件
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

// --- 创建更新任务 ---

async function createUpdateTasks(cfg: ReturnType<typeof loadPublisherConfig>, version: string, pluginName: string): Promise<number> {
  // 查找包ID
  const pkgsResp = await proxyRequest("GET",
    `${cfg.server_url}/api/curd/插件热更新包/list?size=50&插件名称=${encodeURIComponent(pluginName)}`,
    cfg.server_token
  );
  const pkgList = pkgsResp.data?.data || pkgsResp.data?.list || [];
  const pkg = pkgList.find((p: any) => p.版本号 === version);
  const pkgId = pkg?.ID || 0;

  // 获取设备列表
  const devResp = await proxyRequest("GET", `${cfg.server_url}/api/curd/插件设备/list?size=500`, cfg.server_token);
  const devices = devResp.data?.data || devResp.data?.list || [];
  const now = nowStr();
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString().replace("T", " ").slice(0, 19);

  // 过滤符合条件的设备
  const targets = devices.filter((d: any) => {
    if (!d.client_id) return false;
    if (d.插件名称 === "主程序") return false;
    if (pluginName && d.插件名称 && d.插件名称 !== pluginName) return false;
    // 在线检测：5分钟内有心跳
    if (d.最后心跳时间 && d.最后心跳时间 >= fiveMinAgo) return true;
    return false;
  });

  if (targets.length === 0) return 0;

  // 取消旧的待执行任务
  try {
    const oldTasksResp = await proxyRequest("GET",
      `${cfg.server_url}/api/curd/插件热更新任务/list?size=200&插件名称=${encodeURIComponent(pluginName)}`,
      cfg.server_token
    );
    const oldTasks = (oldTasksResp.data?.data || oldTasksResp.data?.list || []).filter((t: any) => t.状态 === "待执行");
    for (const ot of oldTasks) {
      await proxyRequest("POST", `${cfg.server_url}/api/curd/插件热更新任务/update`, cfg.server_token, {
        ID: ot.ID, 状态: "已取消", 进度: 0, 结果说明: "被新版本替代", 更新时间: now,
      });
    }
  } catch (e: any) {
    logger.warn("取消旧任务失败:", e.message);
  }

  // 批量创建新任务
  const tasks = targets.map((d: any) => ({
    target_client_id: d.client_id,
    package_id: pkgId,
    插件名称: pluginName,
    目标版本号: version,
    状态: "待执行",
    进度: 0,
    结果说明: "",
    创建时间: now,
    完成时间: "",
    更新时间: now,
  }));

  await proxyRequest("POST", `${cfg.server_url}/api/curd/插件热更新任务/batch/add`, cfg.server_token, { list: tasks });
  return tasks.length;
}

app.post("/api/publisher/create-update-tasks", authMiddleware, async (req: Request, res: Response) => {
  if (!requireAdmin(req as AuthRequest, res)) return;
  const cfg = loadPublisherConfig();
  const { version, plugin_name } = req.body;
  if (!version || !plugin_name) {
    return res.status(400).json({ error: "缺少 version 或 plugin_name" });
  }
  try {
    const count = await createUpdateTasks(cfg, version, plugin_name);
    res.json({ code: 200, message: `已创建 ${count} 个更新任务`, data: { count } });
  } catch (e: any) {
    logger.error("创建更新任务失败:", e);
    res.status(500).json({ error: `创建更新任务失败: ${e.message}` });
  }
});

// Error handler must be after all routes
app.use(errorHandler);

// SPA fallback: 非API请求返回前端index.html（禁缓存确保加载最新版本）
app.use((req, res, next) => {
  if (!req.path.startsWith("/api") && !req.path.startsWith("/socket.io")) {
    const indexPath = path.join(__dirname, "..", "public", "index.html");
    if (fs.existsSync(indexPath)) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      return res.sendFile(indexPath);
    }
  }
  next();
});

// ====== 客户端状态表 ======
async function ensureClientStatusTable(): Promise<void> {
  const queryRunner = AppDataSource.createQueryRunner();
  try {
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'客户端状态', N'U') AS id`
    );
    if (!tableExists[0]?.id) {
      await queryRunner.query(`
        CREATE TABLE [dbo].[客户端状态] (
          [id] NVARCHAR(100) NOT NULL PRIMARY KEY,
          [hostname] NVARCHAR(200) NULL,
          [ip] NVARCHAR(100) NULL,
          [public_ip] NVARCHAR(100) NULL,
          [version] NVARCHAR(50) NULL,
          [is_main] BIT DEFAULT 0,
          [status] NVARCHAR(50) DEFAULT 'offline',
          [port] INT DEFAULT 0,
          [last_online] DATETIME NULL,
          [created_at] DATETIME DEFAULT GETDATE(),
          [updated_at] DATETIME DEFAULT GETDATE()
        )
      `);
      logger.info("客户端状态 表已创建");
    } else {
      // 兼容旧表：检查并添加 public_ip 列
      try {
        const colExists = await queryRunner.query(
          `SELECT COL_LENGTH(N'客户端状态', N'public_ip') AS len`
        );
        if (colExists[0]?.len == null) {
          await queryRunner.query(`ALTER TABLE [客户端状态] ADD [public_ip] NVARCHAR(100) NULL`);
          logger.info("客户端状态 表已添加 public_ip 列");
        }
      } catch (_) {}
    }
  } catch (error) {
    logger.error("初始化 客户端状态 表失败:", error);
  } finally {
    await queryRunner.release();
  }
}

// ====== 热更新任务表 ======
async function ensureHotUpdateTaskTable(): Promise<void> {
  const queryRunner = AppDataSource.createQueryRunner();
  try {
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'热更新任务', N'U') AS id`
    );
    if (!tableExists[0]?.id) {
      await queryRunner.query(`
        CREATE TABLE [dbo].[热更新任务] (
          [ID] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [target_client_id] NVARCHAR(100) NOT NULL,
          [target_version] NVARCHAR(50) NOT NULL,
          [download_url] NVARCHAR(500) NOT NULL,
          [package_hash] NVARCHAR(200) NULL,
          [status] NVARCHAR(50) DEFAULT 'pending',
          [result_message] NVARCHAR(500) NULL,
          [sender_client_id] NVARCHAR(100) NULL,
          [created_at] DATETIME DEFAULT GETDATE(),
          [updated_at] DATETIME DEFAULT GETDATE()
        )
      `);
      logger.info("热更新任务 表已创建");
    }
  } catch (error) {
    logger.error("初始化 热更新任务 表失败:", error);
  } finally {
    await queryRunner.release();
  }
}

// ====== 热更新包存储表 ======
async function ensureHotUpdatePackageTable(): Promise<void> {
  const queryRunner = AppDataSource.createQueryRunner();
  try {
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'热更新包', N'U') AS id`
    );
    if (!tableExists[0]?.id) {
      await queryRunner.query(`
        CREATE TABLE [dbo].[热更新包] (
          [ID] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [version] NVARCHAR(50) NOT NULL,
          [package_data] VARBINARY(MAX) NOT NULL,
          [package_hash] NVARCHAR(200) NULL,
          [package_size] BIGINT DEFAULT 0,
          [created_at] DATETIME DEFAULT GETDATE()
        )
      `);
      logger.info("热更新包 表已创建");
    }
  } catch (error) {
    logger.error("初始化 热更新包 表失败:", error);
  } finally {
    await queryRunner.release();
  }
}

// ====== 数据变更事件表 + 通用触发器 ======
async function ensureChangeEventTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    // 1) 确保 数据变更事件 表存在
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'数据变更事件', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("数据变更事件 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[数据变更事件](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [表名] [nvarchar](200) NOT NULL,
          [操作类型] [nvarchar](50) NOT NULL,
          [主键值] [nvarchar](200) NULL,
          [变更时间] [datetime] NOT NULL DEFAULT GETDATE(),
          [已消费] [bit] NOT NULL DEFAULT 0
        )
      `);
      logger.info("数据变更事件 表已创建");
    }

    // 2) 为需要实时推送的表创建触发器
    const tablesToWatch = [
      '处理事件', '商品列表', '自动化电脑列表', '自动化店铺列表',
      'product_json_store', '店铺流量检测', '商品流量检测',
      '处理历史记录', '系统配置', '自动上架',
      '下架商品', '待刷单列表', '已刷单列表', '产品编码目录', '产品编码字典'
    ];

    for (const tableName of tablesToWatch) {
      // 检查表是否存在
      const exists = await queryRunner.query(
        `SELECT OBJECT_ID(N'${tableName}', 'U') AS table_id`
      );
      if (!exists[0]?.table_id) continue;

      const triggerName = `TR_数据变更_${tableName}`;
      // 检查触发器是否已存在
      const triggerExists = await queryRunner.query(
        `SELECT 1 AS found FROM sys.triggers WHERE name = N'${triggerName}'`
      );
      if (triggerExists.length > 0) continue;

      // 检测主键列名（优先 ID）
      const pkResult = await queryRunner.query(`
        SELECT c.name AS pk_col
        FROM sys.indexes i
        JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
        JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
        WHERE i.is_primary_key = 1 AND i.object_id = OBJECT_ID(N'${tableName}')
      `);
      const pkCol = pkResult.length > 0 ? pkResult[0].pk_col : 'ID';

      await queryRunner.query(`
        CREATE TRIGGER [dbo].[${triggerName}]
        ON [dbo].[${tableName}]
        AFTER INSERT, UPDATE, DELETE
        AS
        BEGIN
          SET NOCOUNT ON;
          DECLARE @opType NVARCHAR(50);
          IF EXISTS(SELECT 1 FROM inserted) AND EXISTS(SELECT 1 FROM deleted)
            SET @opType = 'UPDATE';
          ELSE IF EXISTS(SELECT 1 FROM inserted)
            SET @opType = 'INSERT';
          ELSE
            SET @opType = 'DELETE';

          IF @opType IN ('INSERT','UPDATE')
            INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值],[变更时间],[已消费])
            SELECT N'${tableName}', @opType, CAST([${pkCol}] AS NVARCHAR(200)), GETDATE(), 0 FROM inserted;
          ELSE
            INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值],[变更时间],[已消费])
            SELECT N'${tableName}', @opType, CAST([${pkCol}] AS NVARCHAR(200)), GETDATE(), 0 FROM deleted;
        END
      `);
      logger.info(`已为 ${tableName} 创建数据变更触发器`);
    }

    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 数据变更事件 表/触发器失败:", error);
  }
}

// ====== 配置操作日志表 ======
async function ensureConfigLogTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'配置操作日志', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("配置操作日志 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[配置操作日志](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [操作人] [nvarchar](200) NOT NULL,
          [操作时间] [datetime] NOT NULL DEFAULT GETDATE(),
          [配置分组] [nvarchar](200) NOT NULL,
          [操作内容] [nvarchar](MAX) NULL
        )
      `);
      logger.info("配置操作日志 表已创建");
    }
    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 配置操作日志 表失败:", error);
  }
}

async function logConfigOperation(user: string, group: string, content: string): Promise<void> {
  try {
    if (!AppDataSource.isInitialized) return;
    await AppDataSource.query(
      `INSERT INTO [dbo].[配置操作日志]([操作人],[配置分组],[操作内容]) VALUES(@0, @1, @2)`,
      [user, group, content]
    );
  } catch (err) {
    logger.error("写入配置操作日志失败:", err);
  }
}

async function ensureUsersTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID('users', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("users 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[users](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [username] [nvarchar](500) NULL,
          [password] [nvarchar](500) NULL,
          [email] [nvarchar](500) NULL,
          [role] [nvarchar](500) NULL,
          [organizationId] [bigint] NULL,
          [FGC_Creator] [nvarchar](500) NULL,
          [FGC_CreateDate] [datetime] NULL,
          [FGC_LastModifier] [nvarchar](500) NULL,
          [FGC_LastModifyDate] [datetime] NULL,
          [FGC_Rowversion] [timestamp] NOT NULL
        )
      `);
      // Insert default admin account (admin / admin123)
      const hashedPassword = await bcrypt.hash("admin123", 10);
      await queryRunner.query(
        `INSERT INTO [users] (username, password, role, FGC_Creator, FGC_CreateDate) VALUES (@0, @1, @2, @3, GETDATE())`,
        ["admin", hashedPassword, "admin", "system"]
      );
      logger.info("users 表已创建，默认管理员账号: admin / admin123");
    } else {
      // 迁移：确保 organizationId 列存在
      const colCheck = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'users' AND COLUMN_NAME = 'organizationId'`
      );
      if (!colCheck || colCheck.length === 0) {
        await queryRunner.query(`ALTER TABLE [users] ADD [organizationId] [bigint] NULL`);
        logger.info("users 表已添加 organizationId 列");
      }
    }
    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 users 表失败:", error);
  }
}

async function ensureOrganizationsTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID('organizations', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("organizations 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[organizations](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [name] [nvarchar](200) NOT NULL,
          [parentId] [bigint] NULL,
          [description] [nvarchar](500) NULL,
          [sortOrder] [int] NOT NULL DEFAULT 0,
          [FGC_Creator] [nvarchar](500) NULL,
          [FGC_CreateDate] [datetime] NULL,
          [FGC_LastModifier] [nvarchar](500) NULL,
          [FGC_LastModifyDate] [datetime] NULL
        )
      `);
      logger.info("organizations 表已创建");
    }
    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 organizations 表失败:", error);
  }
}

async function ensureProductDictTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID('产品编码字典', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("产品编码字典 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[产品编码字典](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [商品名称] [nvarchar](500) NULL,
          [商品编码] [nvarchar](500) NULL
        )
      `);
      logger.info("产品编码字典 表已创建");
    }
    // Also ensure 产品编码目录 has the new columns
    const colCheck = await queryRunner.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '产品编码目录' AND COLUMN_NAME = '商品编码1'`
    );
    if (colCheck.length === 0) {
      logger.info("正在为 产品编码目录 表添加 商品编码1/2/3 和 商品名称 列...");
      // Check if old columns exist
      const oldCols = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '产品编码目录'`
      );
      const colNames = oldCols.map((c: any) => c.COLUMN_NAME);
      if (!colNames.includes('商品编码1')) {
        await queryRunner.query(`ALTER TABLE [产品编码目录] ADD [商品编码1] [nvarchar](500) NULL`);
      }
      if (!colNames.includes('商品编码2')) {
        await queryRunner.query(`ALTER TABLE [产品编码目录] ADD [商品编码2] [nvarchar](500) NULL`);
      }
      if (!colNames.includes('商品编码3')) {
        await queryRunner.query(`ALTER TABLE [产品编码目录] ADD [商品编码3] [nvarchar](500) NULL`);
      }
      if (!colNames.includes('商品名称')) {
        await queryRunner.query(`ALTER TABLE [产品编码目录] ADD [商品名称] [nvarchar](500) NULL`);
      }
      logger.info("产品编码目录 表列更新完成");
    }
    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 产品编码字典/产品编码目录 表失败:", error);
  }
}

async function ensureHistoryTable(): Promise<void> {
  try {
    const queryRunner = AppDataSource.createQueryRunner();
    // 确保处理历史记录表存在
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'处理历史记录', 'U') AS table_id`
    );
    if (!tableExists[0]?.table_id) {
      logger.info("处理历史记录 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[处理历史记录](
          [ID] bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [名称] nvarchar(500) NULL,
          [商品ID] nvarchar(500) NULL,
          [状态] nvarchar(500) NULL,
          [备注] nvarchar(500) NULL,
          [曝光量] bigint NULL,
          [处理情况] nvarchar(500) NULL,
          [接收时间] datetime NULL,
          [十二小时前曝光量] bigint NULL,
          [上一条曝光量] bigint NULL,
          [前一天总曝光量] bigint NULL,
          [当天成交数量] nvarchar(500) NULL,
          [当前余额] nvarchar(500) NULL,
          [店铺名称] nvarchar(500) NULL,
          [待发货] nvarchar(500) NULL,
          [待收货] nvarchar(500) NULL,
          [处理时间] datetime NULL,
          [原事件ID] bigint NULL
        )
      `);
      logger.info("处理历史记录 表已创建");
    } else {
      // 表存在，补全缺失列
      const existingCols = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'处理历史记录'`
      );
      const colSet = new Set(existingCols.map((c: any) => c.COLUMN_NAME));
      const requiredCols: [string, string][] = [
        ["名称", "nvarchar(500) NULL"],
        ["商品ID", "nvarchar(500) NULL"],
        ["状态", "nvarchar(500) NULL"],
        ["备注", "nvarchar(500) NULL"],
        ["曝光量", "bigint NULL"],
        ["处理情况", "nvarchar(500) NULL"],
        ["接收时间", "datetime NULL"],
        ["十二小时前曝光量", "bigint NULL"],
        ["上一条曝光量", "bigint NULL"],
        ["前一天总曝光量", "bigint NULL"],
        ["当天成交数量", "nvarchar(500) NULL"],
        ["当前余额", "nvarchar(500) NULL"],
        ["店铺名称", "nvarchar(500) NULL"],
        ["待发货", "nvarchar(500) NULL"],
        ["待收货", "nvarchar(500) NULL"],
        ["处理时间", "datetime NULL"],
        ["原事件ID", "bigint NULL"],
      ];
      for (const [col, typeDef] of requiredCols) {
        if (!colSet.has(col)) {
          await queryRunner.query(`ALTER TABLE [处理历史记录] ADD [${col}] ${typeDef}`);
          logger.info(`处理历史记录 表已添加 ${col} 列`);
        }
      }
    }
    await queryRunner.release();
  } catch (error) {
    logger.error("初始化 处理历史记录 表失败:", error);
  }
}

async function ensureComputerTable(): Promise<void> {
  const queryRunner = AppDataSource.createQueryRunner();
  try {
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'自动化电脑列表', 'U') AS table_id`
    );

    if (!tableExists[0]?.table_id) {
      logger.info("自动化电脑列表 表不存在，正在创建...");
      await queryRunner.query(`
        CREATE TABLE [dbo].[自动化电脑列表](
          [ID] [bigint] IDENTITY(1,1) NOT NULL PRIMARY KEY,
          [电脑编号] [nvarchar](500) NOT NULL,
          [类型] [nvarchar](100) NULL,
          [店铺数量] [bigint] NULL,
          [正常巡检数量] [bigint] NULL,
          [备注] [nvarchar](500) NULL,
          [自定义名称] [nvarchar](500) NULL,
          [FGC_Creator] [nvarchar](500) NULL,
          [FGC_CreateDate] [datetime] NULL,
          [FGC_LastModifier] [nvarchar](500) NULL,
          [FGC_LastModifyDate] [datetime] NULL,
          [FGC_Rowversion] [timestamp] NOT NULL,
          [FGC_UpdateHelp] [nvarchar](40) NULL,
          [巡检时间] [datetime] NULL,
          [巡检周期] [float] NULL,
          [远程IP] [nvarchar](100) NULL,
          [远程端口] [int] NULL,
          [远程用户名] [nvarchar](200) NULL,
          [远程密码密文] [nvarchar](1000) NULL,
          [远控协议] [nvarchar](50) NULL,
          [启用远控] [bit] NULL,
          [远控备注] [nvarchar](500) NULL
        )
      `);
      logger.info("自动化电脑列表 表已创建");
      return;
    }

    const existingCols = await queryRunner.query(`
      SELECT c.name AS COLUMN_NAME
      FROM sys.columns c
      INNER JOIN sys.tables t ON c.object_id = t.object_id
      WHERE t.name = N'自动化电脑列表'
    `);
    const colSet = new Set(existingCols.map((c: any) => c.COLUMN_NAME));

    const requiredCols: [string, string][] = [
      ["类型", "nvarchar(100) NULL"],
      ["远程IP", "nvarchar(100) NULL"],
      ["远程端口", "int NULL"],
      ["远程用户名", "nvarchar(200) NULL"],
      ["远程密码密文", "nvarchar(1000) NULL"],
      ["远控协议", "nvarchar(50) NULL"],
      ["启用远控", "bit NULL"],
      ["远控备注", "nvarchar(500) NULL"],
    ];

    for (const [col, typeDef] of requiredCols) {
      if (!colSet.has(col)) {
        await queryRunner.query(`ALTER TABLE [自动化电脑列表] ADD [${col}] ${typeDef}`);
        logger.info(`自动化电脑列表 表已添加 ${col} 列`);
      }
    }

    const obsoleteCols = ["向日葵识别码", "向日葵验证码", "云盘链接", "状态"];
    for (const col of obsoleteCols) {
      if (colSet.has(col)) {
        await queryRunner.query(`ALTER TABLE [自动化电脑列表] DROP COLUMN [${col}]`);
        logger.info(`自动化电脑列表 表已删除 ${col} 列`);
      }
    }

    await queryRunner.query(`
      UPDATE [自动化电脑列表]
      SET [远程端口] = 3389
      WHERE [远程端口] IS NULL
    `);

    await queryRunner.query(`
      UPDATE [自动化电脑列表]
      SET [远控协议] = N'RDP'
      WHERE [远控协议] IS NULL OR LTRIM(RTRIM([远控协议])) = N''
    `);

    await queryRunner.query(`
      UPDATE [自动化电脑列表]
      SET [启用远控] = 0
      WHERE [启用远控] IS NULL
    `);
  } catch (error) {
    logger.error("初始化 自动化电脑列表 表失败:", error);
  } finally {
    await queryRunner.release();
  }
}

// ====== Guacamole 远程控制集成 ======

function encryptGuacToken(value: object): string {
  // 使用 guacamole-lite 自带的 Crypt 类加密，保证编码链完全一致
  const GuacCrypt = require("guacamole-lite/lib/Crypt");
  const crypt = new GuacCrypt("AES-256-CBC", GUAC_ENCRYPTION_KEY);
  return crypt.encrypt(value);
}

let guacServerInstance: any = null;

async function startGuacamoleServer(): Promise<void> {
  // 优先从数据库读取 guacd 配置，降级到文件
  let guacdHost = "";
  let guacdPort = 4822;
  try {
    const guacdConfig = await getConfig(CONFIG_GROUPS.GUACD) as { host: string; port: string };
    guacdHost = guacdConfig.host || "";
    guacdPort = parseInt(guacdConfig.port || "4822", 10);
  } catch {
    const savedConfig = loadConfigFromFile();
    guacdHost = savedConfig["guacd.host"] || "";
    guacdPort = parseInt(savedConfig["guacd.port"] || "4822", 10);
  }

  if (!guacdHost) {
    logger.warn("未配置 guacd 地址，远程控制功能暂不可用。请在 系统设置 > 远控网关配置 中填写 guacd 服务器地址");
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const GuacamoleLite = require("guacamole-lite");

    // 与主 HTTP 服务器共享端口，使用 /guacamole 路径，避免远程访问时需额外开放端口
    guacServerInstance = new GuacamoleLite(
      { server: httpServer, path: "/guacamole" },
      {
        host: guacdHost,
        port: guacdPort,
      },
      {
        crypt: {
          cypher: "AES-256-CBC",
          key: GUAC_ENCRYPTION_KEY,
        },
        maxInactivityTime: 60000,
        log: {
          level: "ERRORS",
        },
      }
    );

    guacServerInstance.on("open", (clientConnection: any) => {
      logger.info(`Guacamole 连接已建立: ${clientConnection?.connectionId || "unknown"}`);
    });

    guacServerInstance.on("close", (clientConnection: any) => {
      logger.info(`Guacamole 连接已关闭: ${clientConnection?.connectionId || "unknown"}`);
    });

    guacServerInstance.on("error", (clientConnection: any, error: any) => {
      logger.error(`Guacamole 连接错误:`, error);
    });

    logger.info(`Guacamole WebSocket 代理已挂载到主服务器 (路径: /guacamole)`);
    logger.info(`guacd 连接目标: ${guacdHost}:${guacdPort}`);
  } catch (error) {
    logger.error("Guacamole 服务启动失败:", error);
    logger.warn("远程控制功能不可用，请确认 guacamole-lite 已安装");
  }
}

export function isGuacReady(): boolean {
  return Boolean(guacServerInstance);
}

// 导出供路由使用
export { encryptGuacToken, GUAC_PORT, PORT };

const startServer = async (): Promise<void> => {
  const savedConfig = loadConfigFromFile();
  // 合并配置：文件优先，环境变量作为后备（打包模式下 Electron 通过 env 传递配置）
  dbConfigCache["db.host"] = savedConfig["db.host"] || process.env.DB_HOST || dbConfigCache["db.host"];
  dbConfigCache["db.port"] = savedConfig["db.port"] || process.env.DB_PORT || dbConfigCache["db.port"];
  dbConfigCache["db.database"] = savedConfig["db.database"] || process.env.DB_DATABASE || dbConfigCache["db.database"];
  dbConfigCache["db.username"] = savedConfig["db.username"] || process.env.DB_USERNAME || dbConfigCache["db.username"];
  dbConfigCache["db.password"] = savedConfig["db.password"] || process.env.DB_PASSWORD || dbConfigCache["db.password"];

  // 先启动 HTTP 端口监听，让服务立即可用（不阻塞等待数据库）
  httpServer.listen(PORT, () => {
    logger.info(`服务器运行在 http://localhost:${PORT}`);
    logger.info(`WebSocket 服务器已启动`);
  });

  // 异步连接数据库（不阻塞端口监听）
  if (dbConfigCache["db.password"]) {
    const dbConfig: DbConfig = {
      dbType: "mssql",
      host: dbConfigCache["db.host"],
      port: parseInt(dbConfigCache["db.port"], 10),
      database: dbConfigCache["db.database"],
      username: dbConfigCache["db.username"],
      password: dbConfigCache["db.password"],
      encrypt: false,
      trustServerCertificate: true,
    };

    const connected = await reconnectDatabase(dbConfig);
    if (connected) {
      logger.info("数据库连接成功");
      await onDbConnected();
      dbConnected = true;
    } else {
      dbConnected = false;
      logger.warn("数据库初始连接失败，将每10秒自动重试（最多5次）");
      startDbRetry(dbConfig);
    }
  } else {
    logger.warn("未配置数据库密码，请通过 /api/config 接口配置数据库连接");
  }

  // 启动 Guacamole WebSocket 代理（数据库连接后可从DB读取guacd配置）
  await startGuacamoleServer();
};

// 数据库连接成功后的初始化工作
async function onDbConnected(): Promise<void> {
  try {
    // 并行创建/检查所有表结构（各表互相独立，无外键依赖）
    await Promise.all([
      ensureUsersTable(),
      ensureOrganizationsTable(),
      ensureComputerTable(),
      ensureProductDictTable(),
      ensureHistoryTable(),
      ensureSystemConfigTable(),
      ensureClientStatusTable(),
      ensureHotUpdateTaskTable(),
      ensureHotUpdatePackageTable(),
      ensureChangeEventTable(),
      ensureConfigLogTable(),
    ]);
    // 启动前标记所有历史未消费事件为已消费，避免重启后重复处理旧事件
    try {
      const markResult = await AppDataSource.query(
        `UPDATE [dbo].[数据变更事件] SET [已消费] = 1 WHERE [已消费] = 0`
      );
      const markedCount = markResult?.[1] ?? markResult?.rowsAffected?.[0] ?? 0;
      if (markedCount > 0) {
        logger.info(`启动时标记 ${markedCount} 条历史未消费事件为已消费`);
      }
    } catch (e) {
      logger.warn("启动时标记历史事件失败（表可能不存在）:", e);
    }
    startChangeDispatcher(2000);
    startAutoOffShelfScheduler();
    // 启动拼多多开放平台 API 调度器（按GUI配置同步商品/订单/店铺/流水）
    startPddApiScheduler().catch((e) => logger.error("启动PDD API调度器失败:", e));
    // 延迟30秒后再次检查触发器（等待外部系统创建的表就绪）
    setTimeout(async () => {
      try {
        await ensureChangeEventTable();
        logger.info("延迟触发器补检完成");
      } catch (e) {
        logger.error("延迟触发器补检失败:", e);
      }
    }, 30000);
    // 广播数据库状态给前端
    try {
      const { getIO } = require("./socket");
      getIO().emit("db-status", { connected: true });
      getIO().emit("sync-status", { status: "connected" });
    } catch (_) {}

    // --- 从数据库同步 server.port 到本地文件（确保多端/重装后配置一致）---
    try {
      const serverCfg = await getConfig(CONFIG_GROUPS.SERVER) as any;
      if (serverCfg && serverCfg.port) {
        const envProdPath = path.join(__dirname, "..", ".env.production");
        if (fs.existsSync(envProdPath)) {
          let envContent = fs.readFileSync(envProdPath, "utf-8");
          envContent = envContent.replace(/^PORT=\d+/m, `PORT=${serverCfg.port}`);
          fs.writeFileSync(envProdPath, envContent, "utf-8");
        }
        // 同步到 config.json
        const cfgJsonPath = path.join(__dirname, "..", "config.json");
        try {
          const cfgJson = fs.existsSync(cfgJsonPath) ? JSON.parse(fs.readFileSync(cfgJsonPath, "utf-8")) : {};
          cfgJson["server.port"] = serverCfg.port;
          fs.writeFileSync(cfgJsonPath, JSON.stringify(cfgJson, null, 2), "utf-8");
        } catch (_) {}
        logger.info(`从数据库同步 server.port=${serverCfg.port} 到本地文件`);
      }
    } catch (syncErr) {
      logger.warn("同步 server.port 失败:", syncErr);
    }

    // --- 自动数据清理：从数据库读取 retention 配置（后台运行，不阻塞启动）---
    setImmediate(async () => {
      try {
        const retentionCfg = await getConfig(CONFIG_GROUPS.RETENTION) as any;
        if (retentionCfg && retentionCfg.autoCleanup && retentionCfg.retentionDays > 0) {
          const days = retentionCfg.retentionDays;
          logger.info(`自动数据清理：清理 ${days} 天前的历史数据...`);
          const cutoffDate = new Date();
          cutoffDate.setDate(cutoffDate.getDate() - days);
          try { await AppDataSource.query(`DELETE FROM [dbo].[处理历史记录] WHERE [处理时间] < @0`, [cutoffDate]); } catch (_) {}
          try { await AppDataSource.query(`DELETE FROM [dbo].[数据变更事件] WHERE [变更时间] < @0`, [cutoffDate]); } catch (_) {}
          try { await AppDataSource.query(`DELETE FROM [dbo].[商品流量检测] WHERE [巡检时间] < @0`, [cutoffDate]); } catch (_) {}
          try { await AppDataSource.query(`DELETE FROM [dbo].[店铺流量检测] WHERE [检测时间] < @0`, [cutoffDate]); } catch (_) {}
          try { await AppDataSource.query(`DELETE FROM [dbo].[配置操作日志] WHERE [操作时间] < @0`, [cutoffDate]); } catch (_) {}
          logger.info("自动数据清理完成");
        }
      } catch (cleanErr) {
        logger.warn("自动数据清理失败:", cleanErr);
      }
    });
  } catch (error) {
    logger.error("数据库初始化表结构失败:", error);
  }
}

// 启动自动重试
let retryTimer: ReturnType<typeof setInterval> | null = null;

function startDbRetry(dbConfig: DbConfig): void {
  let retryCount = 0;
  const MAX_RETRIES = 5;
  const RETRY_INTERVAL = 10000;

  retryTimer = setInterval(async () => {
    retryCount++;
    logger.info(`数据库重连尝试 ${retryCount}/${MAX_RETRIES}...`);
    try {
      const connected = await reconnectDatabase(dbConfig);
      if (connected) {
        logger.info(`数据库重连成功（第${retryCount}次尝试）`);
        if (retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
        await onDbConnected();
        dbConnected = true;
      } else if (retryCount >= MAX_RETRIES) {
        logger.error(`数据库重连失败，已达最大重试次数(${MAX_RETRIES})，请手动通过配置页面重新配置`);
        if (retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
        try {
          const { getIO } = require("./socket");
          getIO().emit("db-status", { connected: false });
        } catch (_) {}
      }
    } catch (error) {
      logger.error(`数据库重连异常:`, error);
      if (retryCount >= MAX_RETRIES) {
        if (retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
      }
    }
  }, RETRY_INTERVAL);
}

// ====== 进程崩溃保护 ======
// guacamole-lite token 验证失败时会抛出未捕获异常，防止整个进程崩溃
process.on("uncaughtException", (error: Error) => {
  logger.error("未捕获异常（进程继续运行）:", error.message || error);
});

process.on("unhandledRejection", (reason: any) => {
  logger.error("未处理的 Promise 拒绝（进程继续运行）:", reason?.message || reason);
});

startServer();

export { app, httpServer };
