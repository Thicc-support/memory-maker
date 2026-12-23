import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pool } from "./db";
import { persistGeneratedIllustration } from "./bookImages";
import {
  canDownloadBookPdf,
  loadPdfPageImage,
  renderBookPdf,
  sanitizePdfFilename,
} from "./pdfExport";
import { resetObjectStorageForTests } from "./objectStorage";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://memorymaker:memorymaker@127.0.0.1:5432/memorymaker";
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const TINY_PNG_BYTES = Buffer.from(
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

async function startServer() {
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
      OBJECT_STORAGE_BUCKET: "",
      OBJECT_STORAGE_ACCESS_KEY_ID: "",
      OBJECT_STORAGE_SECRET_ACCESS_KEY: "",
      OBJECT_STORAGE_ENDPOINT: "",
      OBJECT_STORAGE_REGION: "",
      OBJECT_STORAGE_PUBLIC_BASE_URL: "",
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

async function createBook(
  baseUrl: string,
  cookie: string,
  body: Record<string, unknown>,
) {
  const res = await fetch(`${baseUrl}/api/books`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 201);
  return res.json() as Promise<{ id: string; title: string; canDownloadPdf?: boolean }>;
}

async function insertOrder(options: {
  userId: string;
  bookId: string;
  format: string;
  status: string;
}) {
  const inserted = await pool.query(
    `INSERT INTO orders (user_id, book_id, format, status, amount)
     VALUES ($1, $2, $3, $4, 1999)
     RETURNING id`,
    [options.userId, options.bookId, options.format, options.status],
  );
  return inserted.rows[0].id as string;
}

function countPdfPages(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
}

function assertPdfResponse(res: Response, body: Buffer) {
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.match(res.headers.get("cache-control") || "", /private/);
  assert.match(res.headers.get("content-disposition") || "", /attachment;/);
  assert.ok(body.length > 100);
  assert.equal(body.subarray(0, 5).toString("utf8"), "%PDF-");
}

before(() => {
  process.env.DATABASE_URL = DATABASE_URL;
  resetObjectStorageForTests();
});

after(async () => {
  await pool.end().catch(() => {});
});

describe("PDF helpers", () => {
  test("sanitizes download filenames", () => {
    assert.equal(sanitizePdfFilename("Dad's Career!", "abc-123"), "Dad-s-Career.pdf");
    assert.equal(sanitizePdfFilename("  ", "book-id-99"), "book-bookid99.pdf");
    assert.equal(sanitizePdfFilename("../../etc/passwd", "xyz"), "etc-passwd.pdf");
    assert.doesNotMatch(sanitizePdfFilename('a"b\\c', "id"), /["\\/]/);
  });

  test("legacy data URLs and owned object keys load, remote URLs do not", async () => {
    const dataImage = await loadPdfPageImage({
      userId: "user-1",
      bookId: "book-1",
      pageIndex: 0,
      image: TINY_PNG,
    });
    assert.ok(dataImage);
    assert.equal(dataImage.subarray(0, 8).equals(TINY_PNG_BYTES.subarray(0, 8)), true);

    const remote = await loadPdfPageImage({
      userId: "user-1",
      bookId: "book-1",
      pageIndex: 0,
      image: "https://evil.example/secret.png",
    });
    assert.equal(remote, null);

    const foreignKey = await loadPdfPageImage({
      userId: "user-1",
      bookId: "book-1",
      pageIndex: 0,
      image: "books/other-user/book-1/page-0.png",
    });
    assert.equal(foreignKey, null);

    const exampleImage = await loadPdfPageImage({
      userId: "examples",
      bookId: "example-my-mom-the-hero",
      pageIndex: 0,
      image: "/examples/my-mom-the-hero/page-01.jpg",
    });
    assert.ok(exampleImage && exampleImage.length > 1000);
  });

  test("renders object-storage images, legacy data URLs, and missing-image fallbacks", async () => {
    const userId = "pdf-unit-user";
    const bookId = "pdf-unit-book";
    const storedKey = await persistGeneratedIllustration({
      userId,
      bookId,
      pageIndex: 0,
      imageResult: TINY_PNG,
    });

    const storedPdf = await renderBookPdf({
      id: bookId,
      userId,
      title: "Stored Images",
      recipientName: "Sam",
      theme: "Adventure",
      style: "whimsical",
      pages: [{ text: "A stored illustration.", image: storedKey }],
    });
    assert.equal(storedPdf.subarray(0, 5).toString("utf8"), "%PDF-");
    assert.ok(storedPdf.length > 200);
    assert.equal(countPdfPages(storedPdf), 2);

    const legacyPdf = await renderBookPdf({
      id: bookId,
      userId,
      title: "Legacy Images",
      recipientName: "Sam",
      theme: "Adventure",
      style: "classic",
      pages: [{ text: "A legacy illustration.", image: TINY_PNG }],
    });
    assert.equal(legacyPdf.subarray(0, 5).toString("utf8"), "%PDF-");

    const missingPdf = await renderBookPdf({
      id: bookId,
      userId,
      title: "Missing Images",
      recipientName: null,
      theme: null,
      style: null,
      pages: [
        { text: "This page has no illustration.", image: "" },
        { text: "This page points at a missing object.", image: `books/${userId}/${bookId}/page-9.png` },
      ],
    });
    assert.equal(missingPdf.subarray(0, 5).toString("utf8"), "%PDF-");
    assert.ok(missingPdf.length > 200);
    assert.equal(countPdfPages(missingPdf), 3);
  });
});

describe("PDF download API", () => {
  let child: ChildProcess;
  let baseUrl = "";
  let getLogs: () => string = () => "";

  before(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    const started = await startServer();
    child = started.child;
    baseUrl = started.baseUrl;
    getLogs = started.getLogs;
  });

  after(async () => {
    await stopServer(child);
  });

  test("gates PDF download by auth, ownership, and paid digital orders", async () => {
    const owner = await registerUser(baseUrl, "pdf-owner");
    const other = await registerUser(baseUrl, "pdf-other");
    const book = await createBook(baseUrl, owner.cookie, {
      title: "Owner PDF Book",
      recipientName: "Mia",
      pages: [{ text: "Once upon a time", image: TINY_PNG }],
    });

    const unpaidBook = await fetch(`${baseUrl}/api/books/${book.id}`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(unpaidBook.status, 200);
    const unpaidPayload = await unpaidBook.json() as { canDownloadPdf: boolean; hasPaidDigitalOrder: boolean };
    assert.equal(unpaidPayload.canDownloadPdf, false);
    assert.equal(unpaidPayload.hasPaidDigitalOrder, false);

    const signedOut = await fetch(`${baseUrl}/api/books/${book.id}/pdf`);
    assert.equal(signedOut.status, 401);

    const missing = await fetch(`${baseUrl}/api/books/00000000-0000-4000-8000-000000000000/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(missing.status, 404);

    const nonOwner = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: other.cookie },
    });
    assert.equal(nonOwner.status, 404);
    const nonOwnerBody = await nonOwner.json() as { message: string };
    assert.equal(nonOwnerBody.message, "Book not found");

    const unpaid = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(unpaid.status, 403);
    const unpaidBody = await unpaid.json() as { message: string };
    assert.match(unpaidBody.message, /checkout/i);

    await insertOrder({ userId: owner.user.id, bookId: book.id, format: "digital", status: "pending" });
    const pending = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(pending.status, 403);

    await insertOrder({ userId: owner.user.id, bookId: book.id, format: "hardcover", status: "paid" });
    const printOnly = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(printOnly.status, 403);

    await pool.query(
      `UPDATE users SET subscription_status = 'active', subscription_tier = 'storyteller' WHERE id = $1`,
      [owner.user.id],
    );
    const subscribed = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    assert.equal(subscribed.status, 403);
    assert.equal(await canDownloadBookPdf(owner.user.id, book.id), false);

    await insertOrder({ userId: owner.user.id, bookId: book.id, format: "digital", status: "paid" });
    const entitledBook = await fetch(`${baseUrl}/api/books/${book.id}`, {
      headers: { Cookie: owner.cookie },
    });
    const entitledPayload = await entitledBook.json() as { canDownloadPdf: boolean; hasPaidDigitalOrder: boolean };
    assert.equal(entitledPayload.canDownloadPdf, true);
    assert.equal(entitledPayload.hasPaidDigitalOrder, true);

    const download = await fetch(`${baseUrl}/api/books/${book.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    const pdf = Buffer.from(await download.arrayBuffer());
    assertPdfResponse(download, pdf);
    assert.match(download.headers.get("content-disposition") || "", /filename="Owner-PDF-Book.pdf"/);

    await delay(50);
    const logs = getLogs();
    assert.doesNotMatch(logs, /Once upon a time/);
    assert.doesNotMatch(logs, /iVBORw0KGgo/);
  });

  test("paid digital owners can download PDFs for object-storage and missing-image books", async () => {
    const owner = await registerUser(baseUrl, "pdf-storage");
    const storedKey = await persistGeneratedIllustration({
      userId: owner.user.id,
      bookId: "pending-book-id",
      pageIndex: 0,
      imageResult: TINY_PNG,
    });

    const created = await createBook(baseUrl, owner.cookie, {
      title: 'Weird "Title"/Name',
      pages: [
        { text: "Stored page", image: storedKey },
        { text: "Missing page", image: "" },
      ],
    });

    // Re-store under the real book id so the owned-key check succeeds.
    const realKey = await persistGeneratedIllustration({
      userId: owner.user.id,
      bookId: created.id,
      pageIndex: 0,
      imageResult: TINY_PNG,
    });
    await pool.query(
      `UPDATE books SET pages = $1::jsonb WHERE id = $2`,
      [JSON.stringify([
        { text: "Stored page", image: realKey },
        { text: "Missing page", image: "" },
      ]), created.id],
    );

    await insertOrder({ userId: owner.user.id, bookId: created.id, format: "digital", status: "paid" });
    const download = await fetch(`${baseUrl}/api/books/${created.id}/pdf`, {
      headers: { Cookie: owner.cookie },
    });
    const pdf = Buffer.from(await download.arrayBuffer());
    assertPdfResponse(download, pdf);
    assert.match(download.headers.get("content-disposition") || "", /filename="Weird-Title-Name.pdf"/);
  });
});
