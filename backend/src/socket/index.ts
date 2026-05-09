import { Server as SocketIOServer, Socket } from "socket.io";
import { Server as HTTPServer } from "http";
import logger from "../utils/logger";

let io: SocketIOServer;

export const initializeSocket = (httpServer: HTTPServer): SocketIOServer => {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN || "*",
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket: Socket) => {
    logger.info(`客户端连接: ${socket.id}`);

    // 推送当前数据库连接状态和同步状态
    try {
      const { isDbConnected } = require("../app");
      const connected = isDbConnected();
      socket.emit("db-status", { connected });
      socket.emit("sync-status", { status: "connected" });
    } catch (_) {}

    socket.on("join_shop", (shopId: string) => {
      socket.join(`shop_${shopId}`);
      logger.info(`客户端 ${socket.id} 加入店铺 ${shopId} 房间`);
    });

    socket.on("leave_shop", (shopId: string) => {
      socket.leave(`shop_${shopId}`);
      logger.info(`客户端 ${socket.id} 离开店铺 ${shopId} 房间`);
    });

    socket.on("product_update", (data: { shopId: string; productId: string; data: unknown }) => {
      io.to(`shop_${data.shopId}`).emit("product_changed", {
        productId: data.productId,
        data: data.data,
      });
    });

    socket.on("disconnect", () => {
      logger.info(`客户端断开连接: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = (): SocketIOServer => {
  if (!io) {
    throw new Error("Socket.IO 未初始化");
  }
  return io;
};

export const emitAlert = (shopId: string, alertData: unknown): void => {
  if (io) {
    // 全局广播，不依赖房间机制（前端无需 join_shop）
    io.emit("alert", alertData);
  }
};

export const emitProductUpdate = (shopId: string, productId: string, data: unknown): void => {
  if (io) {
    io.to(`shop_${shopId}`).emit("product_update", { productId, data });
  }
};
