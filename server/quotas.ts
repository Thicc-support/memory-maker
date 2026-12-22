import { pool } from "./db";
import { storage } from "./storage";

export type AiUsageKind = "story" | "illustration" | "book" | "regen";

export class QuotaExceededError extends Error {
  status = 429;
  constructor(message: string) {
    super(message);
    this.name = "QuotaExceededError";
  }
}

const KIND_ENV: Record<AiUsageKind, { env: string; fallback: number; label: string }> = {
  story: { env: "FREE_STORY_GENERATION_LIMIT", fallback: 5, label: "story generations" },
  illustration: { env: "FREE_ILLUSTRATION_LIMIT", fallback: 30, label: "illustration generations" },
  book: { env: "FREE_BOOK_GENERATION_LIMIT", fallback: 2, label: "book generations" },
  regen: { env: "FREE_REGEN_LIMIT", fallback: 10, label: "page regenerations" },
};

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function getFreeQuotaLimit(kind: AiUsageKind): number {
  const config = KIND_ENV[kind];
  return envInt(config.env, config.fallback);
}

export function getAiRateLimitPerMinute(): number {
  return envInt("AI_RATE_LIMIT_PER_MINUTE", 20);
}

export function isEntitledUser(user: { subscriptionStatus?: string | null; subscriptionTier?: string | null } | undefined): boolean {
  if (!user) return false;
  return user.subscriptionStatus === "active" && Boolean(user.subscriptionTier);
}

export async function enforceAiQuota(options: {
  userId: string;
  kind: AiUsageKind;
  route: string;
}): Promise<string> {
  const { userId, kind, route } = options;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`ai-usage:${userId}`]);

    const rateLimit = getAiRateLimitPerMinute();
    const recent = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM ai_usage_events
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '1 minute'
         AND status <> 'denied'`,
      [userId],
    );
    const recentCount = Number.parseInt(recent.rows[0]?.count || "0", 10);
    if (recentCount >= rateLimit) {
      await client.query(
        `INSERT INTO ai_usage_events (user_id, kind, route, status)
         VALUES ($1, $2, $3, 'denied')`,
        [userId, kind, route],
      );
      await client.query("COMMIT");
      throw new QuotaExceededError(
        `Too many AI generation requests. Please wait a minute and try again. Limit: ${rateLimit} per minute.`,
      );
    }

    const user = await storage.getUser(userId);
    if (!isEntitledUser(user)) {
      const limit = getFreeQuotaLimit(kind);
      const used = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count
         FROM ai_usage_events
         WHERE user_id = $1
           AND kind = $2
           AND status <> 'denied'`,
        [userId, kind],
      );
      const usedCount = Number.parseInt(used.rows[0]?.count || "0", 10);
      if (usedCount >= limit) {
        await client.query(
          `INSERT INTO ai_usage_events (user_id, kind, route, status)
           VALUES ($1, $2, $3, 'denied')`,
          [userId, kind, route],
        );
        await client.query("COMMIT");
        const label = KIND_ENV[kind].label;
        throw new QuotaExceededError(
          `Free ${label} limit reached (${limit}). Upgrade or purchase to continue generating.`,
        );
      }
    }

    const inserted = await client.query<{ id: string }>(
      `INSERT INTO ai_usage_events (user_id, kind, route, status)
       VALUES ($1, $2, $3, 'started')
       RETURNING id`,
      [userId, kind, route],
    );
    await client.query("COMMIT");
    return inserted.rows[0].id;
  } catch (err) {
    if (!(err instanceof QuotaExceededError)) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Connection may already be idle after a failed statement.
      }
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function completeAiUsage(options: {
  eventId: string;
  provider?: string | null;
  status: "success" | "error";
  durationMs: number;
}): Promise<void> {
  await pool.query(
    `UPDATE ai_usage_events
     SET provider = $2, status = $3, duration_ms = $4
     WHERE id = $1`,
    [options.eventId, options.provider ?? null, options.status, options.durationMs],
  );
}
