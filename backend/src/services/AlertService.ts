import logger from "../utils/logger";
import { emitAlert } from "../socket";

interface AlertData {
  shopId: string;
  shopName: string;
  type: "流量异常" | "商品下架" | "订单异常" | "其他";
  message: string;
  severity: "info" | "warning" | "error";
  timestamp: Date;
}

export class AlertService {
  private alerts: AlertData[] = [];

  async createAlert(alertData: AlertData): Promise<void> {
    this.alerts.push(alertData);
    logger.info(`创建警报: ${alertData.shopName} - ${alertData.message}`);
    emitAlert(alertData.shopId, alertData);
  }

  async getAlerts(shopId?: string): Promise<AlertData[]> {
    if (shopId) {
      return this.alerts.filter((a) => a.shopId === shopId);
    }
    return this.alerts;
  }

  async clearAlerts(shopId?: string): Promise<void> {
    if (shopId) {
      this.alerts = this.alerts.filter((a) => a.shopId !== shopId);
    } else {
      this.alerts = [];
    }
  }
}

export const alertService = new AlertService();
