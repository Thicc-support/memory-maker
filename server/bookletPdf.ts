import PDFDocument from "pdfkit";
import type { PdfBook } from "./pdfExport";
import { loadPdfPageImage } from "./pdfExport";
import {
  bookletPrintOrder,
  buildBookletPages,
  imposeSaddleStitch,
  type BookletPage,
  type BookletSide,
} from "./bookletImposition";

export type BookletPaper = "letter" | "a4";
export type BookletSides = "duplex" | "simplex";

const PAPER = {
  letter: { width: 792, height: 612, label: "US Letter landscape" },
  a4: { width: 841.89, height: 595.28, label: "A4 landscape" },
} as const;

const HOME_MARGIN = 36;

function collectPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

function assertPdf(pdf: Buffer): Buffer {
  if (pdf.length < 5 || pdf.subarray(0, 5).toString("utf8") !== "%PDF-") {
    throw new Error("Booklet export produced an invalid PDF");
  }
  return pdf;
}

function drawFittedImage(
  doc: PDFKit.PDFDocument,
  image: Buffer,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  try {
    doc.image(image, x, y, { fit: [width, height], align: "center", valign: "center" });
    return true;
  } catch {
    return false;
  }
}

function drawHalfPage(
  doc: PDFKit.PDFDocument,
  page: BookletPage | undefined,
  book: PdfBook,
  images: Array<Buffer | null>,
  coverImage: Buffer | null,
  originX: number,
  sheetWidth: number,
  sheetHeight: number,
) {
  const halfWidth = sheetWidth / 2;
  doc.save();
  doc.rect(originX, 0, halfWidth, sheetHeight).fill("#FFFDF9");

  const boxX = originX + HOME_MARGIN;
  const boxY = HOME_MARGIN;
  const boxW = halfWidth - HOME_MARGIN * 2;
  const boxH = sheetHeight - HOME_MARGIN * 2;
  const square = Math.min(boxW, boxH);
  const squareX = boxX + (boxW - square) / 2;
  const squareY = boxY + (boxH - square) / 2;

  if (!page || page.kind === "blank") {
    doc.restore();
    return;
  }

  if (page.kind === "cover" || page.kind === "back") {
    doc.rect(squareX, squareY, square, square).fill("#F6F0E6");
    if (coverImage) {
      drawFittedImage(doc, coverImage, squareX + 16, squareY + 16, square - 32, square * 0.55);
    }
    doc.fillColor("#3d3126").font("Times-Bold").fontSize(16)
      .text(book.title || "Untitled Story", squareX + 18, squareY + square * 0.62, {
        width: square - 36,
        align: "center",
      });
    if (page.kind === "cover" && book.recipientName) {
      doc.font("Times-Italic").fontSize(11).fillColor("#6b5b4b")
        .text(`For ${book.recipientName}`, squareX + 18, doc.y + 6, { width: square - 36, align: "center" });
    }
    if (page.kind === "back") {
      doc.font("Times-Roman").fontSize(10).fillColor("#6b5b4b")
        .text("A TaleWeaver keepsake", squareX + 18, squareY + square - 36, { width: square - 36, align: "center" });
    }
    doc.restore();
    return;
  }

  const story = book.pages?.[page.storyIndex || 0];
  const image = images[page.storyIndex || 0];
  if (story?.type === "action") {
    if (image) drawFittedImage(doc, image, squareX, squareY, square, square);
    doc.fillColor("#3d3126").font("Times-Bold").fontSize(18)
      .text(story.caption || story.text || "", squareX + 12, squareY + square - 42, { width: square - 24, align: "center" });
    doc.restore();
    return;
  }
  if (story?.type === "front-matter" || story?.type === "end") {
    doc.fillColor("#3d3126").font("Times-Bold").fontSize(16)
      .text(story.text || "", squareX + 16, squareY + square / 2 - 12, { width: square - 32, align: "center" });
    doc.restore();
    return;
  }
  const imageHeight = square * 0.62;
  if (image) {
    drawFittedImage(doc, image, squareX + 10, squareY + 10, square - 20, imageHeight);
  }
  doc.fillColor("#2f2a24").font("Times-Roman").fontSize(10)
    .text(story?.text || "", squareX + 14, squareY + imageHeight + 18, {
      width: square - 28,
      height: square - imageHeight - 36,
      align: "left",
    });
  doc.restore();
}

async function loadImages(book: PdfBook): Promise<Array<Buffer | null>> {
  const pages = book.pages || [];
  return Promise.all(pages.map((page, pageIndex) => loadPdfPageImage({
    userId: book.userId,
    bookId: book.id,
    pageIndex,
    image: page.image,
    pages,
  })));
}

export async function renderBookletPdf(
  book: PdfBook,
  options?: { paper?: BookletPaper; sides?: BookletSides },
): Promise<Buffer> {
  const paper = PAPER[options?.paper === "a4" ? "a4" : "letter"];
  const sidesMode = options?.sides === "simplex" ? "simplex" : "duplex";
  const sourcePages = book.pages || [];
  const bookletPages = sourcePages.some((page) => page.type)
    ? sourcePages.map((page, index) => ({
        kind: "story" as const,
        storyIndex: index,
      }))
    : buildBookletPages(sourcePages.length);
  while (bookletPages.length % 4 !== 0) bookletPages.push({ kind: "blank" as const, storyIndex: -1 });
  const imposed = bookletPrintOrder(imposeSaddleStitch(bookletPages.length), sidesMode);
  const images = await loadImages(book);
  const coverImage = images.find(Boolean) || null;

  const doc = new PDFDocument({
    size: [paper.width, paper.height],
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `${book.title || "TaleWeaver keepsake"} print-at-home booklet`,
      Author: "TaleWeaver",
      Creator: "TaleWeaver",
    },
  });
  const finished = collectPdf(doc);

  imposed.forEach((side: BookletSide) => {
    doc.addPage({ size: [paper.width, paper.height], margin: 0 });
    drawHalfPage(doc, bookletPages[side.left - 1], book, images, coverImage, 0, paper.width, paper.height);
    drawHalfPage(doc, bookletPages[side.right - 1], book, images, coverImage, paper.width / 2, paper.width, paper.height);
    doc.save();
    doc.moveTo(paper.width / 2, 18).lineTo(paper.width / 2, paper.height - 18).dash(3, { space: 3 }).stroke("#d7cbbd");
    doc.undash();
    doc.restore();
  });

  doc.end();
  return assertPdf(await finished);
}

export async function renderBookletGuidePdf(paper: BookletPaper = "letter"): Promise<Buffer> {
  const paperLabel = PAPER[paper].label;
  const doc = new PDFDocument({
    size: "LETTER",
    margin: 54,
    info: {
      Title: "TaleWeaver print-at-home booklet guide",
      Author: "TaleWeaver",
      Creator: "TaleWeaver",
    },
  });
  const finished = collectPdf(doc);

  doc.font("Times-Bold").fontSize(22).fillColor("#3d3126").text("Print-at-home booklet guide");
  doc.moveDown(0.6);
  doc.font("Times-Roman").fontSize(12).fillColor("#2f2a24")
    .text(`This guide is not part of the booklet. Print the booklet PDF on ${paperLabel} paper.`);
  doc.moveDown();
  doc.font("Times-Bold").fontSize(14).text("Printer settings");
  doc.font("Times-Roman").fontSize(12)
    .text("• Paper: landscape, US Letter or A4 to match the booklet file.")
    .text("• Size: Actual size / 100%. Do not use Fit to page.")
    .text("• Duplex printer: double-sided, flip on the short edge.")
    .text("• Single-sided printer: download the single-sided booklet. Print the fronts, put the stack back in the tray in the same order, then print the backs.")
    .text("• Recommended paper: 24–32 lb text or a similar smooth home paper. Avoid very thin paper that shows through.");
  doc.moveDown();
  doc.font("Times-Bold").fontSize(14).text("Fold and staple");
  doc.font("Times-Roman").fontSize(12)
    .text("1. Keep the sheets in printed order, first sheet on top.")
    .text("2. Stack them together. Do not fold each sheet separately.")
    .text("3. Fold the whole stack in half so the two short edges meet. Each half-sheet becomes one booklet page.")
    .text("4. Staple twice along the fold, or use a long-reach stapler.")
    .text("5. Trim the outer edges if the pages are uneven.");
  doc.moveDown();
  doc.font("Times-Bold").fontSize(14).text("Margins");
  doc.font("Times-Roman").fontSize(12)
    .text("Each square book page is centered on a half sheet with a wide margin so most home printers do not clip the art or text.");

  doc.end();
  return assertPdf(await finished);
}
