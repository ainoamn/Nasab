import { sql } from "drizzle-orm";
import { getDatabaseDialect } from "@db/dialect";
import { env } from "../lib/env";
import { getDb, getNeonSql } from "./connection";

let ready = false;

async function runSql(statement: string) {
  const neon = getNeonSql();
  if (neon) {
    await neon.query(statement);
    return;
  }
  const dialect = getDatabaseDialect(env.databaseUrl);
  if (dialect === "sqlite") {
    await getDb().run(sql.raw(statement));
    return;
  }
  await getDb().execute(sql.raw(statement));
}

/** Adds columns/tables needed by the security and product upgrade. */
export async function ensureHardeningSchema() {
  if (ready) return;
  const dialect = getDatabaseDialect(
    process.env.DATABASE_URL || env.databaseUrl,
  );
  try {
    if (dialect === "postgres") {
      await runSql(
        `ALTER TABLE invites ADD COLUMN IF NOT EXISTS email VARCHAR(320)`,
      );
      await runSql(
        `CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_coupon_user_idx ON coupon_redemptions ("couponId", "userId")`,
      );
      await runSql(`
        CREATE TABLE IF NOT EXISTS person_documents (
          id SERIAL PRIMARY KEY,
          "treeId" BIGINT NOT NULL,
          "personId" BIGINT,
          "createdById" BIGINT NOT NULL,
          title VARCHAR(255) NOT NULL,
          notes TEXT,
          privacy persons_privacy NOT NULL DEFAULT 'family',
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
        )
      `);
      await runSql(
        `CREATE INDEX IF NOT EXISTS person_documents_tree_idx ON person_documents ("treeId")`,
      );
      await runSql(`
        CREATE TABLE IF NOT EXISTS rate_limit_buckets (
          key VARCHAR(191) PRIMARY KEY,
          count INTEGER NOT NULL,
          "resetAt" TIMESTAMP NOT NULL
        )
      `);
    } else if (dialect === "sqlite") {
      try {
        await runSql(`ALTER TABLE invites ADD COLUMN email text`);
      } catch {
        /* exists */
      }
      try {
        await runSql(
          `CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_coupon_user_idx ON coupon_redemptions (couponId, userId)`,
        );
      } catch {
        /* exists */
      }
      await runSql(`
        CREATE TABLE IF NOT EXISTS person_documents (
          id integer PRIMARY KEY AUTOINCREMENT,
          treeId integer NOT NULL,
          personId integer,
          createdById integer NOT NULL,
          title text NOT NULL,
          notes text,
          privacy text NOT NULL DEFAULT 'family',
          createdAt integer NOT NULL,
          updatedAt integer NOT NULL
        )
      `);
      await runSql(`
        CREATE TABLE IF NOT EXISTS rate_limit_buckets (
          key text PRIMARY KEY,
          count integer NOT NULL,
          resetAt integer NOT NULL
        )
      `);
    } else {
      try {
        await runSql(
          `ALTER TABLE invites ADD COLUMN email VARCHAR(320) NULL`,
        );
      } catch {
        /* exists */
      }
      try {
        await runSql(
          `CREATE UNIQUE INDEX coupon_redemptions_coupon_user_idx ON coupon_redemptions (couponId, userId)`,
        );
      } catch {
        /* exists */
      }
      await runSql(`
        CREATE TABLE IF NOT EXISTS person_documents (
          id INT AUTO_INCREMENT PRIMARY KEY,
          treeId BIGINT NOT NULL,
          personId BIGINT NULL,
          createdById BIGINT NOT NULL,
          title VARCHAR(255) NOT NULL,
          notes TEXT NULL,
          privacy ENUM('private','family','linked','public') NOT NULL DEFAULT 'family',
          createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await runSql(`
        CREATE TABLE IF NOT EXISTS rate_limit_buckets (
          \`key\` VARCHAR(191) PRIMARY KEY,
          count INT NOT NULL,
          resetAt TIMESTAMP NOT NULL
        )
      `);
    }
    ready = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/duplicate|already exists|exists/i.test(message)) {
      console.warn("[nasab] hardening schema:", message);
    } else {
      ready = true;
    }
  }
}
