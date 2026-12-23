import { pool } from "./db";

export async function ensureSchema(): Promise<void> {
  await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS share_token text`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS books_share_token_idx ON books (share_token) WHERE share_token IS NOT NULL`);
  await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1`);
  await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS credit_cents integer NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE uploads ADD COLUMN IF NOT EXISTS retention text NOT NULL DEFAULT 'delete'`);
  await pool.query(`ALTER TABLE uploads ADD COLUMN IF NOT EXISTS consent_at timestamp`);
  await pool.query(`ALTER TABLE uploads ADD COLUMN IF NOT EXISTS person_label text`);
  await pool.query(`ALTER TABLE books ADD COLUMN IF NOT EXISTS cast_upload_ids text[] DEFAULT '{}'`);
}
