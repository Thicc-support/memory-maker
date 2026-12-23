import type { Request, Response, NextFunction } from "express";
import type { Upload } from "@shared/schema";
import multer from "multer";
import path from "path";
import fs from "fs";
import { randomBytes } from "crypto";

export const UPLOAD_DIR = path.join(process.cwd(), "uploads");
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 5;
export const DEFAULT_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
export const UPLOAD_CLEANUP_BATCH_SIZE = 25;

// Blob IO is isolated here so production can swap local disk for shared object
// storage without changing auth, ownership, consume, or TTL claim logic.
// Local disk cannot support multi-instance Autoscale: the instance that accepts
// an upload may not be the instance that later serves or deletes it.

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const DISK_FILENAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp|gif)$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = MIME_TO_EXT[file.mimetype] || "";
      cb(null, `${randomBytes(16).toString("hex")}${ext}`);
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: MAX_UPLOAD_FILES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("Only JPEG, PNG, WebP, and GIF images are allowed"));
      return;
    }
    cb(null, true);
  },
});

export function isUploadId(value: string): boolean {
  return UUID_RE.test(value);
}

export function publicUploadPath(uploadId: string): string {
  return `/api/uploads/${uploadId}`;
}

export function sanitizeOriginalFilename(originalName: string): string {
  const base = path.basename(originalName || "photo").replace(/[\u0000-\u001f\u007f]/g, "");
  return base.slice(0, 255) || "photo";
}

export function resolveUploadDiskPath(storedPath: string): string | null {
  const diskName = path.basename(storedPath);
  if (!DISK_FILENAME_RE.test(diskName)) {
    return null;
  }

  const uploadRoot = path.resolve(UPLOAD_DIR);
  const resolved = path.resolve(uploadRoot, diskName);
  const relative = path.relative(uploadRoot, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return null;
  }

  return resolved;
}

export function detectImageMime(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer.length >= 6) {
    const header = buffer.subarray(0, 6).toString("ascii");
    if (header === "GIF87a" || header === "GIF89a") {
      return "image/gif";
    }
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function unlinkQuiet(filePath: string): Promise<void> {
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // File may already be gone.
  }
}

export async function unlinkUploadedFile(filename: string): Promise<void> {
  const diskName = path.basename(filename);
  if (!diskName || diskName === "." || diskName === "..") {
    return;
  }

  const uploadRoot = path.resolve(UPLOAD_DIR);
  const resolved = path.resolve(uploadRoot, diskName);
  const relative = path.relative(uploadRoot, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return;
  }

  await unlinkQuiet(resolved);
}

export async function validateUploadedImage(file: Express.Multer.File): Promise<string> {
  const diskPath = resolveUploadDiskPath(file.filename);
  if (!diskPath) {
    throw Object.assign(new Error("Invalid upload filename"), { status: 400 });
  }

  const handle = await fs.promises.open(diskPath, "r");
  try {
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);
    const detected = detectImageMime(buffer.subarray(0, bytesRead));
    if (!detected || detected !== file.mimetype || !ALLOWED_MIME_TYPES.has(detected)) {
      throw Object.assign(new Error("File content does not match an allowed image type"), { status: 400 });
    }
    return detected;
  } finally {
    await handle.close();
  }
}

export function getUploadTtlMs(): number {
  const parsed = Number(process.env.UPLOAD_TTL_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_UPLOAD_TTL_MS;
}

export function referenceObjectKey(userId: string, uploadId: string, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType] || ".img";
  return `uploads/references/${userId}/${uploadId}${ext}`;
}

export function isReferenceObjectKey(storedPath: string): boolean {
  return storedPath.startsWith("uploads/references/");
}

export async function deleteReferenceImageBlob(storedPath: string): Promise<void> {
  if (isReferenceObjectKey(storedPath)) {
    const { getObjectStorage } = await import("./objectStorage");
    await getObjectStorage().deleteObject(storedPath);
    return;
  }
  await unlinkUploadedFile(storedPath);
}

export async function readReferenceImageBlob(storedPath: string): Promise<Buffer | null> {
  if (isReferenceObjectKey(storedPath)) {
    const { getObjectStorage } = await import("./objectStorage");
    const stored = await getObjectStorage().getObject(storedPath);
    return stored?.body || null;
  }
  const filePath = resolveUploadDiskPath(storedPath);
  if (!filePath) return null;
  try {
    const fs = await import("fs");
    return await fs.promises.readFile(filePath);
  } catch {
    return null;
  }
}

type UploadStore = {
  getUpload(id: string): Promise<Upload | undefined>;
  claimUpload(id: string, userId?: string): Promise<Upload | undefined>;
  claimExpiredUpload(id: string, cutoff: Date): Promise<Upload | undefined>;
  getUploadsCreatedBefore(cutoff: Date, limit: number): Promise<Upload[]>;
};

export async function deleteClaimedUpload(
  store: UploadStore,
  uploadId: string,
  userId?: string,
): Promise<Upload | undefined> {
  const claimed = await store.claimUpload(uploadId, userId);
  if (!claimed) {
    return undefined;
  }
  await deleteReferenceImageBlob(claimed.path);
  return claimed;
}

export async function consumeReferenceImage(
  store: UploadStore,
  uploadId: string,
  userId: string,
): Promise<Upload | undefined> {
  return deleteClaimedUpload(store, uploadId, userId);
}

// Reference photos live in shared object storage so any Autoscale instance can
// read or delete them. consumeReferenceImages() claims each row in Postgres,
// then deletes the blob. TTL cleanup remains the safety net for abandoned uploads.
export async function consumeReferenceImages(
  store: UploadStore,
  uploadIds: string[],
  userId: string,
): Promise<Upload[]> {
  const consumed: Upload[] = [];
  for (const uploadId of uploadIds) {
    const existing = await store.getUpload(uploadId);
    if (!existing || existing.userId !== userId) continue;
    if (existing.retention === "save") continue;
    const claimed = await consumeReferenceImage(store, uploadId, userId);
    if (claimed) {
      consumed.push(claimed);
    }
  }
  return consumed;
}

export async function cleanupExpiredUploads(
  store: UploadStore,
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - getUploadTtlMs());
  const expired = await store.getUploadsCreatedBefore(cutoff, UPLOAD_CLEANUP_BATCH_SIZE);
  let deleted = 0;

  for (const upload of expired) {
    const claimed = await store.claimExpiredUpload(upload.id, cutoff);
    if (!claimed) {
      continue;
    }
    await deleteReferenceImageBlob(claimed.path);
    deleted += 1;
  }

  return deleted;
}

export function handlePhotoUpload(req: Request, res: Response, next: NextFunction) {
  photoUpload.array("photos", MAX_UPLOAD_FILES)(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ message: "Each photo must be 10MB or smaller" });
        return;
      }
      if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
        res.status(400).json({ message: "You can upload up to 5 photos at a time" });
        return;
      }
      res.status(400).json({ message: "Invalid photo upload" });
      return;
    }

    const message = err instanceof Error ? err.message : "Invalid photo upload";
    res.status(400).json({ message });
  });
}
