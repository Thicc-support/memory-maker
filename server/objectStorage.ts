import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import fs from "fs";
import path from "path";

export class ObjectStorageConfigError extends Error {
  status = 500;
  constructor(message: string) {
    super(message);
    this.name = "ObjectStorageConfigError";
  }
}

export type StoredObject = {
  body: Buffer;
  contentType: string;
};

export interface ObjectStorageAdapter {
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  deleteObject(key: string): Promise<void>;
  getSignedGetUrl?(key: string, expiresInSeconds: number): Promise<string>;
}

const LOCAL_ROOT = path.join(process.cwd(), ".local-object-storage");
const SAFE_KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9/_\.-]*$/;

let cachedAdapter: ObjectStorageAdapter | null = null;

function requiredS3ConfigPresent(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.OBJECT_STORAGE_BUCKET?.trim() &&
    env.OBJECT_STORAGE_ACCESS_KEY_ID?.trim() &&
    env.OBJECT_STORAGE_SECRET_ACCESS_KEY?.trim(),
  );
}

function anyS3ConfigPresent(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.OBJECT_STORAGE_BUCKET?.trim() ||
    env.OBJECT_STORAGE_ACCESS_KEY_ID?.trim() ||
    env.OBJECT_STORAGE_SECRET_ACCESS_KEY?.trim() ||
    env.OBJECT_STORAGE_ENDPOINT?.trim() ||
    env.OBJECT_STORAGE_REGION?.trim() ||
    env.OBJECT_STORAGE_PUBLIC_BASE_URL?.trim(),
  );
}

export function assertSafeObjectKey(key: string): string {
  if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\") || !SAFE_KEY_RE.test(key)) {
    throw new Error("Invalid object key");
  }
  return key;
}

function localObjectPath(key: string): string {
  const safeKey = assertSafeObjectKey(key);
  const root = path.resolve(LOCAL_ROOT);
  const resolved = path.resolve(root, safeKey);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Invalid object key");
  }
  return resolved;
}

class LocalObjectStorageAdapter implements ObjectStorageAdapter {
  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    const filePath = localObjectPath(key);
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, body);
    await fs.promises.writeFile(`${filePath}.meta.json`, JSON.stringify({ contentType }));
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const filePath = localObjectPath(key);
    try {
      const body = await fs.promises.readFile(filePath);
      let contentType = "application/octet-stream";
      try {
        const meta = JSON.parse(await fs.promises.readFile(`${filePath}.meta.json`, "utf8")) as { contentType?: string };
        if (meta.contentType) contentType = meta.contentType;
      } catch {
        // Fall back to a generic type when metadata is missing.
      }
      return { body, contentType };
    } catch (err: any) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const filePath = localObjectPath(key);
    await fs.promises.unlink(filePath).catch(() => {});
    await fs.promises.unlink(`${filePath}.meta.json`).catch(() => {});
  }
}

class S3ObjectStorageAdapter implements ObjectStorageAdapter {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async getSignedGetUrl(key: string, expiresInSeconds: number): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: assertSafeObjectKey(key),
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: assertSafeObjectKey(key),
      Body: body,
      ContentType: contentType,
    }));
  }

  async getObject(key: string): Promise<StoredObject | null> {
    try {
      const result = await this.client.send(new GetObjectCommand({
        Bucket: this.bucket,
        Key: assertSafeObjectKey(key),
      }));
      if (!result.Body) return null;
      const bytes = await result.Body.transformToByteArray();
      return {
        body: Buffer.from(bytes),
        contentType: result.ContentType || "application/octet-stream",
      };
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (status === 404 || err?.name === "NoSuchKey" || err?.name === "NotFound") {
        return null;
      }
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: assertSafeObjectKey(key),
    }));
  }
}

export function resolveObjectStorageAdapter(env: NodeJS.ProcessEnv = process.env): ObjectStorageAdapter {
  if (requiredS3ConfigPresent(env)) {
    const endpoint = env.OBJECT_STORAGE_ENDPOINT?.trim() || undefined;
    const region = env.OBJECT_STORAGE_REGION?.trim() || (endpoint ? "auto" : "us-east-1");
    const client = new S3Client({
      region,
      endpoint,
      forcePathStyle: Boolean(endpoint),
      credentials: {
        accessKeyId: env.OBJECT_STORAGE_ACCESS_KEY_ID!.trim(),
        secretAccessKey: env.OBJECT_STORAGE_SECRET_ACCESS_KEY!.trim(),
      },
    });
    return new S3ObjectStorageAdapter(client, env.OBJECT_STORAGE_BUCKET!.trim());
  }

  if (anyS3ConfigPresent(env)) {
    throw new ObjectStorageConfigError(
      "Object storage is partially configured. Set OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY_ID, and OBJECT_STORAGE_SECRET_ACCESS_KEY.",
    );
  }

  if (env.NODE_ENV === "production") {
    throw new ObjectStorageConfigError(
      "Object storage is not configured. Set OBJECT_STORAGE_BUCKET, OBJECT_STORAGE_ACCESS_KEY_ID, and OBJECT_STORAGE_SECRET_ACCESS_KEY. Production cannot write generated book images to local disk.",
    );
  }

  return new LocalObjectStorageAdapter();
}

export function getObjectStorage(): ObjectStorageAdapter {
  if (!cachedAdapter) {
    cachedAdapter = resolveObjectStorageAdapter();
  }
  return cachedAdapter;
}

export function resetObjectStorageForTests(): void {
  cachedAdapter = null;
}

// SPEC-04 one-time character reference images can later use this same adapter.
// Keep those objects under a dedicated prefix such as `uploads/references/` and
// attach a bucket lifecycle rule that expires that prefix after the upload TTL.
// This PR does not change PR #1's authenticated upload, consume, or delete routes.
