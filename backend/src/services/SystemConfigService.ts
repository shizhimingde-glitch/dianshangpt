import { AppDataSource } from "../config/database";
import { 系统配置 } from "../entities/系统配置";
import logger from "../utils/logger";
import fs from "fs";
import path from "path";

// 配置分组名称常量
export const CONFIG_GROUPS = {
  ALERT: "alert",
  WX_PUSH: "wxpush",
  IMAGE_PATHS: "imagepath",
  GUACD: "guacd",
  DEVICE_THRESHOLD: "device_threshold",
  NOTIFICATION: "notification",
  SERVER: "server",
  RETENTION: "retention",
  AUTO_OFFSHELF: "auto_offshelf",
  PDD_API: "pdd_api",
} as const;

// 各分组默认值
const DEFAULTS: Record<string, object> = {
  [CONFIG_GROUPS.ALERT]: {
    level1Threshold: 30,
    level2Threshold: 60,
    level2RiseRate: 0.1,
    bypassKeywords: [],
  },
  [CONFIG_GROUPS.WX_PUSH]: {
    enabled: false,
    url: "http://www.lanyuxf.cn:8002/wx_file_handler/",
    wxid: "",
    fileDir: "",
    path: "",
    contentTemplate:
      "商品ID：{{商品ID}}\n店铺名称：{{店铺名称}}\n商品名称：{{商品名称}}\n曝光量：{{曝光量}}\n上一条曝光量：{{上一条曝光量}}\n当天成交量：{{当天成交量}}单\n当前待发货：{{待发货}}件\n当前待收货：{{待收货}}件\n当前余额：{{当前余额}}元\n备注：{{备注}}\n接收时间：{{接收时间}}",
  },
  [CONFIG_GROUPS.IMAGE_PATHS]: {
    detailPath: "",
    skuPath: "",
  },
  [CONFIG_GROUPS.GUACD]: {
    host: "",
    port: "4822",
  },
  [CONFIG_GROUPS.DEVICE_THRESHOLD]: {
    onlineThreshold: 60,
  },
  [CONFIG_GROUPS.NOTIFICATION]: {
    autoSwitchToInfoCenter: true,
    soundEnabled: true,
    customSoundUrl: "/sounds/tts-reminder.wav",
    alertPopupEnabled: true,
  },
  [CONFIG_GROUPS.SERVER]: {
    port: "8888",
  },
  [CONFIG_GROUPS.RETENTION]: {
    retentionDays: 30,
    autoCleanup: false,
  },
  [CONFIG_GROUPS.AUTO_OFFSHELF]: {
    enabled: false,
    daysThreshold: 3,
    dailyRunTime: "03:00",
    // 低曝光连续自动下架规则
    lowExposureEnabled: false,
    lowExposureDays: 3, // 1-3
    lowExposureThreshold: 30,
  },
  [CONFIG_GROUPS.PDD_API]: {
    // 总开关：开启后才会调用拼多多开放平台 API
    enabled: false,
    // 应用凭证（client_secret 加密存储）
    client_id: "",
    client_secret: "",
    // 默认 access_token（单店或主店；多店可在下方 storeTokens 中按"店铺名称"覆盖）
    access_token: "",
    // 多店 access_token 映射：{ "店铺名称": "access_token" }
    storeTokens: {} as Record<string, string>,
    // 同步模块开关
    syncMallInfo: true,      // 拉取店铺信息（mall_id/mall_name/logo→自动化店铺列表）
    syncGoods: true,         // 拉取商品列表（库存/上架状态/图片→商品列表）
    syncOrders: true,        // 拉取订单（待发货/待收货/当天成交→处理事件）
    syncTradeList: false,    // 拉取资金流水（仅展示，与"当前余额"不同义）
    // 自动下架时是否同时调用 pdd.goods.sale.status.set 在平台上真正下架
    apiOffShelfEnabled: true,
    // 各模块同步间隔（分钟），最小1
    intervalGoodsMin: 30,
    intervalOrdersMin: 10,
    intervalMallInfoMin: 60,
    intervalTradeListMin: 60,
    // 订单回溯天数（每次同步拉取最近 N 天的订单）
    ordersDaysBack: 1,
    // 网关地址（一般无需改）
    gateway: "https://gw-api.pinduoduo.com/api/router",
  },
};

// JSON 配置文件路径映射（用于首次从文件迁移）
const JSON_FILE_MAP: Record<string, string> = {
  [CONFIG_GROUPS.ALERT]: path.join(__dirname, "..", "..", "config", "alert-config.json"),
  [CONFIG_GROUPS.WX_PUSH]: path.join(__dirname, "..", "..", "config", "wx-push-config.json"),
  [CONFIG_GROUPS.IMAGE_PATHS]: path.join(__dirname, "..", "..", "config", "image-paths.json"),
  [CONFIG_GROUPS.RETENTION]: path.join(__dirname, "..", "..", "config", "retention-config.json"),
};

function isDbReady(): boolean {
  return AppDataSource && AppDataSource.isInitialized;
}

function getRepo() {
  return AppDataSource.getRepository(系统配置);
}

/**
 * 从 JSON 文件读取配置（兼容旧存储）
 */
function readJsonFileFallback(group: string): object | null {
  const filePath = JSON_FILE_MAP[group];
  if (!filePath) return null;
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }
  } catch (e) {
    // ignore
  }
  return null;
}

/**
 * 同步写入JSON文件（保持向后兼容，EXE管理端直接读取文件时也能获取最新值）
 */
function syncToJsonFile(group: string, data: object): void {
  const filePath = JSON_FILE_MAP[group];
  if (!filePath) return;
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  } catch (e) {
    // 写文件失败不影响主逻辑
  }
}

/**
 * 获取指定分组的配置
 */
export async function getConfig(group: string): Promise<object> {
  const defaults = DEFAULTS[group] || {};

  // 优先从数据库读取
  if (isDbReady()) {
    try {
      const row = await getRepo().findOne({ where: { 配置分组: group } });
      if (row) {
        return { ...defaults, ...JSON.parse(row.配置内容) };
      }
    } catch (e) {
      logger.error(`从数据库读取配置 [${group}] 失败:`, e);
    }
  }

  // 降级：从 JSON 文件读取
  const fileData = readJsonFileFallback(group);
  if (fileData) {
    return { ...defaults, ...fileData };
  }

  // 最终降级：返回默认值
  return { ...defaults };
}

/**
 * 保存指定分组的配置
 */
export async function saveConfig(group: string, data: object): Promise<{ success: boolean; message?: string }> {
  const defaults = DEFAULTS[group] || {};
  const merged = { ...defaults, ...data };

  // 同步写入 JSON 文件（向后兼容）
  syncToJsonFile(group, merged);

  // 写入数据库
  if (isDbReady()) {
    try {
      const repo = getRepo();
      let row = await repo.findOne({ where: { 配置分组: group } });
      if (row) {
        row.配置内容 = JSON.stringify(merged);
        await repo.save(row);
      } else {
        row = repo.create({
          配置分组: group,
          配置内容: JSON.stringify(merged),
        });
        await repo.save(row);
      }
      logger.info(`配置 [${group}] 已保存到数据库`);
      return { success: true };
    } catch (e: any) {
      logger.error(`保存配置 [${group}] 到数据库失败:`, e);
      return { success: false, message: e.message };
    }
  }

  // 数据库不可用时仅写文件
  logger.info(`配置 [${group}] 已保存到文件（数据库未连接）`);
  return { success: true };
}

/**
 * 数据库连接建表 + 从JSON文件迁移已有配置
 */
export async function ensureSystemConfigTable(): Promise<void> {
  if (!isDbReady()) return;

  const queryRunner = AppDataSource.createQueryRunner();
  try {
    // 建表
    const tableExists = await queryRunner.query(
      `SELECT OBJECT_ID(N'系统配置', N'U') AS id`
    );
    if (!tableExists[0]?.id) {
      await queryRunner.query(`
        CREATE TABLE 系统配置 (
          ID BIGINT IDENTITY(1,1) PRIMARY KEY,
          配置分组 NVARCHAR(100) NOT NULL UNIQUE,
          配置内容 NVARCHAR(MAX) NOT NULL,
          更新时间 DATETIME DEFAULT GETDATE()
        )
      `);
      logger.info("系统配置 表已创建");
    }

    // 迁移：把 JSON 文件中的配置写入数据库（仅当数据库中没有时）
    const repo = getRepo();
    for (const group of Object.values(CONFIG_GROUPS)) {
      const existing = await repo.findOne({ where: { 配置分组: group } });
      if (!existing) {
        const defaults = DEFAULTS[group] || {};
        const fileData = readJsonFileFallback(group);
        const data = fileData ? { ...defaults, ...fileData } : defaults;

        // 特殊处理 guacd：从 config.json 读取
        if (group === CONFIG_GROUPS.GUACD) {
          try {
            const configJsonPath = path.join(__dirname, "..", "..", "config.json");
            if (fs.existsSync(configJsonPath)) {
              const mainCfg = JSON.parse(fs.readFileSync(configJsonPath, "utf-8"));
              if (mainCfg["guacd.host"]) {
                (data as any).host = mainCfg["guacd.host"];
                (data as any).port = mainCfg["guacd.port"] || "4822";
              }
            }
          } catch (e) {
            // ignore
          }
        }

        // 特殊处理 server：从 .env.production 或环境变量读取端口
        if (group === CONFIG_GROUPS.SERVER) {
          try {
            const envPath = path.join(__dirname, "..", "..", ".env.production");
            if (fs.existsSync(envPath)) {
              const envContent = fs.readFileSync(envPath, "utf-8");
              const portMatch = envContent.match(/^PORT=(\d+)/m);
              if (portMatch) (data as any).port = portMatch[1];
            }
          } catch (e) {
            // ignore
          }
          if (process.env.PORT) (data as any).port = process.env.PORT;
        }

        await repo.save(
          repo.create({
            配置分组: group,
            配置内容: JSON.stringify(data),
          })
        );
        logger.info(`配置 [${group}] 已从文件迁移到数据库`);
      }
    }
  } catch (error) {
    logger.error("初始化 系统配置 表失败:", error);
  } finally {
    await queryRunner.release();
  }
}
