import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { AppDataSource } from "../config/database";
import { User } from "../entities/User";
import { generateToken, AuthRequest } from "../middleware/auth";
import logger from "../utils/logger";

export class AuthController {
  private get userRepository() {
    return AppDataSource.getRepository(User);
  }

  register = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!AppDataSource.isInitialized) {
        res.status(503).json({ error: "数据库未连接，请先配置数据库" });
        return;
      }
      const { username, password, email, role } = req.body;

      const existingUser = await this.userRepository.findOne({
        where: { username },
      });

      if (existingUser) {
        res.status(400).json({ error: "用户名已存在" });
        return;
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      const user = this.userRepository.create({
        username,
        password: hashedPassword,
        email,
        role: role || "user",
        FGC_Creator: username,
      });

      await this.userRepository.save(user);

      const token = generateToken({
        id: user.ID.toString(),
        username: user.username,
        role: user.role,
      });

      res.status(201).json({
        message: "注册成功",
        token,
        user: {
          id: user.ID,
          username: user.username,
          email: user.email,
          role: user.role,
        },
      });
    } catch (error) {
      logger.error("注册失败:", error);
      res.status(500).json({ error: "注册失败" });
    }
  };

  login = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!AppDataSource.isInitialized) {
        res.status(503).json({ error: "数据库未连接，请先配置数据库" });
        return;
      }
      const { username, password } = req.body;

      const user = await this.userRepository.findOne({
        where: { username },
      });

      if (!user) {
        res.status(401).json({ error: "用户名或密码错误" });
        return;
      }

      const isPasswordValid = await bcrypt.compare(password, user.password);

      if (!isPasswordValid) {
        res.status(401).json({ error: "用户名或密码错误" });
        return;
      }

      const token = generateToken({
        id: user.ID.toString(),
        username: user.username,
        role: user.role,
      });

      res.json({
        message: "登录成功",
        token,
        user: {
          id: user.ID,
          username: user.username,
          email: user.email,
          role: user.role,
        },
      });
    } catch (error) {
      logger.error("登录失败:", error);
      res.status(500).json({ error: "登录失败" });
    }
  };

  getProfile = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;

      const user = await this.userRepository.findOne({
        where: { ID: parseInt(userId || "0", 10) },
      });

      if (!user) {
        res.status(404).json({ error: "用户不存在" });
        return;
      }

      res.json({
        id: user.ID,
        username: user.username,
        email: user.email,
        role: user.role,
      });
    } catch (error) {
      logger.error("获取用户信息失败:", error);
      res.status(500).json({ error: "获取用户信息失败" });
    }
  };
}

export const authController = new AuthController();
