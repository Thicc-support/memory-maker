import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { Book } from "@shared/schema";
import {
  decodeDataImageUrl,
  isAppImageUrl,
  isDataImageUrl,
  isRemoteImageUrl,
  isStoredObjectKey,
} from "./bookImages";
import { assertSafeObjectKey, getObjectStorage } from "./objectStorage";
import { storage } from "./storage";
import { getBookStyle } from "@shared/bookStyles";

export const PDF_PAGE_WIDTH = 612;
export const PDF_PAGE_HEIGHT = 792;
export const PDF_CHECKOUT_MESSAGE =
  "A paid Digital PDF Keepsake order is required to download this book. Complete checkout to unlock the PDF.";

const PAGE_MARGIN = 48;
const MAX_PDF_IMAGE_BYTES = 12 * 1024 * 1024;
const APP_IMAGE_RE = /^\/api\/books\/([^/?#]+)\/pages\/(\d+)\/image(?:\?.*)?$/;
const PUBLIC_IMAGE_RE = /^\/(?:images|examples)\/[a-zA-Z0-9._/-]+$/;

export type PdfBook = Pick<Book, "id" | "userId" | "title" | "recipientName" | "theme" | "style" | "pages">;

export function sanitizePdfFilename(title: string | null | undefined, bookId: string): string {
  const cleaned = (title || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  const base = cleaned || `book-${bookId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "download"}`;
  return `${base}.pdf`;
}

export function ownedBookObjectPrefix(userId: string, bookId: string): string {
  return `books/${userId}/${bookId}/`;
}

export function isOwnedBookObjectKey(key: string, userId: string, bookId: string): boolean {
  try {
    const safeKey = assertSafeObjectKey(key);
    return safeKey.startsWith(ownedBookObjectPrefix(userId, bookId));
  } catch {
    return false;
  }
}

function isPdfKitImage(body: Buffer): boolean {
  if (body.length < 8 || body.length > MAX_PDF_IMAGE_BYTES) return false;
  const isPng = body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47;
  const isJpeg = body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
  return isPng || isJpeg;
}

function publicAssetRoots(): string[] {
  return [
    path.resolve(process.cwd(), "client", "public"),
    path.resolve(process.cwd(), "dist", "public"),
  ];
}

async function loadPublicImage(imagePath: string): Promise<Buffer | null> {
  if (!PUBLIC_IMAGE_RE.test(imagePath) || imagePath.includes("..")) return null;
  const relative = imagePath.replace(/^\//, "");
  for (const root of publicAssetRoots()) {
    const resolved = path.resolve(root, relative);
    const fromRoot = path.relative(root, resolved);
    if (!fromRoot || fromRoot.startsWith("..") || path.isAbsolute(fromRoot)) continue;
    try {
      const body = await fs.promises.readFile(resolved);
      return isPdfKitImage(body) ? body : null;
    } catch {
      // Try the next public root when this file is missing or unreadable.
    }
  }
  return null;
}

export async function loadPdfPageImage(options: {
  userId: string;
  bookId: string;
  pageIndex: number;
  image: string | undefined | null;
  pages?: Array<{ text: string; image: string }>;
}): Promise<Buffer | null> {
  const image = options.image || "";
  if (!image) return null;

  if (isDataImageUrl(image)) {
    const decoded = decodeDataImageUrl(image);
    if (!decoded || !isPdfKitImage(decoded.body)) return null;
    return decoded.body;
  }

  // Never fetch untrusted remote URLs. Legacy https pages stay viewable in the
  // reader, but PDF export only embeds owned stored keys, data URLs, or local assets.
  if (isRemoteImageUrl(image)) return null;

  if (isAppImageUrl(image)) {
    const match = image.match(APP_IMAGE_RE);
    if (!match || match[1] !== options.bookId) return null;
    const nestedIndex = Number.parseInt(match[2], 10);
    const nested = options.pages?.[nestedIndex]?.image;
    if (!nested || nested === image) return null;
    return loadPdfPageImage({ ...options, pageIndex: nestedIndex, image: nested });
  }

  if (image.startsWith("/images/") || image.startsWith("/examples/")) {
    return loadPublicImage(image);
  }

  if (isStoredObjectKey(image) && isOwnedBookObjectKey(image, options.userId, options.bookId)) {
    try {
      const stored = await getObjectStorage().getObject(image);
      if (!stored || !isPdfKitImage(stored.body)) return null;
      return stored.body;
    } catch {
      return null;
    }
  }

  return null;
}

export async function hasPaidDigitalOrder(userId: string, bookId: string): Promise<boolean> {
  return storage.hasPaidDigitalOrder(userId, bookId);
}

// Subscription entitlement is intentionally not enabled yet. Storyteller and
// Family Bundle copy mentions digital downloads, but Ken has not decided whether
// an active subscription should unlock PDFs without a paid digital order.
// When that policy is decided, extend this helper rather than the route.
export async function canDownloadBookPdf(userId: string, bookId: string): Promise<boolean> {
  return hasPaidDigitalOrder(userId, bookId);
}

export async function canDownloadBooklet(userId: string, bookId: string): Promise<boolean> {
  return storage.hasPaidOrder(userId, bookId);
}

function collectPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

function drawFittedImage(
  doc: PDFKit.PDFDocument,
  image: Buffer,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  try {
    doc.image(image, x, y, {
      fit: [width, height],
      align: "center",
      valign: "center",
    });
    return true;
  } catch {
    return false;
  }
}

function drawCoverPage(doc: PDFKit.PDFDocument, book: PdfBook, coverImage: Buffer | null) {
  doc.rect(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT).fill("#FDFBF7");
  doc.fillColor("#3d3126");

  let cursorY = 72;
  doc.font("Times-Bold").fontSize(28).text(book.title || "Untitled Story", PAGE_MARGIN, cursorY, {
    width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
    align: "center",
  });
  cursorY = doc.y + 12;

  doc.font("Times-Italic").fontSize(14).fillColor("#6b5b4b").text("A TaleWeaver digital keepsake", PAGE_MARGIN, cursorY, {
    width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
    align: "center",
  });
  cursorY = doc.y + 10;

  if (book.recipientName) {
    doc.font("Times-Roman").fontSize(16).fillColor("#3d3126").text(`For ${book.recipientName}`, PAGE_MARGIN, cursorY, {
      width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
      align: "center",
    });
    cursorY = doc.y + 8;
  }

  const meta = [book.theme, book.style ? getBookStyle(book.style).name : null].filter(Boolean).join("  ·  ");
  if (meta) {
    doc.font("Times-Roman").fontSize(12).fillColor("#6b5b4b").text(meta, PAGE_MARGIN, cursorY, {
      width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
      align: "center",
    });
    cursorY = doc.y + 16;
  } else {
    cursorY += 12;
  }

  const imageTop = Math.max(cursorY, 180);
  const imageHeight = PDF_PAGE_HEIGHT - imageTop - 72;
  if (coverImage) {
    drawFittedImage(doc, coverImage, PAGE_MARGIN, imageTop, PDF_PAGE_WIDTH - PAGE_MARGIN * 2, imageHeight);
  }
}

function drawStoryPage(
  doc: PDFKit.PDFDocument,
  page: { text: string; image: string },
  pageNumber: number,
  totalPages: number,
  image: Buffer | null,
) {
  doc.rect(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT).fill("#FFFdf9");
  const contentWidth = PDF_PAGE_WIDTH - PAGE_MARGIN * 2;
  const imageBoxHeight = 360;
  const imageTop = 40;

  if (image) {
    const drawn = drawFittedImage(doc, image, PAGE_MARGIN, imageTop, contentWidth, imageBoxHeight);
    if (!drawn) {
      doc.fillColor("#8a7a6a").font("Times-Italic").fontSize(12)
        .text("Illustration unavailable", PAGE_MARGIN, imageTop + imageBoxHeight / 2 - 8, {
          width: contentWidth,
          align: "center",
        });
    }
  } else {
    doc.fillColor("#8a7a6a").font("Times-Italic").fontSize(12)
      .text("Illustration unavailable", PAGE_MARGIN, imageTop + imageBoxHeight / 2 - 8, {
        width: contentWidth,
        align: "center",
      });
  }

  const textTop = imageTop + imageBoxHeight + 28;
  const textHeight = PDF_PAGE_HEIGHT - textTop - 52;
  doc.fillColor("#2f2a24").font("Times-Roman").fontSize(14).text(page.text || "", PAGE_MARGIN, textTop, {
    width: contentWidth,
    height: textHeight,
    align: "left",
    lineGap: 4,
    ellipsis: true,
  });

  const previousBottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.fillColor("#8a7a6a").font("Times-Italic").fontSize(10)
    .text(`${pageNumber} of ${totalPages}`, PAGE_MARGIN, PDF_PAGE_HEIGHT - 32, {
      width: contentWidth,
      align: "center",
      lineBreak: false,
    });
  doc.page.margins.bottom = previousBottom;
}

export async function renderBookPdf(book: PdfBook): Promise<Buffer> {
  const pages = book.pages || [];
  const loadedImages = await Promise.all(
    pages.map((page, pageIndex) =>
      loadPdfPageImage({
        userId: book.userId,
        bookId: book.id,
        pageIndex,
        image: page.image,
        pages,
      }),
    ),
  );

  const doc = new PDFDocument({
    size: [PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT],
    // Keep the footer inside the printable area so page numbers do not spill
    // onto blank overflow pages.
    margins: { top: PAGE_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 28 },
    info: {
      Title: book.title || "TaleWeaver keepsake",
      Author: "TaleWeaver",
      Creator: "TaleWeaver",
    },
    autoFirstPage: false,
  });
  const finished = collectPdf(doc);

  const hasFrontMatter = pages.some((page) => page.type === "front-matter");
  if (!hasFrontMatter) {
    doc.addPage();
    drawCoverPage(doc, book, loadedImages.find(Boolean) || null);
  }

  pages.forEach((page, index) => {
    doc.addPage();
    if (page.type === "action") {
      doc.rect(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT).fill("#1f1a17");
      if (loadedImages[index]) {
        drawFittedImage(doc, loadedImages[index]!, 0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT);
      }
      doc.rect(0, PDF_PAGE_HEIGHT - 120, PDF_PAGE_WIDTH, 120).fill("#1f1a17");
      doc.fillColor("#FFF8EE").font("Times-Bold").fontSize(32)
        .text(page.caption || page.text || "", PAGE_MARGIN, PDF_PAGE_HEIGHT - 88, {
          width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
          align: "center",
        });
      return;
    }
    if (page.type === "front-matter" || page.type === "end") {
      doc.rect(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT).fill("#FDFBF7");
      doc.fillColor("#3d3126").font("Times-Bold").fontSize(page.type === "end" ? 32 : 24)
        .text(page.text || "", PAGE_MARGIN, PDF_PAGE_HEIGHT / 2 - 24, {
          width: PDF_PAGE_WIDTH - PAGE_MARGIN * 2,
          align: "center",
        });
      return;
    }
    drawStoryPage(doc, page, index + 1, pages.length, loadedImages[index]);
  });

  doc.end();
  const pdf = await finished;
  if (pdf.length < 5 || pdf.subarray(0, 5).toString("utf8") !== "%PDF-") {
    throw new Error("PDF export produced an invalid document");
  }
  return pdf;
}
