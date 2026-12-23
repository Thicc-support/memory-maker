import { type User, type InsertUser, type Draft, type InsertDraft, type Book, type InsertBook, type Order, type InsertOrder, type Favorite, type InsertFavorite, type Upload, type InsertUpload, type StoryProfile, type InsertStoryProfile, type CustomerInsights, type InsertCustomerInsights, type GenerationJob, type InsertGenerationJob, users, drafts, books, orders, favorites, uploads, storyProfiles, customerInsights, generationJobs } from "@shared/schema";
import { db } from "./db";
import { eq, and, lt, isNull, or, inArray, sql } from "drizzle-orm";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByStripeCustomerId(customerId: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, data: Partial<User>): Promise<User | undefined>;

  getDraftsByUser(userId: string): Promise<Draft[]>;
  getDraft(id: string): Promise<Draft | undefined>;
  createDraft(draft: InsertDraft): Promise<Draft>;
  updateDraft(id: string, data: Partial<InsertDraft>): Promise<Draft | undefined>;
  deleteDraft(id: string): Promise<void>;

  getBooksByUser(userId: string): Promise<Book[]>;
  getBook(id: string): Promise<Book | undefined>;
  getBookByShareToken(token: string): Promise<Book | undefined>;
  createBook(book: InsertBook): Promise<Book>;
  updateBook(id: string, data: Partial<InsertBook>): Promise<Book | undefined>;

  getOrdersByUser(userId: string): Promise<Order[]>;
  getOrdersByBook(userId: string, bookId: string): Promise<Order[]>;
  getOrder(id: string): Promise<Order | undefined>;
  getOrderByStripeSession(sessionId: string): Promise<Order | undefined>;
  getOrderByRpiCustomerOrderId(customerOrderId: string): Promise<Order | undefined>;
  listPrintReviewOrders(): Promise<Order[]>;
  hasPaidDigitalOrder(userId: string, bookId: string): Promise<boolean>;
  hasPaidOrder(userId: string, bookId: string): Promise<boolean>;
  createOrder(order: InsertOrder): Promise<Order>;
  updateOrder(id: string, data: Partial<InsertOrder> & Partial<Order>): Promise<Order | undefined>;
  claimOrderForFulfillment(orderId: string, options?: { allowReview?: boolean }): Promise<Order | undefined>;

  getFavoritesByUser(userId: string): Promise<Favorite[]>;
  getFavoriteById(id: string): Promise<Favorite | undefined>;
  createFavorite(favorite: InsertFavorite): Promise<Favorite>;
  deleteFavorite(id: string, userId: string): Promise<boolean>;
  getFavorite(userId: string, bookId: string): Promise<Favorite | undefined>;

  createUpload(upload: InsertUpload): Promise<Upload>;
  getUpload(id: string): Promise<Upload | undefined>;
  getUploadsByUser(userId: string): Promise<Upload[]>;
  getUploadsCreatedBefore(cutoff: Date, limit: number): Promise<Upload[]>;
  claimUpload(id: string, userId?: string): Promise<Upload | undefined>;
  updateUploadPath(id: string, path: string): Promise<void>;
  updateUploadRetention(id: string, userId: string, data: { retention: string; consentAt: Date; personLabel?: string | null }): Promise<Upload | undefined>;
  deleteUserAccount(userId: string): Promise<void>;
  claimExpiredUpload(id: string, cutoff: Date): Promise<Upload | undefined>;

  getStoryProfilesByUser(userId: string): Promise<StoryProfile[]>;
  getStoryProfile(id: string): Promise<StoryProfile | undefined>;
  createStoryProfile(profile: InsertStoryProfile): Promise<StoryProfile>;
  updateStoryProfile(id: string, data: Partial<InsertStoryProfile>): Promise<StoryProfile | undefined>;
  deleteStoryProfile(id: string): Promise<void>;

  getCustomerInsights(userId: string): Promise<CustomerInsights | undefined>;
  upsertCustomerInsights(userId: string, data: Partial<InsertCustomerInsights>): Promise<CustomerInsights>;
  trackBehavior(userId: string, action: string, details: Record<string, any>): Promise<void>;

  getGenerationJob(id: string): Promise<GenerationJob | undefined>;
  createGenerationJob(job: InsertGenerationJob): Promise<GenerationJob>;
  updateGenerationJob(id: string, data: Partial<InsertGenerationJob> & Partial<GenerationJob>): Promise<GenerationJob | undefined>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getUserByStripeCustomerId(customerId: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.stripeCustomerId, customerId));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async updateUser(id: string, data: Partial<User>): Promise<User | undefined> {
    const [updated] = await db.update(users).set(data).where(eq(users.id, id)).returning();
    return updated;
  }

  async getDraftsByUser(userId: string): Promise<Draft[]> {
    return db.select().from(drafts).where(eq(drafts.userId, userId));
  }

  async getDraft(id: string): Promise<Draft | undefined> {
    const [draft] = await db.select().from(drafts).where(eq(drafts.id, id));
    return draft;
  }

  async createDraft(draft: InsertDraft): Promise<Draft> {
    const [created] = await db.insert(drafts).values(draft).returning();
    return created;
  }

  async updateDraft(id: string, data: Partial<InsertDraft>): Promise<Draft | undefined> {
    const [updated] = await db
      .update(drafts)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(drafts.id, id))
      .returning();
    return updated;
  }

  async deleteDraft(id: string): Promise<void> {
    await db.delete(drafts).where(eq(drafts.id, id));
  }

  async getBooksByUser(userId: string): Promise<Book[]> {
    return db.select().from(books).where(eq(books.userId, userId));
  }

  async getBook(id: string): Promise<Book | undefined> {
    const [book] = await db.select().from(books).where(eq(books.id, id));
    return book;
  }

  async getBookByShareToken(token: string): Promise<Book | undefined> {
    const [book] = await db.select().from(books).where(eq(books.shareToken, token));
    return book;
  }

  async createBook(book: InsertBook): Promise<Book> {
    const [created] = await db.insert(books).values(book).returning();
    return created;
  }

  async updateBook(id: string, data: Partial<InsertBook>): Promise<Book | undefined> {
    const [updated] = await db.update(books).set(data).where(eq(books.id, id)).returning();
    return updated;
  }

  async getOrdersByUser(userId: string): Promise<Order[]> {
    return db.select().from(orders).where(eq(orders.userId, userId));
  }

  async getOrdersByBook(userId: string, bookId: string): Promise<Order[]> {
    return db.select().from(orders).where(and(eq(orders.userId, userId), eq(orders.bookId, bookId)));
  }

  async getOrder(id: string): Promise<Order | undefined> {
    const [order] = await db.select().from(orders).where(eq(orders.id, id));
    return order;
  }

  async getOrderByStripeSession(sessionId: string): Promise<Order | undefined> {
    const [order] = await db.select().from(orders).where(eq(orders.stripeSessionId, sessionId));
    return order;
  }

  async getOrderByRpiCustomerOrderId(customerOrderId: string): Promise<Order | undefined> {
    const [order] = await db.select().from(orders).where(eq(orders.rpiCustomerOrderId, customerOrderId));
    return order;
  }

  async listPrintReviewOrders(): Promise<Order[]> {
    return db
      .select()
      .from(orders)
      .where(and(
        eq(orders.status, "paid"),
        inArray(orders.format, ["softcover", "hardcover"]),
        inArray(orders.fulfillmentStatus, ["pending_review", "held", "preparing", "failed"]),
      ));
  }

  async hasPaidOrder(userId: string, bookId: string): Promise<boolean> {
    const [order] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(
        eq(orders.userId, userId),
        eq(orders.bookId, bookId),
        eq(orders.status, "paid"),
      ))
      .limit(1);
    return Boolean(order);
  }

  async hasPaidDigitalOrder(userId: string, bookId: string): Promise<boolean> {
    const [order] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(and(
        eq(orders.userId, userId),
        eq(orders.bookId, bookId),
        eq(orders.status, "paid"),
        eq(orders.format, "digital"),
      ))
      .limit(1);
    return Boolean(order);
  }

  async createOrder(order: InsertOrder): Promise<Order> {
    const [created] = await db.insert(orders).values(order).returning();
    return created;
  }

  async updateOrder(id: string, data: Partial<InsertOrder> & Partial<Order>): Promise<Order | undefined> {
    const [updated] = await db.update(orders).set(data).where(eq(orders.id, id)).returning();
    return updated;
  }

  async claimOrderForFulfillment(orderId: string, options?: { allowReview?: boolean }): Promise<Order | undefined> {
    const staleBefore = new Date(Date.now() - 10 * 60 * 1000);
    const claimable = options?.allowReview
      ? ["queued", "failed", "awaiting_review", "pending_review", "held", "preparing", "submitting"]
      : ["queued", "failed", "preparing", "submitting"];
    const [claimed] = await db
      .update(orders)
      .set({
        fulfillmentStatus: "submitting",
        fulfillmentClaimedAt: new Date(),
        fulfillmentUpdatedAt: new Date(),
        printError: null,
      })
      .where(and(
        eq(orders.id, orderId),
        eq(orders.status, "paid"),
        inArray(orders.format, ["softcover", "hardcover"]),
        isNull(orders.rpiCustomerOrderId),
        or(
          isNull(orders.fulfillmentStatus),
          inArray(orders.fulfillmentStatus, claimable),
        ),
        or(
          isNull(orders.fulfillmentClaimedAt),
          lt(orders.fulfillmentClaimedAt, staleBefore),
          sql`${orders.fulfillmentStatus} IS DISTINCT FROM 'submitting'`,
        ),
      ))
      .returning();
    return claimed;
  }

  async getFavoritesByUser(userId: string): Promise<Favorite[]> {
    return db.select().from(favorites).where(eq(favorites.userId, userId));
  }

  async getFavoriteById(id: string): Promise<Favorite | undefined> {
    const [fav] = await db.select().from(favorites).where(eq(favorites.id, id));
    return fav;
  }

  async createFavorite(favorite: InsertFavorite): Promise<Favorite> {
    const [created] = await db.insert(favorites).values(favorite).returning();
    return created;
  }

  async deleteFavorite(id: string, userId: string): Promise<boolean> {
    const deleted = await db
      .delete(favorites)
      .where(and(eq(favorites.id, id), eq(favorites.userId, userId)))
      .returning();
    return deleted.length > 0;
  }

  async getFavorite(userId: string, bookId: string): Promise<Favorite | undefined> {
    const [fav] = await db.select().from(favorites).where(and(eq(favorites.userId, userId), eq(favorites.bookId, bookId)));
    return fav;
  }

  async createUpload(upload: InsertUpload): Promise<Upload> {
    const [created] = await db.insert(uploads).values(upload).returning();
    return created;
  }

  async getUpload(id: string): Promise<Upload | undefined> {
    const [upload] = await db.select().from(uploads).where(eq(uploads.id, id));
    return upload;
  }

  async getUploadsByUser(userId: string): Promise<Upload[]> {
    return db.select().from(uploads).where(eq(uploads.userId, userId));
  }

  async getUploadsCreatedBefore(cutoff: Date, limit: number): Promise<Upload[]> {
    return db
      .select()
      .from(uploads)
      .where(and(
        or(isNull(uploads.createdAt), lt(uploads.createdAt, cutoff)),
        eq(uploads.retention, "delete"),
      ))
      .limit(limit);
  }

  async updateUploadPath(id: string, path: string): Promise<void> {
    await db.update(uploads).set({ path }).where(eq(uploads.id, id));
  }

  async updateUploadRetention(id: string, userId: string, data: { retention: string; consentAt: Date; personLabel?: string | null }): Promise<Upload | undefined> {
    const [updated] = await db.update(uploads).set({
      retention: data.retention,
      consentAt: data.consentAt,
      personLabel: data.personLabel ?? null,
    }).where(and(eq(uploads.id, id), eq(uploads.userId, userId))).returning();
    return updated;
  }

  async deleteUserAccount(userId: string): Promise<void> {
    await db.delete(generationJobs).where(eq(generationJobs.userId, userId));
    await db.delete(orders).where(eq(orders.userId, userId));
    await db.delete(favorites).where(eq(favorites.userId, userId));
    await db.delete(books).where(eq(books.userId, userId));
    await db.delete(drafts).where(eq(drafts.userId, userId));
    await db.delete(storyProfiles).where(eq(storyProfiles.userId, userId));
    await db.delete(customerInsights).where(eq(customerInsights.userId, userId));
    await db.delete(uploads).where(eq(uploads.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }

  async claimUpload(id: string, userId?: string): Promise<Upload | undefined> {
    const conditions = userId
      ? and(eq(uploads.id, id), eq(uploads.userId, userId))
      : eq(uploads.id, id);
    const [claimed] = await db.delete(uploads).where(conditions).returning();
    return claimed;
  }

  async claimExpiredUpload(id: string, cutoff: Date): Promise<Upload | undefined> {
    const [claimed] = await db
      .delete(uploads)
      .where(and(
        eq(uploads.id, id),
        or(isNull(uploads.createdAt), lt(uploads.createdAt, cutoff)),
      ))
      .returning();
    return claimed;
  }

  async getStoryProfilesByUser(userId: string): Promise<StoryProfile[]> {
    return db.select().from(storyProfiles).where(eq(storyProfiles.userId, userId));
  }

  async getStoryProfile(id: string): Promise<StoryProfile | undefined> {
    const [profile] = await db.select().from(storyProfiles).where(eq(storyProfiles.id, id));
    return profile;
  }

  async createStoryProfile(profile: InsertStoryProfile): Promise<StoryProfile> {
    const [created] = await db.insert(storyProfiles).values(profile).returning();
    return created;
  }

  async updateStoryProfile(id: string, data: Partial<InsertStoryProfile>): Promise<StoryProfile | undefined> {
    const [updated] = await db.update(storyProfiles).set({ ...data, updatedAt: new Date() }).where(eq(storyProfiles.id, id)).returning();
    return updated;
  }

  async deleteStoryProfile(id: string): Promise<void> {
    await db.delete(storyProfiles).where(eq(storyProfiles.id, id));
  }

  async getCustomerInsights(userId: string): Promise<CustomerInsights | undefined> {
    const [insights] = await db.select().from(customerInsights).where(eq(customerInsights.userId, userId));
    return insights;
  }

  async upsertCustomerInsights(userId: string, data: Partial<InsertCustomerInsights>): Promise<CustomerInsights> {
    const existing = await this.getCustomerInsights(userId);
    if (existing) {
      const [updated] = await db.update(customerInsights).set({ ...data, updatedAt: new Date() }).where(eq(customerInsights.userId, userId)).returning();
      return updated;
    }
    const [created] = await db.insert(customerInsights).values({ userId, ...data }).returning();
    return created;
  }

  async getGenerationJob(id: string): Promise<GenerationJob | undefined> {
    const [job] = await db.select().from(generationJobs).where(eq(generationJobs.id, id));
    return job;
  }

  async createGenerationJob(job: InsertGenerationJob): Promise<GenerationJob> {
    const [created] = await db.insert(generationJobs).values(job).returning();
    return created;
  }

  async updateGenerationJob(id: string, data: Partial<InsertGenerationJob> & Partial<GenerationJob>): Promise<GenerationJob | undefined> {
    const [updated] = await db
      .update(generationJobs)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(generationJobs.id, id))
      .returning();
    return updated;
  }

  async trackBehavior(userId: string, action: string, details: Record<string, any>): Promise<void> {
    const existing = await this.getCustomerInsights(userId);
    const newEntry = { action, details, timestamp: new Date().toISOString() };
    if (existing) {
      const log = [...(existing.behaviorLog || []), newEntry].slice(-100);
      await db.update(customerInsights).set({ behaviorLog: log, updatedAt: new Date() }).where(eq(customerInsights.userId, userId));
    } else {
      await db.insert(customerInsights).values({ userId, behaviorLog: [newEntry] });
    }
  }
}

export const storage = new DatabaseStorage();
