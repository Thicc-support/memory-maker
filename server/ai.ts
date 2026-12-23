import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { z } from "zod";
import {
  dedicationFromInterview,
  planBookBody,
  totalPagesForLength,
  type PlannedBookPage,
} from "@shared/bookPlan";
import { DEFAULT_BOOK_STYLE, getBookStyle, illustrationStylePrompt } from "@shared/bookStyles";

// Decision #2 (Dec 22, 2026) provider and model defaults.
export const DEFAULT_STORY_PROVIDER = "anthropic";
export const DEFAULT_IMAGE_PROVIDER = "gemini";
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-5-6";
export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-nano-banana-3";
// Supported Gemini override: GEMINI_IMAGE_MODEL=gemini-3.1-flash-image (Nano Banana 2).
export const GEMINI_NANO_BANANA_2_MODEL = "gemini-3.1-flash-image";
export const DEFAULT_OPENAI_STORY_MODEL = "gpt-6.2-sol";
export const DEFAULT_OPENAI_IMAGE_MODEL = "gpt-image-2.6-flare";
// Fine-detail OpenAI image override: OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst.
export const OPENAI_IMAGE_SUNBURST_MODEL = "gpt-image-2.6-sunburst";
export const DEFAULT_ANTHROPIC_MAX_TOKENS = 8192;
export const DEFAULT_OPENAI_MAX_COMPLETION_TOKENS = 4096;

type AnthropicMessagesClient = {
  messages: {
    create: (body: Record<string, unknown>) => Promise<{ content?: Array<{ type?: string; text?: string }> }>;
  };
};

type GeminiModelsClient = {
  models: {
    generateContent: (body: Record<string, unknown>) => Promise<unknown>;
  };
};

type OpenAIStoryImageClient = {
  chat: {
    completions: {
      create: (body: Record<string, unknown>) => Promise<{ choices?: Array<{ message?: { content?: string | null } }> }>;
    };
  };
  images: {
    generate: (body: Record<string, unknown>) => Promise<{ data?: Array<{ b64_json?: string | null; url?: string | null }> }>;
  };
};

let openaiClient: OpenAI | null = null;
let anthropicClient: Anthropic | null = null;
let geminiClient: GoogleGenAI | null = null;
let testClients: {
  anthropic?: AnthropicMessagesClient;
  gemini?: GeminiModelsClient;
  openai?: OpenAIStoryImageClient;
} | null = null;

export function setAiClientsForTests(clients: typeof testClients): void {
  testClients = clients;
}

export function resetAiClientsForTests(): void {
  testClients = null;
  openaiClient = null;
  anthropicClient = null;
  geminiClient = null;
}

function readEnvModel(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value || fallback;
}

function readEnvInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getStoryProvider(): string {
  return (process.env.STORY_PROVIDER || DEFAULT_STORY_PROVIDER).toLowerCase();
}

export function getImageProvider(): string {
  return (process.env.IMAGE_PROVIDER || DEFAULT_IMAGE_PROVIDER).toLowerCase();
}

export function getAnthropicModel(): string {
  return readEnvModel("ANTHROPIC_MODEL", DEFAULT_ANTHROPIC_MODEL);
}

export function getGeminiImageModel(): string {
  // Default is Gemini Nano Banana 3. Override with gemini-3.1-flash-image (Nano Banana 2).
  return readEnvModel("GEMINI_IMAGE_MODEL", DEFAULT_GEMINI_IMAGE_MODEL);
}

export function getOpenAIStoryModel(): string {
  return readEnvModel("OPENAI_STORY_MODEL", DEFAULT_OPENAI_STORY_MODEL);
}

export function getOpenAIImageModel(): string {
  return readEnvModel("OPENAI_IMAGE_MODEL", DEFAULT_OPENAI_IMAGE_MODEL);
}

export function getAnthropicMaxTokens(): number {
  return readEnvInt("ANTHROPIC_MAX_TOKENS", DEFAULT_ANTHROPIC_MAX_TOKENS);
}

function getOpenAIClient(): OpenAIStoryImageClient {
  if (testClients?.openai) return testClients.openai;
  if (!openaiClient) {
    const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("AI_INTEGRATIONS_OPENAI_API_KEY is required when using the OpenAI story or image provider.");
    }
    openaiClient = new OpenAI({
      apiKey,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });
  }
  return openaiClient as unknown as OpenAIStoryImageClient;
}

function getAnthropicClient(): AnthropicMessagesClient {
  if (testClients?.anthropic) return testClients.anthropic;
  if (!anthropicClient) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is required when STORY_PROVIDER is anthropic.");
    }
    anthropicClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return anthropicClient as unknown as AnthropicMessagesClient;
}

function getGeminiClient(): GeminiModelsClient {
  if (testClients?.gemini) return testClients.gemini;
  if (!geminiClient) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is required when IMAGE_PROVIDER is gemini or google.");
    }
    geminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return geminiClient as unknown as GeminiModelsClient;
}

interface StoryProfileContext {
  name: string;
  relationship: string;
  age?: string;
  personality?: string;
  appearance?: string;
  interests?: string;
  catchphrases?: string;
  storyHistory?: Array<{
    bookTitle: string;
    summary: string;
    themes: string[];
  }>;
  aiNotes?: string;
}

interface StoryInput {
  title?: string;
  recipientName: string;
  recipientAge: string;
  theme: string;
  subject: string;
  bookType: string;
  bookLength?: string;
  dedication?: string;
  style: string;
  interviewAnswers: Record<string, string>;
  messages: any[];
  profileContext?: StoryProfileContext;
  customerPreferences?: {
    preferredThemes?: string[];
    preferredStyles?: string[];
    totalBooks?: number;
  };
  cast?: Array<{ name: string; role: string; hasReferenceImage?: boolean }>;
}

export function pageCountForLength(bookLength?: string, recipientAge?: string): number {
  return totalPagesForLength(bookLength, recipientAge);
}

export function buildStoryPromptForTests(input: StoryInput): string {
  return buildStoryPrompt(input);
}

export function buildIllustrationPromptForTests(
  pageText: string,
  style: string,
  subject: string,
  theme: string,
  pageNumber: number,
  totalPages: number,
  imagePrompt?: string,
  cast: Array<{ name: string; role: string }> = [],
): string {
  return buildIllustrationPrompt(pageText, style, subject, theme, pageNumber, totalPages, imagePrompt, cast);
}

function buildStoryPrompt(input: StoryInput): string {
  const pageCount = pageCountForLength(input.bookLength, input.recipientAge);
  const interviewContext = Object.entries(input.interviewAnswers || {})
    .map(([q, a]) => `Q: ${q}\nA: ${a}`)
    .join("\n\n");

  const chatContext = (input.messages || [])
    .filter((m: any) => m.role === "user")
    .map((m: any) => m.content)
    .join("\n");

  let profileSection = "";
  if (input.profileContext) {
    const p = input.profileContext;
    profileSection = `\n\nGROWN-UP STAR PROFILE (use these details to keep the adult star consistent. This person is the subject of the book, not the child reader):
- Name: ${p.name}
- Relationship to book creator: ${p.relationship}
${p.age ? `- Age: ${p.age}` : ""}
${p.personality ? `- Personality: ${p.personality}` : ""}
${p.appearance ? `- Physical appearance: ${p.appearance}` : ""}
${p.interests ? `- Interests & hobbies: ${p.interests}` : ""}
${p.catchphrases ? `- Things they say: ${p.catchphrases}` : ""}
${p.aiNotes ? `- Additional notes: ${p.aiNotes}` : ""}`;

    if (p.storyHistory && p.storyHistory.length > 0) {
      profileSection += `\n\nPREVIOUS BOOKS (continue the story, reference past adventures, don't repeat plots):`;
      for (const h of p.storyHistory.slice(-5)) {
        profileSection += `\n- "${h.bookTitle}" (themes: ${h.themes.join(", ")}): ${h.summary.slice(0, 200)}`;
      }
      profileSection += `\n\nIMPORTANT: This is book #${p.storyHistory.length + 1} for ${p.name}. Reference their past adventures naturally. Show character growth. Don't retell previous stories.`;
    }
  }

  let preferencesSection = "";
  if (input.customerPreferences && input.customerPreferences.totalBooks && input.customerPreferences.totalBooks > 0) {
    preferencesSection = `\n\nCUSTOMER CONTEXT: This customer has created ${input.customerPreferences.totalBooks} book(s) before. They enjoy themes like: ${(input.customerPreferences.preferredThemes || []).join(", ") || "various"}.`;
  }

  const plan = planBookBody(pageCount as 24 | 32 | 40);
  const dedication = dedicationFromInterview(input.interviewAnswers, input.dedication);
  return `You are a warm children's book author creating a personalized keepsake story. Plan a printed book of EXACTLY ${pageCount} pages.

This product is story-first, not a generic fantasy generator and not a simple photo book. The book should honor a real person, group of people, family memory, career, service, trip, pet, or life event, then translate it into a child-friendly storybook.

Details:
- Recipient name: ${input.recipientName || "the reader"}
- Chosen book title: ${input.title || `Book for ${input.recipientName || "the reader"}`}
- Recipient age: ${input.recipientAge || "5"}
- Theme: ${input.theme || "Adventure"}
- Subject/main character: ${input.subject || "the grown-up family member"}
- The child named above is the reader, never the main subject. The book stars the adult.
- Book type: ${input.bookType || "Story Book"}
- Product length/tier: ${input.bookLength || "32 pages"}
- Dedication: ${dedication || "none provided"}
- Visual style: ${illustrationStylePrompt(input.style || DEFAULT_BOOK_STYLE)}
${(input.cast || []).length ? `- Cast, include every person and keep each likeness consistent:\n${(input.cast || []).map((person, index) => `  ${index + 1}. ${person.name}, role: ${person.role}${person.hasReferenceImage ? ", reference image attached" : ""}`).join("\n")}` : ""}
${profileSection}${preferencesSection}

Interview answers from the person creating this book:
${interviewContext || chatContext || "No specific details provided."}

Instructions:
- The finished book has exactly ${pageCount} pages: 3 front-matter pages, ${plan.storyPages} story pages, ${plan.actionPages} action pages, and 1 closing page
- Write exactly ${plan.storyPages} story pages of 2-3 sentences, appropriate for the recipient's age
- Plan exactly ${plan.actionPages} action pages at natural peaks in the story. Each action page is illustration-only with a 1-4 word caption such as "Best day ever!" or "Splash!"
- For each action page, give the story page number it should follow, the caption, and an image prompt
- Make it warm, fun, and personal using the details provided
- Keep the grown-up star, their career, service, trip, or family memory at the center of the story
- The child reader may appear as the audience, but the adult is always the main character
- Use uploaded-photo descriptions or photo-related answers only as helpful references for people, places, uniforms, objects, and settings
- Do not turn the story into a random fantasy unless the customer asked for that tone
- Name the grown-up star throughout the story. The child's name may appear as the reader or audience
- The story should have a clear beginning, middle, and end
- Keep language simple and joyful for children
- Each page should paint a vivid scene that can be illustrated
- If character profile details are provided, use them consistently (appearance, personality, interests)
- If previous books exist for this character, naturally reference past adventures and show growth

Return ONLY JSON with this shape:
{"storyPages":[{"pageNumber":1,"text":"..."}],"actionPages":[{"afterStoryPage":3,"caption":"Best day ever!","imagePrompt":"..."}]}`;
}

const storyPageSchema = z.object({
  text: z.string(),
  pageNumber: z.union([z.number(), z.string()]).optional(),
}).passthrough();

const storyPagesSchema = z.array(storyPageSchema).min(1);

export function stripJsonFences(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const innerFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (innerFence) return innerFence[1].trim();
  return trimmed;
}

function normalizeStoryPages(content: string, pageCount: number): Array<{ text: string; pageNumber: number }> {
  const unfenced = stripJsonFences(content);
  const jsonMatch = unfenced.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    throw new Error("Failed to parse story response");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    throw new Error("Failed to parse story response");
  }

  const validated = storyPagesSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error("Invalid story format returned");
  }

  let pages = validated.data.filter((page) => page.text.trim().length > 0);

  if (pages.length === 0) {
    throw new Error("Invalid story format returned");
  }

  while (pages.length < pageCount) {
    pages.push({
      text: "And so the adventure continued, with more wonderful memories to be made...",
      pageNumber: pages.length + 1,
    });
  }

  return pages.slice(0, pageCount).map((page, i) => ({
    text: page.text,
    pageNumber: i + 1,
  }));
}

export function buildAnthropicStoryRequest(prompt: string): Record<string, unknown> {
  // Claude Sonnet 5.x rejects non-default temperature, top_p, and top_k with HTTP 400.
  // Omit sampling params entirely. Adaptive thinking is always on, so max_tokens
  // needs extra headroom for thinking plus the ~30% tokenizer increase.
  return {
    model: getAnthropicModel(),
    max_tokens: getAnthropicMaxTokens(),
    messages: [{ role: "user", content: prompt }],
  };
}

async function generateAnthropicStory(prompt: string): Promise<string> {
  const anthropic = getAnthropicClient();
  const response = await anthropic.messages.create(buildAnthropicStoryRequest(prompt));
  const blocks = Array.isArray(response.content) ? response.content : [];

  return blocks
    .map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
    .join("\n")
    .trim();
}

export function buildOpenAIStoryRequest(prompt: string): Record<string, unknown> {
  // gpt-6.2-sol is a reasoning model: omit temperature/top_p and use
  // max_completion_tokens instead of deprecated max_tokens.
  return {
    model: getOpenAIStoryModel(),
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: DEFAULT_OPENAI_MAX_COMPLETION_TOKENS,
  };
}

async function generateOpenAIStory(prompt: string): Promise<string> {
  const response = await getOpenAIClient().chat.completions.create(buildOpenAIStoryRequest(prompt));
  return response.choices?.[0]?.message?.content || "[]";
}

const MOCK_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const mockFailedPagesOnce = new Set<string>();

function isAiMockEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.AI_MOCK === "1";
}

async function maybeMockDelay(envName: string): Promise<void> {
  const delayMs = Number.parseInt(process.env[envName] || "0", 10);
  if (Number.isFinite(delayMs) && delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

function assembleBookPages(
  input: StoryInput,
  storyPages: Array<{ text: string; pageNumber: number }>,
  actionPages: Array<{ afterStoryPage: number; caption: string; imagePrompt: string }>,
): PlannedBookPage[] {
  const total = pageCountForLength(input.bookLength, input.recipientAge) as 24 | 32 | 40;
  const plan = planBookBody(total);
  const dedication = dedicationFromInterview(input.interviewAnswers, input.dedication);
  const pages: PlannedBookPage[] = [
    { type: "front-matter", frontMatterKind: "title", text: input.title || `A book for ${input.recipientName || "you"}` },
    { type: "front-matter", frontMatterKind: "dedication", text: dedication || `For ${input.recipientName || "you"}, so you can read about ${input.subject || "the grown-up in this story"}.` },
    { type: "front-matter", frontMatterKind: "belongs", text: `This book belongs to ${input.recipientName || "you"}.` },
  ];

  const actionsByStory = new Map<number, typeof actionPages>();
  for (const action of actionPages.slice(0, plan.actionPages)) {
    const key = Math.min(Math.max(1, action.afterStoryPage), plan.storyPages);
    actionsByStory.set(key, [...(actionsByStory.get(key) || []), action]);
  }

  storyPages.slice(0, plan.storyPages).forEach((story, index) => {
    pages.push({ type: "story", text: story.text });
    for (const action of actionsByStory.get(index + 1) || []) {
      pages.push({
        type: "action",
        text: action.caption,
        caption: action.caption,
        imagePrompt: action.imagePrompt,
      });
    }
  });

  while (pages.filter((page) => page.type === "action").length < plan.actionPages) {
    const storyIndexes = pages.map((page, index) => page.type === "story" ? index : -1).filter((index) => index >= 0);
    const insertAt = storyIndexes[Math.min(storyIndexes.length - 1, Math.floor(storyIndexes.length / 2))] ?? pages.length - 1;
    pages.splice(insertAt + 1, 0, {
      type: "action",
      text: "Best day ever!",
      caption: "Best day ever!",
      imagePrompt: `High-energy moment from the story starring ${input.subject || "the grown-up"}`,
    });
  }

  pages.push({ type: "end", text: "The End" });
  return pages.slice(0, total);
}

function parseStoryPlan(content: string, storyCount: number): {
  storyPages: Array<{ text: string; pageNumber: number }>;
  actionPages: Array<{ afterStoryPage: number; caption: string; imagePrompt: string }>;
} {
  const unfenced = stripJsonFences(content);
  const objectMatch = unfenced.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try {
      const parsed = JSON.parse(objectMatch[0]) as {
        storyPages?: Array<{ text: string; pageNumber?: number }>;
        actionPages?: Array<{ afterStoryPage?: number; caption?: string; imagePrompt?: string }>;
      };
      if (Array.isArray(parsed.storyPages) && parsed.storyPages.length > 0) {
        return {
          storyPages: normalizeStoryPages(JSON.stringify(parsed.storyPages), storyCount),
          actionPages: (parsed.actionPages || [])
            .filter((page) => page.caption && page.imagePrompt)
            .map((page) => ({
              afterStoryPage: Number(page.afterStoryPage) || 1,
              caption: String(page.caption).trim().split(/\s+/).slice(0, 4).join(" "),
              imagePrompt: String(page.imagePrompt),
            })),
        };
      }
    } catch {
      // Fall through to the legacy array parser.
    }
  }
  return { storyPages: normalizeStoryPages(content, storyCount), actionPages: [] };
}

export async function generateStory(input: StoryInput): Promise<PlannedBookPage[]> {
  const pageCount = pageCountForLength(input.bookLength, input.recipientAge) as 24 | 32 | 40;
  const plan = planBookBody(pageCount);
  if (isAiMockEnabled()) {
    await maybeMockDelay("AI_MOCK_STORY_DELAY_MS");
    const storyPages = Array.from({ length: plan.storyPages }, (_, index) => ({
      text: `Mock page ${index + 1} for ${input.recipientName || "the reader"}.`,
      pageNumber: index + 1,
    }));
    const actionPages = Array.from({ length: plan.actionPages }, (_, index) => ({
      afterStoryPage: Math.min(plan.storyPages, (index + 1) * 3),
      caption: "Best day ever!",
      imagePrompt: "A joyful high-energy story moment",
    }));
    return assembleBookPages(input, storyPages, actionPages);
  }

  const prompt = buildStoryPrompt(input);
  const storyProvider = getStoryProvider();
  const content = storyProvider === "openai"
    ? await generateOpenAIStory(prompt)
    : await generateAnthropicStory(prompt);

  const parsed = parseStoryPlan(content, plan.storyPages);
  return assembleBookPages(input, parsed.storyPages, parsed.actionPages);
}

function buildIllustrationPrompt(
  pageText: string,
  style: string,
  subject: string,
  theme: string,
  pageNumber: number,
  totalPages: number,
  imagePrompt?: string,
  cast: Array<{ name: string; role: string }> = [],
): string {
  const resolvedStyle = style || DEFAULT_BOOK_STYLE;
  const styleDesc = illustrationStylePrompt(resolvedStyle);
  const styleKey = getBookStyle(resolvedStyle).key;

  return `Create a premium children's keepsake book illustration for page ${pageNumber} of ${totalPages}.

Story text for this page: "${pageText}"
${imagePrompt ? `Action-page image prompt: "${imagePrompt}"` : ""}
${imagePrompt ? "This is a full-bleed action page. Leave the lower fifth of the image visually quieter so a short caption can sit there without covering faces." : ""}

Theme: ${theme}
Star of the book: ${subject || "the grown-up family member"}
The child is the reader, never the main subject. Illustrate the adult as the star.
${cast.length ? `Cast in this book, match each attached reference image in order:\n${cast.map((person, index) => `${index + 1}. ${person.name}, role: ${person.role}`).join("\n")}` : ""}

Art style: ${styleDesc}

Requirements:
- Full page illustration suitable for a children's book
- No text, captions, logos, watermarks, or written words in the image
- Render the whole page in this chosen style only
- Family-safe and age-appropriate
- Keep every cast member recognizable as the real person from the reference photos
- Keep the same faces, hair, clothing cues, and character design consistent across every page of this book
- Rich detailed background matching the scene described
- Create original characters only. Do not copy any existing copyrighted character, artist, studio look, franchise, or trademarked design
- Avoid horror and weapons${styleKey === "hand-painted-anime" ? "" : ", and avoid copying any existing animation franchise"}`;
}

export function buildOpenAIImageRequest(prompt: string): Record<string, unknown> {
  // GPT Image 2.x always returns b64_json. Do not send deprecated response_format.
  return {
    model: getOpenAIImageModel(),
    prompt,
    n: 1,
    size: "1024x1024",
    quality: "medium",
  };
}

async function generateOpenAIIllustration(prompt: string): Promise<string> {
  // TODO(fast-follow): include character reference photo bytes in the OpenAI
  // image request when IMAGE_PROVIDER=openai. Current calls send text only.
  const response = await getOpenAIClient().images.generate(buildOpenAIImageRequest(prompt));

  const imageData = response.data?.[0];
  if (!imageData) {
    throw new Error("Failed to generate illustration");
  }

  if (imageData.b64_json) {
    return `data:image/png;base64,${imageData.b64_json}`;
  }

  throw new Error("No image data returned");
}

export type ReferencePhoto = { mimeType: string; base64: string };

async function generateGeminiIllustration(prompt: string, references: ReferencePhoto[] = []): Promise<string> {
  const gemini = getGeminiClient();

  // Keep the installed @google/genai ^2.2.0 generateContent shape. Image bytes
  // are read from candidates[].content.parts[].inlineData.{mimeType,data}.
  const response = await gemini.models.generateContent({
    model: getGeminiImageModel(),
    contents: [
      {
        role: "user",
        parts: [
          { text: references.length ? `${prompt}\nUse the attached reference photos so each saved person's likeness stays consistent.` : prompt },
          ...references.map((photo) => ({ inlineData: { mimeType: photo.mimeType, data: photo.base64 } })),
        ],
      },
    ],
    config: {
      responseModalities: ["TEXT", "IMAGE"],
    },
  });

  const image = extractGeminiImage(response);
  if (!image) {
    throw new Error("Gemini Nano Banana did not return image data");
  }

  return `data:${image.mimeType};base64,${image.base64}`;
}

function extractGeminiImage(response: unknown): { mimeType: string; base64: string } | null {
  if (!response || typeof response !== "object") return null;
  const candidates = (response as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return null;

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const content = (candidate as { content?: unknown }).content;
    if (!content || typeof content !== "object") continue;
    const parts = (content as { parts?: unknown }).parts;
    if (!Array.isArray(parts)) continue;

    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      if ((part as { thought?: unknown }).thought === true) continue;
      const inlineData = (part as { inlineData?: unknown }).inlineData;
      if (!inlineData || typeof inlineData !== "object") continue;
      const data = (inlineData as { data?: unknown }).data;
      if (typeof data !== "string" || data.length === 0) continue;
      const mimeType = (inlineData as { mimeType?: unknown }).mimeType;
      return {
        mimeType: typeof mimeType === "string" ? mimeType : "image/png",
        base64: data,
      };
    }
  }

  return null;
}

export async function generateIllustration(
  pageText: string,
  style: string,
  subject: string,
  theme: string,
  pageNumber: number,
  totalPages: number,
  imagePrompt?: string,
  references: ReferencePhoto[] = [],
  cast: Array<{ name: string; role: string }> = [],
): Promise<string> {
  // TODO(fast-follow): accept uploaded character reference photo bytes and pass
  // them into generateGeminiIllustration() / generateOpenAIIllustration().
  // Today this function only sends a text prompt. After the illustration is
  // produced (success or failure), call consumeReferenceImages() and keep the
  // upload TTL lifecycle as a safety net. Do not expand this model-upgrade PR
  // into the object-storage rewrite.
  if (isAiMockEnabled()) {
    await maybeMockDelay("AI_MOCK_ILLUSTRATION_DELAY_MS");
    const failPages = (process.env.AI_MOCK_FAIL_PAGES || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    if (failPages.includes(String(pageNumber))) {
      const failKey = String(pageNumber);
      if (process.env.AI_MOCK_FAIL_ONCE === "1") {
        if (!mockFailedPagesOnce.has(failKey)) {
          mockFailedPagesOnce.add(failKey);
          throw new Error("Mock illustration failure");
        }
      } else {
        throw new Error("Mock illustration failure");
      }
    }
    return MOCK_PNG_DATA_URL;
  }

  const prompt = buildIllustrationPrompt(pageText, style, subject, theme, pageNumber, totalPages, imagePrompt, cast);

  const imageProvider = getImageProvider();
  if (imageProvider === "google" || imageProvider === "gemini") {
    return generateGeminiIllustration(prompt, references);
  }

  return generateOpenAIIllustration(prompt);
}
