import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pool } from "./db";
import { isAdminEmail } from "./owner";
import { getAdminOverview, listAdminOrders, ordersToCsv } from "./adminQueries";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://memorymaker:memorymaker@127.0.0.1:5432/memorymaker";

function cookieHeader(res: Response): string {
  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a port"));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForServer(url: string, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 401) return;
    } catch {
      // Server is still starting.
    }
    await delay(200);
  }
  throw new Error(`Server did not start at ${url}`);
}

async function register(baseUrl: string, email: string, name: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, name, password: "password123" }),
  });
  assert.equal(res.status, 201);
  return { cookie: cookieHeader(res), user: await res.json() as { id: string; isAdmin?: boolean } };
}

before(() => {
  process.env.DATABASE_URL = DATABASE_URL;
});

after(async () => {
  await pool.end().catch(() => {});
});

describe("admin allowlist", () => {
  test("ADMIN_EMAILS and OWNER_EMAIL grant admin access", () => {
    assert.equal(isAdminEmail("ops@example.com", { ADMIN_EMAILS: "ops@example.com, other@example.com" }), true);
    assert.equal(isAdminEmail("Owner@Example.com", { OWNER_EMAIL: "owner@example.com" }), true);
    assert.equal(isAdminEmail("user@example.com", { ADMIN_EMAILS: "ops@example.com" }), false);
  });
});

describe("admin queries", () => {
  test("overview, order filters, and CSV include paid revenue", async () => {
    const user = await pool.query(
      `INSERT INTO users (email, name, password) VALUES ($1, 'Buyer', 'x') RETURNING id`,
      [`buyer-${Date.now()}@example.com`],
    );
    const book = await pool.query(
      `INSERT INTO books (user_id, title, pages) VALUES ($1, 'Admin Query Book', '[]') RETURNING id`,
      [user.rows[0].id],
    );
    await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount) VALUES ($1, $2, 'digital', 'paid', 1999)`,
      [user.rows[0].id, book.rows[0].id],
    );
    await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount) VALUES ($1, $2, 'hardcover', 'paid', 5999)`,
      [user.rows[0].id, book.rows[0].id],
    );
    await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount) VALUES ($1, $2, 'softcover', 'pending', 3999)`,
      [user.rows[0].id, book.rows[0].id],
    );

    const overview = await getAdminOverview();
    assert.ok(overview.revenue.allTime >= 7998);
    assert.ok(overview.ordersByTier.digital >= 1);
    assert.ok(overview.ordersByTier.hardcover >= 1);
    assert.ok(overview.booksCreated >= 1);
    assert.ok(Array.isArray(overview.booksByStyle));

    const hardcover = await listAdminOrders({ format: "hardcover", q: "Admin Query Book" });
    assert.ok(hardcover.some((order) => order.book.title === "Admin Query Book" && order.format === "hardcover"));
    const csv = ordersToCsv(hardcover);
    assert.match(csv, /Admin Query Book/);
    assert.match(csv, /hardcover/);
  });
});

describe("admin auth guard", () => {
  let child: ChildProcess;
  let baseUrl = "";
  const adminEmail = `admin-dashboard-${Date.now()}@example.com`;

  before(async () => {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    child = spawn("npx", ["tsx", "server/index.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL,
        PORT: String(port),
        NODE_ENV: "development",
        SESSION_SECRET: "test-session-secret",
        ADMIN_EMAILS: adminEmail,
        OWNER_EMAIL: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForServer(`${baseUrl}/api/auth/me`);
  });

  after(async () => {
    child?.kill("SIGTERM");
    await delay(200);
    if (child && !child.killed) child.kill("SIGKILL");
  });

  test("protects admin APIs from anonymous and regular users", async () => {
    const anonymous = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(anonymous.status, 401);

    const customer = await register(baseUrl, `customer-${Date.now()}@example.com`, "Customer");
    assert.equal(customer.user.isAdmin, false);
    const forbidden = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: customer.cookie } });
    assert.equal(forbidden.status, 403);
    const ordersForbidden = await fetch(`${baseUrl}/api/admin/orders`, { headers: { Cookie: customer.cookie } });
    assert.equal(ordersForbidden.status, 403);
    const csvForbidden = await fetch(`${baseUrl}/api/admin/orders.csv`, { headers: { Cookie: customer.cookie } });
    assert.equal(csvForbidden.status, 403);

    const admin = await register(baseUrl, adminEmail, "Admin");
    assert.equal(admin.user.isAdmin, true);
    const overview = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: admin.cookie } });
    assert.equal(overview.status, 200);
    const payload = await overview.json() as { revenue: { allTime: number } };
    assert.equal(typeof payload.revenue.allTime, "number");
  });
});
