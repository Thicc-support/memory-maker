import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { PdfBook } from "./pdfExport";
import { loadPdfPageImage } from "./pdfExport";
import {
  coverPageSize,
  interiorPageCountForStory,
  interiorPageSize,
  type PrintProductSpec,
} from "./rpiCatalog";

const FONT_REGULAR = "TaleWeaverSerif";
const FONT_BOLD = "TaleWeaverSerifBold";
const FONT_ITALIC = "TaleWeaverSerifItalic";

function fontFile(name: string): string {
  const candidates = [
    path.resolve(process.cwd(), "server", "fonts", name),
    path.resolve(process.cwd(), "fonts", name),
    path.resolve(process.cwd(), "dist", "fonts", name),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Print font ${name} is missing. Keep server/fonts in the deployed app.`);
}

function collectPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

function registerPrintFonts(doc: PDFKit.PDFDocument) {
  doc.registerFont(FONT_REGULAR, fontFile("LiberationSerif-Regular.ttf"));
  doc.registerFont(FONT_BOLD, fontFile("LiberationSerif-Bold.ttf"));
  doc.registerFont(FONT_ITALIC, fontFile("LiberationSerif-Italic.ttf"));
}

function assertPdf(pdf: Buffer, label: string): Buffer {
  if (pdf.length < 5 || pdf.subarray(0, 5).toString("utf8") !== "%PDF-") {
    throw new Error(`${label} produced an invalid PDF`);
  }
  return pdf;
}

function drawCoverImage(
  doc: PDFKit.PDFDocument,
  image: Buffer | null,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  if (!image) {
    doc.rect(x, y, width, height).fill("#EFE6D8");
    return;
  }
  try {
    doc.image(image, x, y, {
      cover: [width, height],
      align: "center",
      valign: "center",
    });
  } catch {
    doc.rect(x, y, width, height).fill("#EFE6D8");
  }
}

async function loadStoryImages(book: PdfBook): Promise<Array<Buffer | null>> {
  const pages = book.pages || [];
  return Promise.all(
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
}

export async function renderPrintInteriorPdf(book: PdfBook, spec: PrintProductSpec): Promise<{ pdf: Buffer; pageCount: number }> {
  const pages = book.pages || [];
  const images = await loadStoryImages(book);
  const hasFrontMatter = pages.some((page) => page.type === "front-matter");
  const pageCount = interiorPageCountForStory(hasFrontMatter ? pages.length : pages.length, spec);
  const size = interiorPageSize(spec);
  const bleed = spec.pages.bleeds;
  const safe = spec.pages.safe_zone;

  const doc = new PDFDocument({
    size: [size.width, size.height],
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `${book.title || "TaleWeaver keepsake"} interior`,
      Author: "TaleWeaver",
      Creator: "TaleWeaver",
      Producer: "TaleWeaver",
    },
  });
  registerPrintFonts(doc);
  const finished = collectPdf(doc);

  const contentLeft = bleed.outside + safe.outside;
  const contentRight = size.width - bleed.inside - safe.inside;
  const contentWidth = contentRight - contentLeft;
  const textTop = size.height - bleed.bottom - safe.bottom - 118;
  const imageBottom = textTop - 12;

  const addBlank = () => {
    doc.addPage({ size: [size.width, size.height], margin: 0 });
    doc.rect(0, 0, size.width, size.height).fill("#FDFBF7");
  };

  let writtenPages = 0;
  if (!hasFrontMatter) {
    doc.addPage({ size: [size.width, size.height], margin: 0 });
    doc.rect(0, 0, size.width, size.height).fill("#FDFBF7");
    doc.fillColor("#3d3126").font(FONT_BOLD).fontSize(26)
      .text(book.title || "Untitled Story", contentLeft, size.height / 2 - 48, {
        width: contentWidth,
        align: "center",
      });
    writtenPages = 1;
  }
  pages.forEach((page, index) => {
    doc.addPage({ size: [size.width, size.height], margin: 0 });
    writtenPages += 1;
    doc.rect(0, 0, size.width, size.height).fill("#FFFDF9");
    const image = images[index];
    if (page.type === "action") {
      if (image) {
        try {
          doc.image(image, 0, 0, { cover: [size.width, size.height], align: "center", valign: "center" });
        } catch {
          // Keep the caption even if the illustration cannot be drawn.
        }
      }
      doc.rect(0, size.height - 90, size.width, 90).fill("#1f1a17");
      doc.fillColor("#FFF8EE").font(FONT_BOLD).fontSize(28)
        .text(page.caption || page.text || "", contentLeft, size.height - 62, { width: contentWidth, align: "center" });
      return;
    }
    if (page.type === "front-matter" || page.type === "end") {
      doc.fillColor("#3d3126").font(FONT_BOLD).fontSize(24)
        .text(page.text || "", contentLeft, size.height / 2 - 20, { width: contentWidth, align: "center" });
      return;
    }
    if (image) {
      try {
        doc.image(image, 0, 0, {
          cover: [size.width, imageBottom],
          align: "center",
          valign: "center",
        });
      } catch {
        doc.fillColor("#8a7a6a").font(FONT_ITALIC).fontSize(12)
          .text("Illustration unavailable", contentLeft, imageBottom / 2, { width: contentWidth, align: "center" });
      }
    }
    doc.fillColor("#2f2a24").font(FONT_REGULAR).fontSize(13)
      .text(page.text || "", contentLeft, textTop, {
        width: contentWidth,
        height: 96,
        align: "left",
        lineGap: 3,
        ellipsis: true,
      });
    doc.fillColor("#8a7a6a").font(FONT_ITALIC).fontSize(9)
      .text(String(index + 2), contentLeft, size.height - bleed.bottom - 16, {
        width: contentWidth,
        align: "center",
        lineBreak: false,
      });
  });

  while (writtenPages < pageCount) {
    addBlank();
    writtenPages += 1;
  }

  doc.end();
  return { pdf: assertPdf(await finished, "Print interior"), pageCount };
}

export async function renderPrintCoverPdf(
  book: PdfBook,
  spec: PrintProductSpec,
  pageCount: number,
): Promise<Buffer> {
  const images = await loadStoryImages(book);
  const coverImage = images.find(Boolean) || null;
  const size = coverPageSize(pageCount, spec);
  const bleed = spec.cover.bleeds;
  const backLeft = bleed.left;
  const spineLeft = bleed.left + spec.cover.post_trim_width;
  const frontLeft = spineLeft + size.spine;
  const panelTop = bleed.top;
  const panelHeight = spec.cover.post_trim_height;
  const panelWidth = spec.cover.post_trim_width;
  const safe = spec.cover.safe_zone;

  const doc = new PDFDocument({
    size: [size.width, size.height],
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: `${book.title || "TaleWeaver keepsake"} cover`,
      Author: "TaleWeaver",
      Creator: "TaleWeaver",
      Producer: "TaleWeaver",
    },
  });
  registerPrintFonts(doc);
  const finished = collectPdf(doc);

  doc.addPage({ size: [size.width, size.height], margin: 0 });
  doc.rect(0, 0, size.width, size.height).fill("#3d3126");

  drawCoverImage(doc, coverImage, 0, 0, backLeft + panelWidth, size.height);
  doc.rect(spineLeft, 0, size.spine, size.height).fill("#2f2a24");
  drawCoverImage(doc, coverImage, frontLeft, 0, panelWidth + bleed.right, size.height);

  doc.fillColor("#FDFBF7").font(FONT_BOLD).fontSize(22)
    .text(book.title || "Untitled Story", frontLeft + safe.left, panelTop + panelHeight - safe.bottom - 72, {
      width: panelWidth - safe.left - safe.right,
      align: "center",
    });
  if (book.recipientName) {
    doc.font(FONT_ITALIC).fontSize(12)
      .text(`For ${book.recipientName}`, frontLeft + safe.left, doc.y + 6, {
        width: panelWidth - safe.left - safe.right,
        align: "center",
      });
  }

  doc.fillColor("#FDFBF7").font(FONT_REGULAR).fontSize(12)
    .text(
      book.theme ? `A ${book.theme} story` : "A TaleWeaver family keepsake",
      backLeft + safe.left,
      panelTop + panelHeight / 2 - 20,
      { width: panelWidth - safe.left - safe.right, align: "center" },
    );

  if (size.spine >= 14) {
    doc.save();
    doc.rotate(-90, { origin: [spineLeft + size.spine / 2, size.height / 2] });
    doc.fillColor("#FDFBF7").font(FONT_BOLD).fontSize(Math.min(11, size.spine - 4))
      .text(book.title || "TaleWeaver", spineLeft + size.spine / 2 - panelHeight / 2, size.height / 2 - 6, {
        width: panelHeight,
        align: "center",
        lineBreak: false,
      });
    doc.restore();
  }

  doc.end();
  return assertPdf(await finished, "Print cover");
}

export async function renderPrintPdfs(book: PdfBook, spec: PrintProductSpec): Promise<{
  coverPdf: Buffer;
  interiorPdf: Buffer;
  pageCount: number;
}> {
  const interior = await renderPrintInteriorPdf(book, spec);
  const coverPdf = await renderPrintCoverPdf(book, spec, interior.pageCount);
  return { coverPdf, interiorPdf: interior.pdf, pageCount: interior.pageCount };
}
