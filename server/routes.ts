import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { setupAuth } from "./auth";
import { generateStory, generateIllustration, getStoryProvider, getImageProvider } from "./ai";
import { registerStripeRoutes, BOOK_PRICES } from "./stripe";
import { registerRpiWebhook } from "./rpiWebhook";
import { registerPrintAssetRoutes } from "./printAssets";
import {
  approvePhysicalOrder,
  refreshRpiOrderStatus,
  rejectPhysicalOrder,
  rpiAutoSubmitEnabled,
} from "./fulfillment";
import { isAdminUser } from "./owner";
import { getObjectStorage } from "./objectStorage";
import { resolveBookStyleKey } from "@shared/bookStyles";
import { extraCopyDiscountPercent } from "./pricing";
import { PRINT_TIMING_COPY } from "@shared/printTiming";
import { registerAdminRoutes } from "./adminRoutes";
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
import { loadBookPageImage, persistGeneratedIllustration, presentBook } from "./bookImages";
import { randomBytes } from "crypto";
import { EXAMPLE_BOOKS, OCCASIONS, examplesForOccasion, getExampleBook } from "@shared/examples";
import { quoteBookOrder } from "./pricing";
import { signSavedPhotoUrl, verifySavedPhotoSignature } from "./savedPhotoUrls";
import { deleteReferenceImageBlob } from "./uploads";
import {
  canDownloadBookPdf,
  canDownloadBooklet,
  PDF_CHECKOUT_MESSAGE,
  renderBookPdf,
  sanitizePdfFilename,
} from "./pdfExport";
import { renderBookletGuidePdf, renderBookletPdf } from "./bookletPdf";
import {
  estimateTotalPages,
  kickGenerationWorker,
  publicGenerationJob,
  retryGenerationJob,
  startGenerationWorker,
} from "./generationJobs";
import fs from "fs";
import {
  cleanupExpiredUploads,
  consumeReferenceImage,
  handlePhotoUpload,
  isUploadId,
  publicUploadPath,
  readReferenceImageBlob,
  referenceObjectKey,
  resolveUploadDiskPath,
  sanitizeOriginalFilename,
  unlinkUploadedFile,
  validateUploadedImage,
} from "./uploads";


async function resolveCast(userId: string, draftData: Record<string, any>) {
  const requested = Array.isArray(draftData.cast) ? draftData.cast : [];
  const ids = collectUploadIds(draftData);
  const cast = [];
  for (const uploadId of ids) {
    const upload = await storage.getUpload(uploadId);
    if (!upload || upload.userId !== userId) continue;
    const requestedMember = requested.find((member: { uploadId?: string }) => member.uploadId === uploadId);
    cast.push({
      uploadId,
      name: String(requestedMember?.name || upload.personLabel || upload.filename || "Saved person").slice(0, 120),
      role: String(requestedMember?.role || "character").slice(0, 120),
    });
  }
  return cast;
}

function collectUploadIds(draftData: Record<string, any>): string[] {
  const raw = [
    ...(Array.isArray(draftData.uploadIds) ? draftData.uploadIds : []),
    ...(Array.isArray(draftData.photos) ? draftData.photos : []),
  ];
  const ids = raw
    .map((value) => String(value).split("/").pop() || "")
    .filter((value) => isUploadId(value));
  return [...new Set(ids)].slice(0, 5);
}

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
  registerRpiWebhook(app);
  registerPrintAssetRoutes(app);
  registerAdminRoutes(app);
  startGenerationWorker();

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
      const draft = await storage.createDraft({
        ...body,
        selectedStyle: body.selectedStyle ? resolveBookStyleKey(body.selectedStyle) : body.selectedStyle,
        userId: req.user!.id,
        title: body.title || "Untitled Story",
      });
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
      const updated = await storage.updateDraft(routeParam(req, "id"), {
        ...body,
        selectedStyle: body.selectedStyle ? resolveBookStyleKey(body.selectedStyle) : body.selectedStyle,
      });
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
      res.json(books.map((book) => presentBook(book)));
    } catch (err) { next(err); }
  });

  app.get("/api/books/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      const entitled = await canDownloadBookPdf(req.user!.id, book.id);
      const bookletEntitled = await canDownloadBooklet(req.user!.id, book.id);
      const bookOrders = await storage.getOrdersByBook(req.user!.id, book.id);
      const printOrders = bookOrders
        .filter((order) => order.format === "softcover" || order.format === "hardcover")
        .map((order) => ({
          id: order.id,
          format: order.format,
          status: order.status,
          fulfillmentStatus: order.fulfillmentStatus,
          rpiOrderStatus: order.rpiOrderStatus,
          trackingNumber: order.trackingNumber,
          trackingCarrier: order.trackingCarrier,
          trackingUrl: order.trackingUrl,
          printError: order.printError,
        }));
      res.json({
        ...presentBook(book),
        canDownloadPdf: entitled,
        hasPaidDigitalOrder: entitled,
        canDownloadBooklet: bookletEntitled,
        printOrders,
      });
    } catch (err) { next(err); }
  });

  app.get("/api/books/:id/pdf", requireAuth, async (req: Request, res: Response) => {
    const bookId = routeParam(req, "id");
    try {
      const book = await storage.getBook(bookId);
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }

      const entitled = await canDownloadBookPdf(req.user!.id, book.id);
      if (!entitled) {
        return res.status(403).json({ message: PDF_CHECKOUT_MESSAGE });
      }

      const pdf = await renderBookPdf(book);
      const filename = sanitizePdfFilename(book.title, book.id);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(pdf);
    } catch {
      console.error("PDF export failed", { bookId });
      if (!res.headersSent) {
        res.status(500).json({ message: "Could not generate the PDF. Please try again." });
      }
    }
  });

  app.get("/api/books/:id/booklet.pdf", requireAuth, async (req: Request, res: Response) => {
    const bookId = routeParam(req, "id");
    try {
      const book = await storage.getBook(bookId);
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      const entitled = await canDownloadBooklet(req.user!.id, book.id);
      if (!entitled) {
        return res.status(403).json({ message: "A paid order is required to download the print-at-home booklet." });
      }
      const paper = req.query.paper === "a4" ? "a4" : "letter";
      const sides = req.query.sides === "simplex" ? "simplex" : "duplex";
      const pdf = await renderBookletPdf(book, { paper, sides });
      const filename = sanitizePdfFilename(book.title, book.id).replace(/\.pdf$/, `-booklet-${paper}-${sides}.pdf`);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(pdf);
    } catch {
      console.error("Booklet export failed", { bookId });
      if (!res.headersSent) {
        res.status(500).json({ message: "Could not generate the booklet PDF. Please try again." });
      }
    }
  });

  app.get("/api/books/:id/booklet-guide.pdf", requireAuth, async (req: Request, res: Response) => {
    const bookId = routeParam(req, "id");
    try {
      const book = await storage.getBook(bookId);
      if (!book || book.userId !== req.user!.id) {
        return res.status(404).json({ message: "Book not found" });
      }
      const entitled = await canDownloadBooklet(req.user!.id, book.id);
      if (!entitled) {
        return res.status(403).json({ message: "A paid order is required to download the booklet guide." });
      }
      const paper = req.query.paper === "a4" ? "a4" : "letter";
      const pdf = await renderBookletGuidePdf(paper);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", "attachment; filename=\"taleweaver-booklet-guide.pdf\"");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(pdf);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({ message: "Could not generate the booklet guide. Please try again." });
      }
    }
  });

  app.get("/api/books/:id/pages/:pageIndex/image", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book) {
        return res.status(404).json({ message: "Book not found" });
      }
      if (book.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }

      const pageIndex = Number.parseInt(routeParam(req, "pageIndex"), 10);
      const pages = book.pages || [];
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pages.length) {
        return res.status(404).json({ message: "Page image not found" });
      }

      const image = pages[pageIndex]?.image || "";
      if (!image) {
        return res.status(404).json({ message: "Page image not found" });
      }

      if (image.startsWith("https://") || image.startsWith("http://")) {
        return res.redirect(image);
      }

      const stored = await loadBookPageImage(image);
      if (!stored) {
        return res.status(404).json({ message: "Page image not found" });
      }

      res.setHeader("Content-Type", stored.contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Content-Disposition", "inline");
      res.send(stored.body);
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

      res.status(201).json(presentBook(book));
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
      res.json(updated ? presentBook(updated) : updated);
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

      const bytes = await readReferenceImageBlob(uploadRecord.path);
      if (!bytes) {
        return res.status(404).json({ message: "Photo not found" });
      }

      res.setHeader("Content-Type", uploadRecord.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Disposition", "inline");
      res.send(bytes);
    } catch (err) { next(err); }
  });

  app.patch("/api/uploads/:id/retention", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadId = routeParam(req, "id");
      const retention = req.body?.retention === "save" ? "save" : "delete";
      const personLabel = typeof req.body?.personLabel === "string" ? req.body.personLabel.slice(0, 120) : null;
      const updated = await storage.updateUploadRetention(uploadId, req.user!.id, {
        retention,
        consentAt: new Date(),
        personLabel,
      });
      if (!updated) return res.status(404).json({ message: "Photo not found" });
      res.json({
        id: updated.id,
        retention: updated.retention,
        consentAt: updated.consentAt,
        personLabel: updated.personLabel,
      });
    } catch (err) { next(err); }
  });

  app.get("/api/saved-photos", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const saved = (await storage.getUploadsByUser(req.user!.id)).filter((upload) => upload.retention === "save");
      res.json(saved.map((upload) => ({
        id: upload.id,
        personLabel: upload.personLabel || upload.filename,
        consentAt: upload.consentAt,
        image: signSavedPhotoUrl(upload.id, req.user!.id),
      })));
    } catch (err) { next(err); }
  });

  app.get("/api/saved-photos/:id/image", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadId = routeParam(req, "id");
      const userId = String(req.query.uid || "");
      const expires = String(req.query.expires || "");
      const sig = String(req.query.sig || "");
      if (!verifySavedPhotoSignature(uploadId, userId, expires, sig)) {
        return res.status(403).json({ message: "Signed photo link is invalid or expired" });
      }
      const uploadRecord = await storage.getUpload(uploadId);
      if (!uploadRecord || uploadRecord.userId !== userId || uploadRecord.retention !== "save") {
        return res.status(404).json({ message: "Photo not found" });
      }
      const bytes = await readReferenceImageBlob(uploadRecord.path);
      if (!bytes) return res.status(404).json({ message: "Photo not found" });
      res.setHeader("Content-Type", uploadRecord.mimeType);
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(bytes);
    } catch (err) { next(err); }
  });

  app.delete("/api/saved-photos", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const saved = (await storage.getUploadsByUser(req.user!.id)).filter((upload) => upload.retention === "save");
      for (const upload of saved) {
        const claimed = await storage.claimUpload(upload.id, req.user!.id);
        if (claimed) await deleteReferenceImageBlob(claimed.path);
      }
      res.json({ deleted: saved.length });
    } catch (err) { next(err); }
  });

  app.delete("/api/account", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const owned = await storage.getUploadsByUser(req.user!.id);
      for (const upload of owned) {
        await deleteReferenceImageBlob(upload.path);
      }
      await storage.deleteUserAccount(req.user!.id);
      req.logout?.(() => {});
      res.json({ message: "Account deleted" });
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

      const retention = req.body?.retention === "save" ? "save" : "delete";
      const personLabel = typeof req.body?.personLabel === "string" ? req.body.personLabel.slice(0, 120) : null;
      const consentAt = new Date();
      const results = [];
      for (const { file, mimeType } of validated) {
        const uploadRecord = await storage.createUpload({
          userId: req.user!.id,
          filename: sanitizeOriginalFilename(file.originalname),
          path: file.filename,
          mimeType,
          size: file.size,
          retention,
          consentAt,
          personLabel,
        });
        const objectKey = referenceObjectKey(req.user!.id, uploadRecord.id, mimeType);
        const diskPath = resolveUploadDiskPath(file.filename);
        if (!diskPath) {
          await storage.claimUpload(uploadRecord.id, req.user!.id);
          throw Object.assign(new Error("Invalid upload filename"), { status: 400 });
        }
        const bytes = await fs.promises.readFile(diskPath);
        await getObjectStorage().putObject(objectKey, bytes, mimeType);
        await storage.updateUploadPath(uploadRecord.id, objectKey);
        await unlinkUploadedFile(file.filename);
        results.push({
          ...uploadRecord,
          retention,
          consentAt,
          personLabel,
          path: retention === "save" ? signSavedPhotoUrl(uploadRecord.id, req.user!.id) : publicUploadPath(uploadRecord.id),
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
          subject: draftData.subject || "the grown-up family member",
          bookType: draftData.bookType || "Story Book",
          bookLength: draftData.bookLength || "32 pages",
          dedication: draftData.interviewAnswers?.dedication,
          style: draftData.selectedStyle || "animated-movie",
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
      const { pageText, style, recipientName, subject, theme, pageNumber, totalPages } = body;

      const imageUrl = await runWithAiQuota(
        req,
        res,
        next,
        "illustration",
        "/api/generate/illustration",
        getImageProvider(),
        () => generateIllustration(
          pageText,
          style || "animated-movie",
          subject || recipientName || "the grown-up family member",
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

      if (profileId) {
        const profile = await storage.getStoryProfile(profileId);
        if (profile && profile.userId !== req.user!.id) {
          return res.status(404).json({ message: "Profile not found" });
        }
      }

      let eventId: string;
      try {
        eventId = await enforceAiQuota({
          userId: req.user!.id,
          kind: "book",
          route: "/api/generate/book",
        });
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          return res.status(429).json({ message: err.message });
        }
        throw err;
      }

      const totalPages = estimateTotalPages(
        draftData.bookLength || "32 pages",
        draftData.recipientAge || "5",
      );

      try {
        const job = await storage.createGenerationJob({
          userId: req.user!.id,
          bookId: null,
          status: "queued",
          totalPages,
          completedPages: 0,
          failedPages: 0,
          pageStatuses: [],
          error: null,
          storyPayload: {
            draftId: draftId || null,
            selectedStyle: selectedStyle || draftData.selectedStyle || "animated-movie",
            profileId: profileId || null,
            title: draftData.title || `Book for ${draftData.recipientName || "the reader"}`,
            recipientName: draftData.recipientName || "the reader",
            recipientAge: draftData.recipientAge || "5",
            theme: draftData.theme || "Adventure",
            subject: draftData.subject || "the grown-up family member",
            bookType: draftData.bookType || "Story Book",
            bookLength: draftData.bookLength || "32 pages",
            dedication: draftData.interviewAnswers?.dedication,
            interviewAnswers: draftData.interviewAnswers || {},
            messages: draftData.messages || [],
            usageEventId: eventId,
            uploadIds: collectUploadIds(draftData),
            cast: await resolveCast(req.user!.id, draftData),
          },
        });

        kickGenerationWorker();
        res.status(202).json({
          jobId: job.id,
          status: job.status,
          totalPages: job.totalPages,
          completedPages: job.completedPages,
        });
      } catch (err) {
        await completeAiUsage({
          eventId,
          provider: `${getStoryProvider()}+${getImageProvider()}`,
          status: "error",
          durationMs: 0,
        }).catch(() => {});
        throw err;
      }
    } catch (err) { next(err); }
  });

  app.get("/api/generation-jobs/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const job = await storage.getGenerationJob(routeParam(req, "id"));
      if (!job) {
        return res.status(404).json({ message: "Generation job not found" });
      }
      if (job.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }
      res.json(publicGenerationJob(job));
    } catch (err) { next(err); }
  });

  app.post("/api/generation-jobs/:id/retry", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const job = await storage.getGenerationJob(routeParam(req, "id"));
      if (!job) {
        return res.status(404).json({ message: "Generation job not found" });
      }
      if (job.userId !== req.user!.id) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (job.status !== "failed") {
        return res.status(409).json({ message: "Only failed generation jobs can be retried" });
      }
      const retried = await retryGenerationJob(job);
      res.status(202).json(publicGenerationJob(retried));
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
      const draft = book.draftId ? await storage.getDraft(book.draftId) : undefined;
      const imageUrl = await runWithAiQuota(
        req,
        res,
        next,
        "regen",
        "/api/books/:id/regenerate-page",
        getImageProvider(),
        () => generateIllustration(
          pages[pageIndex].caption || text,
          book.style || "animated-movie",
          draft?.subject || "the grown-up family member",
          book.theme || "Adventure",
          pageIndex + 1,
          pages.length,
          pages[pageIndex].imagePrompt,
        ),
      );
      if (imageUrl === undefined) return;

      const objectKey = await persistGeneratedIllustration({
        userId: req.user!.id,
        bookId: book.id,
        pageIndex,
        imageResult: imageUrl,
      });
      pages[pageIndex] = { ...pages[pageIndex], text, image: objectKey };

      const updated = await storage.updateBook(routeParam(req, "id"), { pages });
      res.json(updated ? presentBook(updated) : updated);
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
      res.json(updated ? presentBook(updated) : updated);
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

  function requireOwner(req: Request, res: Response, next: NextFunction) {
    if (!req.isAuthenticated || !req.isAuthenticated()) {
      return res.status(401).json({ message: "Not authenticated" });
    }
    if (!isAdminUser(req.user as { email?: string })) {
      return res.status(403).json({ message: "Admin access required" });
    }
    next();
  }

  async function presentReviewOrder(orderId: string) {
    const order = await storage.getOrder(orderId);
    if (!order) return null;
    const book = await storage.getBook(order.bookId);
    const user = await storage.getUser(order.userId);
    return {
      id: order.id,
      format: order.format,
      status: order.status,
      amount: order.amount,
      fulfillmentStatus: order.fulfillmentStatus,
      printSku: order.printSku,
      printPageCount: order.printPageCount,
      reviewNote: order.reviewNote,
      printError: order.printError,
      shippingAddress: order.shippingAddress,
      createdAt: order.createdAt,
      customer: user ? { name: user.name, email: user.email } : null,
      book: book ? {
        id: book.id,
        title: book.title,
        recipientName: book.recipientName,
        theme: book.theme,
        style: book.style,
        pages: (book.pages || []).map((page, index) => ({
          text: page.text,
          image: `/api/admin/print-orders/${order.id}/pages/${index}/image`,
        })),
      } : null,
      coverPdfUrl: order.coverObjectKey ? `/api/admin/print-orders/${order.id}/pdf/cover` : null,
      interiorPdfUrl: order.interiorObjectKey ? `/api/admin/print-orders/${order.id}/pdf/interior` : null,
    };
  }

  app.get("/api/admin/print-orders", requireOwner, async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const orders = await storage.listPrintReviewOrders();
      const presented = await Promise.all(orders.map((order) => presentReviewOrder(order.id)));
      res.json({
        autoSubmit: rpiAutoSubmitEnabled(),
        orders: presented.filter(Boolean),
      });
    } catch (err) { next(err); }
  });

  app.get("/api/admin/print-orders/:id", requireOwner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const presented = await presentReviewOrder(routeParam(req, "id"));
      if (!presented) return res.status(404).json({ message: "Order not found" });
      res.json(presented);
    } catch (err) { next(err); }
  });

  app.get("/api/admin/print-orders/:id/pdf/:kind", requireOwner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await storage.getOrder(routeParam(req, "id"));
      if (!order) return res.status(404).json({ message: "Order not found" });
      const kind = routeParam(req, "kind");
      const key = kind === "cover" ? order.coverObjectKey : kind === "interior" ? order.interiorObjectKey : null;
      if (!key) return res.status(404).json({ message: "Print file not found" });
      const stored = await getObjectStorage().getObject(key);
      if (!stored) return res.status(404).json({ message: "Print file not found" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Content-Disposition", `inline; filename="${kind}.pdf"`);
      res.send(stored.body);
    } catch (err) { next(err); }
  });

  app.get("/api/admin/print-orders/:id/pages/:pageIndex/image", requireOwner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await storage.getOrder(routeParam(req, "id"));
      if (!order) return res.status(404).json({ message: "Order not found" });
      const book = await storage.getBook(order.bookId);
      if (!book) return res.status(404).json({ message: "Book not found" });
      const pageIndex = Number.parseInt(routeParam(req, "pageIndex"), 10);
      const pages = book.pages || [];
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pages.length) {
        return res.status(404).json({ message: "Page not found" });
      }
      const loaded = await loadBookPageImage(pages[pageIndex]?.image);
      if (!loaded) return res.status(404).json({ message: "Image not found" });
      res.setHeader("Content-Type", loaded.contentType);
      res.setHeader("Cache-Control", "private, no-store");
      res.send(loaded.body);
    } catch (err) { next(err); }
  });

  app.post("/api/admin/print-orders/:id/approve", requireOwner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await approvePhysicalOrder(routeParam(req, "id"));
      if (!order) return res.status(404).json({ message: "Order not found" });
      res.json(await presentReviewOrder(order.id));
    } catch (err) { next(err); }
  });

  app.post("/api/admin/print-orders/:id/reject", requireOwner, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const note = typeof req.body?.note === "string" ? req.body.note : "";
      const order = await rejectPhysicalOrder(routeParam(req, "id"), note);
      if (!order) return res.status(404).json({ message: "Order not found" });
      res.json(await presentReviewOrder(order.id));
    } catch (err: any) {
      if (err?.message) return res.status(400).json({ message: err.message });
      next(err);
    }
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

  app.get("/api/pricing", (_req: Request, res: Response) => {
    res.json({
      digital: BOOK_PRICES.digital.amount,
      softcover: BOOK_PRICES.softcover.amount,
      hardcover: BOOK_PRICES.hardcover.amount,
      extraCopyDiscountPercent: extraCopyDiscountPercent(),
      printTiming: PRINT_TIMING_COPY,
    });
  });

  app.get("/api/examples", (_req: Request, res: Response) => {
    res.json(EXAMPLE_BOOKS.map(({ pages, ...book }) => ({ ...book, cover: pages[0]?.image || "" })));
  });

  app.get("/api/examples/:slug", (req: Request, res: Response) => {
    const book = getExampleBook(routeParam(req, "slug"));
    if (!book) return res.status(404).json({ message: "Example not found" });
    res.json(book);
  });

  app.get("/api/examples/:slug/pdf", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = getExampleBook(routeParam(req, "slug"));
      if (!book) return res.status(404).json({ message: "Example not found" });
      const pdf = await renderBookPdf({
        id: `example-${book.slug}`,
        userId: "examples",
        title: book.title,
        recipientName: book.recipientName,
        theme: book.theme,
        style: book.style,
        pages: book.pages,
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${book.slug}.pdf"`);
      res.send(pdf);
    } catch (err) { next(err); }
  });

  app.get("/api/occasions/:slug", (req: Request, res: Response) => {
    const occasion = OCCASIONS.find((item) => item.slug === routeParam(req, "slug"));
    if (!occasion) return res.status(404).json({ message: "Occasion not found" });
    res.json({ ...occasion, examples: examplesForOccasion(occasion.slug) });
  });

  app.get("/api/books/:id/quote", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) return res.status(404).json({ message: "Book not found" });
      const format = String(req.query.format || "hardcover") as "digital" | "softcover" | "hardcover";
      if (!["digital", "softcover", "hardcover"].includes(format)) {
        return res.status(400).json({ message: "Unknown book format" });
      }
      const prior = await storage.getOrdersByBook(req.user!.id, book.id);
      const paidDigital = prior.some((order) => order.status === "paid" && order.format === "digital");
      const alreadyCredited = prior.some((order) => order.status === "paid" && (order.creditCents || 0) > 0);
      const user = await storage.getUser(req.user!.id);
      res.json(quoteBookOrder({
        format,
        quantity: Number(req.query.quantity || 1),
        paidDigitalCents: paidDigital ? 1999 : 0,
        alreadyCredited,
        subscriptionTier: user?.subscriptionTier,
      }));
    } catch (err) { next(err); }
  });

  app.post("/api/books/:id/share", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) return res.status(404).json({ message: "Book not found" });
      const token = book.shareToken || randomBytes(24).toString("base64url");
      const updated = await storage.updateBook(book.id, { shareToken: token });
      res.json({ token, url: `/share/${token}`, book: updated });
    } catch (err) { next(err); }
  });

  app.delete("/api/books/:id/share", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book || book.userId !== req.user!.id) return res.status(404).json({ message: "Book not found" });
      await storage.updateBook(book.id, { shareToken: null });
      res.json({ message: "Share link revoked" });
    } catch (err) { next(err); }
  });

  app.get("/api/share/:token", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBookByShareToken(routeParam(req, "token"));
      if (!book) return res.status(404).json({ message: "Preview not found" });
      res.json({
        id: book.id,
        title: book.title,
        pages: (book.pages || []).map((page, index) => ({
          ...page,
          image: page.image ? `/api/share/${routeParam(req, "token")}/pages/${index}/image` : "",
        })),
        canDownloadPdf: false,
        canDownloadBooklet: false,
        viewOnly: true,
      });
    } catch (err) { next(err); }
  });

  app.get("/api/share/:token/pages/:pageIndex/image", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const book = await storage.getBookByShareToken(routeParam(req, "token"));
      if (!book) return res.status(404).json({ message: "Preview not found" });
      const pageIndex = Number.parseInt(routeParam(req, "pageIndex"), 10);
      const image = book.pages?.[pageIndex]?.image || "";
      if (!image) return res.status(404).json({ message: "Page image not found" });
      const stored = await loadBookPageImage(image);
      if (!stored) return res.status(404).json({ message: "Page image not found" });
      res.setHeader("Content-Type", stored.contentType);
      res.setHeader("Cache-Control", "private, no-store");
      res.send(stored.body);
    } catch (err) { next(err); }
  });

  return httpServer;
}
