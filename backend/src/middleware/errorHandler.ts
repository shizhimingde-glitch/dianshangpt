import { Request, Response, NextFunction } from "express";
import logger from "../utils/logger";

export const errorHandler = (
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  logger.error(`错误: ${error.message}`, { stack: error.stack });

  if (error.name === "ValidationError") {
    res.status(400).json({ error: "数据验证失败", details: error.message });
    return;
  }

  if (error.name === "UnauthorizedError") {
    res.status(401).json({ error: "未授权访问" });
    return;
  }

  res.status(500).json({
    error: "服务器内部错误",
    message: process.env.NODE_ENV === "development" ? error.message : undefined,
  });
};
