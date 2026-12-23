import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_IMAGE_PROVIDER,
  DEFAULT_OPENAI_IMAGE_MODEL,
  DEFAULT_OPENAI_STORY_MODEL,
  DEFAULT_STORY_PROVIDER,
  GEMINI_NANO_BANANA_2_MODEL,
  generateIllustration,
  generateStory,
  getAnthropicModel,
  getGeminiImageModel,
  getImageProvider,
  getOpenAIImageModel,
  getOpenAIStoryModel,
  getStoryProvider,
  resetAiClientsForTests,
  setAiClientsForTests,
  stripJsonFences,
} from "./ai";

const ENV_KEYS = [
  "STORY_PROVIDER",
  "IMAGE_PROVIDER",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_MAX_TOKENS",
  "GEMINI_IMAGE_MODEL",
  "OPENAI_STORY_MODEL",
  "OPENAI_IMAGE_MODEL",
  "AI_MOCK",
  "NODE_ENV",
] as const;

const originalEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) {
  originalEnv[key] = process.env[key];
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

afterEach(() => {
  restoreEnv();
  resetAiClientsForTests();
});

function storyInput() {
  return {
    recipientName: "Mia",
    recipientAge: "5",
    theme: "Adventure",
    subject: "Dad",
    bookType: "Story Book",
    style: "whimsical",
    interviewAnswers: {},
    messages: [],
  };
}

function tenPageJson() {
  return JSON.stringify(
    Array.from({ length: 10 }, (_, index) => ({
      text: `Page ${index + 1} of Mia's story.`,
      pageNumber: index + 1,
    })),
  );
}

describe("Decision #2 provider and model defaults", () => {
  test("unset providers resolve to anthropic and gemini", () => {
    delete process.env.STORY_PROVIDER;
    delete process.env.IMAGE_PROVIDER;
    assert.equal(getStoryProvider(), DEFAULT_STORY_PROVIDER);
    assert.equal(getStoryProvider(), "anthropic");
    assert.equal(getImageProvider(), DEFAULT_IMAGE_PROVIDER);
    assert.equal(getImageProvider(), "gemini");
  });

  test("unset model env vars resolve to Decision #2 IDs", () => {
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.GEMINI_IMAGE_MODEL;
    delete process.env.OPENAI_STORY_MODEL;
    delete process.env.OPENAI_IMAGE_MODEL;
    assert.equal(getAnthropicModel(), "claude-sonnet-5-6");
    assert.equal(getAnthropicModel(), DEFAULT_ANTHROPIC_MODEL);
    assert.equal(getGeminiImageModel(), "gemini-nano-banana-3");
    assert.equal(getGeminiImageModel(), DEFAULT_GEMINI_IMAGE_MODEL);
    assert.equal(getOpenAIStoryModel(), "gpt-6.2-sol");
    assert.equal(getOpenAIStoryModel(), DEFAULT_OPENAI_STORY_MODEL);
    assert.equal(getOpenAIImageModel(), "gpt-image-2.6-flare");
    assert.equal(getOpenAIImageModel(), DEFAULT_OPENAI_IMAGE_MODEL);
  });

  test("provider and model env vars override defaults", () => {
    process.env.STORY_PROVIDER = "openai";
    process.env.IMAGE_PROVIDER = "google";
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5-6-override";
    process.env.GEMINI_IMAGE_MODEL = GEMINI_NANO_BANANA_2_MODEL;
    process.env.OPENAI_STORY_MODEL = "gpt-6.2-sol-override";
    process.env.OPENAI_IMAGE_MODEL = "gpt-image-2.6-sunburst";

    assert.equal(getStoryProvider(), "openai");
    assert.equal(getImageProvider(), "google");
    assert.equal(getAnthropicModel(), "claude-sonnet-5-6-override");
    assert.equal(getGeminiImageModel(), "gemini-3.1-flash-image");
    assert.equal(getOpenAIStoryModel(), "gpt-6.2-sol-override");
    assert.equal(getOpenAIImageModel(), "gpt-image-2.6-sunburst");
  });
});

describe("mocked provider SDK calls", () => {
  test("default Anthropic story request omits temperature, top_p, and top_k", async () => {
    delete process.env.STORY_PROVIDER;
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.AI_MOCK;
    process.env.NODE_ENV = "test";

    let captured: Record<string, unknown> | undefined;
    setAiClientsForTests({
      anthropic: {
        messages: {
          create: async (body) => {
            captured = body;
            return {
              content: [
                { type: "thinking", text: "plan the pages" },
                { type: "text", text: "```json\n" + tenPageJson() + "\n```" },
              ],
            };
          },
        },
      },
    });

    const pages = await generateStory(storyInput());
    assert.equal(pages.length, 32);
    assert.equal(pages[0]?.type, "front-matter");
    assert.ok(pages.some((page) => page.type === "action"));
    assert.equal(pages.at(-1)?.type, "end");
    assert.ok(captured);
    assert.equal(captured?.model, "claude-sonnet-5-6");
    assert.equal(captured?.max_tokens, 8192);
    assert.equal("temperature" in (captured || {}), false);
    assert.equal("top_p" in (captured || {}), false);
    assert.equal("top_k" in (captured || {}), false);
  });

  test("default Gemini illustration uses gemini-nano-banana-3 and parses inlineData", async () => {
    delete process.env.IMAGE_PROVIDER;
    delete process.env.GEMINI_IMAGE_MODEL;
    delete process.env.AI_MOCK;
    process.env.NODE_ENV = "test";

    let captured: Record<string, unknown> | undefined;
    setAiClientsForTests({
      gemini: {
        models: {
          generateContent: async (body) => {
            captured = body;
            return {
              candidates: [
                {
                  content: {
                    parts: [
                      { thought: true, text: "compose the scene" },
                      { inlineData: { mimeType: "image/png", data: "ZmFrZQ==" } },
                    ],
                  },
                },
              ],
            };
          },
        },
      },
    });

    const image = await generateIllustration("Mia finds a lantern.", "whimsical", "Mia", "Adventure", 1, 10);
    assert.equal(image, "data:image/png;base64,ZmFrZQ==");
    assert.equal(captured?.model, "gemini-nano-banana-3");
    const contents = captured?.contents as Array<{ parts?: Array<{ text?: string; inlineData?: unknown }> }>;
    assert.equal(contents?.[0]?.parts?.length, 1);
    assert.equal(typeof contents?.[0]?.parts?.[0]?.text, "string");
    assert.equal(contents?.[0]?.parts?.[0]?.inlineData, undefined);

    const referenced = await generateIllustration(
      "Mia finds a lantern.",
      "whimsical",
      "Mia",
      "Adventure",
      1,
      10,
      undefined,
      [{ mimeType: "image/png", base64: "ZmFrZQ==" }],
    );
    assert.equal(referenced, "data:image/png;base64,ZmFrZQ==");
    const referencedParts = (captured?.contents as Array<{ parts?: Array<{ inlineData?: { data?: string } }> }>)?.[0]?.parts || [];
    assert.equal(referencedParts.length, 2);
    assert.equal(referencedParts[1]?.inlineData?.data, "ZmFrZQ==");
  });

  test("story and illustration prompts name every cast member", async () => {
    const { buildStoryPromptForTests, buildIllustrationPromptForTests } = await import("./ai");
    const story = buildStoryPromptForTests({
      recipientName: "Mia",
      recipientAge: "5",
      theme: "Adventure",
      subject: "Dad",
      bookType: "Story Book",
      style: "whimsical",
      interviewAnswers: {},
      messages: [],
      cast: [
        { name: "Dad", role: "teacher", hasReferenceImage: true },
        { name: "Grandma", role: "grandmother", hasReferenceImage: true },
      ],
    });
    assert.match(story, /Dad, role: teacher/);
    assert.match(story, /Grandma, role: grandmother/);
    const illustration = buildIllustrationPromptForTests("Dad and Grandma wave.", "whimsical", "Dad", "Adventure", 1, 24, undefined, [
      { name: "Dad", role: "teacher" },
      { name: "Grandma", role: "grandmother" },
    ]);
    assert.match(illustration, /Dad, role: teacher/);
    assert.match(illustration, /Grandma, role: grandmother/);
  });

  test("Animated Movie prompts describe the look without studio or trademark names", async () => {
    const { buildIllustrationPromptForTests, buildStoryPromptForTests } = await import("./ai");
    const { BOOK_STYLES, styleContainsTrademark } = await import("@shared/bookStyles");
    const illustration = buildIllustrationPromptForTests("Dad waves from the fire truck.", "animated-movie", "Dad", "Adventure", 1, 24);
    const story = buildStoryPromptForTests({
      recipientName: "Mia",
      recipientAge: "5",
      theme: "Adventure",
      subject: "Dad",
      bookType: "Story Book",
      style: "animated-movie",
      interviewAnswers: {},
      messages: [],
    });
    assert.match(illustration, /3D animated feature-film cartoon/);
    assert.match(illustration, /expressive oversized eyes/);
    assert.match(illustration, /Star of the book: Dad/);
    assert.match(illustration, /never the main subject/);
    assert.match(illustration, /recognizable as the real person/);
    assert.match(story, /3D animated feature-film cartoon/);
    assert.equal(styleContainsTrademark(illustration), false);
    assert.equal(styleContainsTrademark(story), false);
    for (const style of BOOK_STYLES) {
      assert.equal(styleContainsTrademark(`${style.name} ${style.description} ${style.prompt}`), false);
      const prompt = buildIllustrationPromptForTests("Dad waves from the fire truck.", style.key, "Dad", "Adventure", 1, 24);
      assert.match(prompt, /recognizable as the real person/);
      assert.match(prompt, /consistent across every page/);
      assert.equal(styleContainsTrademark(prompt), false);
    }
    assert.equal(BOOK_STYLES.length, 8);
    assert.equal(BOOK_STYLES[0]?.name, "Animated Movie");
    const painted = buildIllustrationPromptForTests("Dad waves from the fire truck.", "hand-painted-anime", "Dad", "Adventure", 1, 24);
    assert.match(painted, /hand-painted 2D Japanese animation film look/);
    assert.match(painted, /small natural eyes/);
    assert.match(painted, /gouache-style painted backgrounds/);
    assert.equal(styleContainsTrademark(painted), false);
  });

  test("OpenAI fallbacks use gpt-6.2-sol and gpt-image-2.6-flare without response_format", async () => {
    process.env.STORY_PROVIDER = "openai";
    process.env.IMAGE_PROVIDER = "openai";
    delete process.env.OPENAI_STORY_MODEL;
    delete process.env.OPENAI_IMAGE_MODEL;
    delete process.env.AI_MOCK;
    process.env.NODE_ENV = "test";

    let storyBody: Record<string, unknown> | undefined;
    let imageBody: Record<string, unknown> | undefined;
    setAiClientsForTests({
      openai: {
        chat: {
          completions: {
            create: async (body) => {
              storyBody = body;
              return { choices: [{ message: { content: tenPageJson() } }] };
            },
          },
        },
        images: {
          generate: async (body) => {
            imageBody = body;
            return { data: [{ b64_json: "ZmFrZQ==" }] };
          },
        },
      },
    });

    const pages = await generateStory(storyInput());
    assert.equal(pages.length, 32);
    assert.equal(storyBody?.model, "gpt-6.2-sol");
    assert.equal("temperature" in (storyBody || {}), false);
    assert.equal("max_tokens" in (storyBody || {}), false);
    assert.equal(storyBody?.max_completion_tokens, 4096);

    const image = await generateIllustration("Mia finds a lantern.", "whimsical", "Mia", "Adventure", 1, 10);
    assert.equal(image, "data:image/png;base64,ZmFrZQ==");
    assert.equal(imageBody?.model, "gpt-image-2.6-flare");
    assert.equal("response_format" in (imageBody || {}), false);
  });

  test("IMAGE_PROVIDER=gemini honors GEMINI_IMAGE_MODEL override", async () => {
    process.env.IMAGE_PROVIDER = "gemini";
    process.env.GEMINI_IMAGE_MODEL = GEMINI_NANO_BANANA_2_MODEL;
    delete process.env.AI_MOCK;
    process.env.NODE_ENV = "test";

    let captured: Record<string, unknown> | undefined;
    setAiClientsForTests({
      gemini: {
        models: {
          generateContent: async (body) => {
            captured = body;
            return {
              candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "ZmFrZQ==" } }] } }],
            };
          },
        },
      },
    });

    await generateIllustration("Mia finds a lantern.", "whimsical", "Mia", "Adventure", 1, 10);
    assert.equal(captured?.model, "gemini-3.1-flash-image");
  });
});

describe("book length plan", () => {
  test("uses 24, 32, and 40 printed pages and suggests a length from age", async () => {
    const { planBookBody, suggestedLengthForAge, totalPagesForLength } = await import("@shared/bookPlan");
    assert.equal(suggestedLengthForAge("0-3 years"), 24);
    assert.equal(suggestedLengthForAge("4-7 years"), 32);
    assert.equal(suggestedLengthForAge("8-12 years"), 40);
    assert.equal(totalPagesForLength("", "5"), 32);
    assert.deepEqual(planBookBody(32), { totalPages: 32, frontMatter: 3, ending: 1, storyPages: 22, actionPages: 6 });
    assert.ok(planBookBody(24).actionPages >= 4);
    assert.equal(planBookBody(24).storyPages + planBookBody(24).actionPages + 4, 24);
    assert.ok(planBookBody(40).actionPages >= 7);
    assert.equal(planBookBody(40).storyPages + planBookBody(40).actionPages + 4, 40);
  });
});

describe("story JSON fence stripping", () => {
  test("strips markdown fences around a JSON array", () => {
    assert.equal(stripJsonFences("```json\n[{\"text\":\"Hi\",\"pageNumber\":1}]\n```"), "[{\"text\":\"Hi\",\"pageNumber\":1}]");
  });
});
