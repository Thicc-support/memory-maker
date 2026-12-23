import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "./db";
import {
  supportAiDecisions,
  supportMessages,
  supportSettings,
  supportThreads,
  type SupportAiDecision,
  type SupportMessage,
  type SupportSettings,
  type SupportThread,
} from "@shared/schema";
import { DEFAULT_SAFE_CATEGORIES } from "@shared/support-kb";

export async function getSupportSettings(): Promise<SupportSettings> {
  const [row] = await db.select().from(supportSettings).where(eq(supportSettings.id, "default"));
  if (row) return row;
  const [created] = await db.insert(supportSettings).values({ id: "default" }).returning();
  return created;
}

export async function updateSupportSettings(data: {
  autoReplyEnabled?: boolean;
  safeCategories?: string[];
  confidenceThresholdMillis?: number;
}): Promise<SupportSettings> {
  await getSupportSettings();
  const [updated] = await db.update(supportSettings).set({
    ...data,
    updatedAt: new Date(),
  }).where(eq(supportSettings.id, "default")).returning();
  return updated;
}

export async function createSupportThread(input: {
  userId?: string | null;
  orderId?: string | null;
  customerEmail: string;
  customerName?: string | null;
  subject: string;
}): Promise<SupportThread> {
  const [thread] = await db.insert(supportThreads).values({
    userId: input.userId || null,
    orderId: input.orderId || null,
    customerEmail: input.customerEmail.trim().toLowerCase(),
    customerName: input.customerName || null,
    subject: input.subject,
    status: "needs_you",
  }).returning();
  return thread;
}

export async function getSupportThread(id: string): Promise<SupportThread | undefined> {
  const [thread] = await db.select().from(supportThreads).where(eq(supportThreads.id, id));
  return thread;
}

export async function listSupportThreadsForUser(userId: string): Promise<SupportThread[]> {
  return db.select().from(supportThreads).where(eq(supportThreads.userId, userId)).orderBy(desc(supportThreads.updatedAt));
}

export async function listSupportThreadsByStatus(status?: string): Promise<SupportThread[]> {
  if (!status) return db.select().from(supportThreads).orderBy(desc(supportThreads.updatedAt));
  return db.select().from(supportThreads).where(eq(supportThreads.status, status)).orderBy(desc(supportThreads.updatedAt));
}

export async function updateSupportThread(id: string, data: Partial<SupportThread>): Promise<SupportThread | undefined> {
  const [updated] = await db.update(supportThreads).set({ ...data, updatedAt: new Date() }).where(eq(supportThreads.id, id)).returning();
  return updated;
}

export async function addSupportMessage(input: { threadId: string; author: string; body: string }): Promise<SupportMessage> {
  const [message] = await db.insert(supportMessages).values(input).returning();
  await db.update(supportThreads).set({
    updatedAt: new Date(),
    ...(input.author === "customer" ? { lastCustomerMessageAt: new Date() } : {}),
  }).where(eq(supportThreads.id, input.threadId));
  return message;
}

export async function listSupportMessages(threadId: string): Promise<SupportMessage[]> {
  return db.select().from(supportMessages).where(eq(supportMessages.threadId, threadId)).orderBy(supportMessages.createdAt);
}

export async function recordSupportDecision(input: {
  threadId: string;
  messageId?: string | null;
  category: string;
  sentiment: string;
  confidence: number;
  grounded: boolean;
  citedKbIds: string[];
  legalIssue: boolean;
  action: string;
  reason: string;
  draft?: string | null;
  reasoning?: string | null;
}): Promise<SupportAiDecision> {
  const [row] = await db.insert(supportAiDecisions).values({
    threadId: input.threadId,
    messageId: input.messageId || null,
    category: input.category,
    sentiment: input.sentiment,
    confidence: Math.round(input.confidence * 1000),
    grounded: input.grounded,
    citedKbIds: input.citedKbIds,
    legalIssue: input.legalIssue,
    action: input.action,
    reason: input.reason,
    draft: input.draft || null,
    reasoning: input.reasoning || null,
  }).returning();
  return row;
}

export async function listSupportDecisions(threadId: string): Promise<SupportAiDecision[]> {
  return db.select().from(supportAiDecisions).where(eq(supportAiDecisions.threadId, threadId)).orderBy(desc(supportAiDecisions.createdAt));
}

export async function countNeedsYouThreads(): Promise<number> {
  const [row] = await db.select({ count: sql<number>`count(*)` }).from(supportThreads).where(eq(supportThreads.status, "needs_you"));
  return Number(row?.count || 0);
}

export async function threadHasAutoReply(threadId: string): Promise<boolean> {
  const [row] = await db.select({ id: supportMessages.id }).from(supportMessages).where(and(
    eq(supportMessages.threadId, threadId),
    eq(supportMessages.author, "ai"),
  )).limit(1);
  return Boolean(row);
}

export function settingsThreshold(settings: SupportSettings): number {
  return (settings.confidenceThresholdMillis || 850) / 1000;
}

export function settingsSafeCategories(settings: SupportSettings): string[] {
  return settings.safeCategories?.length ? settings.safeCategories : [...DEFAULT_SAFE_CATEGORIES];
}
