import { pool } from "./db";

export type AdminOrderFilters = {
  q?: string;
  status?: string;
  format?: string;
  fulfillmentStatus?: string;
  from?: string;
  to?: string;
  limit?: number;
};

function paidClause(alias = "o") {
  return `${alias}.status = 'paid'`;
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function getAdminOverview() {
  const revenue = await pool.query(`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE created_at >= date_trunc('day', NOW())), 0)::int AS today,
      COALESCE(SUM(amount) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days'), 0)::int AS days7,
      COALESCE(SUM(amount) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days'), 0)::int AS days30,
      COALESCE(SUM(amount), 0)::int AS all_time,
      COUNT(*)::int AS paid_orders,
      COALESCE(AVG(amount), 0)::float AS average_order_value
    FROM orders
    WHERE status = 'paid'
  `);

  const byTier = await pool.query(`
    SELECT format, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::int AS revenue
    FROM orders
    WHERE status = 'paid'
    GROUP BY format
  `);

  const books = await pool.query(`SELECT COUNT(*)::int AS count FROM books`);
  const purchasedBooks = await pool.query(`
    SELECT COUNT(DISTINCT book_id)::int AS count
    FROM orders
    WHERE status = 'paid'
  `);

  const sales = await pool.query(`
    SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS orders,
           COALESCE(SUM(amount), 0)::int AS revenue
    FROM orders
    WHERE status = 'paid' AND created_at >= NOW() - INTERVAL '30 days'
    GROUP BY 1
    ORDER BY 1
  `);

  const styles = await pool.query(`
    SELECT COALESCE(style, 'animated-movie') AS style, COUNT(*)::int AS count
    FROM books
    GROUP BY 1
    ORDER BY count DESC, style ASC
  `);

  const pendingReview = await pool.query(`
    SELECT COUNT(*)::int AS count
    FROM orders
    WHERE status = 'paid'
      AND format IN ('softcover', 'hardcover')
      AND fulfillment_status IN ('pending_review', 'preparing')
  `);

  const tierCounts = { digital: 0, softcover: 0, hardcover: 0 };
  const tierRevenue = { digital: 0, softcover: 0, hardcover: 0 };
  for (const row of byTier.rows) {
    if (row.format in tierCounts) {
      tierCounts[row.format as keyof typeof tierCounts] = row.count;
      tierRevenue[row.format as keyof typeof tierRevenue] = row.revenue;
    }
  }

  const booksCreated = books.rows[0]?.count || 0;
  const booksPurchased = purchasedBooks.rows[0]?.count || 0;

  return {
    revenue: {
      today: revenue.rows[0].today,
      days7: revenue.rows[0].days7,
      days30: revenue.rows[0].days30,
      allTime: revenue.rows[0].all_time,
    },
    paidOrders: revenue.rows[0].paid_orders,
    averageOrderValue: Math.round(revenue.rows[0].average_order_value || 0),
    ordersByTier: tierCounts,
    revenueByTier: tierRevenue,
    booksCreated,
    booksPurchased,
    conversionRate: booksCreated > 0 ? booksPurchased / booksCreated : 0,
    pendingReviewCount: pendingReview.rows[0].count,
    booksByStyle: styles.rows.map((row) => ({ style: row.style, count: row.count })),
    salesOverTime: sales.rows,
  };
}

export async function listAdminOrders(filters: AdminOrderFilters = {}) {
  const clauses: string[] = ["1=1"];
  const values: unknown[] = [];

  if (filters.status) {
    values.push(filters.status);
    clauses.push(`o.status = $${values.length}`);
  }
  if (filters.format) {
    values.push(filters.format);
    clauses.push(`o.format = $${values.length}`);
  }
  if (filters.fulfillmentStatus) {
    values.push(filters.fulfillmentStatus);
    clauses.push(`o.fulfillment_status = $${values.length}`);
  }
  const from = parseDate(filters.from);
  if (from) {
    values.push(from.toISOString());
    clauses.push(`o.created_at >= $${values.length}`);
  }
  const to = parseDate(filters.to);
  if (to) {
    values.push(to.toISOString());
    clauses.push(`o.created_at <= $${values.length}`);
  }
  if (filters.q?.trim()) {
    values.push(`%${filters.q.trim()}%`);
    const idx = values.length;
    clauses.push(`(
      o.id ILIKE $${idx}
      OR u.email ILIKE $${idx}
      OR u.name ILIKE $${idx}
      OR b.title ILIKE $${idx}
      OR COALESCE(o.rpi_customer_order_id, '') ILIKE $${idx}
      OR COALESCE(o.tracking_number, '') ILIKE $${idx}
    )`);
  }

  const limit = Math.min(Math.max(filters.limit || 100, 1), 500);
  values.push(limit);

  const result = await pool.query(`
    SELECT
      o.id, o.format, o.status, o.amount, o.created_at,
      o.fulfillment_status, o.rpi_customer_order_id, o.rpi_order_status,
      o.tracking_number, o.tracking_carrier, o.tracking_url, o.print_error,
      o.stripe_session_id, o.stripe_payment_id,
      u.id AS customer_id, u.name AS customer_name, u.email AS customer_email,
      b.id AS book_id, b.title AS book_title
    FROM orders o
    JOIN users u ON u.id = o.user_id
    JOIN books b ON b.id = o.book_id
    WHERE ${clauses.join(" AND ")}
    ORDER BY o.created_at DESC
    LIMIT $${values.length}
  `, values);

  return result.rows.map(presentAdminOrderRow);
}

function presentAdminOrderRow(row: any) {
  return {
    id: row.id,
    format: row.format,
    status: row.status,
    amount: row.amount,
    createdAt: row.created_at,
    fulfillmentStatus: row.fulfillment_status,
    rpiCustomerOrderId: row.rpi_customer_order_id,
    rpiOrderStatus: row.rpi_order_status,
    trackingNumber: row.tracking_number,
    trackingCarrier: row.tracking_carrier,
    trackingUrl: row.tracking_url,
    printError: row.print_error,
    stripeSessionId: row.stripe_session_id,
    stripePaymentId: row.stripe_payment_id,
    customer: {
      id: row.customer_id,
      name: row.customer_name,
      email: row.customer_email,
    },
    book: {
      id: row.book_id,
      title: row.book_title,
    },
  };
}

export function stripePaymentUrl(paymentId: string | null | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!paymentId) return null;
  const testMode = (env.STRIPE_SECRET_KEY || "").startsWith("sk_test");
  const prefix = testMode ? "https://dashboard.stripe.com/test" : "https://dashboard.stripe.com";
  if (paymentId.startsWith("pi_")) return `${prefix}/payments/${paymentId}`;
  if (paymentId.startsWith("cs_")) return `${prefix}/checkout/sessions/${paymentId}`;
  return `${prefix}/payments/${paymentId}`;
}

export function buildOrderTimeline(order: {
  createdAt?: Date | string | null;
  status: string;
  fulfillmentStatus?: string | null;
  rpiOrderStatus?: string | null;
  fulfillmentUpdatedAt?: Date | string | null;
  printError?: string | null;
  reviewNote?: string | null;
  trackingNumber?: string | null;
}) {
  const events: Array<{ at: string | null; label: string; detail?: string | null }> = [
    { at: order.createdAt ? new Date(order.createdAt).toISOString() : null, label: "Order created" },
  ];
  if (order.status === "paid") {
    events.push({ at: order.createdAt ? new Date(order.createdAt).toISOString() : null, label: "Payment received" });
  }
  if (order.fulfillmentStatus) {
    events.push({
      at: order.fulfillmentUpdatedAt ? new Date(order.fulfillmentUpdatedAt).toISOString() : null,
      label: `Print status: ${order.fulfillmentStatus.replace(/_/g, " ")}`,
      detail: order.printError || order.reviewNote || order.rpiOrderStatus,
    });
  }
  if (order.trackingNumber) {
    events.push({
      at: order.fulfillmentUpdatedAt ? new Date(order.fulfillmentUpdatedAt).toISOString() : null,
      label: "Shipped",
      detail: order.trackingNumber,
    });
  }
  return events;
}

export async function listAdminFulfillment() {
  const result = await pool.query(`
    SELECT
      o.id, o.format, o.status, o.amount, o.created_at,
      o.fulfillment_status, o.rpi_customer_order_id, o.rpi_order_status,
      o.tracking_number, o.tracking_carrier, o.tracking_url, o.print_error,
      o.stripe_session_id, o.stripe_payment_id,
      u.id AS customer_id, u.name AS customer_name, u.email AS customer_email,
      b.id AS book_id, b.title AS book_title
    FROM orders o
    JOIN users u ON u.id = o.user_id
    JOIN books b ON b.id = o.book_id
    WHERE o.status = 'paid' AND o.format IN ('softcover', 'hardcover')
    ORDER BY o.created_at DESC
    LIMIT 200
  `);
  return result.rows.map(presentAdminOrderRow);
}

export async function listAdminCustomers() {
  const result = await pool.query(`
    SELECT
      u.id, u.name, u.email, u.created_at,
      COUNT(o.id) FILTER (WHERE o.status = 'paid')::int AS order_count,
      COALESCE(SUM(o.amount) FILTER (WHERE o.status = 'paid'), 0)::int AS lifetime_spend
    FROM users u
    LEFT JOIN orders o ON o.user_id = u.id
    GROUP BY u.id
    ORDER BY lifetime_spend DESC, u.created_at DESC
    LIMIT 300
  `);
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
    orderCount: row.order_count,
    lifetimeSpend: row.lifetime_spend,
  }));
}

export async function listAdminBooks() {
  const books = await pool.query(`
    SELECT b.id, b.title, b.recipient_name, b.format, b.status, b.style, b.created_at,
           jsonb_array_length(COALESCE(b.pages, '[]'::jsonb)) AS page_count,
           u.id AS customer_id, u.name AS customer_name, u.email AS customer_email
    FROM books b
    JOIN users u ON u.id = b.user_id
    ORDER BY b.created_at DESC
    LIMIT 200
  `);
  const failed = await pool.query(`
    SELECT j.id, j.status, j.error, j.book_id, j.created_at, j.updated_at,
           u.id AS customer_id, u.name AS customer_name, u.email AS customer_email
    FROM generation_jobs j
    JOIN users u ON u.id = j.user_id
    WHERE j.status = 'failed'
    ORDER BY j.updated_at DESC NULLS LAST, j.created_at DESC
    LIMIT 100
  `);
  return {
    books: books.rows.map((row) => ({
      id: row.id,
      title: row.title,
      recipientName: row.recipient_name,
      format: row.format,
      status: row.status,
      style: row.style,
      pageCount: row.page_count,
      createdAt: row.created_at,
      previewUrl: `/admin/books/${row.id}`,
      customer: { id: row.customer_id, name: row.customer_name, email: row.customer_email },
    })),
    failedGenerations: failed.rows.map((row) => ({
      id: row.id,
      status: row.status,
      error: row.error,
      bookId: row.book_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      customer: { id: row.customer_id, name: row.customer_name, email: row.customer_email },
    })),
  };
}

export function ordersToCsv(orders: Awaited<ReturnType<typeof listAdminOrders>>): string {
  const header = [
    "id", "createdAt", "format", "status", "amountCents", "customerEmail", "customerName",
    "bookTitle", "fulfillmentStatus", "rpiCustomerOrderId", "rpiOrderStatus", "trackingNumber", "printError",
  ];
  const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = [header.join(",")];
  for (const order of orders) {
    lines.push([
      order.id,
      order.createdAt ? new Date(order.createdAt).toISOString() : "",
      order.format,
      order.status,
      order.amount,
      order.customer.email,
      order.customer.name,
      order.book.title,
      order.fulfillmentStatus,
      order.rpiCustomerOrderId,
      order.rpiOrderStatus,
      order.trackingNumber,
      order.printError,
    ].map(escape).join(","));
  }
  return lines.join("\n");
}

export { paidClause };
