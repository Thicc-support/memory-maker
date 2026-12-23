import os from "os";
import pLimit from "p-limit";
import type { GenerationJob, GenerationPageStatus, GenerationStoryPayload } from "@shared/schema";
import { generateIllustration, generateStory, getImageProvider, getStoryProvider, pageCountForLength } from "./ai";
import { persistGeneratedIllustration } from "./bookImages";
import { consumeReferenceImages, readReferenceImageBlob } from "./uploads";
import { pool } from "./db";
import { completeAiUsage } from "./quotas";
import { storage } from "./storage";
import { resolveBookStyleKey } from "@shared/bookStyles";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
const POLL_MS = 1500;
const HEARTBEAT_MS = 10_000;

let workerStarted = false;
let workerBusy = false;

export function getGenerationConcurrency(): number {
  const parsed = Number.parseInt(process.env.GENERATION_CONCURRENCY || "2", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 2;
  return Math.min(parsed, 4);
}

export function getGenerationStaleMs(): number {
  const parsed = Number.parseInt(process.env.GENERATION_STALE_MS || "120000", 10);
  return Number.isFinite(parsed) && parsed >= 15_000 ? parsed : 120_000;
}

export function publicGenerationJob(job: GenerationJob) {
  return {
    id: job.id,
    status: job.status,
    totalPages: job.totalPages,
    completedPages: job.completedPages,
    failedPages: job.failedPages,
    bookId: job.bookId,
    error: job.error,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    completedAt: job.completedAt,
  };
}

function safeErrorMessage(kind: "story" | "illustration" | "storage" | "interrupted" | "generic", pageNumber?: number): string {
  if (kind === "story") return "Story generation failed. Please try again.";
  if (kind === "illustration") {
    return pageNumber
      ? `Illustration failed for page ${pageNumber}. Please retry the failed pages.`
      : "One or more illustrations failed. Please retry the failed pages.";
  }
  if (kind === "storage") return "Generated illustrations could not be stored. Please try again.";
  if (kind === "interrupted") return "Generation was interrupted. Please retry.";
  return "Book generation failed. Please try again.";
}

function redactForLog(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value ?? "");
  return text
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/g, "[image]")
    .replace(/(api[_-]?key|secret|token|password)[=:]\s*\S+/gi, "$1=[redacted]")
    .slice(0, 300);
}

function emptyPageStatuses(totalPages: number): GenerationPageStatus[] {
  return Array.from({ length: totalPages }, (_, index) => ({
    pageNumber: index + 1,
    status: "pending",
    error: null,
  }));
}

function countStatuses(pageStatuses: GenerationPageStatus[]) {
  return {
    completedPages: pageStatuses.filter((page) => page.status === "completed").length,
    failedPages: pageStatuses.filter((page) => page.status === "failed").length,
  };
}

async function heartbeat(jobId: string): Promise<void> {
  await pool.query(
    `UPDATE generation_jobs
     SET heartbeat_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND status = 'running'`,
    [jobId],
  );
}

export async function recoverStaleGenerationJobs(now = new Date()): Promise<number> {
  const staleMs = getGenerationStaleMs();
  const cutoff = new Date(now.getTime() - staleMs);
  const result = await pool.query(
    `UPDATE generation_jobs
     SET status = 'failed',
         error = $2,
         completed_at = NOW(),
         updated_at = NOW(),
         worker_id = NULL
     WHERE status = 'running'
       AND (
         heartbeat_at IS NULL AND (started_at IS NULL OR started_at < $1)
         OR heartbeat_at < $1
       )
     RETURNING id`,
    [cutoff, safeErrorMessage("interrupted")],
  );
  return result.rowCount ?? 0;
}

export async function claimNextGenerationJob(): Promise<GenerationJob | undefined> {
  const result = await pool.query(
    `UPDATE generation_jobs
     SET status = 'running',
         started_at = COALESCE(started_at, NOW()),
         heartbeat_at = NOW(),
         worker_id = $1,
         error = NULL,
         completed_at = NULL,
         updated_at = NOW()
     WHERE id = (
       SELECT id
       FROM generation_jobs
       WHERE status = 'queued'
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id`,
    [WORKER_ID],
  );
  const id = result.rows[0]?.id as string | undefined;
  if (!id) return undefined;
  return storage.getGenerationJob(id);
}

async function setPageStatus(
  jobId: string,
  pageIndex: number,
  status: GenerationPageStatus,
): Promise<GenerationPageStatus[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{ page_statuses: GenerationPageStatus[] }>(
      `SELECT page_statuses FROM generation_jobs WHERE id = $1 FOR UPDATE`,
      [jobId],
    );
    const pageStatuses = [...(current.rows[0]?.page_statuses || [])];
    pageStatuses[pageIndex] = status;
    const counts = countStatuses(pageStatuses);
    await client.query(
      `UPDATE generation_jobs
       SET page_statuses = $2::jsonb,
           completed_pages = $3,
           failed_pages = $4,
           heartbeat_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [jobId, JSON.stringify(pageStatuses), counts.completedPages, counts.failedPages],
    );
    await client.query("COMMIT");
    return pageStatuses;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function saveBookPage(bookId: string, pageIndex: number, page: { text: string; image: string; type?: string; caption?: string; imagePrompt?: string; frontMatterKind?: string }): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query<{ pages: Array<{ text: string; image: string }> }>(
      `SELECT pages FROM books WHERE id = $1 FOR UPDATE`,
      [bookId],
    );
    const pages = [...(current.rows[0]?.pages || [])];
    pages[pageIndex] = page;
    await client.query(`UPDATE books SET pages = $2::jsonb WHERE id = $1`, [bookId, JSON.stringify(pages)]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function loadProfileContext(userId: string, profileId?: string | null) {
  if (!profileId) return undefined;
  const profile = await storage.getStoryProfile(profileId);
  if (!profile || profile.userId !== userId) return undefined;
  return {
    name: profile.name,
    relationship: profile.relationship,
    age: profile.age || undefined,
    personality: profile.personality || undefined,
    appearance: profile.appearance || undefined,
    interests: profile.interests || undefined,
    catchphrases: profile.catchphrases || undefined,
    storyHistory: (profile.storyHistory || []).map((history) => ({
      bookTitle: history.bookTitle,
      summary: history.summary,
      themes: history.themes,
    })),
    aiNotes: profile.aiNotes || undefined,
  };
}

async function finishUsage(payload: GenerationStoryPayload, status: "success" | "error", started: number) {
  if (!payload.usageEventId) return;
  await completeAiUsage({
    eventId: payload.usageEventId,
    provider: `${getStoryProvider()}+${getImageProvider()}`,
    status,
    durationMs: Date.now() - started,
  }).catch(() => {});
}

async function releaseReferenceImages(job: GenerationJob): Promise<void> {
  const payload = (job.storyPayload || {}) as GenerationStoryPayload;
  const uploadIds = payload.uploadIds || [];
  if (uploadIds.length === 0) return;
  await consumeReferenceImages(storage, uploadIds, job.userId);
}

async function markJobFailed(job: GenerationJob, error: string, pageStatuses?: GenerationPageStatus[]) {
  const statuses = pageStatuses || job.pageStatuses || [];
  const counts = countStatuses(statuses);
  await storage.updateGenerationJob(job.id, {
    status: "failed",
    error,
    pageStatuses: statuses,
    completedPages: counts.completedPages,
    failedPages: counts.failedPages,
    completedAt: new Date(),
    updatedAt: new Date(),
    workerId: null,
  });
  await releaseReferenceImages(job).catch((err) => {
    console.error("Failed to delete reference images after generation failure:", err);
  });
}

export async function processGenerationJob(jobId: string): Promise<void> {
  const started = Date.now();
  let job = await storage.getGenerationJob(jobId);
  if (!job) return;

  const payload = (job.storyPayload || {}) as GenerationStoryPayload;
  const heartbeatTimer = setInterval(() => {
    heartbeat(jobId).catch(() => {});
  }, HEARTBEAT_MS);

  try {
    const style = resolveBookStyleKey(payload.selectedStyle);
    const theme = payload.theme || "Adventure";
    const recipientName = payload.recipientName || "the reader";
    let bookId = job.bookId;
    let pages = bookId ? ((await storage.getBook(bookId))?.pages || []) : [];
    let pageStatuses = [...(job.pageStatuses || [])];

    if (!bookId || pages.length === 0) {
      let storyPages;
      try {
        const customerInsightsData = await storage.getCustomerInsights(job.userId);
        storyPages = await generateStory({
          title: payload.title || `Book for ${recipientName}`,
          recipientName,
          recipientAge: payload.recipientAge || "5",
          theme,
          subject: payload.subject || "the grown-up family member",
          bookType: payload.bookType || "Story Book",
          bookLength: payload.bookLength || "32 pages",
          dedication: payload.dedication,
          style,
          interviewAnswers: payload.interviewAnswers || {},
          messages: payload.messages || [],
          cast: (payload.cast || []).map((person) => ({ ...person, hasReferenceImage: true })),
          profileContext: await loadProfileContext(job.userId, payload.profileId),
          customerPreferences: customerInsightsData ? {
            preferredThemes: customerInsightsData.preferredThemes as string[],
            preferredStyles: customerInsightsData.preferredStyles as string[],
            totalBooks: customerInsightsData.totalBooks,
          } : undefined,
        });
      } catch (err) {
        console.error("Story generation failed:", redactForLog(err));
        await markJobFailed(job, safeErrorMessage("story"));
        await finishUsage(payload, "error", started);
        return;
      }

      pages = storyPages.map((page) => ({ ...page, image: "" }));
      pageStatuses = emptyPageStatuses(pages.length);

      const created = await storage.createBook({
        userId: job.userId,
        title: payload.title || `Book for ${recipientName}`,
        recipientName,
        theme,
        style,
        pages,
        format: "digital",
        status: "generating",
        draftId: payload.draftId || null,
        castUploadIds: payload.uploadIds || [],
      });
      bookId = created.id;
      await storage.updateGenerationJob(job.id, {
        bookId,
        totalPages: pages.length,
        pageStatuses,
        completedPages: 0,
        failedPages: 0,
        updatedAt: new Date(),
        heartbeatAt: new Date(),
      });
    } else if (pageStatuses.length !== pages.length) {
      pageStatuses = pages.map((page, index) => {
        const existing = pageStatuses[index];
        if (page.image) {
          return { pageNumber: index + 1, status: "completed" as const, error: null };
        }
        return existing || { pageNumber: index + 1, status: "pending" as const, error: null };
      });
    }

    const limit = pLimit(getGenerationConcurrency());
    await Promise.all(pages.map((page, pageIndex) => limit(async () => {
      const currentJob = await storage.getGenerationJob(jobId);
      const currentBook = bookId ? await storage.getBook(bookId) : undefined;
      const existingImage = currentBook?.pages?.[pageIndex]?.image;
      const textOnly = page.type === "front-matter" || page.type === "end";
      if (currentJob?.pageStatuses?.[pageIndex]?.status === "completed" && (existingImage || textOnly)) {
        return;
      }

      await setPageStatus(jobId, pageIndex, { pageNumber: pageIndex + 1, status: "running", error: null });

      try {
        // TODO(fast-follow): load owned character reference photo bytes for this
        // job/draft and pass them into generateIllustration(). storyPayload does
        // not currently carry upload IDs or image bytes, so illustrations are
        // text-prompt only. After generation (success or failure), consume and
        // delete those reference images immediately and rely on UPLOAD_TTL_MS
        // cleanup as a safety net.
        if (page.type === "front-matter" || page.type === "end") {
          await saveBookPage(bookId!, pageIndex, { ...page, image: page.image || "" });
          await setPageStatus(jobId, pageIndex, { pageNumber: pageIndex + 1, status: "completed", error: null });
          return;
        }
        const references = [];
        for (const uploadId of payload.uploadIds || []) {
          const upload = await storage.getUpload(uploadId);
          if (!upload || upload.userId !== job!.userId) continue;
          const bytes = await readReferenceImageBlob(upload.path);
          if (!bytes) continue;
          references.push({ mimeType: upload.mimeType, base64: bytes.toString("base64") });
        }
        const imageResult = await generateIllustration(
          page.caption || page.text,
          style,
          payload.subject || "the grown-up family member",
          theme,
          pageIndex + 1,
          pages.length,
          page.imagePrompt,
          references,
          (payload.cast || []).map((person) => ({ name: person.name, role: person.role })),
        );
        const objectKey = await persistGeneratedIllustration({
          userId: job!.userId,
          bookId: bookId!,
          pageIndex,
          imageResult,
        });
        await saveBookPage(bookId!, pageIndex, { ...page, image: objectKey });
        await setPageStatus(jobId, pageIndex, { pageNumber: pageIndex + 1, status: "completed", error: null });
      } catch (err) {
        console.error(`Illustration failed for page ${pageIndex + 1}:`, redactForLog(err));
        await saveBookPage(bookId!, pageIndex, { ...page, image: "" });
        await setPageStatus(jobId, pageIndex, {
          pageNumber: pageIndex + 1,
          status: "failed",
          error: safeErrorMessage("illustration", pageIndex + 1),
        });
      }
    })));

    const finished = await storage.getGenerationJob(jobId);
    const finalStatuses = finished?.pageStatuses || [];
    const counts = countStatuses(finalStatuses);
    const book = bookId ? await storage.getBook(bookId) : undefined;

    if (counts.failedPages > 0) {
      await markJobFailed(
        finished || job,
        safeErrorMessage("illustration"),
        finalStatuses,
      );
      await finishUsage(payload, "error", started);
      return;
    }

    if (bookId) {
      await storage.updateBook(bookId, { status: "generated" });
    }

    if (payload.draftId) {
      await storage.updateDraft(payload.draftId, { step: "preview", progress: 100 }).catch(() => {});
    }

    if (payload.profileId && book) {
      const profile = await storage.getStoryProfile(payload.profileId);
      if (profile && profile.userId === job.userId) {
        const history = [...(profile.storyHistory || []), {
          bookId: book.id,
          bookTitle: book.title,
          summary: (book.pages || []).map((page) => page.text).join(" ").slice(0, 500),
          themes: [theme].filter(Boolean) as string[],
          createdAt: new Date().toISOString(),
        }];
        storage.updateStoryProfile(profile.id, { storyHistory: history }).catch(() => {});
      }
    }

    storage.trackBehavior(job.userId, "book_generated", {
      bookId, theme, style, profileId: payload.profileId || null, pageCount: pages.length,
    }).catch(() => {});

    await storage.updateGenerationJob(jobId, {
      status: "completed",
      error: null,
      completedPages: counts.completedPages,
      failedPages: 0,
      completedAt: new Date(),
      updatedAt: new Date(),
      workerId: null,
    });
    await releaseReferenceImages(job).catch((err) => {
      console.error("Failed to delete reference images after generation:", err);
    });
    await finishUsage(payload, "success", started);
  } catch (err) {
    console.error("Book generation job failed:", redactForLog(err));
    const latest = await storage.getGenerationJob(jobId);
    if (latest && latest.status === "running") {
      const storageIssue = err instanceof Error && /object storage/i.test(err.message);
      await markJobFailed(latest, storageIssue ? safeErrorMessage("storage") : safeErrorMessage("generic"));
    }
    const latestJob = await storage.getGenerationJob(jobId);
    if (latestJob) {
      await releaseReferenceImages(latestJob).catch((releaseErr) => {
        console.error("Failed to delete reference images after generation error:", releaseErr);
      });
    }
    await finishUsage(payload, "error", started);
  } finally {
    clearInterval(heartbeatTimer);
  }
}

export async function retryGenerationJob(job: GenerationJob): Promise<GenerationJob> {
  const pageStatuses = (job.pageStatuses || []).map((page) => (
    page.status === "completed"
      ? page
      : { ...page, status: "pending" as const, error: null }
  ));
  const counts = countStatuses(pageStatuses);
  const updated = await storage.updateGenerationJob(job.id, {
    status: "queued",
    error: null,
    pageStatuses,
    completedPages: counts.completedPages,
    failedPages: 0,
    completedAt: null,
    workerId: null,
    heartbeatAt: null,
    updatedAt: new Date(),
  });
  kickGenerationWorker();
  return updated || job;
}

async function runWorkerTick(): Promise<void> {
  if (workerBusy) return;
  workerBusy = true;
  try {
    await recoverStaleGenerationJobs();
    const claimed = await claimNextGenerationJob();
    if (claimed) {
      await processGenerationJob(claimed.id);
    }
  } catch (err) {
    console.error("Generation worker tick failed:", redactForLog(err));
  } finally {
    workerBusy = false;
  }
}

export function kickGenerationWorker(): void {
  void runWorkerTick();
}

export function startGenerationWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  recoverStaleGenerationJobs().catch((err) => {
    console.error("Failed to recover stale generation jobs:", redactForLog(err));
  });
  setInterval(() => {
    void runWorkerTick();
  }, POLL_MS);
  void runWorkerTick();
}

export function estimateTotalPages(bookLength?: string, recipientAge?: string): number {
  return pageCountForLength(bookLength, recipientAge);
}
