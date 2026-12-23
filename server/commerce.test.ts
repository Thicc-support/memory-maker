import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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
      assert.match(book.about, /Mom|Dad|Grandpa|Uncle/i);
      assert.match(book.subject, /Mom|Dad|Grandpa|Uncle/i);
      assert.doesNotMatch(`${book.title} ${book.about} ${book.summary} ${book.subject}`, /skydiv|parachute|Biscuit|Super Leo|first day of school/i);
    }
    assert.deepEqual(EXAMPLE_BOOKS.map((book) => book.slug), [
      "my-mom-the-hero",
      "grandpas-garden-stories",
      "moms-and-dads-pine-lake-tradition",
      "uncle-rays-taco-truck",
      "my-dad-the-firefighter",
    ]);
    assert.deepEqual(EXAMPLE_BOOKS.map((book) => book.style), [
      "animated-movie",
      "classic-watercolor",
      "hand-painted-anime",
      "crayon-pencil",
      "comic-book-hero",
    ]);
    assert.deepEqual(EXAMPLE_BOOKS.filter((book) => book.featured).map((book) => book.slug), [
      "my-mom-the-hero",
      "grandpas-garden-stories",
      "moms-and-dads-pine-lake-tradition",
      "uncle-rays-taco-truck",
    ]);
    const hero = EXAMPLE_BOOKS.find((book) => book.slug === "my-mom-the-hero");
    assert.equal(hero?.placeholderArt, false);
    assert.ok(hero?.pages.some((page) => page.image.endsWith(".jpg")));
    assert.ok(EXAMPLE_BOOKS.some((book) => book.pages.some((page) => page.caption === "Best day ever!")));
    for (const book of EXAMPLE_BOOKS) {
      assert.match(book.dedication, /so you can read about/);
      for (const page of book.pages) {
        if (!page.image) continue;
        assert.equal(fs.existsSync(path.join(process.cwd(), "client/public", page.image.replace(/^\//, ""))), true, `${page.image} is missing`);
      }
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

  test("public pricing endpoint returns config prices and print timing", async () => {
    const res = await fetch(`${baseUrl}/api/pricing`);
    assert.equal(res.status, 200);
    const body = await res.json() as { digital: number; softcover: number; hardcover: number; extraCopyDiscountPercent: number; printTiming: string };
    assert.equal(body.digital, 1999);
    assert.equal(body.softcover, 3999);
    assert.equal(body.hardcover, 5999);
    assert.equal(body.extraCopyDiscountPercent, 25);
    assert.match(body.printTiming, /4 business days/);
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

  test("saved photos stay private, survive generation, and can be deleted", async () => {
    const email = `saved-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Saved", password: "password123" }),
    });
    const cookie = cookieHeader(registered);
    const form = new FormData();
    form.append("retention", "save");
    form.append("personLabel", "Grandpa Luis");
    form.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "ref.png");
    const uploaded = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: form });
    assert.equal(uploaded.status, 201);
    const uploads = await uploaded.json() as Array<{ id: string; retention: string; consentAt: string; path: string }>;
    assert.equal(uploads[0].retention, "save");
    assert.ok(uploads[0].consentAt);

    const generated = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        recipientName: "Noah",
        recipientAge: "5",
        bookLength: "24 pages",
        photos: [`/api/uploads/${uploads[0].id}`],
      }),
    });
    const { jobId } = await generated.json() as { jobId: string };
    const start = Date.now();
    let status = "";
    while (Date.now() - start < 20000) {
      const job = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, { headers: { Cookie: cookie } });
      status = (await job.json() as { status: string }).status;
      if (status === "completed" || status === "failed") break;
      await delay(250);
    }
    assert.equal(status, "completed");
    const finished = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, { headers: { Cookie: cookie } });
    const finishedJob = await finished.json() as { bookId: string };
    const savedBook = await fetch(`${baseUrl}/api/books/${finishedJob.bookId}`, { headers: { Cookie: cookie } });
    const savedBookBody = await savedBook.json() as { castUploadIds?: string[] };
    assert.deepEqual(savedBookBody.castUploadIds, [uploads[0].id]);

    const listed = await fetch(`${baseUrl}/api/saved-photos`, { headers: { Cookie: cookie } });
    const saved = await listed.json() as Array<{ id: string; image: string; personLabel: string }>;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].personLabel, "Grandpa Luis");
    assert.match(saved[0].image, /sig=/);

    const signed = await fetch(`${baseUrl}${saved[0].image}`);
    assert.equal(signed.status, 200);
    const unsigned = await fetch(`${baseUrl}/api/saved-photos/${uploads[0].id}/image`);
    assert.equal(unsigned.status, 403);

    const other = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `other-${Date.now()}@example.com`, name: "Other", password: "password123" }),
    });
    const otherCookie = cookieHeader(other);
    const otherList = await fetch(`${baseUrl}/api/saved-photos`, { headers: { Cookie: otherCookie } });
    assert.deepEqual(await otherList.json(), []);
    const stolen = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, { headers: { Cookie: otherCookie } });
    assert.equal(stolen.status, 403);

    const adminDenied = await fetch(`${baseUrl}/api/admin/books`, { headers: { Cookie: cookie } });
    assert.equal(adminDenied.status, 403);

    const removed = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, { method: "DELETE", headers: { Cookie: cookie } });
    assert.equal(removed.status, 200);
    const afterDelete = await fetch(`${baseUrl}/api/saved-photos`, { headers: { Cookie: cookie } });
    assert.deepEqual(await afterDelete.json(), []);
  });

  test("a second consume call cannot delete the same photo twice", async () => {
    const { consumeReferenceImages } = await import("./uploads");
    const { storage } = await import("./storage");
    const email = `race-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Race", password: "password123" }),
    });
    const user = await registered.json() as { id: string };
    const cookie = cookieHeader(registered);
    const form = new FormData();
    form.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "ref.png");
    const uploaded = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: form });
    const uploads = await uploaded.json() as Array<{ id: string }>;
    const [first, second] = await Promise.all([
      consumeReferenceImages(storage, [uploads[0].id], user.id),
      consumeReferenceImages(storage, [uploads[0].id], user.id),
    ]);
    assert.equal(first.length + second.length, 1);
    const missing = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, { headers: { Cookie: cookie } });
    assert.equal(missing.status, 404);
  });

  test("a mixed cast keeps saved people and deletes only new delete-choice photos", async () => {
    const email = `cast-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Cast", password: "password123" }),
    });
    const cookie = cookieHeader(registered);

    const savedForm = new FormData();
    savedForm.append("retention", "save");
    savedForm.append("personLabel", "Dad");
    savedForm.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "dad.png");
    const savedUpload = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: savedForm });
    const saved = await savedUpload.json() as Array<{ id: string }>;

    const newForm = new FormData();
    newForm.append("retention", "delete");
    newForm.append("personLabel", "Grandma");
    newForm.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "grandma.png");
    const newUpload = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: newForm });
    const created = await newUpload.json() as Array<{ id: string }>;

    const generated = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        recipientName: "Mia",
        recipientAge: "5",
        bookLength: "24 pages",
        photos: [`/api/uploads/${saved[0].id}`, `/api/uploads/${created[0].id}`],
        cast: [
          { uploadId: saved[0].id, name: "Dad", role: "teacher" },
          { uploadId: created[0].id, name: "Grandma", role: "grandmother" },
        ],
      }),
    });
    assert.equal(generated.status, 202);
    const { jobId } = await generated.json() as { jobId: string };
    const start = Date.now();
    let job: { status: string; bookId?: string } = { status: "" };
    while (Date.now() - start < 20000) {
      const res = await fetch(`${baseUrl}/api/generation-jobs/${jobId}`, { headers: { Cookie: cookie } });
      job = await res.json() as { status: string; bookId?: string };
      if (job.status === "completed" || job.status === "failed") break;
      await delay(250);
    }
    assert.equal(job.status, "completed");
    const book = await fetch(`${baseUrl}/api/books/${job.bookId}`, { headers: { Cookie: cookie } });
    const bookBody = await book.json() as { castUploadIds?: string[] };
    assert.deepEqual(bookBody.castUploadIds, [saved[0].id, created[0].id]);
    const savedStillThere = await fetch(`${baseUrl}/api/uploads/${saved[0].id}`, { headers: { Cookie: cookie } });
    assert.equal(savedStillThere.status, 200);
    const deleted = await fetch(`${baseUrl}/api/uploads/${created[0].id}`, { headers: { Cookie: cookie } });
    assert.equal(deleted.status, 404);
  });

  test("deleting an account removes saved photos", async () => {
    const email = `gone-${Date.now()}@example.com`;
    const registered = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Gone", password: "password123" }),
    });
    const cookie = cookieHeader(registered);
    const form = new FormData();
    form.append("retention", "save");
    form.append("personLabel", "Aunt May");
    form.append("photos", new Blob([TINY_PNG], { type: "image/png" }), "ref.png");
    const uploaded = await fetch(`${baseUrl}/api/uploads`, { method: "POST", headers: { Cookie: cookie }, body: form });
    const uploads = await uploaded.json() as Array<{ id: string }>;
    const deleted = await fetch(`${baseUrl}/api/account`, { method: "DELETE", headers: { Cookie: cookie } });
    assert.equal(deleted.status, 200);
    const row = await pool.query(`SELECT id FROM uploads WHERE id = $1`, [uploads[0].id]);
    assert.equal(row.rowCount, 0);
  });
});
