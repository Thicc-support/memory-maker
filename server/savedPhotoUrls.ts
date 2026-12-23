import { createHmac, timingSafeEqual } from "crypto";

const SIGNED_URL_TTL_SECONDS = 10 * 60;

function signingSecret(): string {
  return (process.env.SESSION_SECRET || "taleweaver-session-secret-dev").trim();
}

export function signSavedPhotoUrl(uploadId: string, userId: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + SIGNED_URL_TTL_SECONDS;
  const sig = createHmac("sha256", signingSecret()).update(`${uploadId}.${userId}.${expires}`).digest("hex");
  return `/api/saved-photos/${uploadId}/image?expires=${expires}&sig=${sig}&uid=${encodeURIComponent(userId)}`;
}

export function verifySavedPhotoSignature(uploadId: string, userId: string, expires: string, sig: string, now = Date.now()): boolean {
  const expiry = Number(expires);
  if (!Number.isFinite(expiry) || expiry * 1000 < now) return false;
  const expected = createHmac("sha256", signingSecret()).update(`${uploadId}.${userId}.${expiry}`).digest("hex");
  const left = Buffer.from(expected);
  const right = Buffer.from(sig || "");
  return left.length === right.length && timingSafeEqual(left, right);
}
