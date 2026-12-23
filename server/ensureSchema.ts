import { pool } from "./db";

export async function ensureSupportSchema(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS support_threads (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id varchar REFERENCES users(id),
      order_id varchar REFERENCES orders(id),
      customer_email text NOT NULL,
      customer_name text,
      subject text NOT NULL,
      status text NOT NULL DEFAULT 'needs_you',
      category text,
      sentiment text,
      last_customer_message_at timestamp DEFAULT now(),
      created_at timestamp DEFAULT now(),
      updated_at timestamp DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS support_messages (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id varchar NOT NULL REFERENCES support_threads(id),
      author text NOT NULL,
      body text NOT NULL,
      created_at timestamp DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS support_ai_decisions (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      thread_id varchar NOT NULL REFERENCES support_threads(id),
      message_id varchar REFERENCES support_messages(id),
      category text NOT NULL,
      sentiment text NOT NULL,
      confidence_millis integer NOT NULL,
      grounded boolean NOT NULL DEFAULT false,
      cited_kb_ids text[] DEFAULT '{}',
      legal_issue boolean NOT NULL DEFAULT false,
      action text NOT NULL,
      reason text NOT NULL,
      draft text,
      reasoning text,
      created_at timestamp DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS support_settings (
      id varchar PRIMARY KEY DEFAULT 'default',
      auto_reply_enabled boolean NOT NULL DEFAULT true,
      safe_categories text[] NOT NULL DEFAULT ARRAY['order_status','shipping_time','pricing','how_it_works','styles'],
      confidence_threshold_millis integer NOT NULL DEFAULT 850,
      updated_at timestamp DEFAULT now()
    );
    INSERT INTO support_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
  `);
}
