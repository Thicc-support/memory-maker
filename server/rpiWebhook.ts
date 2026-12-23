import { createHmac, timingSafeEqual } from "crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { storage } from "./storage";
import { extractTracking, rpiStatusToFulfillment, type RpiOrderFullResponse } from "./rpi";

export const RPI_WEBHOOK_HEADER = "x-rpi-printapi-hmac-sha256";

export function computeRpiWebhookSignature(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
}

export function verifyRpiWebhookSignature(rawBody: string, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = computeRpiWebhookSignature(rawBody, secret);
  const actual = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length) return false;
  return timingSafeEqual(actual, wanted);
}

export type RpiWebhookPayload = {
  source?: string;
  time?: string;
  data?: RpiOrderFullResponse;
};

export async function applyRpiWebhook(payload: RpiWebhookPayload): Promise<{ updated: boolean; orderId?: string }> {
  const customerOrderId = payload.data?.order?.customerOrderId;
  const taleweaverOrderId = payload.data?.order?.payload;
  const order = (customerOrderId ? await storage.getOrderByRpiCustomerOrderId(customerOrderId) : undefined)
    || (taleweaverOrderId ? await storage.getOrder(taleweaverOrderId) : undefined)
    || (customerOrderId ? await storage.getOrder(customerOrderId) : undefined);
  if (!order) return { updated: false };

  const rpiStatus = payload.data?.order?.status || order.rpiOrderStatus;
  const tracking = extractTracking(payload.data);
  const failedMessage = payload.data?.validations?.find((item) => item.fatalError)?.humanReadableString
    || payload.data?.validations?.[0]?.humanReadableString
    || null;
  const fulfillmentStatus = rpiStatusToFulfillment(rpiStatus);

  await storage.updateOrder(order.id, {
    rpiCustomerOrderId: customerOrderId || order.rpiCustomerOrderId,
    rpiOrderStatus: rpiStatus || null,
    fulfillmentStatus,
    trackingNumber: tracking.trackingNumber || order.trackingNumber,
    trackingUrl: tracking.trackingUrl || order.trackingUrl,
    trackingCarrier: tracking.trackingCarrier || order.trackingCarrier,
    printError: fulfillmentStatus === "failed" ? (failedMessage || order.printError) : order.printError,
    fulfillmentUpdatedAt: new Date(),
  });
  return { updated: true, orderId: order.id };
}

export function registerRpiWebhook(app: Express) {
  app.post(
    "/api/webhooks/rpi",
    express.raw({ type: "application/json" }),
    async (req: Request, res: Response) => {
      const secret = process.env.RPI_WEBHOOK_SECRET?.trim();
      if (!secret) {
        console.error("RPI_WEBHOOK_SECRET not configured; rejecting webhook.");
        return res.status(503).send("Webhook secret not configured");
      }
      const signature = req.headers[RPI_WEBHOOK_HEADER] as string | undefined;
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "");
      if (!verifyRpiWebhookSignature(rawBody, signature, secret)) {
        return res.status(400).send("Invalid webhook signature");
      }

      let payload: RpiWebhookPayload;
      try {
        payload = JSON.parse(rawBody) as RpiWebhookPayload;
      } catch {
        return res.status(400).send("Invalid webhook JSON");
      }

      try {
        await applyRpiWebhook(payload);
      } catch (err) {
        console.error("RPI webhook handler error:", err);
        return res.status(500).send("Webhook handler failed");
      }
      return res.status(200).json({ received: true });
    },
  );
}
