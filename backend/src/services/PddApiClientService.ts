import crypto from "crypto";
import logger from "../utils/logger";

/**
 * 拼多多开放平台 API 客户端
 * 文档参考：https://open.pinduoduo.com/application/document/api
 *
 * 签名规则（标准模式）：
 *   1. 收集除 sign 外所有请求参数（含公共参数 type/client_id/timestamp/data_type/access_token...）
 *   2. 按参数名 ASCII 升序排序
 *   3. 拼接 client_secret + key1value1 + key2value2 + ... + client_secret
 *   4. MD5 后转大写
 */

const DEFAULT_GATEWAY = "https://gw-api.pinduoduo.com/api/router";

export interface PddApiCredentials {
  client_id: string;
  client_secret: string;
  access_token?: string;
}

export interface PddCallOptions {
  /** 接口名称，例如 pdd.goods.list.get */
  type: string;
  /** 业务参数 */
  params?: Record<string, any>;
  /** 自定义 access_token（不传则用 credentials 中的） */
  accessToken?: string;
  /** 自定义网关地址（ARK 等） */
  gateway?: string;
  /** 超时毫秒，默认 30s */
  timeout?: number;
}

export interface PddCallResult<T = any> {
  success: boolean;
  /** 接口返回的业务对象（response 节点内） */
  data?: T;
  /** 完整原始响应 */
  raw?: any;
  errorCode?: number | string;
  errorMsg?: string;
}

function md5Upper(s: string): string {
  return crypto.createHash("md5").update(s, "utf8").digest("hex").toUpperCase();
}

function flattenForSign(params: Record<string, any>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(params)) {
    const v = params[k];
    if (v === undefined || v === null) continue;
    out[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  return out;
}

function sign(allParams: Record<string, string>, clientSecret: string): string {
  const sortedKeys = Object.keys(allParams).sort();
  let raw = clientSecret;
  for (const k of sortedKeys) raw += k + allParams[k];
  raw += clientSecret;
  return md5Upper(raw);
}

/**
 * 调用一次 PDD 开放平台 API。
 */
export async function callPddApi<T = any>(
  cred: PddApiCredentials,
  opts: PddCallOptions
): Promise<PddCallResult<T>> {
  if (!cred?.client_id || !cred?.client_secret) {
    return { success: false, errorMsg: "缺少 client_id/client_secret" };
  }
  const accessToken = opts.accessToken || cred.access_token || "";

  const businessParams = flattenForSign(opts.params || {});
  const commonParams: Record<string, string> = {
    type: opts.type,
    client_id: cred.client_id,
    timestamp: String(Math.floor(Date.now() / 1000)),
    data_type: "JSON",
    version: "V1",
  };
  if (accessToken) commonParams.access_token = accessToken;

  const allParams = { ...businessParams, ...commonParams };
  allParams.sign = sign(allParams, cred.client_secret);

  // 构造 form-urlencoded body
  const body = new URLSearchParams();
  for (const k of Object.keys(allParams)) body.append(k, allParams[k]);

  const gateway = opts.gateway || DEFAULT_GATEWAY;
  const timeout = opts.timeout || 30000;
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), timeout);

  try {
    const resp = await fetch(gateway, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: body.toString(),
      signal: ctrl.signal,
    });
    const text = await resp.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {
      return { success: false, errorMsg: "响应非 JSON: " + text.slice(0, 200) };
    }
    if (json.error_response) {
      return {
        success: false,
        raw: json,
        errorCode: json.error_response.error_code,
        errorMsg: json.error_response.error_msg || json.error_response.sub_msg || "未知错误",
      };
    }
    // 成功响应：返回的字段名形如 "{type}_response"
    const responseKey = Object.keys(json).find((k) => k.endsWith("_response"));
    const data = responseKey ? json[responseKey] : json;
    return { success: true, data, raw: json };
  } catch (e: any) {
    const msg = e?.name === "AbortError" ? `请求超时(${timeout}ms)` : e?.message || String(e);
    logger.error(`[PDD API] ${opts.type} 请求失败:`, msg);
    return { success: false, errorMsg: msg };
  } finally {
    clearTimeout(tm);
  }
}

/**
 * 测试连接：调用 pdd.mall.info.get（最轻量、必带 access_token）
 */
export async function testPddConnection(cred: PddApiCredentials): Promise<PddCallResult> {
  return callPddApi(cred, { type: "pdd.mall.info.get", params: {} });
}
