import { sql } from "drizzle-orm";
import { getDb, getNeonSql, isSqliteDb } from "../queries/connection";
import { ensureHardeningSchema } from "../queries/ensure-hardening-schema";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

function memoryRateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
}): { ok: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const existing = buckets.get(opts.key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(opts.key, { count: 1, resetAt: now + opts.windowMs });
    return { ok: true };
  }

  if (existing.count >= opts.limit) {
    return {
      ok: false,
      retryAfterSec: Math.ceil((existing.resetAt - now) / 1000),
    };
  }

  existing.count += 1;
  return { ok: true };
}

async function sharedRateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<{ ok: boolean; retryAfterSec?: number } | null> {
  await ensureHardeningSchema();
  const now = Date.now();
  const resetAt = new Date(now + opts.windowMs);
  const neon = getNeonSql();
  try {
    if (neon) {
      const rows = await neon`
        INSERT INTO rate_limit_buckets (key, count, "resetAt")
        VALUES (${opts.key}, 1, ${resetAt.toISOString()})
        ON CONFLICT (key) DO UPDATE SET
          count = CASE
            WHEN rate_limit_buckets."resetAt" <= NOW() THEN 1
            ELSE rate_limit_buckets.count + 1
          END,
          "resetAt" = CASE
            WHEN rate_limit_buckets."resetAt" <= NOW() THEN ${resetAt.toISOString()}
            ELSE rate_limit_buckets."resetAt"
          END
        RETURNING count, "resetAt"
      `;
      const row = Array.isArray(rows) ? rows[0] : rows;
      const count = Number(row?.count ?? 1);
      const until = row?.resetAt ? new Date(row.resetAt).getTime() : resetAt.getTime();
      if (count > opts.limit) {
        return {
          ok: false,
          retryAfterSec: Math.max(1, Math.ceil((until - now) / 1000)),
        };
      }
      return { ok: true };
    }

    const db = getDb();
    if (isSqliteDb()) {
      const resetMs = resetAt.getTime();
      await db.run(sql`
        INSERT INTO rate_limit_buckets (key, count, resetAt)
        VALUES (${opts.key}, 1, ${resetMs})
        ON CONFLICT (key) DO UPDATE SET
          count = CASE
            WHEN rate_limit_buckets.resetAt <= ${now} THEN 1
            ELSE rate_limit_buckets.count + 1
          END,
          resetAt = CASE
            WHEN rate_limit_buckets.resetAt <= ${now} THEN ${resetMs}
            ELSE rate_limit_buckets.resetAt
          END
      `);
      const selected = (await db.all(sql`
        SELECT count, resetAt FROM rate_limit_buckets WHERE key = ${opts.key}
      `)) as Array<{ count: number; resetAt: number }>;
      const row = selected[0];
      const count = Number(row?.count ?? 1);
      if (count > opts.limit) {
        const until = Number(row?.resetAt ?? resetMs);
        return {
          ok: false,
          retryAfterSec: Math.max(1, Math.ceil((until - now) / 1000)),
        };
      }
      return { ok: true };
    }

    await db.execute(sql`
      INSERT INTO rate_limit_buckets (key, count, resetAt)
      VALUES (${opts.key}, 1, ${resetAt})
      ON CONFLICT (key) DO UPDATE SET
        count = CASE
          WHEN rate_limit_buckets.resetAt <= NOW() THEN 1
          ELSE rate_limit_buckets.count + 1
        END,
        resetAt = CASE
          WHEN rate_limit_buckets.resetAt <= NOW() THEN ${resetAt}
          ELSE rate_limit_buckets.resetAt
        END
    `);
    const selected = await db.execute(sql`
      SELECT count, resetAt FROM rate_limit_buckets WHERE key = ${opts.key}
    `);
    const row = Array.isArray(selected)
      ? selected[0]
      : (selected as { rows?: Array<{ count: number; resetAt: Date | string }> })
          .rows?.[0];
    const count = Number((row as { count?: number } | undefined)?.count ?? 1);
    if (count > opts.limit) {
      const until = new Date(
        (row as { resetAt?: Date | string } | undefined)?.resetAt ?? resetAt,
      ).getTime();
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((until - now) / 1000)),
      };
    }
    return { ok: true };
  } catch (err) {
    console.warn("[nasab] shared rate limit fallback:", err);
    return null;
  }
}

export async function rateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<{ ok: boolean; retryAfterSec?: number }> {
  const shared = await sharedRateLimit(opts);
  if (shared) return shared;
  return memoryRateLimit(opts);
}

export function clientRateKey(prefix: string, ip: string | null, extra?: string) {
  return `${prefix}:${ip ?? "unknown"}${extra ? `:${extra}` : ""}`;
}
