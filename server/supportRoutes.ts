import type { Express, Request, Response } from "express";
import multer from "multer";
import { storage } from "./storage";
import { requireAdmin } from "./adminRoutes";
import { ensureSupportSchema } from "./ensureSchema";
import {
  handleCustomerSupportMessage,
  inboundWebhookAuthorized,
  parseInboundSupportEmail,
  sendOwnerSupportReply,
} from "./supportService";
import {
  countNeedsYouThreads,
  getSupportSettings,
  getSupportThread,
  listSupportDecisions,
  listSupportMessages,
  listSupportThreadsByStatus,
  listSupportThreadsForUser,
  updateSupportSettings,
  updateSupportThread,
} from "./supportStore";
import { SUPPORT_CATEGORIES } from "@shared/support-kb";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1_000_000 } });
const hits = new Map<string, number[]>();

function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function rateLimited(key: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (hits.get(key) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= 8) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

function clientKey(req: Request): string {
  return `${req.ip || "unknown"}:${req.user?.id || "guest"}`;
}

async function presentThread(threadId: string, includeAudit: boolean) {
  const thread = await getSupportThread(threadId);
  if (!thread) return null;
  const [messages, decisions] = await Promise.all([
    listSupportMessages(threadId),
    includeAudit ? listSupportDecisions(threadId) : Promise.resolve([]),
  ]);
  return { ...thread, messages, decisions };
}

export function registerSupportRoutes(app: Express) {
  app.post("/api/support/contact", async (req: Request, res: Response) => {
    try {
      await ensureSupportSchema();
      if (rateLimited(clientKey(req))) {
        return res.status(429).json({ message: "Please wait before sending another support message." });
      }
      const body = req.body || {};
      const message = String(body.message || "").trim();
      const subject = String(body.subject || "Need help").trim().slice(0, 200);
      const signedIn = req.isAuthenticated?.() ? req.user : null;
      const email = String(signedIn?.email || body.email || "").trim().toLowerCase();
      const name = String(signedIn?.name || body.name || "").trim();
      if (!email || !message) {
        return res.status(400).json({ message: "Email and message are required." });
      }
      let orderId = typeof body.orderId === "string" ? body.orderId : null;
      if (orderId) {
        const order = await storage.getOrder(orderId);
        if (!order || (signedIn && order.userId !== signedIn.id)) orderId = null;
      }
      const result = await handleCustomerSupportMessage({
        userId: signedIn?.id || null,
        orderId,
        customerEmail: email,
        customerName: name,
        subject,
        body: message.slice(0, 8000),
      });
      res.status(201).json({
        threadId: result.thread.id,
        autoSent: result.autoSent,
        status: result.thread.status,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: "Could not send the support message." });
    }
  });

  app.get("/api/support/threads", async (req: Request, res: Response) => {
    if (!req.isAuthenticated?.() || !req.user) return res.status(401).json({ message: "Not authenticated" });
    await ensureSupportSchema();
    const threads = await listSupportThreadsForUser(req.user.id);
    res.json({ threads });
  });

  app.get("/api/support/threads/:id", async (req: Request, res: Response) => {
    if (!req.isAuthenticated?.() || !req.user) return res.status(401).json({ message: "Not authenticated" });
    const thread = await presentThread(routeParam(req, "id"), false);
    if (!thread || thread.userId !== req.user.id) return res.status(404).json({ message: "Thread not found" });
    res.json(thread);
  });

  app.post("/api/support/threads/:id/messages", async (req: Request, res: Response) => {
    if (!req.isAuthenticated?.() || !req.user) return res.status(401).json({ message: "Not authenticated" });
    if (rateLimited(clientKey(req))) {
      return res.status(429).json({ message: "Please wait before sending another support message." });
    }
    const thread = await getSupportThread(routeParam(req, "id"));
    if (!thread || thread.userId !== req.user.id) return res.status(404).json({ message: "Thread not found" });
    const message = String(req.body?.message || "").trim();
    if (!message) return res.status(400).json({ message: "Message is required." });
    const result = await handleCustomerSupportMessage({
      thread,
      userId: req.user.id,
      orderId: thread.orderId,
      customerEmail: thread.customerEmail,
      customerName: thread.customerName,
      subject: thread.subject,
      body: message.slice(0, 8000),
    });
    res.json({ threadId: result.thread.id, autoSent: result.autoSent, status: result.thread.status });
  });

  app.post("/api/webhooks/support/inbound", upload.none(), async (req: Request, res: Response) => {
    const header = req.header("x-support-inbound-secret") || undefined;
    if (!inboundWebhookAuthorized(header, req.query.secret)) {
      return res.status(401).json({ message: "Invalid inbound support secret" });
    }
    await ensureSupportSchema();
    const parsed = parseInboundSupportEmail((req.body || {}) as Record<string, unknown>);
    if (!parsed) return res.status(400).json({ message: "Inbound email was missing a sender or body." });
    const user = await storage.getUserByEmail(parsed.fromEmail);
    const result = await handleCustomerSupportMessage({
      userId: user?.id || null,
      customerEmail: parsed.fromEmail,
      customerName: parsed.fromName || user?.name || null,
      subject: parsed.subject,
      body: parsed.text,
    });
    res.json({ ok: true, threadId: result.thread.id, autoSent: result.autoSent });
  });

  app.get("/api/admin/support/summary", requireAdmin, async (_req, res) => {
    await ensureSupportSchema();
    res.json({ needsYou: await countNeedsYouThreads() });
  });

  app.get("/api/admin/support/settings", requireAdmin, async (_req, res) => {
    await ensureSupportSchema();
    const settings = await getSupportSettings();
    res.json({
      autoReplyEnabled: settings.autoReplyEnabled,
      safeCategories: settings.safeCategories,
      confidenceThreshold: (settings.confidenceThresholdMillis || 850) / 1000,
      categories: SUPPORT_CATEGORIES,
    });
  });

  app.put("/api/admin/support/settings", requireAdmin, async (req, res) => {
    await ensureSupportSchema();
    const threshold = Number(req.body?.confidenceThreshold);
    const safeCategories = Array.isArray(req.body?.safeCategories)
      ? req.body.safeCategories.map(String).filter((value: string) => (SUPPORT_CATEGORIES as readonly string[]).includes(value))
      : undefined;
    const settings = await updateSupportSettings({
      autoReplyEnabled: typeof req.body?.autoReplyEnabled === "boolean" ? req.body.autoReplyEnabled : undefined,
      safeCategories,
      confidenceThresholdMillis: Number.isFinite(threshold) ? Math.round(Math.max(0, Math.min(1, threshold)) * 1000) : undefined,
    });
    res.json({
      autoReplyEnabled: settings.autoReplyEnabled,
      safeCategories: settings.safeCategories,
      confidenceThreshold: settings.confidenceThresholdMillis / 1000,
    });
  });

  app.get("/api/admin/support/threads", requireAdmin, async (req, res) => {
    await ensureSupportSchema();
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    res.json({ threads: await listSupportThreadsByStatus(status) });
  });

  app.get("/api/admin/support/threads/:id", requireAdmin, async (req, res) => {
    const thread = await presentThread(routeParam(req, "id"), true);
    if (!thread) return res.status(404).json({ message: "Thread not found" });
    res.json(thread);
  });

  app.post("/api/admin/support/threads/:id/reply", requireAdmin, async (req, res) => {
    const body = String(req.body?.message || "").trim();
    if (!body) return res.status(400).json({ message: "Reply is required." });
    const thread = await sendOwnerSupportReply(routeParam(req, "id"), body);
    if (!thread) return res.status(404).json({ message: "Thread not found" });
    res.json(await presentThread(thread.id, true));
  });

  app.post("/api/admin/support/threads/:id/take-over", requireAdmin, async (req, res) => {
    const thread = await updateSupportThread(routeParam(req, "id"), { status: "needs_you" });
    if (!thread) return res.status(404).json({ message: "Thread not found" });
    res.json(thread);
  });

  app.post("/api/admin/support/threads/:id/close", requireAdmin, async (req, res) => {
    const thread = await updateSupportThread(routeParam(req, "id"), { status: "closed" });
    if (!thread) return res.status(404).json({ message: "Thread not found" });
    res.json(thread);
  });
}
