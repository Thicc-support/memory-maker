import type { Response } from "express";
import { z } from "zod";

const optionalText = z.string().max(5000).nullable().optional();
const shortText = z.string().max(500).nullable().optional();

export const draftWriteSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  recipient: shortText,
  recipientRelationship: shortText,
  subject: shortText,
  theme: shortText,
  bookType: shortText,
  bookLength: shortText,
  recipientName: shortText,
  recipientAge: shortText,
  selectedStyle: shortText,
  messages: z.array(z.any()).max(500).optional(),
  photos: z.array(z.string().max(2000)).max(20).optional(),
  step: z.string().max(50).optional(),
  progress: z.number().int().min(0).max(100).optional(),
  interviewAnswers: z.record(z.string()).optional(),
}).strict();

export const draftPatchSchema = draftWriteSchema.partial().strict();

const bookPageSchema = z.object({
  text: z.string().max(20000),
  image: z.string().max(15_000_000),
  type: z.enum(["story", "action", "front-matter", "end"]).optional(),
  caption: z.string().max(80).optional(),
  imagePrompt: z.string().max(4000).optional(),
  frontMatterKind: z.enum(["title", "dedication", "belongs"]).optional(),
}).strict();

export const bookWriteSchema = z.object({
  title: z.string().min(1).max(300),
  recipientName: shortText,
  theme: shortText,
  style: shortText,
  pages: z.array(bookPageSchema).max(48).optional(),
  format: z.enum(["digital", "softcover", "hardcover"]).optional(),
  status: z.string().max(50).optional(),
  draftId: z.string().max(100).nullable().optional(),
  profileId: z.string().max(100).optional(),
}).strict();

export const bookPatchSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  recipientName: shortText,
  theme: shortText,
  style: shortText,
  pages: z.array(bookPageSchema).max(48).optional(),
  format: z.enum(["digital", "softcover", "hardcover"]).optional(),
  status: z.string().max(50).optional(),
  draftId: z.string().max(100).nullable().optional(),
}).strict();

export const storyProfileWriteSchema = z.object({
  name: z.string().min(1).max(200),
  relationship: z.string().min(1).max(200),
  age: shortText,
  personality: optionalText,
  appearance: optionalText,
  interests: optionalText,
  catchphrases: optionalText,
  favoriteThemes: z.array(z.string().max(200)).max(50).optional(),
  aiNotes: optionalText,
}).strict();

export const storyProfilePatchSchema = storyProfileWriteSchema.partial().strict();

export const pageTextPatchSchema = z.object({
  text: z.string().max(20000),
}).strict();

export const regeneratePageSchema = z.object({
  pageIndex: z.number().int().min(0),
  newText: z.string().max(20000).optional(),
}).strict();

export const favoriteWriteSchema = z.object({
  bookId: z.string().min(1).max(100),
}).strict();

export const orderWriteSchema = z.object({
  bookId: z.string().min(1).max(100),
  format: z.enum(["digital", "softcover", "hardcover"]),
  shippingAddress: z.object({
    name: z.string().max(200).optional(),
    line1: z.string().max(300).optional(),
    line2: z.string().max(300).optional(),
    city: z.string().max(200).optional(),
    state: z.string().max(200).optional(),
    zip: z.string().max(50).optional(),
    country: z.string().max(100).optional(),
  }).strict().nullable().optional(),
}).strict();

export const generateStorySchema = z.object({
  draftId: z.string().max(100).optional(),
  title: z.string().max(300).optional(),
  recipientName: z.string().max(200).optional(),
  recipientAge: z.string().max(50).optional(),
  theme: z.string().max(200).optional(),
  subject: z.string().max(500).optional(),
  bookType: z.string().max(200).optional(),
  bookLength: z.string().max(200).optional(),
  selectedStyle: z.string().max(100).optional(),
  interviewAnswers: z.record(z.string()).optional(),
  messages: z.array(z.any()).max(500).optional(),
  uploadIds: z.array(z.string().max(100)).max(5).optional(),
  photos: z.array(z.string().max(300)).max(5).optional(),
  cast: z.array(z.object({
    uploadId: z.string().max(100),
    name: z.string().max(120),
    role: z.string().max(120),
  })).max(5).optional(),
}).strict();

export const generateIllustrationSchema = z.object({
  pageText: z.string().min(1).max(20000),
  style: z.string().max(100).optional(),
  recipientName: z.string().max(200).optional(),
  subject: z.string().max(200).optional(),
  theme: z.string().max(200).optional(),
  pageNumber: z.number().int().min(1).optional(),
  totalPages: z.number().int().min(1).max(48).optional(),
}).strict();

export const generateBookSchema = generateStorySchema.extend({
  selectedStyle: z.string().max(100).optional(),
  profileId: z.string().max(100).nullable().optional(),
  recipient: z.string().max(200).optional(),
  recipientRelationship: z.string().max(200).optional(),
  coverSubject: z.string().max(500).optional(),
  coverMood: z.string().max(500).optional(),
  coverSetting: z.string().max(500).optional(),
  selectedCoverOption: z.string().max(200).optional(),
}).strict();

export function parseBody<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    res.status(400).json({
      message: `${path}${issue?.message || "Invalid request body"}`,
    });
    return null;
  }
  return parsed.data;
}
