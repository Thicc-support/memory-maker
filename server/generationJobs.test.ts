import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pool } from "./db";
import { resolveObjectStorageAdapter, ObjectStorageConfigError } from "./objectStorage";
import { presentPageImage } from "./bookImages";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://memorymaker:memorymaker@127.0.0.1:5432/memorymaker";
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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

async function registerUser(baseUrl: string, prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, name: prefix, password: "password123" }),
  });
  assert.equal(res.status, 201);
  const user = await res.json() as { id: string };
  return { user, cookie: cookieHeader(res) };
}

async function waitForJob(
  baseUrl: string,
  cookie: string,
  jobId: string,
  predicate: (job: any) => boolean,
  timeoutMs = 25000,
) {
  const start = Date.now();
  let last: any;
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(res.status, 200);
    last = await res.json();
    if (predicate(last)) return last;
    await delay(200);
  }
  throw new Error(`Job ${jobId} did not reach expected state: ${JSON.stringify(last)}`);
}

async function startServer(extraEnv: Record<string, string> = {}) {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn("npx", ["tsx", "server/index.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL,
      PORT: String(port),
      NODE_ENV: "development",
      SESSION_SECRET: "test-session-secret",
      AI_MOCK: "1",
      STORY_PROVIDER: "openai",
      IMAGE_PROVIDER: "openai",
      AI_INTEGRATIONS_OPENAI_API_KEY: "",
      OPENAI_API_KEY: "",
      FREE_STORY_GENERATION_LIMIT: "50",
      FREE_BOOK_GENERATION_LIMIT: "50",
      FREE_ILLUSTRATION_LIMIT: "50",
      FREE_REGEN_LIMIT: "50",
      AI_RATE_LIMIT_PER_MINUTE: "100",
      GENERATION_CONCURRENCY: "2",
      GENERATION_STALE_MS: "15000",
      OBJECT_STORAGE_BUCKET: "",
      OBJECT_STORAGE_ACCESS_KEY_ID: "",
      OBJECT_STORAGE_SECRET_ACCESS_KEY: "",
      OBJECT_STORAGE_ENDPOINT: "",
      OBJECT_STORAGE_REGION: "",
      OBJECT_STORAGE_PUBLIC_BASE_URL: "",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout?.on("data", (chunk) => { logs += chunk.toString(); });
  child.stderr?.on("data", (chunk) => { logs += chunk.toString(); });
  await waitForServer(`${baseUrl}/api/auth/me`);
  return { child, baseUrl, getLogs: () => logs };
}

async function stopServer(child?: ChildProcess) {
  child?.kill("SIGTERM");
  await delay(200);
  if (child && !child.killed) child.kill("SIGKILL");
}

after(async () => {
  await pool.end().catch(() => {});
});

describe("object storage configuration", () => {
  test("production refuses local disk when object storage env vars are unset", () => {
    assert.throws(
      () => resolveObjectStorageAdapter({ NODE_ENV: "production" }),
      (err: unknown) => err instanceof ObjectStorageConfigError && /local disk/.test((err as Error).message),
    );
  });

  test("development uses the local adapter when object storage env vars are unset", () => {
    const adapter = resolveObjectStorageAdapter({ NODE_ENV: "development" });
    assert.equal(typeof adapter.putObject, "function");
    assert.equal(typeof adapter.getObject, "function");
  });

  test("legacy data URLs and https URLs stay renderable", () => {
    assert.equal(presentPageImage("book-1", 0, TINY_PNG), TINY_PNG);
    assert.equal(presentPageImage("book-1", 0, "https://cdn.example/page.png"), "https://cdn.example/page.png");
    assert.match(
      presentPageImage("book-1", 0, "books/user/book-1/page-0.png"),
      /^\/api\/books\/book-1\/pages\/0\/image\?v=/,
    );
  });
});

describe("generation jobs API", () => {
  let child: ChildProcess;
  let baseUrl = "";

  before(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    const started = await startServer({
      AI_MOCK_ILLUSTRATION_DELAY_MS: "80",
    });
    child = started.child;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await stopServer(child);
  });

  test("POST /api/generate/book returns 202 quickly and respects quotas before queuing", async () => {
    const owner = await registerUser(baseUrl, "job-owner");

    const started = Date.now();
    const res = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        recipientName: "Sam",
        recipientAge: "5",
        theme: "Adventure",
        bookLength: "Short Story",
      }),
    });
    const elapsed = Date.now() - started;
    assert.equal(res.status, 202);
    assert.ok(elapsed < 2000, `expected 202 quickly, took ${elapsed}ms`);
    const body = await res.json() as { jobId: string; status: string; totalPages: number; completedPages: number };
    assert.ok(body.jobId);
    assert.equal(body.completedPages, 0);
    assert.ok(body.totalPages >= 10);

    const queuedCount = await pool.query(
      `SELECT COUNT(*)::int AS count FROM generation_jobs WHERE user_id = $1`,
      [owner.user.id],
    );
    assert.equal(queuedCount.rows[0].count, 1);

    await pool.query(
      `INSERT INTO ai_usage_events (user_id, kind, route, status)
       SELECT $1, 'book', '/api/generate/book', 'success'
       FROM generate_series(1, 50)`,
      [owner.user.id],
    );

    const limited = await registerUser(baseUrl, "job-quota");
    await pool.query(
      `INSERT INTO ai_usage_events (user_id, kind, route, status)
       SELECT $1, 'book', '/api/generate/book', 'success'
       FROM generate_series(1, 50)`,
      [limited.user.id],
    );
    const quotaRes = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: limited.cookie },
      body: JSON.stringify({ recipientName: "Sam", theme: "Adventure" }),
    });
    assert.equal(quotaRes.status, 429);
    const quotaJobs = await pool.query(
      `SELECT COUNT(*)::int AS count FROM generation_jobs WHERE user_id = $1`,
      [limited.user.id],
    );
    assert.equal(quotaJobs.rows[0].count, 0);

    const job = await waitForJob(baseUrl, owner.cookie, body.jobId, (current) => current.status === "completed" || current.status === "failed");
    assert.equal(job.status, "completed");
    assert.equal(job.completedPages, job.totalPages);
    assert.ok(job.bookId);

    const bookRes = await fetch(`${baseUrl}/api/books/${job.bookId}`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(bookRes.status, 200);
    const book = await bookRes.json() as { pages: Array<{ text: string; image: string; type?: string }> };
    assert.ok(book.pages.length >= 24);
    for (const [index, page] of book.pages.entries()) {
      if (!page.image) {
        assert.ok(page.type === "front-matter" || page.type === "end");
        continue;
      }
      assert.doesNotMatch(page.image, /^data:image\//);
      assert.match(page.image, new RegExp(`^/api/books/${job.bookId}/pages/${index}/image`));
    }

    const stored = await pool.query(`SELECT pages FROM books WHERE id = $1`, [job.bookId]);
    for (const page of stored.rows[0].pages as Array<{ image: string; type?: string }>) {
      if (!page.image) {
        assert.ok(page.type === "front-matter" || page.type === "end");
        continue;
      }
      assert.doesNotMatch(page.image, /^data:image\//);
      assert.match(page.image, /^books\//);
    }

    const illustrated = book.pages.find((page) => page.image);
    assert.ok(illustrated?.image);
    const imageRes = await fetch(`${baseUrl}${illustrated.image}`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(imageRes.status, 200);
    assert.equal(imageRes.headers.get("content-type"), "image/png");
    assert.match(imageRes.headers.get("cache-control") || "", /private/);
    const bytes = Buffer.from(await imageRes.arrayBuffer());
    assert.ok(bytes.length > 0);

    const illustratedIndex = book.pages.findIndex((page) => page.image);
    const signedOut = await fetch(`${baseUrl}/api/books/${job.bookId}/pages/${illustratedIndex}/image`);
    assert.equal(signedOut.status, 401);

    const other = await registerUser(baseUrl, "job-other");
    const forbidden = await fetch(`${baseUrl}/api/books/${job.bookId}/pages/${illustratedIndex}/image`, {
      headers: { Cookie: other.cookie },
    });
    assert.equal(forbidden.status, 403);
  });

  test("GET /api/generation-jobs/:id enforces ownership and reports progress", async () => {
    const owner = await registerUser(baseUrl, "poll-owner");
    const other = await registerUser(baseUrl, "poll-other");

    const signedOut = await fetch(`${baseUrl}/api/generation-jobs/missing-job`);
    assert.equal(signedOut.status, 401);

    const missing = await fetch(`${baseUrl}/api/generation-jobs/00000000-0000-4000-8000-000000000000`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(missing.status, 404);

    const created = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ recipientName: "Riley", recipientAge: "5", bookLength: "Short Story" }),
    });
    assert.equal(created.status, 202);
    const { jobId } = await created.json() as { jobId: string };

    const forbidden = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, {
      headers: { Cookie: other.cookie },
    });
    assert.equal(forbidden.status, 403);

    const progressing = await waitForJob(
      baseUrl,
      owner.cookie,
      jobId,
      (job) => job.completedPages > 0 || job.status === "completed",
    );
    assert.ok(progressing.completedPages >= 0);
    assert.ok(["queued", "running", "completed"].includes(progressing.status));

    const finished = await waitForJob(baseUrl, owner.cookie, jobId, (job) => job.status === "completed");
    assert.equal(finished.completedPages, finished.totalPages);
    assert.equal(finished.failedPages, 0);
    assert.ok(finished.bookId);
  });

  test("legacy base64 book pages still render", async () => {
    const owner = await registerUser(baseUrl, "legacy-owner");
    const created = await fetch(`${baseUrl}/api/books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({
        title: "Legacy book",
        pages: [{ text: "Once upon a time", image: TINY_PNG }],
      }),
    });
    assert.equal(created.status, 201);
    const book = await created.json() as { id: string; pages: Array<{ image: string }> };
    assert.equal(book.pages[0].image, TINY_PNG);

    const loaded = await fetch(`${baseUrl}/api/books/${book.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const fetched = await loaded.json() as { pages: Array<{ image: string }> };
    assert.equal(fetched.pages[0].image, TINY_PNG);

    const imageRes = await fetch(`${baseUrl}/api/books/${book.id}/pages/0/image`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(imageRes.status, 200);
    assert.equal(imageRes.headers.get("content-type"), "image/png");
  });

  test("stale running jobs are marked failed on recovery", async () => {
    const owner = await registerUser(baseUrl, "stale-owner");
    const inserted = await pool.query(
      `INSERT INTO generation_jobs (
         user_id, status, total_pages, completed_pages, failed_pages, page_statuses, story_payload,
         started_at, heartbeat_at, updated_at
       ) VALUES (
         $1, 'running', 10, 2, 0, '[]'::jsonb, '{"recipientName":"Stale"}'::jsonb,
         NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes'
       ) RETURNING id`,
      [owner.user.id],
    );
    const jobId = inserted.rows[0].id as string;
    const recovered = await waitForJob(baseUrl, owner.cookie, jobId, (job) => job.status === "failed");
    assert.equal(recovered.status, "failed");
    assert.match(recovered.error, /interrupted/i);
  });
});

describe("generation job illustration retry", () => {
  let child: ChildProcess;
  let baseUrl = "";

  before(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    const started = await startServer({
      AI_MOCK_FAIL_PAGES: "4",
      AI_MOCK_FAIL_ONCE: "1",
    });
    child = started.child;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await stopServer(child);
  });

  test("partial illustration failure is recorded and retry succeeds", async () => {
    const owner = await registerUser(baseUrl, "retry-owner");
    const other = await registerUser(baseUrl, "retry-other");

    const created = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: owner.cookie },
      body: JSON.stringify({ recipientName: "Jamie", recipientAge: "5", bookLength: "Short Story" }),
    });
    assert.equal(created.status, 202);
    const { jobId } = await created.json() as { jobId: string };

    const failed = await waitForJob(baseUrl, owner.cookie, jobId, (job) => job.status === "failed");
    assert.ok(failed.failedPages >= 1);
    assert.ok(failed.bookId);
    assert.match(failed.error, /illustration/i);
    assert.doesNotMatch(failed.error || "", /stack|prompt|api[_-]?key/i);

    const bookRes = await fetch(`${baseUrl}/api/books/${failed.bookId}`, {
      headers: { Cookie: owner.cookie },
    });
    const book = await bookRes.json() as { pages: Array<{ image: string }> };
    assert.equal(book.pages[3].image, "");

    const stored = await pool.query(`SELECT pages FROM books WHERE id = $1`, [failed.bookId]);
    assert.equal(stored.rows[0].pages[3].image, "");
    assert.notEqual(stored.rows[0].pages[4].image, "");
    assert.doesNotMatch(stored.rows[0].pages[4].image, /^data:image\//);

    const signedOutRetry = await fetch(`${baseUrl}/api/generation-jobs/${jobId}/retry`, { method: "POST" });
    assert.equal(signedOutRetry.status, 401);

    const forbiddenRetry = await fetch(`${baseUrl}/api/generation-jobs/${jobId}/retry`, {
      method: "POST",
      headers: { Cookie: other.cookie },
    });
    assert.equal(forbiddenRetry.status, 403);

    const retry = await fetch(`${baseUrl}/api/generation-jobs/${jobId}/retry`, {
      method: "POST",
      headers: { Cookie: owner.cookie },
    });
    assert.equal(retry.status, 202);

    const completed = await waitForJob(baseUrl, owner.cookie, jobId, (job) => job.status === "completed" || job.status === "failed");
    assert.equal(completed.status, "completed");
    assert.equal(completed.failedPages, 0);
    assert.equal(completed.completedPages, completed.totalPages);

    const retriedBook = await fetch(`${baseUrl}/api/books/${completed.bookId}`, {
      headers: { Cookie: owner.cookie },
    });
    const retried = await retriedBook.json() as { pages: Array<{ image: string }> };
    assert.match(retried.pages[3].image, /^\/api\/books\//);
  });
});
