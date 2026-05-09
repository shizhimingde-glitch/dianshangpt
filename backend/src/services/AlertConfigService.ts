import { getConfig, saveConfig, CONFIG_GROUPS } from "./SystemConfigService";
import logger from "../utils/logger";

export interface AlertConfig {
  /** 一级预警阈值（曝光量） */
  level1Threshold: number;
  /** 二级预警阈值（曝光量） */
  level2Threshold: number;
  /** 二级上涨率阈值（0.10 = 10%） */
  level2RiseRate: number;
  /** 旁路关键词列表，商品名称包含任一关键词时跳过写处理事件 */
  bypassKeywords: string[];
}

const DEFAULT_CONFIG: AlertConfig = {
  level1Threshold: 30,
  level2Threshold: 60,
  level2RiseRate: 0.1,
  bypassKeywords: [],
};

export async function getAlertConfig(): Promise<AlertConfig> {
  try {
    const data = await getConfig(CONFIG_GROUPS.ALERT) as Partial<AlertConfig>;
    return {
      level1Threshold: data.level1Threshold ?? DEFAULT_CONFIG.level1Threshold,
      level2Threshold: data.level2Threshold ?? DEFAULT_CONFIG.level2Threshold,
      level2RiseRate: data.level2RiseRate ?? DEFAULT_CONFIG.level2RiseRate,
      bypassKeywords: Array.isArray(data.bypassKeywords) ? data.bypassKeywords : DEFAULT_CONFIG.bypassKeywords,
    };
  } catch (err) {
    logger.error("读取预警配置失败，使用默认值:", err);
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveAlertConfig(config: Partial<AlertConfig>): Promise<AlertConfig> {
  const current = await getAlertConfig();
  const merged: AlertConfig = {
    level1Threshold: config.level1Threshold ?? current.level1Threshold,
    level2Threshold: config.level2Threshold ?? current.level2Threshold,
    level2RiseRate: config.level2RiseRate ?? current.level2RiseRate,
    bypassKeywords: Array.isArray(config.bypassKeywords) ? config.bypassKeywords : current.bypassKeywords,
  };
  await saveConfig(CONFIG_GROUPS.ALERT, merged);
  logger.info("预警配置已保存");
  return { ...merged };
}

/** 判断商品名称是否命中旁路关键词 */
export async function isBypassed(productName: string): Promise<boolean> {
  const cfg = await getAlertConfig();
  if (!cfg.bypassKeywords.length || !productName) {
    return false;
  }
  const name = productName.trim().toLowerCase();
  return cfg.bypassKeywords.some((kw) => {
    const keyword = kw.trim().toLowerCase();
    return keyword && name.includes(keyword);
  });
}
