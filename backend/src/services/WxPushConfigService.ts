import { getConfig, saveConfig, CONFIG_GROUPS } from "./SystemConfigService";
import logger from "../utils/logger";

export interface WxPushConfig {
  /** 是否启用微信推送 */
  enabled: boolean;
  /** 推送接口地址 */
  url: string;
  /** 微信号 */
  wxid: string;
  /** 文件目录 */
  fileDir: string;
  /** 文件名（多个用|分隔） */
  path: string;
  /** 消息内容模板，支持 {{变量}} 占位符 */
  contentTemplate: string;
}

const DEFAULT_CONFIG: WxPushConfig = {
  enabled: false,
  url: "http://www.lanyuxf.cn:8002/wx_file_handler/",
  wxid: "",
  fileDir: "",
  path: "",
  contentTemplate:
    "商品ID：{{商品ID}}\n店铺名称：{{店铺名称}}\n商品名称：{{商品名称}}\n曝光量：{{曝光量}}\n上一条曝光量：{{上一条曝光量}}\n当天成交量：{{当天成交量}}单\n当前待发货：{{待发货}}件\n当前待收货：{{待收货}}件\n当前余额：{{当前余额}}元\n备注：{{备注}}\n接收时间：{{接收时间}}",
};

export async function getWxPushConfig(): Promise<WxPushConfig> {
  try {
    const data = await getConfig(CONFIG_GROUPS.WX_PUSH) as Partial<WxPushConfig>;
    return {
      enabled: data.enabled ?? DEFAULT_CONFIG.enabled,
      url: data.url ?? DEFAULT_CONFIG.url,
      wxid: data.wxid ?? DEFAULT_CONFIG.wxid,
      fileDir: data.fileDir ?? DEFAULT_CONFIG.fileDir,
      path: data.path ?? DEFAULT_CONFIG.path,
      contentTemplate: data.contentTemplate ?? DEFAULT_CONFIG.contentTemplate,
    };
  } catch (err) {
    logger.error("读取微信推送配置失败，使用默认值:", err);
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveWxPushConfig(config: Partial<WxPushConfig>): Promise<WxPushConfig> {
  const current = await getWxPushConfig();
  const merged: WxPushConfig = {
    enabled: config.enabled ?? current.enabled,
    url: typeof config.url === "string" ? config.url.trim() : current.url,
    wxid: typeof config.wxid === "string" ? config.wxid.trim() : current.wxid,
    fileDir: typeof config.fileDir === "string" ? config.fileDir.trim() : current.fileDir,
    path: typeof config.path === "string" ? config.path.trim() : current.path,
    contentTemplate: typeof config.contentTemplate === "string" ? config.contentTemplate : current.contentTemplate,
  };
  await saveConfig(CONFIG_GROUPS.WX_PUSH, merged);
  logger.info("微信推送配置已保存");
  return { ...merged };
}

/** 支持的模板变量列表（中英文映射） */
export const TEMPLATE_VARIABLES = [
  { key: "商品ID", label: "商品ID" },
  { key: "店铺名称", label: "店铺名称" },
  { key: "商品名称", label: "商品名称" },
  { key: "曝光量", label: "曝光量" },
  { key: "上一条曝光量", label: "上一条曝光量" },
  { key: "十二小时前曝光量", label: "前12小时曝光量" },
  { key: "前一天总曝光量", label: "前一天总曝光量" },
  { key: "当天成交量", label: "当天成交量" },
  { key: "待发货", label: "当前待发货" },
  { key: "待收货", label: "当前待收货" },
  { key: "当前余额", label: "当前余额" },
  { key: "备注", label: "备注" },
  { key: "接收时间", label: "接收时间" },
];
