import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pool } from "./db";
import { quoteBookOrder } from "./pricing";
import { EXAMPLE_BOOKS } from "@shared/examples";
import { ensureSchema } from "./ensureSchema";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://memorymaker:memorymaker@127.0.0.1:5432/memorymaker";
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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
      server.close(() => resolve(address.port));
    });
  });
}

describe("pricing quotes", () => {
  test("keeps base prices and credits a later print upgrade", () => {
    assert.equal(quoteBookOrder({ format: "digital" }).amount, 1999);
    assert.equal(quoteBookOrder({ format: "softcover" }).amount, 3999);
    assert.equal(quoteBookOrder({ format: "hardcover" }).amount, 5999);
    const upgrade = quoteBookOrder({ format: "hardcover", paidDigitalCents: 1999 });
    assert.equal(upgrade.creditCents, 1999);
    assert.equal(upgrade.amount, 4000);
  });

  test("discounts extra copies", () => {
    const quote = quoteBookOrder({ format: "softcover", quantity: 3, env: { EXTRA_COPY_DISCOUNT_PERCENT: "25" } });
    assert.equal(quote.amount, 3999 + 2999 + 2999);
  });
});

describe("example books", () => {
  test("sample stories match their page counts and stay fictional", () => {
    assert.ok(EXAMPLE_BOOKS.length >= 4);
    for (const book of EXAMPLE_BOOKS) {
      assert.equal(book.pages.length, book.pageCount);
      assert.ok(book.pages.some((page) => page.type === "action"));
      assert.equal(book.pages.at(-1)?.type, "end");
      assert.match(book.about, /fictional|Dad|Grandpa|family|dog|Mom|child|Sam|June|Mia|Noah|Lila/i);
    }
  });
});

describe("share links and reference photo deletion", () => {
  let child: ChildProcess;
  let baseUrl = "";

  before(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    await ensureSchema();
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
        AI_MOCK: "1",
        OBJECT_STORAGE_BUCKET: "",
        OBJECT_STORAGE_ACCESS_KEY_ID: "",
        OBJECT_STORAGE_SECRET_ACCESS_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const start = Date.now();
    while (Date.now() - start < 20000) {
      try {
        const res = await fetch(`${baseUrl}/api/auth/me`);
        if (res.ok || res.status === 401) break;
      } catch {
        await delay(200);
      }
    }
  });

  after(async () => {
    child.kill("SIGTERM");
    await pool.end().catch(() => {});
  });

  test("owners can create and revoke a view-only share link", async () => {
    const email = `share-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Share", password: "password123" }),
    });
    const cookie = cookieHeader(registered);
    const created = await fetch(`${baseUrl}/api/books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ title: "Shared Book", pages: [{ text: "Hello", image: "" }] }),
    });
    const book = await created.json() as { id: string };
    const shared = await fetch(`${baseUrl}/api/books/${book.id}/share`, { method: "POST", headers: { Cookie: cookie } });
    assert.equal(shared.status, 200);
    const { token } = await shared.json() as { token: string };
    const preview = await fetch(`${baseUrl}/api/share/${token}`);
    assert.equal(preview.status, 200);
    const body = await preview.json() as { canDownloadPdf: boolean; viewOnly: boolean };
    assert.equal(body.canDownloadPdf, false);
    assert.equal(body.viewOnly, true);
    const revoked = await fetch(`${baseUrl}/api/books/${book.id}/share`, { method: "DELETE", headers: { Cookie: cookie } });
    assert.equal(revoked.status, 200);
    const gone = await fetch(`${baseUrl}/api/share/${token}`);
    assert.equal(gone.status, 404);
  });

  test("reference photos are deleted after a mocked generation finishes", async () => {
    const email = `photos-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Photos", password: "password123" }),
    });
    const cookie = cookieHeader(registered);
    const form = new FormData();
    form.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "ref.png");
    const uploaded = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: form });
    assert.equal(uploaded.status, 201);
    const uploads = await uploaded.json() as Array<{ id: string }>;
    const generated = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        recipientName: "Mia",
        recipientAge: "5",
        bookLength: "24 pages",
        photos: [`/api/uploads/${uploads[0].id}`],
      }),
    });
    assert.equal(generated.status, 202);
    const { jobId } = await generated.json() as { jobId: string };
    const start = Date.now();
    let status = "";
    while (Date.now() - start < 20000) {
      const job = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, { headers: { Cookie: cookie } });
      const body = await job.json() as { status: string };
      status = body.status;
      if (status === "completed" || status === "failed") break;
      await delay(250);
    }
    assert.equal(status, "completed");
    const missing = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, { headers: { Cookie: cookie } });
    assert.equal(missing.status, 404);
  });
});
