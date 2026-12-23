import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { getSessionCookieOptions, getSessionSecret } from "./auth";
import { shippingAddressFromSession } from "./stripe";
import { draftPatchSchema, bookPatchSchema, storyProfilePatchSchema } from "./validation";
import { pool } from "./db";
import type Stripe from "stripe";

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

after(async () => {
  await pool.end().catch(() => {});
});

describe("session secret and cookies", () => {
  test("production requires SESSION_SECRET", () => {
    assert.throws(
      () => getSessionSecret({ NODE_ENV: "production" }),
      /SESSION_SECRET must be set/,
    );
    assert.equal(
      getSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "prod-secret" }),
      "prod-secret",
    );
  });

  test("production cookies are httpOnly, lax, and secure", () => {
    const cookies = getSessionCookieOptions({ NODE_ENV: "production" });
    assert.equal(cookies.httpOnly, true);
    assert.equal(cookies.sameSite, "lax");
    assert.equal(cookies.secure, true);
  });
});

describe("zod write schemas reject mass assignment", () => {
  test("draft, book, and profile patches reject unexpected fields", () => {
    assert.equal(draftPatchSchema.safeParse({ title: "Safe", userId: "attacker" }).success, false);
    assert.equal(bookPatchSchema.safeParse({ title: "Safe", userId: "attacker", id: "x" }).success, false);
    assert.equal(storyProfilePatchSchema.safeParse({ name: "Ada", userId: "attacker" }).success, false);
  });
});

describe("stripe v22 shipping details", () => {
  test("reads collected_information.shipping_details", () => {
    const session = {
      collected_information: {
        shipping_details: {
          name: "Ken",
          address: {
            line1: "1 Market St",
            line2: null,
            city: "San Francisco",
            state: "CA",
            postal_code: "94105",
            country: "US",
          },
        },
      },
    } as unknown as Stripe.Checkout.Session;

    assert.deepEqual(shippingAddressFromSession(session), {
      name: "Ken",
      line1: "1 Market St",
      line2: "",
      city: "San Francisco",
      state: "CA",
      zip: "94105",
      country: "US",
    });
  });
});

describe("lazy AI client", () => {
  test("ai module loads without an OpenAI key when using Anthropic and Gemini", async () => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "-e", "await import('./server/ai.ts'); console.log('AI_MODULE_LOADED')"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          STORY_PROVIDER: "anthropic",
          IMAGE_PROVIDER: "gemini",
          AI_INTEGRATIONS_OPENAI_API_KEY: "",
          OPENAI_API_KEY: "",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    const code: number = await new Promise((resolve) => child.on("close", resolve));
    assert.equal(code, 0, output);
    assert.match(output, /AI_MODULE_LOADED/);
    assert.doesNotMatch(output, /Missing credentials/);
  });
});

describe("API hardening", () => {
  let child: ChildProcess;
  let baseUrl = "";
  let logs = "";

  before(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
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
        STORY_PROVIDER: "anthropic",
        IMAGE_PROVIDER: "gemini",
        AI_INTEGRATIONS_OPENAI_API_KEY: "",
        OPENAI_API_KEY: "",
        FREE_STORY_GENERATION_LIMIT: "0",
        FREE_BOOK_GENERATION_LIMIT: "0",
        FREE_ILLUSTRATION_LIMIT: "0",
        FREE_REGEN_LIMIT: "0",
        AI_RATE_LIMIT_PER_MINUTE: "20",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    child.stdout?.on("data", (chunk) => { logs += chunk.toString(); });
    child.stderr?.on("data", (chunk) => { logs += chunk.toString(); });
    await waitForServer(`${baseUrl}/api/auth/me`);
  });

  after(async () => {
    child?.kill("SIGTERM");
    await delay(200);
    if (child && !child.killed) child.kill("SIGKILL");
    await pool.end();
  });

  test("server starts without an OpenAI key when configured for Anthropic and Gemini", () => {
    assert.doesNotMatch(logs, /Missing credentials/);
    assert.match(logs, /serving on port/);
  });

  test("registration does not log verification tokens and API logs omit JSON bodies", async () => {
    const email = `owner-${Date.now()}@example.com`;
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Owner", password: "password123" }),
    });
    assert.equal(res.status, 201);
    const user = await res.json() as { id: string; email: string };
    assert.equal(user.email, email);

    await delay(100);
    assert.doesNotMatch(logs, /Email Verification/);
    assert.doesNotMatch(logs, /verify-email\?token=/);
    assert.doesNotMatch(logs, /"email":/);
    assert.match(logs, /POST \/api\/auth\/register 201 in \d+ms/);
  });

  test("write routes reject mass assignment and favorites/orders enforce ownership", async () => {
    const ownerEmail = `owner2-${Date.now()}@example.com`;
    const otherEmail = `other-${Date.now()}@example.com`;

    const ownerRegister = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ownerEmail, name: "Owner", password: "password123" }),
    });
    const ownerCookie = cookieHeader(ownerRegister);
    const owner = await ownerRegister.json() as { id: string };

    const otherRegister = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: otherEmail, name: "Other", password: "password123" }),
    });
    const otherCookie = cookieHeader(otherRegister);

    const massAssign = await fetch(`${baseUrl}/api/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ title: "Draft", userId: otherEmail }),
    });
    assert.equal(massAssign.status, 400);

    const draftRes = await fetch(`${baseUrl}/api/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ title: "Owner draft", selectedStyle: "claymation" }),
    });
    assert.equal(draftRes.status, 201);
    const draft = await draftRes.json() as { id: string; selectedStyle: string };
    assert.equal(draft.selectedStyle, "claymation");

    const patchMassAssign = await fetch(`${baseUrl}/api/drafts/${draft.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ title: "Hacked", userId: "someone-else" }),
    });
    assert.equal(patchMassAssign.status, 400);

    const bookRes = await fetch(`${baseUrl}/api/books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ title: "Owner book", recipientName: "Sam" }),
    });
    assert.equal(bookRes.status, 201);
    const book = await bookRes.json() as { id: string };

    const favRes = await fetch(`${baseUrl}/api/favorites`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ bookId: book.id }),
    });
    assert.equal(favRes.status, 201);
    const favorite = await favRes.json() as { id: string };

    const signedOutDelete = await fetch(`${baseUrl}/api/favorites/${favorite.id}`, { method: "DELETE" });
    assert.equal(signedOutDelete.status, 401);

    const crossUserDelete = await fetch(`${baseUrl}/api/favorites/${favorite.id}`, {
      method: "DELETE",
      headers: { Cookie: otherCookie },
    });
    assert.equal(crossUserDelete.status, 403);

    const ownerDelete = await fetch(`${baseUrl}/api/favorites/${favorite.id}`, {
      method: "DELETE",
      headers: { Cookie: ownerCookie },
    });
    assert.equal(ownerDelete.status, 200);

    const unknownFormat = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ bookId: book.id, format: "poster" }),
    });
    assert.equal(unknownFormat.status, 400);

    const foreignBookOrder = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: otherCookie },
      body: JSON.stringify({ bookId: book.id, format: "digital" }),
    });
    assert.equal(foreignBookOrder.status, 404);

    const pendingOrder = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: ownerCookie },
      body: JSON.stringify({ bookId: book.id, format: "digital" }),
    });
    assert.equal(pendingOrder.status, 201);

    const insightsRes = await fetch(`${baseUrl}/api/insights`, {
      headers: { Cookie: ownerCookie },
    });
    const insights = await insightsRes.json() as { totalSpent: number; totalOrders: number };
    assert.equal(insights.totalSpent, 0);
    assert.equal(insights.totalOrders, 0);
    assert.equal(owner.id.length > 0, true);
  });

  test("AI quota returns 429 before calling providers", async () => {
    const email = `quota-${Date.now()}@example.com`;
    const register = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Quota", password: "password123" }),
    });
    const cookie = cookieHeader(register);

    const story = await fetch(`${baseUrl}/api/generate/story`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ recipientName: "Sam", theme: "Adventure" }),
    });
    assert.equal(story.status, 429);
    const storyBody = await story.json() as { message: string };
    assert.match(storyBody.message, /limit reached/i);

    const illustration = await fetch(`${baseUrl}/api/generate/illustration`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ pageText: "Once upon a time" }),
    });
    assert.equal(illustration.status, 429);

    const book = await fetch(`${baseUrl}/api/generate/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ recipientName: "Sam", theme: "Adventure" }),
    });
    assert.equal(book.status, 429);

    const createdBook = await fetch(`${baseUrl}/api/books`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        title: "Quota book",
        pages: [{ text: "Once upon a time", image: "" }],
      }),
    });
    assert.equal(createdBook.status, 201);
    const created = await createdBook.json() as { id: string };
    const regen = await fetch(`${baseUrl}/api/books/${created.id}/regenerate-page`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ pageIndex: 0 }),
    });
    assert.equal(regen.status, 429);
  });

  test("GET /api/uploads/:id from PR #1 still requires auth and ownership", async () => {
    const ownerEmail = `upload-owner-${Date.now()}@example.com`;
    const otherEmail = `upload-other-${Date.now()}@example.com`;

    const ownerRegister = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ownerEmail, name: "Uploader", password: "password123" }),
    });
    const ownerCookie = cookieHeader(ownerRegister);

    const otherRegister = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: otherEmail, name: "Other", password: "password123" }),
    });
    const otherCookie = cookieHeader(otherRegister);

    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const form = new FormData();
    form.append("photos", new Blob([png], { type: "image/png" }), "ref.png");

    const uploadRes = await fetch(`${baseUrl}/api/uploads`, {
      method: "POST",
      headers: { Cookie: ownerCookie },
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const uploads = await uploadRes.json() as Array<{ id: string; path: string }>;
    assert.equal(uploads.length, 1);

    const unauth = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`);
    assert.equal(unauth.status, 401);

    const forbidden = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, {
      headers: { Cookie: otherCookie },
    });
    assert.equal(forbidden.status, 403);

    const ownerRead = await fetch(`${baseUrl}/api/uploads/${uploads[0].id}`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(ownerRead.status, 200);
    assert.equal(ownerRead.headers.get("content-type"), "image/png");
  });
});
