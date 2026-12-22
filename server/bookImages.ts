import type { Book } from "@shared/schema";
import { getObjectStorage } from "./objectStorage";

export type BookPage = { text: string; image: string };

const DATA_URL_RE = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;

export function isDataImageUrl(image: string): boolean {
  return image.startsWith("data:image/");
}

export function isRemoteImageUrl(image: string): boolean {
  return image.startsWith("https://") || image.startsWith("http://");
}

export function isAppImageUrl(image: string): boolean {
  return image.startsWith("/api/books/");
}

export function isStoredObjectKey(image: string): boolean {
  return Boolean(image) && !isDataImageUrl(image) && !isRemoteImageUrl(image) && !isAppImageUrl(image);
}

export function presentPageImage(bookId: string, pageIndex: number, image: string | undefined | null): string {
  if (!image) return "";
  if (isDataImageUrl(image) || isRemoteImageUrl(image) || isAppImageUrl(image)) {
    return image;
  }
  const version = image.split("/").pop() || "1";
  return `/api/books/${bookId}/pages/${pageIndex}/image?v=${encodeURIComponent(version)}`;
}

export function presentBook<T extends Pick<Book, "id" | "pages">>(book: T): T {
  return {
    ...book,
    pages: (book.pages || []).map((page, index) => ({
      ...page,
      image: presentPageImage(book.id, index, page.image),
    })),
  };
}

export function decodeDataImageUrl(image: string): { body: Buffer; contentType: string } | null {
  const match = image.match(DATA_URL_RE);
  if (!match) return null;
  return {
    contentType: match[1],
    body: Buffer.from(match[2].replace(/\s+/g, ""), "base64"),
  };
}

function extensionForContentType(contentType: string): string {
  if (contentType === "image/jpeg") return "jpg";
  if (contentType === "image/webp") return "webp";
  if (contentType === "image/gif") return "gif";
  return "png";
}

async function materializeGeneratedImage(imageResult: string): Promise<{ body: Buffer; contentType: string }> {
  const decoded = decodeDataImageUrl(imageResult);
  if (decoded) return decoded;

  if (isRemoteImageUrl(imageResult)) {
    const response = await fetch(imageResult);
    if (!response.ok) {
      throw new Error("Failed to download generated illustration");
    }
    const contentType = response.headers.get("content-type") || "image/png";
    const body = Buffer.from(await response.arrayBuffer());
    return { body, contentType: contentType.startsWith("image/") ? contentType : "image/png" };
  }

  throw new Error("Generated illustration was not an image");
}

export function bookPageObjectKey(userId: string, bookId: string, pageIndex: number, contentType: string): string {
  return `books/${userId}/${bookId}/page-${pageIndex}.${extensionForContentType(contentType)}`;
}

export async function persistGeneratedIllustration(options: {
  userId: string;
  bookId: string;
  pageIndex: number;
  imageResult: string;
}): Promise<string> {
  const materialized = await materializeGeneratedImage(options.imageResult);
  const key = bookPageObjectKey(options.userId, options.bookId, options.pageIndex, materialized.contentType);
  await getObjectStorage().putObject(key, materialized.body, materialized.contentType);
  return key;
}

export async function loadBookPageImage(image: string): Promise<{ body: Buffer; contentType: string } | null> {
  if (!image) return null;

  const decoded = decodeDataImageUrl(image);
  if (decoded) return decoded;

  if (isStoredObjectKey(image)) {
    return getObjectStorage().getObject(image);
  }

  return null;
}
