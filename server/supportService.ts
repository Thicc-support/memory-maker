import { storage } from "./storage";
import { ownerNotifyAddress, sendSupportEmail } from "./supportEmail";
import { triageSupportMessage } from "./supportAi";
import {
  addSupportMessage,
  createSupportThread,
  getSupportSettings,
  getSupportThread,
  recordSupportDecision,
  settingsSafeCategories,
  settingsThreshold,
  threadHasAutoReply,
  updateSupportThread,
} from "./supportStore";
import { decideSupportAction, messageLooksLegal, signSupportReply } from "./supportTriage";
import type { SupportThread } from "@shared/schema";

async function orderContextFor(userId: string | null | undefined, orderId: string | null | undefined): Promise<string | null> {
  if (!orderId) return null;
  const order = await storage.getOrder(orderId);
  if (!order) return null;
  if (userId && order.userId !== userId) return null;
  const book = await storage.getBook(order.bookId);
  return [
    `Order id: ${order.id}`,
    `Book: ${book?.title || "Untitled"}`,
    `Format: ${order.format}`,
    `Payment status: ${order.status}`,
    `Print status: ${order.fulfillmentStatus || "not a print order"}`,
    order.trackingNumber ? `Tracking: ${order.trackingCarrier || ""} ${order.trackingNumber}` : "Tracking: not available yet",
  ].join("\n");
}

async function notifyOwner(thread: SupportThread, reason: string, draft: string): Promise<void> {
  const to = ownerNotifyAddress();
  if (!to) {
    console.log(`[support] escalation for thread ${thread.id} was not emailed because OWNER_EMAIL is unset`);
    return;
  }
  await sendSupportEmail({
    to,
    subject: `TaleWeaver support needs you: ${thread.subject}`,
    text: [
      `A customer message needs your reply.`,
      `Thread: ${thread.id}`,
      `From: ${thread.customerName || "Customer"} <${thread.customerEmail}>`,
      `Reason: ${reason}`,
      "",
      "Suggested draft:",
      draft || "(no draft)",
    ].join("\n"),
  });
}

async function emailCustomer(thread: SupportThread, body: string): Promise<void> {
  await sendSupportEmail({
    to: thread.customerEmail,
    subject: `Re: ${thread.subject}`,
    text: body,
  });
}

export async function handleCustomerSupportMessage(input: {
  thread?: SupportThread;
  userId?: string | null;
  orderId?: string | null;
  customerEmail: string;
  customerName?: string | null;
  subject: string;
  body: string;
}): Promise<{ thread: SupportThread; autoSent: boolean }> {
  const thread = input.thread || await createSupportThread({
    userId: input.userId,
    orderId: input.orderId,
    customerEmail: input.customerEmail,
    customerName: input.customerName,
    subject: input.subject,
  });
  const message = await addSupportMessage({ threadId: thread.id, author: "customer", body: input.body });
  const settings = await getSupportSettings();
  const followUp = await threadHasAutoReply(thread.id);
  const orderContext = await orderContextFor(thread.userId, thread.orderId || input.orderId);
  const model = await triageSupportMessage({ message: input.body, orderContext });
  const decision = decideSupportAction({
    autoReplyEnabled: settings.autoReplyEnabled,
    category: model.category,
    sentiment: model.sentiment,
    grounded: model.grounded,
    confidence: model.confidence,
    citedKbIds: model.citedKbIds,
    safeCategories: settingsSafeCategories(settings),
    confidenceThreshold: settingsThreshold(settings),
    autoAnsweredFollowUp: followUp,
    legalIssue: model.legalIssue || messageLooksLegal(input.body),
  });

  await recordSupportDecision({
    threadId: thread.id,
    messageId: message.id,
    category: model.category,
    sentiment: model.sentiment,
    confidence: model.confidence,
    grounded: model.grounded,
    citedKbIds: model.citedKbIds,
    legalIssue: model.legalIssue || messageLooksLegal(input.body),
    action: decision.action,
    reason: decision.reason,
    draft: model.draft,
    reasoning: model.reasoning,
  });

  if (decision.action === "auto_send" && model.draft) {
    const reply = signSupportReply(model.draft);
    await addSupportMessage({ threadId: thread.id, author: "ai", body: reply });
    const updated = await updateSupportThread(thread.id, {
      status: "ai_answered",
      category: model.category,
      sentiment: model.sentiment,
    });
    await emailCustomer(updated || thread, reply);
    return { thread: updated || thread, autoSent: true };
  }

  const updated = await updateSupportThread(thread.id, {
    status: "needs_you",
    category: model.category,
    sentiment: model.sentiment,
  });
  await notifyOwner(updated || thread, decision.reason, model.draft);
  return { thread: updated || thread, autoSent: false };
}

export async function sendOwnerSupportReply(threadId: string, body: string): Promise<SupportThread | undefined> {
  const thread = await getSupportThread(threadId);
  if (!thread) return undefined;
  const reply = body.trim();
  await addSupportMessage({ threadId, author: "owner", body: reply });
  const updated = await updateSupportThread(threadId, { status: "closed" });
  if (updated) await emailCustomer(updated, reply);
  return updated;
}

export function parseInboundSupportEmail(body: Record<string, unknown>): {
  fromEmail: string;
  fromName: string;
  subject: string;
  text: string;
} | null {
  const fromRaw = String(body.From || body.from || body.sender || body.envelope || "");
  const emailMatch = fromRaw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const fromEmail = String(body.FromFull && typeof body.FromFull === "object" ? (body.FromFull as { Email?: string }).Email || "" : "")
    || emailMatch?.[0]
    || "";
  const text = String(body.TextBody || body.text || body["body-plain"] || body.plain || body.stripped_text || "").trim();
  if (!fromEmail || !text) return null;
  const fromName = String(
    (body.FromFull && typeof body.FromFull === "object" ? (body.FromFull as { Name?: string }).Name : "")
    || body.from_name
    || "",
  );
  return {
    fromEmail: fromEmail.toLowerCase(),
    fromName,
    subject: String(body.Subject || body.subject || "Email to TaleWeaver Support").slice(0, 200),
    text: text.slice(0, 8000),
  };
}

export function inboundWebhookAuthorized(headerValue: string | undefined, queryValue: unknown): boolean {
  const secret = process.env.SUPPORT_INBOUND_SECRET?.trim();
  if (!secret) return process.env.NODE_ENV !== "production";
  return headerValue === secret || queryValue === secret;
}
