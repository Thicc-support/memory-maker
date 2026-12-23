import { createHmac, timingSafeEqual } from "crypto";
import type { Express, Request, Response } from "express";
import { assertSafeObjectKey, getObjectStorage } from "./objectStorage";

const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;

export function printAssetTtlSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseInt(env.PRINT_ASSET_URL_TTL_SECONDS || "", 10);
  if (Number.isFinite(parsed) && parsed > 60) return Math.min(parsed, DEFAULT_TTL_SECONDS);
  return DEFAULT_TTL_SECONDS;
}

export function publicAppUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = (env.APP_PUBLIC_URL || env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
  return value || null;
}

function signingSecret(env: NodeJS.ProcessEnv = process.env): string {
  return (env.PRINT_ASSET_SIGNING_SECRET || env.SESSION_SECRET || "dev-print-asset-secret").trim();
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

export function signLocalPrintAssetToken(key: string, expiresAtMs: number, env: NodeJS.ProcessEnv = process.env): string {
  const safeKey = assertSafeObjectKey(key);
  const payload = `${safeKey}|${expiresAtMs}`;
  const sig = createHmac("sha256", signingSecret(env)).update(payload).digest();
  return `${base64Url(payload)}.${base64Url(sig)}`;
}

export function verifyLocalPrintAssetToken(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
): { key: string; expiresAtMs: number } | null {
  const [payloadPart, sigPart] = token.split(".");
  if (!payloadPart || !sigPart) return null;
  let payload = "";
  try {
    payload = Buffer.from(payloadPart, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const expected = createHmac("sha256", signingSecret(env)).update(payload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(sigPart, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const splitAt = payload.lastIndexOf("|");
  if (splitAt <= 0) return null;
  const key = payload.slice(0, splitAt);
  const expiresAtMs = Number.parseInt(payload.slice(splitAt + 1), 10);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs < Date.now()) return null;
  try {
    return { key: assertSafeObjectKey(key), expiresAtMs };
  } catch {
    return null;
  }
}

export async function createPublicPrintAssetUrl(
  key: string,
  options?: { env?: NodeJS.ProcessEnv; expiresInSeconds?: number },
): Promise<string> {
  const env = options?.env || process.env;
  const expiresInSeconds = options?.expiresInSeconds ?? printAssetTtlSeconds(env);
  const storage = getObjectStorage();
  if (typeof storage.getSignedGetUrl === "function") {
    const signed = await storage.getSignedGetUrl(key, expiresInSeconds);
    if (!signed.startsWith("https://")) {
      throw new Error("Object storage signed URL must be HTTPS so RPI Print can download the PDF");
    }
    return signed;
  }

  const origin = publicAppUrl(env);
  if (!origin || !origin.startsWith("https://")) {
    throw new Error(
      "Print PDFs need a public HTTPS URL. Configure S3-compatible object storage, or set APP_PUBLIC_URL to the deployed HTTPS origin for local signed print-asset links.",
    );
  }
  const token = signLocalPrintAssetToken(key, Date.now() + expiresInSeconds * 1000, env);
  return `${origin}/api/print-assets/${token}`;
}

export function registerPrintAssetRoutes(app: Express) {
  app.get("/api/print-assets/:token", async (req: Request, res: Response) => {
    const token = Array.isArray(req.params.token) ? req.params.token[0] : req.params.token;
    const parsed = verifyLocalPrintAssetToken(token || "");
    if (!parsed) {
      return res.status(404).json({ message: "Print file not found" });
    }
    const stored = await getObjectStorage().getObject(parsed.key);
    if (!stored) {
      return res.status(404).json({ message: "Print file not found" });
    }
    res.setHeader("Content-Type", stored.contentType || "application/pdf");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.setHeader("Accept-Ranges", "bytes");
    return res.send(stored.body);
  });
}
