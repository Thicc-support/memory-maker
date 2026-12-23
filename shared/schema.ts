import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, jsonb, boolean, serial } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";


export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversations.id),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  password: text("password").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  verificationToken: text("verification_token"),
  resetToken: text("reset_token"),
  resetTokenExpiry: timestamp("reset_token_expiry"),
  stripeCustomerId: text("stripe_customer_id"),
  subscriptionId: text("subscription_id"),
  subscriptionStatus: text("subscription_status"),
  subscriptionTier: text("subscription_tier"),
  subscriptionPeriodEnd: timestamp("subscription_period_end"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  email: true,
  name: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const drafts = pgTable("drafts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull().default("Untitled Story"),
  recipient: text("recipient"),
  recipientRelationship: text("recipient_relationship"),
  subject: text("subject"),
  theme: text("theme"),
  bookType: text("book_type"),
  bookLength: text("book_length"),
  recipientName: text("recipient_name"),
  recipientAge: text("recipient_age"),
  selectedStyle: text("selected_style"),
  messages: jsonb("messages").$type<any[]>().default([]),
  photos: text("photos").array().default([]),
  step: text("step").notNull().default("chat"),
  progress: integer("progress").notNull().default(0),
  interviewAnswers: jsonb("interview_answers").$type<Record<string, string>>().default({}),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertDraftSchema = createInsertSchema(drafts).omit({
  id: true,
  updatedAt: true,
});

export type InsertDraft = z.infer<typeof insertDraftSchema>;
export type Draft = typeof drafts.$inferSelect;

export const books = pgTable("books", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  recipientName: text("recipient_name"),
  theme: text("theme"),
  style: text("style"),
  pages: jsonb("pages").$type<Array<{ text: string; image: string }>>().default([]),
  format: text("format").notNull().default("digital"),
  status: text("status").notNull().default("generated"),
  draftId: varchar("draft_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertBookSchema = createInsertSchema(books).omit({
  id: true,
  createdAt: true,
});

export type InsertBook = z.infer<typeof insertBookSchema>;
export type Book = typeof books.$inferSelect;

export type OrderShippingAddress = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone?: string;
};

export const orders = pgTable("orders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  bookId: varchar("book_id").notNull().references(() => books.id),
  format: text("format").notNull(),
  status: text("status").notNull().default("pending"),
  amount: integer("amount").notNull(),
  stripeSessionId: text("stripe_session_id"),
  stripePaymentId: text("stripe_payment_id"),
  shippingAddress: jsonb("shipping_address").$type<OrderShippingAddress>(),
  fulfillmentStatus: text("fulfillment_status"),
  rpiCustomerOrderId: text("rpi_customer_order_id"),
  rpiOrderStatus: text("rpi_order_status"),
  trackingNumber: text("tracking_number"),
  trackingCarrier: text("tracking_carrier"),
  trackingUrl: text("tracking_url"),
  printError: text("print_error"),
  coverObjectKey: text("cover_object_key"),
  interiorObjectKey: text("interior_object_key"),
  printPageCount: integer("print_page_count"),
  printSku: text("print_sku"),
  reviewNote: text("review_note"),
  fulfillmentClaimedAt: timestamp("fulfillment_claimed_at"),
  fulfillmentUpdatedAt: timestamp("fulfillment_updated_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertOrderSchema = createInsertSchema(orders).omit({
  id: true,
  createdAt: true,
});

export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type Order = typeof orders.$inferSelect;

export const favorites = pgTable("favorites", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  bookId: varchar("book_id").references(() => books.id),
  theme: text("theme"),
  style: text("style"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertFavoriteSchema = createInsertSchema(favorites).omit({
  id: true,
  createdAt: true,
});

export type InsertFavorite = z.infer<typeof insertFavoriteSchema>;
export type Favorite = typeof favorites.$inferSelect;

export const uploads = pgTable("uploads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  filename: text("filename").notNull(),
  path: text("path").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertUploadSchema = createInsertSchema(uploads).omit({
  id: true,
  createdAt: true,
});

export type InsertUpload = z.infer<typeof insertUploadSchema>;
export type Upload = typeof uploads.$inferSelect;

export const storyProfiles = pgTable("story_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  relationship: text("relationship").notNull(),
  age: text("age"),
  personality: text("personality"),
  appearance: text("appearance"),
  interests: text("interests"),
  catchphrases: text("catchphrases"),
  favoriteThemes: text("favorite_themes").array().default([]),
  storyHistory: jsonb("story_history").$type<Array<{
    bookId: string;
    bookTitle: string;
    summary: string;
    themes: string[];
    createdAt: string;
  }>>().default([]),
  aiNotes: text("ai_notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertStoryProfileSchema = createInsertSchema(storyProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertStoryProfile = z.infer<typeof insertStoryProfileSchema>;
export type StoryProfile = typeof storyProfiles.$inferSelect;

export const customerInsights = pgTable("customer_insights", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id).unique(),
  totalSpent: integer("total_spent").notNull().default(0),
  totalBooks: integer("total_books").notNull().default(0),
  totalOrders: integer("total_orders").notNull().default(0),
  preferredThemes: text("preferred_themes").array().default([]),
  preferredStyles: text("preferred_styles").array().default([]),
  preferredFormats: text("preferred_formats").array().default([]),
  averageBookLength: integer("average_book_length").default(0),
  recipientAges: text("recipient_ages").array().default([]),
  lastPurchaseDate: timestamp("last_purchase_date"),
  purchaseFrequency: text("purchase_frequency"),
  aiSummary: text("ai_summary"),
  behaviorLog: jsonb("behavior_log").$type<Array<{
    action: string;
    details: Record<string, any>;
    timestamp: string;
  }>>().default([]),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertCustomerInsightsSchema = createInsertSchema(customerInsights).omit({
  id: true,
  updatedAt: true,
});

export type InsertCustomerInsights = z.infer<typeof insertCustomerInsightsSchema>;
export type CustomerInsights = typeof customerInsights.$inferSelect;

export type GenerationJobStatus = "queued" | "running" | "completed" | "failed";

export type GenerationPageStatus = {
  pageNumber: number;
  status: "pending" | "running" | "completed" | "failed";
  error: string | null;
};

export type GenerationStoryPayload = {
  draftId?: string | null;
  selectedStyle?: string;
  profileId?: string | null;
  title?: string;
  recipientName?: string;
  recipientAge?: string;
  theme?: string;
  subject?: string;
  bookType?: string;
  bookLength?: string;
  interviewAnswers?: Record<string, string>;
  messages?: unknown[];
  usageEventId?: string;
};

// Persistent book-generation jobs coordinated in Postgres across Autoscale instances.
// After changing this schema, run `npm run db:push`.
export const generationJobs = pgTable("generation_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  bookId: varchar("book_id").references(() => books.id),
  status: text("status").notNull().default("queued"),
  totalPages: integer("total_pages").notNull().default(0),
  completedPages: integer("completed_pages").notNull().default(0),
  failedPages: integer("failed_pages").notNull().default(0),
  pageStatuses: jsonb("page_statuses").$type<GenerationPageStatus[]>().default([]),
  error: text("error"),
  storyPayload: jsonb("story_payload").$type<GenerationStoryPayload>().notNull(),
  workerId: text("worker_id"),
  heartbeatAt: timestamp("heartbeat_at"),
  startedAt: timestamp("started_at"),
  updatedAt: timestamp("updated_at").defaultNow(),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertGenerationJobSchema = createInsertSchema(generationJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertGenerationJob = z.infer<typeof insertGenerationJobSchema>;
export type GenerationJob = typeof generationJobs.$inferSelect;

// Durable AI usage records for per-user quotas and rate limits across Autoscale instances.
export const aiUsageEvents = pgTable("ai_usage_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  kind: text("kind").notNull(),
  route: text("route").notNull(),
  provider: text("provider"),
  status: text("status").notNull(),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertAiUsageEventSchema = createInsertSchema(aiUsageEvents).omit({
  id: true,
  createdAt: true,
});

export type InsertAiUsageEvent = z.infer<typeof insertAiUsageEventSchema>;
export type AiUsageEvent = typeof aiUsageEvents.$inferSelect;

export const supportThreads = pgTable("support_threads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id),
  orderId: varchar("order_id").references(() => orders.id),
  customerEmail: text("customer_email").notNull(),
  customerName: text("customer_name"),
  subject: text("subject").notNull(),
  status: text("status").notNull().default("needs_you"),
  category: text("category"),
  sentiment: text("sentiment"),
  lastCustomerMessageAt: timestamp("last_customer_message_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const supportMessages = pgTable("support_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  threadId: varchar("thread_id").notNull().references(() => supportThreads.id),
  author: text("author").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const supportAiDecisions = pgTable("support_ai_decisions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  threadId: varchar("thread_id").notNull().references(() => supportThreads.id),
  messageId: varchar("message_id").references(() => supportMessages.id),
  category: text("category").notNull(),
  sentiment: text("sentiment").notNull(),
  confidence: integer("confidence_millis").notNull(),
  grounded: boolean("grounded").notNull().default(false),
  citedKbIds: text("cited_kb_ids").array().default([]),
  legalIssue: boolean("legal_issue").notNull().default(false),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  draft: text("draft"),
  reasoning: text("reasoning"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const supportSettings = pgTable("support_settings", {
  id: varchar("id").primaryKey().default("default"),
  autoReplyEnabled: boolean("auto_reply_enabled").notNull().default(true),
  safeCategories: text("safe_categories").array().notNull().default(["order_status", "shipping_time", "pricing", "how_it_works", "styles"]),
  confidenceThresholdMillis: integer("confidence_threshold_millis").notNull().default(850),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type SupportThread = typeof supportThreads.$inferSelect;
export type SupportMessage = typeof supportMessages.$inferSelect;
export type SupportAiDecision = typeof supportAiDecisions.$inferSelect;
export type SupportSettings = typeof supportSettings.$inferSelect;
