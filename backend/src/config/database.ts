import "reflect-metadata";
import { DataSource } from "typeorm";
import { config } from "dotenv";
import { User } from "../entities/User";
import { 处理事件 } from "../entities/处理事件";
import { 自动上架 } from "../entities/自动上架";
import { 自动化电脑列表 } from "../entities/自动化电脑列表";
import { 自动化店铺列表 } from "../entities/自动化店铺列表";
import { 商品列表 } from "../entities/商品列表";
import { 店铺流量检测 } from "../entities/店铺流量检测";
import { 商品流量检测 } from "../entities/商品流量检测";
import { 下架商品 } from "../entities/下架商品";
import { 待刷单列表 } from "../entities/待刷单列表";
import { 已刷单列表 } from "../entities/已刷单列表";
import { 产品编码目录 } from "../entities/产品编码目录";
import { 产品编码字典 } from "../entities/产品编码字典";
import { ProductJsonStore } from "../entities/ProductJsonStore";
import { 处理历史记录 } from "../entities/处理历史记录";
import { 系统配置 } from "../entities/系统配置";
import { Organization } from "../entities/Organization";
import { 客户端状态 } from "../entities/客户端状态";
import { 热更新任务 } from "../entities/热更新任务";
import { 服务器电脑列表 } from "../entities/服务器电脑列表";

config();

export interface DbConfig {
  dbType: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}

let currentDbConfig: DbConfig = {
  dbType: process.env.DB_TYPE || "mssql",
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "1433", 10),
  database: process.env.DB_DATABASE || "pdd",
  username: process.env.DB_USERNAME || "sa",
  password: process.env.DB_PASSWORD || "",
  encrypt: process.env.DB_ENCRYPT === "true",
  trustServerCertificate: process.env.DB_TRUST_CERT === "true",
};

export let AppDataSource = new DataSource({
  type: currentDbConfig.dbType as "mssql",
  host: currentDbConfig.host,
  port: currentDbConfig.port,
  username: currentDbConfig.username,
  password: currentDbConfig.password,
  database: currentDbConfig.database,
  synchronize: false,
  logging: false,
  options: {
    encrypt: currentDbConfig.encrypt !== false,
    trustServerCertificate: currentDbConfig.trustServerCertificate !== false,
  },
  pool: {
    min: 2,
    max: 10,
  },
  extra: {
    requestTimeout: 15000,
    connectionTimeout: 10000,
  },
  entities: [
    User,
    处理事件,
    自动上架,
    自动化电脑列表,
    自动化店铺列表,
    商品列表,
    店铺流量检测,
    商品流量检测,
    下架商品,
    待刷单列表,
    已刷单列表,
    产品编码目录,
    产品编码字典,
    ProductJsonStore,
    处理历史记录,
    系统配置,
    Organization,
    客户端状态,
    热更新任务,
    服务器电脑列表,
  ],
  migrations: [],
  subscribers: [],
});

export const getDbConfig = (): DbConfig => {
  return { ...currentDbConfig };
};

export const initializeDatabase = async (): Promise<void> => {
  try {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    console.log("数据库连接成功");
  } catch (error) {
    console.error("数据库连接失败:", error);
    throw error;
  }
};

export const reconnectDatabase = async (newConfig?: DbConfig): Promise<boolean> => {
  try {
    if (newConfig) {
      currentDbConfig = newConfig;
    }

    // 安全重连：先创建并初始化新 DataSource，成功后再销毁旧的
    const newDataSource = new DataSource({
      type: currentDbConfig.dbType as "mssql",
      host: currentDbConfig.host,
      port: currentDbConfig.port,
      username: currentDbConfig.username,
      password: currentDbConfig.password,
      database: currentDbConfig.database,
      synchronize: false,
      logging: false,
      options: {
        encrypt: currentDbConfig.encrypt !== false,
        trustServerCertificate: currentDbConfig.trustServerCertificate !== false,
      },
      pool: {
        min: 2,
        max: 10,
      },
      extra: {
        requestTimeout: 15000,
        connectionTimeout: 10000,
      },
      entities: [
        User,
        处理事件,
        自动上架,
        自动化电脑列表,
        自动化店铺列表,
        商品列表,
        店铺流量检测,
        商品流量检测,
        下架商品,
        待刷单列表,
        已刷单列表,
        产品编码目录,
        产品编码字典,
        ProductJsonStore,
        处理历史记录,
        系统配置,
        Organization,
        客户端状态,
        热更新任务,
        服务器电脑列表,
      ],
      migrations: [],
      subscribers: [],
    });

    await newDataSource.initialize();

    // 新连接成功，安全销毁旧连接
    const oldDataSource = AppDataSource;
    AppDataSource = newDataSource;
    try {
      if (oldDataSource.isInitialized) {
        await oldDataSource.destroy();
      }
    } catch (_) {
      // 旧连接销毁失败不影响新连接
    }

    console.log("数据库重连成功");
    return true;
  } catch (error) {
    console.error("数据库重连失败:", error);
    return false;
  }
};

export const isDbReady = (): boolean => {
  return AppDataSource.isInitialized;
};
