import { AppDataSource } from "../config/database";
import { User } from "../entities/User";
import bcrypt from "bcryptjs";
import logger from "../utils/logger";

interface TableStatus {
  tableName: string;
  exists: boolean;
  columnCount: number;
}

/**
 * 检查数据库表结构状态
 */
export async function checkSchemaStatus(): Promise<TableStatus[]> {
  const entityMetadatas = AppDataSource.entityMetadatas;
  const results: TableStatus[] = [];

  for (const metadata of entityMetadatas) {
    const tableName = metadata.tableName;
    try {
      const rows = await AppDataSource.query(
        `SELECT COUNT(*) as cnt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @0`,
        [tableName]
      );
      const columnCount = Number(rows[0]?.cnt || 0);
      results.push({
        tableName,
        exists: columnCount > 0,
        columnCount,
      });
    } catch (error) {
      results.push({
        tableName,
        exists: false,
        columnCount: 0,
      });
    }
  }

  return results;
}

/**
 * 初始化数据库表结构（使用 TypeORM synchronize）
 */
export async function initializeSchema(): Promise<{ success: boolean; message: string }> {
  try {
    await AppDataSource.synchronize();
    return { success: true, message: "数据库表结构初始化成功" };
  } catch (error: any) {
    logger.error("初始化数据库表结构失败:", error);
    return { success: false, message: error.message || "初始化失败" };
  }
}

/**
 * 初始化管理员账号
 */
export async function initializeAdmin(): Promise<{ success: boolean; message: string }> {
  try {
    const userRepo = AppDataSource.getRepository(User);
    const existingAdmin = await userRepo.findOne({ where: { role: "admin" } });
    if (existingAdmin) {
      return { success: true, message: "管理员账号已存在，无需重复创建" };
    }

    const hashedPassword = await bcrypt.hash("admin123", 10);
    const admin = userRepo.create({
      username: "admin",
      password: hashedPassword,
      role: "admin",
      FGC_Creator: "system",
    });
    await userRepo.save(admin);
    return { success: true, message: "管理员账号已创建（用户名: admin，密码: admin123）" };
  } catch (error: any) {
    logger.error("初始化管理员账号失败:", error);
    return { success: false, message: error.message || "创建管理员失败" };
  }
}
