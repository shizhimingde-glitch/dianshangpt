import crypto from "crypto";

// 用于加密 PDD API 密钥（client_secret/access_token）的固定密钥。
// 注意：本项目本地部署，密钥与运行环境绑定即可；如需更高安全性可放到环境变量。
const SECRET_KEY = process.env.PDD_CONFIG_KEY || "PddMonitorApiCfg2026SecretKey32B"; // 32 字节
const KEY = crypto.createHash("sha256").update(SECRET_KEY).digest(); // 32B
const IV_LEN = 16;
const PREFIX = "enc:v1:";

/**
 * AES-256-CBC 加密；返回带前缀的字符串以便识别。
 * 输入空串返回空串。
 */
export function encryptSecret(plain: string): string {
  if (!plain) return "";
  if (plain.startsWith(PREFIX)) return plain; // 已加密，不重复加密
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv("aes-256-cbc", KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + iv.toString("base64") + ":" + encrypted.toString("base64");
}

/**
 * 解密；非加密格式直接原样返回（兼容明文/旧值）。
 */
export function decryptSecret(value: string): string {
  if (!value) return "";
  if (!value.startsWith(PREFIX)) return value;
  try {
    const parts = value.slice(PREFIX.length).split(":");
    if (parts.length !== 2) return "";
    const iv = Buffer.from(parts[0], "base64");
    const data = Buffer.from(parts[1], "base64");
    const decipher = crypto.createDecipheriv("aes-256-cbc", KEY, iv);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

/**
 * 把字符串脱敏：只显示前4后4，中间用 *** 替代；用于回写到前端避免泄漏。
 */
export function maskSecret(plain: string): string {
  if (!plain) return "";
  if (plain.length <= 8) return "********";
  return plain.slice(0, 4) + "****" + plain.slice(-4);
}
