import logger from "../utils/logger";
import { getWxPushConfig } from "./WxPushConfigService";

interface AlertEventData {
  商品ID?: string;
  店铺名称?: string;
  商品名称?: string;
  曝光量?: number | string;
  上一条曝光量?: number | string;
  十二小时前曝光量?: number | string;
  前一天总曝光量?: number | string;
  当天成交量?: string;
  待发货?: string;
  待收货?: string;
  当前余额?: string;
  备注?: string;
  接收时间?: Date | string;
}

/**
 * 根据模板和变量数据生成最终消息内容
 */
function renderTemplate(template: string, data: AlertEventData): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const defaultTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  let receiveTime = defaultTime;
  if (data.接收时间) {
    const d = data.接收时间 instanceof Date ? data.接收时间 : new Date(data.接收时间);
    if (!isNaN(d.getTime())) {
      receiveTime = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
  }

  const vars: Record<string, string> = {
    商品ID: String(data.商品ID ?? ""),
    店铺名称: String(data.店铺名称 ?? ""),
    商品名称: String(data.商品名称 ?? ""),
    曝光量: String(data.曝光量 ?? ""),
    上一条曝光量: String(data.上一条曝光量 ?? ""),
    十二小时前曝光量: String(data.十二小时前曝光量 ?? ""),
    前一天总曝光量: String(data.前一天总曝光量 ?? ""),
    当天成交量: String(data.当天成交量 ?? ""),
    待发货: String(data.待发货 ?? ""),
    待收货: String(data.待收货 ?? ""),
    当前余额: String(data.当前余额 ?? ""),
    备注: String(data.备注 ?? ""),
    接收时间: receiveTime,
  };

  return template.replace(/\{\{(.+?)\}\}/g, (_match, key: string) => {
    const trimmed = key.trim();
    return vars[trimmed] !== undefined ? vars[trimmed] : `{{${trimmed}}}`;
  });
}

/**
 * 向微信推送接口发送预警信息
 */
export async function sendWxPush(eventData: AlertEventData): Promise<void> {
  const config = await getWxPushConfig();

  if (!config.enabled) {
    logger.debug("微信推送未启用，跳过");
    return;
  }

  if (!config.url || !config.wxid) {
    logger.warn("微信推送配置不完整（缺少接口地址或微信号），跳过");
    return;
  }

  const content = renderTemplate(config.contentTemplate, eventData);

  const payload = {
    wxid: config.wxid,
    content,
    path: config.path,
    file_dir: config.fileDir,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    logger.info(`微信推送已发送: 商品ID=${eventData.商品ID}, 状态=${response.status}`);
  } catch (err: any) {
    if (err.name === "AbortError") {
      logger.error(`微信推送超时: 商品ID=${eventData.商品ID}, URL=${config.url}`);
    } else {
      logger.error(`微信推送失败: 商品ID=${eventData.商品ID}, 错误=${err.message}`);
    }
  }
}

/**
 * 测试微信推送（发送测试消息）
 */
export async function testWxPush(config: { url: string; wxid: string; fileDir: string; path: string; contentTemplate: string }): Promise<{ success: boolean; message: string }> {
  const testData: AlertEventData = {
    商品ID: "TEST_001",
    店铺名称: "测试店铺",
    商品名称: "测试商品",
    曝光量: 100,
    上一条曝光量: 80,
    十二小时前曝光量: 50,
    前一天总曝光量: 200,
    当天成交量: "5",
    待发货: "3",
    待收货: "2",
    当前余额: "1000.00",
    备注: "测试推送",
    接收时间: new Date(),
  };

  const content = renderTemplate(config.contentTemplate, testData);

  const payload = {
    wxid: config.wxid,
    content,
    path: config.path,
    file_dir: config.fileDir,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (response.ok) {
      return { success: true, message: `推送成功，HTTP状态码: ${response.status}` };
    } else {
      const text = await response.text().catch(() => "");
      return { success: false, message: `推送返回错误，HTTP状态码: ${response.status}${text ? `，响应: ${text.substring(0, 200)}` : ""}` };
    }
  } catch (err: any) {
    if (err.name === "AbortError") {
      return { success: false, message: "推送超时（10秒）" };
    }
    return { success: false, message: `推送失败: ${err.message}` };
  }
}
