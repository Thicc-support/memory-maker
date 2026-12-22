import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { setupAuth } from "./auth";
import { generateStory, generateIllustration, getStoryProvider, getImageProvider } from "./ai";
import { registerStripeRoutes, BOOK_PRICES } from "./stripe";
import {
  parseBody,
  draftWriteSchema,
  draftPatchSchema,
  bookWriteSchema,
  bookPatchSchema,
  storyProfileWriteSchema,
  storyProfilePatchSchema,
  pageTextPatchSchema,
  regeneratePageSchema,
  favoriteWriteSchema,
  orderWriteSchema,
  generateStorySchema,
  generateIllustrationSchema,
  generateBookSchema,
} from "./validation";
import { completeAiUsage, enforceAiQuota, QuotaExceededError } from "./quotas";
import fs from "fs";
import {
  cleanupExpiredUploads,
  consumeReferenceImage,
  handlePhotoUpload,
  isUploadId,
  publicUploadPath,
  resolveUploadDiskPath,
  sanitizeOriginalFilename,
  unlinkUploadedFile,
  validateUploadedImage,
} from "./uploads";


function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function requireAuth(req: any, res: any, next: any) {
  if (!req.isAuthenticated()) {
    return res.status(401).json({ message: "Not authenticated" });
  }
  next();
}

async function runWithAiQuota<T>(
  req: Request,
  res: Response,
  next: NextFunction,
  kind: "story" | "illustration" | "book" | "regen",
  route: string,
  provider: string,
  work: () => Promise<T>,
): Promise<T | undefined> {
  let eventId: string;
  try {
    eventId = await enforceAiQuota({ userId: req.user!.id, kind, route });
  } catch (err) {
    if (err instanceof QuotaExceededError) {
      res.status(429).json({ message: err.message });
      return undefined;
    }
    next(err);
    return undefined;
  }

  const started = Date.now();
  try {
    const result = await work();
    await completeAiUsage({
      eventId,
      provider,
      status: "success",
      durationMs: Date.now() - started,
    }).catch(() => {});
    return result;
  } catch (err) {
    await completeAiUsage({
      eventId,
      provider,
      status: "error",
      durationMs: Date.now() - started,
    }).catch(() => {});
    throw err;
  }
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  setupAuth(app);
  registerStripeRoutes(app);

  // User photos are never served as public static files. Any leftover /uploads
  // URL requires a session; ownership is enforced on GET /api/uploads/:id.
  app.use("/uploads", requireAuth, (_req: Request, res: Response) => {
    res.status(404).json({ message: "File not found" });
  });

  // ========== DRAFTS ==========
  app.get("/api/drafts", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const drafts = await storage.getDraftsByUser(req.user!.id);
      res.json(drafts);
    } catch (err) { next(err); }
  });

  app.get("/api/drafts/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const draft = await storage.getDraft(routeParam(req, "id"));
      if (!draft || draft.userId !== req.user!.id) {
        return res.status(404).json({ message: "Draft not found" });
      }
      res.json(draft);
    } catch (err) { next(err); }
  });

  app.post("/api/drafts", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(draftWriteSchema, req.body, res);
      if (!body) return;
      const draft = await storage.createDraft({ ...body, userId: req.user!.id, title: body.title || "Untitled Story" });
      res.status(201).json(draft);
    } catch (err) { next(err); }
  });

  app.patch("/api/drafts/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const draft = await storage.getDraft(routeParam(req, "id"));
      if (!draft || draft.userId !== req.user!.id) {
        return res.status(404).json({ message: "Draft not found" });
      }
      const body = parseBody(draftPatchSchema, req.body, res);
      if (!body) return;
      const updated = await storage.updateDraft(routeParam(req, "id"), body);
      res.json(updated);
    } catch (err) { next(err); }
  });

  app.delete("/api/drafts/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const draft = await storage.getDraft(routeParam(req, "id"));
      if (!draft || draft.userId !== req.user!.id) {
        return res.status(404).json({ message: "Draft not found" });
      }
      await storage.deleteDraft(routeParam(req, "id"));
      res.json({ message: "Deleted" });
    } catch (err) { next(err); }
  });

  // ========== BOOKS ==========
  app.get("/api/books", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const books = await storage.getBooksByUser(req.user!.id);
      res.json(books);
    } catch (err) { next(err); }
  });

  app.get("/api/books/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      res.json(book);
    } catch (err) { next(err); }
  });

  app.post("/api/books", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(bookWriteSchema, req.body, res);
      if (!body) return;
      const { profileId, ...bookFields } = body;
      const book = await storage.createBook({
        ...bookFields,
        userId: req.user!.id,
        format: bookFields.format || "digital",
        status: bookFields.status || "generated",
      });

      storage.trackBehavior(req.user!.id, "book_created", {
        bookId: book.id, title: book.title, theme: book.theme, style: book.style,
      }).catch(() => {});

      const insights = await storage.getCustomerInsights(req.user!.id);
      const themes = [...new Set([...(insights?.preferredThemes || []), book.theme].filter(Boolean))];
      const styles = [...new Set([...(insights?.preferredStyles || []), book.style].filter(Boolean))];
      storage.upsertCustomerInsights(req.user!.id, {
        totalBooks: (insights?.totalBooks || 0) + 1,
        preferredThemes: themes as string[],
        preferredStyles: styles as string[],
      }).catch(() => {});

      if (profileId) {
        const profile = await storage.getStoryProfile(profileId);
        if (profile && profile.userId === req.user!.id) {
          const history = [...(profile.storyHistory || []), {
            bookId: book.id,
            bookTitle: book.title,
            summary: (book.pages || []).map((p: any) => p.text).join(" ").slice(0, 500),
            themes: [book.theme].filter(Boolean) as string[],
            createdAt: new Date().toISOString(),
          }];
          storage.updateStoryProfile(profile.id, { storyHistory: history }).catch(() => {});
        }
      }

      res.status(201).json(book);
    } catch (err) { next(err); }
  });

  app.patch("/api/books/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      const body = parseBody(bookPatchSchema, req.body, res);
      if (!body) return;
      const updated = await storage.updateBook(routeParam(req, "id"), body);
      res.json(updated);
    } catch (err) { next(err); }
  });

  // ========== FILE UPLOAD ==========
  app.get("/api/uploads/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadId = routeParam(req, "id");
      if (!isUploadId(uploadId)) {
        return res.status(404).json({ message: "Photo not found" });
      }

      const uploadRecord = await storage.getUpload(uploadId);
      if (!uploadRecord) {
        return res.status(404).json({ message: "Photo not found" });
      }
      if (uploadRecord.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const filePath = resolveUploadDiskPath(uploadRecord.path);
      if (!filePath || !fs.existsSync(filePath)) {
        return res.status(404).json({ message: "Photo not found" });
      }

      res.setHeader("Content-Type", uploadRecord.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Disposition", "inline");
      res.sendFile(filePath);
    } catch (err) { next(err); }
  });

  app.delete("/api/uploads/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadId = routeParam(req, "id");
      if (!isUploadId(uploadId)) {
        return res.status(404).json({ message: "Reference image not found" });
      }

      const existing = await storage.getUpload(uploadId);
      if (existing && existing.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }

      await consumeReferenceImage(storage, uploadId, req.user!.id);
      res.json({ message: "Deleted from our servers" });
    } catch (err) { next(err); }
  });

  app.post("/api/uploads", requireAuth, handlePhotoUpload, async (req: Request, res: Response, next: NextFunction) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const cleanupUploads = () => Promise.all(files.map((file) => unlinkUploadedFile(file.filename)));

    try {
      cleanupExpiredUploads(storage).catch((err) => {
        console.error("Failed to clean up expired reference images:", err);
      });

      if (files.length === 0) {
        return res.status(400).json({ message: "No files uploaded" });
      }

      const validated: Array<{ file: Express.Multer.File; mimeType: string }> = [];
      for (const file of files) {
        try {
          const mimeType = await validateUploadedImage(file);
          validated.push({ file, mimeType });
        } catch (err: any) {
          await cleanupUploads();
          return res.status(err.status || 400).json({ message: err.message || "Invalid photo upload" });
        }
      }

      const results = [];
      for (const { file, mimeType } of validated) {
        const uploadRecord = await storage.createUpload({
          userId: req.user!.id,
          filename: sanitizeOriginalFilename(file.originalname),
          path: file.filename,
          mimeType,
          size: file.size,
        });
        results.push({
          ...uploadRecord,
          path: publicUploadPath(uploadRecord.id),
        });
      }

      res.status(201).json(results);
    } catch (err) {
      await cleanupUploads();
      next(err);
    }
  });

  // ========== AI STORY GENERATION ==========
  app.post("/api/generate/story", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(generateStorySchema, req.body, res);
      if (!body) return;
      const { draftId } = body;
      let draftData: Record<string, any> = body;

      if (draftId) {
        const draft = await storage.getDraft(draftId);
        if (!draft || draft.userId !== req.user!.id) {
          return res.status(404).json({ message: "Draft not found" });
        }
        draftData = { ...draft, ...body };
      }

      const pages = await runWithAiQuota(
        req,
        res,
        next,
        "story",
        "/api/generate/story",
        getStoryProvider(),
        () => generateStory({
          title: draftData.title || `Book for ${draftData.recipientName || "the reader"}`,
          recipientName: draftData.recipientName || "the reader",
          recipientAge: draftData.recipientAge || "5",
          theme: draftData.theme || "Adventure",
          subject: draftData.subject || draftData.recipientName || "a brave child",
          bookType: draftData.bookType || "Story Book",
          bookLength: draftData.bookLength || "Standard Story",
          style: draftData.selectedStyle || "whimsical",
          interviewAnswers: draftData.interviewAnswers || {},
          messages: draftData.messages || [],
        }),
      );
      if (pages === undefined) return;

      res.json({ pages });
    } catch (err) { next(err); }
  });

  // ========== AI ILLUSTRATION GENERATION ==========
  app.post("/api/generate/illustration", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(generateIllustrationSchema, req.body, res);
      if (!body) return;
      const { pageText, style, recipientName, theme, pageNumber, totalPages } = body;

      const imageUrl = await runWithAiQuota(
        req,
        res,
        next,
        "illustration",
        "/api/generate/illustration",
        getImageProvider(),
        () => generateIllustration(
          pageText,
          style || "whimsical",
          recipientName || "the character",
          theme || "Adventure",
          pageNumber || 1,
          totalPages || 8
        ),
      );
      if (imageUrl === undefined) return;

      res.json({ imageUrl });
    } catch (err) { next(err); }
  });

  app.post("/api/generate/book", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(generateBookSchema, req.body, res);
      if (!body) return;
      const { draftId, selectedStyle, profileId } = body;
      let draftData: Record<string, any> = body;

      if (draftId) {
        const draft = await storage.getDraft(draftId);
        if (!draft || draft.userId !== req.user!.id) {
          return res.status(404).json({ message: "Draft not found" });
        }
        draftData = { ...draft, ...body };
      }

      let profileContext: {
        name: string;
        relationship: string;
        age?: string;
        personality?: string;
        appearance?: string;
        interests?: string;
        catchphrases?: string;
        storyHistory?: Array<{ bookTitle: string; summary: string; themes: string[] }>;
        aiNotes?: string;
      } | undefined;
      if (profileId) {
        const profile = await storage.getStoryProfile(profileId);
        if (profile && profile.userId === req.user!.id) {
          profileContext = {
            name: profile.name,
            relationship: profile.relationship,
            age: profile.age || undefined,
            personality: profile.personality || undefined,
            appearance: profile.appearance || undefined,
            interests: profile.interests || undefined,
            catchphrases: profile.catchphrases || undefined,
            storyHistory: (profile.storyHistory || []).map((h: any) => ({
              bookTitle: h.bookTitle,
              summary: h.summary,
              themes: h.themes,
            })),
            aiNotes: profile.aiNotes || undefined,
          };
        }
      }

      const customerInsightsData = await storage.getCustomerInsights(req.user!.id);
      const customerPreferences = customerInsightsData ? {
        preferredThemes: customerInsightsData.preferredThemes as string[],
        preferredStyles: customerInsightsData.preferredStyles as string[],
        totalBooks: customerInsightsData.totalBooks,
      } : undefined;

      const book = await runWithAiQuota(
        req,
        res,
        next,
        "book",
        "/api/generate/book",
        `${getStoryProvider()}+${getImageProvider()}`,
        async () => {
          const storyPages = await generateStory({
            title: draftData.title || `Book for ${draftData.recipientName || "the reader"}`,
            recipientName: draftData.recipientName || "the reader",
            recipientAge: draftData.recipientAge || "5",
            theme: draftData.theme || "Adventure",
            subject: draftData.subject || draftData.recipientName || "a brave child",
            bookType: draftData.bookType || "Story Book",
            bookLength: draftData.bookLength || "Standard Story",
            style: selectedStyle || draftData.selectedStyle || "whimsical",
            interviewAnswers: draftData.interviewAnswers || {},
            messages: draftData.messages || [],
            profileContext,
            customerPreferences,
          });

          const style = selectedStyle || draftData.selectedStyle || "whimsical";
          const theme = draftData.theme || "Adventure";
          const recipientName = draftData.recipientName || "the reader";

          const pagesWithImages = [];
          for (const page of storyPages) {
            try {
              const imageUrl = await generateIllustration(
                page.text,
                style,
                recipientName,
                theme,
                page.pageNumber,
                storyPages.length
              );
              pagesWithImages.push({ text: page.text, image: imageUrl });
            } catch (imgErr) {
              console.error(`Failed to generate illustration for page ${page.pageNumber}:`, imgErr);
              pagesWithImages.push({ text: page.text, image: "" });
            }
          }

          const created = await storage.createBook({
            userId: req.user!.id,
            title: draftData.title || `Book for ${recipientName}`,
            recipientName,
            theme,
            style,
            pages: pagesWithImages,
            format: "digital",
            status: "generated",
            draftId: draftId || null,
          });

          if (draftId) {
            await storage.updateDraft(draftId, { step: "preview", progress: 100 });
          }

          if (profileId) {
            const profile = await storage.getStoryProfile(profileId);
            if (profile && profile.userId === req.user!.id) {
              const history = [...(profile.storyHistory || []), {
                bookId: created.id,
                bookTitle: created.title,
                summary: pagesWithImages.map((p: any) => p.text).join(" ").slice(0, 500),
                themes: [theme].filter(Boolean) as string[],
                createdAt: new Date().toISOString(),
              }];
              storage.updateStoryProfile(profile.id, { storyHistory: history }).catch(() => {});
            }
          }

          storage.trackBehavior(req.user!.id, "book_generated", {
            bookId: created.id, theme, style, profileId: profileId || null, pageCount: pagesWithImages.length,
          }).catch(() => {});

          return created;
        },
      );
      if (book === undefined) return;

      res.status(201).json(book);
    } catch (err) { next(err); }
  });

  // ========== REGENERATE A SINGLE PAGE ==========
  app.post("/api/books/:id/regenerate-page", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }

      const body = parseBody(regeneratePageSchema, req.body, res);
      if (!body) return;
      const { pageIndex, newText } = body;
      const pages = [...(book.pages || [])];

      if (pageIndex < 0 || pageIndex >= pages.length) {
        return res.status(400).json({ message: "Invalid page index" });
      }

      const text = newText || pages[pageIndex].text;
      const imageUrl = await runWithAiQuota(
        req,
        res,
        next,
        "regen",
        "/api/books/:id/regenerate-page",
        getImageProvider(),
        () => generateIllustration(
          text,
          book.style || "whimsical",
          book.recipientName || "the character",
          book.theme || "Adventure",
          pageIndex + 1,
          pages.length
        ),
      );
      if (imageUrl === undefined) return;

      pages[pageIndex] = { text, image: imageUrl };

      const updated = await storage.updateBook(routeParam(req, "id"), { pages });
      res.json(updated);
    } catch (err) { next(err); }
  });

  // ========== UPDATE PAGE TEXT ==========
  app.patch("/api/books/:id/page/:pageIndex", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }

      const pageIndex = parseInt(routeParam(req, "pageIndex"));
      const body = parseBody(pageTextPatchSchema, req.body, res);
      if (!body) return;
      const { text } = body;
      const pages = [...(book.pages || [])];

      if (pageIndex < 0 || pageIndex >= pages.length) {
        return res.status(400).json({ message: "Invalid page index" });
      }

      pages[pageIndex] = { ...pages[pageIndex], text };
      const updated = await storage.updateBook(routeParam(req, "id"), { pages });
      res.json(updated);
    } catch (err) { next(err); }
  });

  // ========== FAVORITES ==========
  app.get("/api/favorites", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const favs = await storage.getFavoritesByUser(req.user!.id);
      res.json(favs);
    } catch (err) { next(err); }
  });

  app.post("/api/favorites", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(favoriteWriteSchema, req.body, res);
      if (!body) return;
      const { bookId } = body;
      const book = await storage.getBook(bookId);
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      const existing = await storage.getFavorite(req.user!.id, bookId);
      if (existing) {
        return res.status(409).json({ message: "Already favorited" });
      }
      const fav = await storage.createFavorite({ userId: req.user!.id, bookId });
      res.status(201).json(fav);
    } catch (err) { next(err); }
  });

  app.delete("/api/favorites/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const favorite = await storage.getFavoriteById(routeParam(req, "id"));
      if (!favorite) {
        return res.status(404).json({ message: "Favorite not found" });
      }
      if (favorite.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }
      await storage.deleteFavorite(favorite.id, req.user!.id);
      res.json({ message: "Removed" });
    } catch (err) { next(err); }
  });

  // ========== ORDERS ==========
  app.get("/api/orders", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orders = await storage.getOrdersByUser(req.user!.id);
      res.json(orders);
    } catch (err) { next(err); }
  });

  app.post("/api/orders", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      // The web client checks out through POST /api/checkout/create-session.
      // This route may still create a pending order, but it must not treat an
      // unverified client request as paid revenue.
      const body = parseBody(orderWriteSchema, req.body, res);
      if (!body) return;
      const { bookId, format, shippingAddress } = body;

      if (!BOOK_PRICES[format]) {
        return res.status(400).json({ message: "Unknown book format" });
      }

      const book = await storage.getBook(bookId);
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }

      const amount = BOOK_PRICES[format].amount;
      const order = await storage.createOrder({
        userId: req.user!.id,
        bookId,
        format,
        status: "pending",
        amount,
        shippingAddress: shippingAddress ? {
          name: shippingAddress.name || "",
          line1: shippingAddress.line1 || "",
          line2: shippingAddress.line2 || "",
          city: shippingAddress.city || "",
          state: shippingAddress.state || "",
          zip: shippingAddress.zip || "",
          country: shippingAddress.country || "",
        } : null,
        stripeSessionId: null,
        stripePaymentId: null,
      });

      storage.trackBehavior(req.user!.id, "order_created_pending", {
        orderId: order.id, bookId, format, amount,
      }).catch(() => {});

      res.status(201).json(order);
    } catch (err) { next(err); }
  });

  // ========== STORY PROFILES ==========
  app.get("/api/story-profiles", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profiles = await storage.getStoryProfilesByUser(req.user!.id);
      res.json(profiles);
    } catch (err) { next(err); }
  });

  app.get("/api/story-profiles/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await storage.getStoryProfile(routeParam(req, "id"));
      if (!profile || profile.userId !== req.user!.id) {
        return res.status(404).json({ message: "Profile not found" });
      }
      res.json(profile);
    } catch (err) { next(err); }
  });

  app.post("/api/story-profiles", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parseBody(storyProfileWriteSchema, req.body, res);
      if (!body) return;
      const profile = await storage.createStoryProfile({ ...body, userId: req.user!.id });
      await storage.trackBehavior(req.user!.id, "profile_created", { profileId: profile.id, name: profile.name, relationship: profile.relationship });
      res.status(201).json(profile);
    } catch (err) { next(err); }
  });

  app.patch("/api/story-profiles/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await storage.getStoryProfile(routeParam(req, "id"));
      if (!profile || profile.userId !== req.user!.id) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const body = parseBody(storyProfilePatchSchema, req.body, res);
      if (!body) return;
      const updated = await storage.updateStoryProfile(routeParam(req, "id"), body);
      res.json(updated);
    } catch (err) { next(err); }
  });

  app.delete("/api/story-profiles/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await storage.getStoryProfile(routeParam(req, "id"));
      if (!profile || profile.userId !== req.user!.id) {
        return res.status(404).json({ message: "Profile not found" });
      }
      await storage.deleteStoryProfile(routeParam(req, "id"));
      res.json({ message: "Deleted" });
    } catch (err) { next(err); }
  });

  // ========== CUSTOMER INSIGHTS ==========
  app.get("/api/insights", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const insights = await storage.getCustomerInsights(req.user!.id);
      res.json(insights || { totalSpent: 0, totalBooks: 0, totalOrders: 0, preferredThemes: [], preferredStyles: [], preferredFormats: [] });
    } catch (err) { next(err); }
  });

  // ========== PASSWORD CHANGE ==========
  app.post("/api/auth/change-password", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current and new password are required" });
      }

      const user = await storage.getUser(req.user!.id);
      if (!user) return res.status(404).json({ message: "User not found" });

      const { scrypt, timingSafeEqual } = await import("crypto");
      const { promisify } = await import("util");
      const scryptAsync = promisify(scrypt);

      const [hashed, salt] = user.password.split(".");
      const buf = (await scryptAsync(currentPassword, salt, 64)) as Buffer;
      const isValid = timingSafeEqual(buf, Buffer.from(hashed, "hex"));

      if (!isValid) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      const { randomBytes } = await import("crypto");
      const newSalt = randomBytes(16).toString("hex");
      const newBuf = (await scryptAsync(newPassword, newSalt, 64)) as Buffer;
      const newHash = `${newBuf.toString("hex")}.${newSalt}`;

      await storage.updateUser(req.user!.id, { password: newHash });
      res.json({ message: "Password updated successfully" });
    } catch (err) { next(err); }
  });

  return httpServer;
}
