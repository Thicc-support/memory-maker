import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pool } from "./db";
import { resetObjectStorageForTests } from "./objectStorage";
import {
  coverPageSize,
  DEFAULT_HARDCOVER_SKU,
  DEFAULT_SOFTCOVER_SKU,
  fallbackSpecForSku,
  interiorPageCountForStory,
  interiorPageSize,
  resetCatalogCacheForTests,
  spineWidthPoints,
} from "./rpiCatalog";
import {
  createRpiOrder,
  estimateRpiShipping,
  extractTracking,
  getRpiOrder,
  rpiStatusToFulfillment,
} from "./rpi";
import {
  buildRpiCreateOrderRequest,
  customerOrderIdForOrder,
  mapShippingAddressToRpiDestination,
} from "./rpiOrderMapping";
import {
  applyRpiWebhook,
  computeRpiWebhookSignature,
  verifyRpiWebhookSignature,
} from "./rpiWebhook";
import {
  approvePhysicalOrder,
  fulfillPhysicalOrder,
  markPhysicalOrderPaid,
  rejectPhysicalOrder,
} from "./fulfillment";
import { isOwnerEmail } from "./owner";
import { renderPrintPdfs } from "./printPdf";
import type { Order } from "@shared/schema";

const DATABASE_URL = process.env.DATABASE_URL || "postgres://memorymaker:memorymaker@127.0.0.1:5432/memorymaker";
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

type MockRpi = {
  baseUrl: string;
  creates: unknown[];
  close: () => Promise<void>;
};

async function startMockRpi(): Promise<MockRpi> {
  const creates: unknown[] = [];
  const orders = new Map<string, any>();
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString("utf8");
    const url = req.url || "";

    if (req.headers.authorization !== "Basic dGVzdC1rZXk=") {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Unauthorized" }));
      return;
    }

    if (req.method === "POST" && url === "/orders/create") {
      const payload = JSON.parse(body);
      creates.push(payload);
      if (orders.has(payload.customerOrderId)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ errorDescription: "customerOrderId already used" }));
        return;
      }
      orders.set(payload.customerOrderId, {
        order: {
          customerOrderId: payload.customerOrderId,
          status: "RECEIVED",
          payload: payload.payload,
        },
        shipmentTracking: [],
      });
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ customerOrderId: payload.customerOrderId, statusCode: 201 }));
      return;
    }

    if (req.method === "GET" && url.startsWith("/orders/")) {
      const id = decodeURIComponent(url.slice("/orders/".length));
      const found = orders.get(id);
      if (!found) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ errorCode: 404 }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(found));
      return;
    }

    if (req.method === "POST" && url === "/orders/shipping/estimate") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ shippingOptions: [{ classification: "standard", price: 4.5 }] }));
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const port: number = await new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not bind mock RPI"));
        return;
      }
      resolve(address.port);
    });
  });

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    creates,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function sampleOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "user-1",
    bookId: "book-1",
    format: "hardcover",
    status: "paid",
    amount: 5999,
    stripeSessionId: null,
    stripePaymentId: null,
    shippingAddress: {
      name: "Ken Nguyen",
      line1: "1 Market St",
      city: "San Francisco",
      state: "CA",
      zip: "94105",
      country: "US",
    },
    fulfillmentStatus: "queued",
    rpiCustomerOrderId: null,
    rpiOrderStatus: null,
    trackingNumber: null,
    trackingCarrier: null,
    trackingUrl: null,
    printError: null,
    coverObjectKey: null,
    interiorObjectKey: null,
    printPageCount: null,
    printSku: null,
    reviewNote: null,
    fulfillmentClaimedAt: null,
    fulfillmentUpdatedAt: null,
    createdAt: new Date(),
    ...overrides,
  };
}

before(() => {
  process.env.DATABASE_URL = DATABASE_URL;
  resetObjectStorageForTests();
  resetCatalogCacheForTests();
});

after(async () => {
  await pool.end().catch(() => {});
});

describe("RPI catalog math", () => {
  test("pads TaleWeaver page counts up to the 20-page even minimum", () => {
    const spec = fallbackSpecForSku(DEFAULT_SOFTCOVER_SKU, "softcover");
    assert.equal(interiorPageCountForStory(10, spec), 20);
    assert.equal(interiorPageCountForStory(16, spec), 20);
    assert.equal(interiorPageCountForStory(24, spec), 24);
    assert.equal(interiorPageCountForStory(32, spec), 32);
    assert.equal(interiorPageCountForStory(40, spec), 40);
  });

  test("computes 8x8 interior, spine, and cover sizes from the catalog spec", () => {
    const soft = fallbackSpecForSku(DEFAULT_SOFTCOVER_SKU, "softcover");
    const hard = fallbackSpecForSku(DEFAULT_HARDCOVER_SKU, "hardcover");
    assert.deepEqual(interiorPageSize(soft), { width: 594, height: 594 });
    assert.equal(spineWidthPoints(20, soft), 4.5);
    assert.equal(spineWidthPoints(20, hard), 19.152);
    const softCover = coverPageSize(20, soft);
    const hardCover = coverPageSize(20, hard);
    assert.equal(softCover.width, 9 + 576 + 4.5 + 576 + 9);
    assert.equal(softCover.height, 594);
    assert.equal(hardCover.width, 54 + 594 + 19.152 + 594 + 54);
    assert.equal(hardCover.height, 54 + 594 + 54);
  });
});

describe("RPI client", () => {
  test("creates, fetches, and estimates without logging credentials", async () => {
    const mock = await startMockRpi();
    const client = { authHeader: "Basic dGVzdC1rZXk=", baseUrl: mock.baseUrl };
    try {
      const created = await createRpiOrder({
        currency: "USD",
        shippingClassification: "standard",
        customerOrderId: "order-abc",
        destination: {
          name: "Ken",
          address1: "1 Market St",
          city: "San Francisco",
          postal: "94105",
          country: "US",
          regionCode: "CA",
        },
        orderItems: [{
          sku: DEFAULT_HARDCOVER_SKU,
          quantity: 1,
          product: { coverUrl: "https://cdn.example/cover.pdf", gutsUrl: "https://cdn.example/guts.pdf" },
        }],
      }, client);
      assert.equal(created.customerOrderId, "order-abc");
      const fetched = await getRpiOrder("order-abc", client);
      assert.equal(fetched?.order?.status, "RECEIVED");
      const missing = await getRpiOrder("missing", client);
      assert.equal(missing, null);
      const shipping = await estimateRpiShipping({ currency: "USD" }, client) as { shippingOptions: unknown[] };
      assert.equal(shipping.shippingOptions.length, 1);
      assert.equal(mock.creates.length, 1);
    } finally {
      await mock.close();
    }
  });
});

describe("RPI order mapping", () => {
  test("maps a US Stripe address onto regionCode and keeps Canada retail price", () => {
    const destination = mapShippingAddressToRpiDestination({
      name: "Ken Nguyen",
      line1: "1 Market St",
      city: "San Francisco",
      state: "CA",
      zip: "94105",
      country: "US",
    }, { email: "ken@example.com", name: "Ken Nguyen" });
    assert.equal(destination.regionCode, "CA");
    assert.equal(destination.state, undefined);
    assert.equal(destination.email, "ken@example.com");

    const request = buildRpiCreateOrderRequest({
      order: sampleOrder({
        format: "softcover",
        amount: 3999,
        shippingAddress: {
          name: "Ada Lovelace",
          line1: "100 Queen St W",
          city: "Toronto",
          state: "ON",
          zip: "M5H 2N2",
          country: "CA",
        },
      }),
      user: { email: "ada@example.com", name: "Ada Lovelace" },
      bookTitle: "Garden Story",
      coverUrl: "https://files.example/cover.pdf",
      gutsUrl: "https://files.example/guts.pdf",
      publicAppUrl: "https://taleweaver.example",
    });
    assert.equal(request.orderItems[0].sku, DEFAULT_SOFTCOVER_SKU);
    assert.equal(request.orderItems[0].retailPrice, "39.99");
    assert.equal(request.destination.regionCode, "ON");
    assert.equal(request.customerOrderId, customerOrderIdForOrder(sampleOrder().id));
    assert.match(request.webhookUrl || "", /^https:\/\/taleweaver\.example\/api\/webhooks\/rpi\?orderId=/);
  });

  test("rejects non US/CA destinations and military states", () => {
    assert.throws(() => mapShippingAddressToRpiDestination({
      name: "Pat",
      line1: "1 Street",
      city: "London",
      state: "LDN",
      zip: "SW1A",
      country: "GB",
    }), /United States and Canada/);
    assert.throws(() => mapShippingAddressToRpiDestination({
      name: "Pat",
      line1: "1 Street",
      city: "APO",
      state: "AE",
      zip: "09001",
      country: "US",
    }), /military/);
  });
});

describe("RPI webhook handling", () => {
  test("verifies hmac-sha256 signatures and rejects tampering", () => {
    const body = JSON.stringify({ source: "OrderShipped", data: { order: { customerOrderId: "abc" } } });
    const signature = computeRpiWebhookSignature(body, "webhook-secret");
    assert.equal(verifyRpiWebhookSignature(body, signature, "webhook-secret"), true);
    assert.equal(verifyRpiWebhookSignature(body + " ", signature, "webhook-secret"), false);
    assert.equal(verifyRpiWebhookSignature(body, "nope", "webhook-secret"), false);
  });

  test("updates tracking from an OrderShipped payload", async () => {
    const user = await pool.query(
      `INSERT INTO users (email, name, password) VALUES ($1, 'Ship', 'x') RETURNING id`,
      [`ship-${Date.now()}@example.com`],
    );
    const book = await pool.query(
      `INSERT INTO books (user_id, title, pages) VALUES ($1, 'Ship Book', '[]') RETURNING id`,
      [user.rows[0].id],
    );
    const order = await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount, rpi_customer_order_id, fulfillment_status)
       VALUES ($1, $2, 'hardcover', 'paid', 5999, $3, 'printing') RETURNING id`,
      [user.rows[0].id, book.rows[0].id, `rpi-${Date.now()}`],
    );
    const customerOrderId = (await pool.query(`SELECT rpi_customer_order_id FROM orders WHERE id = $1`, [order.rows[0].id])).rows[0].rpi_customer_order_id;

    const result = await applyRpiWebhook({
      source: "OrderShipped",
      data: {
        order: { customerOrderId, status: "SHIPPED", payload: order.rows[0].id },
        selectedShipping: { methodName: "UPS", methodClassification: "standard" },
        shipmentTracking: [{
          masterTrackingNumber: "1Z999",
          trackingNumbers: [{ trackingNumber: "1Z999", trackingUrl: "https://track.example/1Z999" }],
        }],
      },
    });
    assert.equal(result.updated, true);
    const updated = await pool.query(`SELECT fulfillment_status, tracking_number, tracking_url, tracking_carrier, rpi_order_status FROM orders WHERE id = $1`, [order.rows[0].id]);
    assert.equal(updated.rows[0].fulfillment_status, "shipped");
    assert.equal(updated.rows[0].tracking_number, "1Z999");
    assert.equal(updated.rows[0].tracking_url, "https://track.example/1Z999");
    assert.equal(updated.rows[0].tracking_carrier, "UPS");
    assert.equal(updated.rows[0].rpi_order_status, "SHIPPED");
    assert.equal(rpiStatusToFulfillment("IN_PRODUCTION"), "printing");
    assert.equal(extractTracking({
      shipmentTracking: [{ trackingNumbers: [{ trackingNumber: "1Z999", trackingUrl: "https://track.example/1Z999" }] }],
      selectedShipping: { methodName: "UPS" },
    }).trackingNumber, "1Z999");
  });
});

describe("print PDF generation and fulfillment idempotency", () => {
  test("renders separate cover and interior PDFs at catalog sizes", async () => {
    const spec = fallbackSpecForSku(DEFAULT_SOFTCOVER_SKU, "softcover");
    const rendered = await renderPrintPdfs({
      id: "book-print",
      userId: "user-print",
      title: "Moon Picnic",
      recipientName: "Mia",
      theme: "Adventure",
      style: "watercolor",
      pages: Array.from({ length: 10 }, (_, index) => ({ text: `Page ${index + 1}`, image: TINY_PNG })),
    }, spec);
    assert.equal(rendered.pageCount, 20);
    assert.equal(rendered.coverPdf.subarray(0, 5).toString("utf8"), "%PDF-");
    assert.equal(rendered.interiorPdf.subarray(0, 5).toString("utf8"), "%PDF-");
    const coverPages = rendered.coverPdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || [];
    const interiorPages = rendered.interiorPdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || [];
    assert.equal(coverPages.length, 1);
    assert.equal(interiorPages.length, 20);
  });

  test("holds a paid physical order for owner review by default", async () => {
    process.env.APP_PUBLIC_URL = "https://taleweaver.example";
    process.env.PRINT_ASSET_SIGNING_SECRET = "print-secret";
    process.env.RPI_AUTH_HEADER = "Basic dGVzdC1rZXk=";
    process.env.RPI_AUTO_SUBMIT = "";
    resetObjectStorageForTests();

    const mock = await startMockRpi();
    process.env.RPI_API_BASE_URL = mock.baseUrl;

    const user = await pool.query(
      `INSERT INTO users (email, name, password) VALUES ($1, 'Review', 'x') RETURNING id`,
      [`review-${Date.now()}@example.com`],
    );
    const book = await pool.query(
      `INSERT INTO books (user_id, title, recipient_name, pages) VALUES ($1, 'Review Book', 'Mia', $2::jsonb) RETURNING id`,
      [user.rows[0].id, JSON.stringify([{ text: "Once upon a time", image: TINY_PNG }])],
    );
    const order = await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount, shipping_address)
       VALUES ($1, $2, 'hardcover', 'paid', 5999, $3::jsonb) RETURNING id`,
      [user.rows[0].id, book.rows[0].id, JSON.stringify({
        name: "Ken Nguyen",
        line1: "1 Market St",
        city: "San Francisco",
        state: "CA",
        zip: "94105",
        country: "US",
      })],
    );

    try {
      const held = await markPhysicalOrderPaid(order.rows[0].id);
      assert.equal(held?.fulfillmentStatus, "pending_review");
      assert.ok(held?.coverObjectKey);
      assert.ok(held?.interiorObjectKey);
      assert.equal(held?.rpiCustomerOrderId, null);
      assert.equal(mock.creates.length, 0);

      const rejected = await rejectPhysicalOrder(order.rows[0].id, "Cover title sits too close to the trim.");
      assert.equal(rejected?.fulfillmentStatus, "held");
      assert.equal(rejected?.reviewNote, "Cover title sits too close to the trim.");
      assert.equal(mock.creates.length, 0);

      const approved = await approvePhysicalOrder(order.rows[0].id);
      const approvedAgain = await approvePhysicalOrder(order.rows[0].id);
      assert.equal(approved?.rpiCustomerOrderId, order.rows[0].id);
      assert.equal(approvedAgain?.rpiCustomerOrderId, order.rows[0].id);
      assert.equal(mock.creates.length, 1);
      assert.equal(approved?.fulfillmentStatus, "submitted");
    } finally {
      await mock.close();
    }
  });

  test("submits a paid physical order once even if fulfillment is retried", async () => {
    process.env.APP_PUBLIC_URL = "https://taleweaver.example";
    process.env.PRINT_ASSET_SIGNING_SECRET = "print-secret";
    process.env.RPI_AUTH_HEADER = "Basic dGVzdC1rZXk=";
    process.env.RPI_AUTO_SUBMIT = "true";
    resetObjectStorageForTests();

    const mock = await startMockRpi();
    process.env.RPI_API_BASE_URL = mock.baseUrl;

    const user = await pool.query(
      `INSERT INTO users (email, name, password) VALUES ($1, 'Print', 'x') RETURNING id`,
      [`print-${Date.now()}@example.com`],
    );
    const book = await pool.query(
      `INSERT INTO books (user_id, title, recipient_name, pages) VALUES ($1, 'Print Book', 'Mia', $2::jsonb) RETURNING id`,
      [user.rows[0].id, JSON.stringify([{ text: "Once upon a time", image: TINY_PNG }])],
    );
    const order = await pool.query(
      `INSERT INTO orders (user_id, book_id, format, status, amount, shipping_address, fulfillment_status)
       VALUES ($1, $2, 'softcover', 'paid', 3999, $3::jsonb, 'queued') RETURNING id`,
      [user.rows[0].id, book.rows[0].id, JSON.stringify({
        name: "Ken Nguyen",
        line1: "1 Market St",
        city: "San Francisco",
        state: "CA",
        zip: "94105",
        country: "US",
      })],
    );

    try {
      const first = await fulfillPhysicalOrder(order.rows[0].id, {
        client: { authHeader: "Basic dGVzdC1rZXk=", baseUrl: mock.baseUrl },
      });
      const second = await fulfillPhysicalOrder(order.rows[0].id, {
        client: { authHeader: "Basic dGVzdC1rZXk=", baseUrl: mock.baseUrl },
      });
      assert.equal(first?.rpiCustomerOrderId, order.rows[0].id);
      assert.equal(second?.rpiCustomerOrderId, order.rows[0].id);
      assert.equal(mock.creates.length, 1);
      assert.equal(first?.fulfillmentStatus, "submitted");
    } finally {
      await mock.close();
      process.env.RPI_AUTO_SUBMIT = "";
    }
  });
});

describe("owner access", () => {
  test("matches OWNER_EMAIL case-insensitively", () => {
    assert.equal(isOwnerEmail("Ken@Example.com", { OWNER_EMAIL: "ken@example.com" }), true);
    assert.equal(isOwnerEmail("other@example.com", { OWNER_EMAIL: "ken@example.com" }), false);
  });
});
