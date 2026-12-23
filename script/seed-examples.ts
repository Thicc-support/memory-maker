/**
 * Seed TaleWeaver example books.
 *
 * Placeholder mode (default when AI keys are missing):
 *   writes the checked-in sample text and matching placeholder SVGs.
 *   These are NOT final owner-approved illustrations.
 *
 * Live mode (ANTHROPIC_API_KEY and GEMINI_API_KEY or GOOGLE_API_KEY set):
 *   calls the real story and illustration pipeline and writes generated assets
 *   under client/public/examples/. The owner should review those books before
 *   treating them as the public samples.
 *
 * Usage:
 *   npx tsx script/build-example-art.ts
 *   npx tsx script/seed-examples.ts
 */
import { EXAMPLE_BOOKS } from "../shared/examples";

const hasStoryKey = Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
const hasImageKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.OPENAI_API_KEY);

async function main() {
  if (!hasStoryKey || !hasImageKey) {
    console.log("AI provider keys are not set. Keeping placeholder example books.");
    console.log("Placeholder art is labeled in each SVG and in shared/examples.ts (placeholderArt: true).");
    console.log("Set ANTHROPIC_API_KEY and GEMINI_API_KEY, then rerun this script to generate real sample illustrations.");
    console.log(`Examples ready: ${EXAMPLE_BOOKS.map((book) => book.slug).join(", ")}`);
    return;
  }

  const { generateIllustration, generateStory } = await import("../server/ai");
  const fs = await import("fs");
  const path = await import("path");

  for (const book of EXAMPLE_BOOKS) {
    console.log(`Generating ${book.slug}...`);
    const pages = await generateStory({
      title: book.title,
      recipientName: book.recipientName,
      recipientAge: book.age,
      theme: book.theme,
      subject: book.subject,
      bookType: "Story Book",
      bookLength: book.bookLength,
      dedication: book.dedication,
      style: book.style,
      interviewAnswers: { dedication: book.dedication, summary: book.summary },
      messages: [],
    });
    const dir = path.join(process.cwd(), "client/public/examples", book.slug);
    fs.mkdirSync(dir, { recursive: true });
    for (const [index, page] of pages.entries()) {
      if (page.type !== "story" && page.type !== "action") continue;
      const image = await generateIllustration(
        page.caption || page.text,
        book.style,
        book.recipientName,
        book.theme,
        index + 1,
        pages.length,
        page.imagePrompt,
      );
      const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) continue;
      const ext = match[1].includes("jpeg") ? "jpg" : "png";
      fs.writeFileSync(path.join(dir, `page-${String(index + 1).padStart(2, "0")}.${ext}`), Buffer.from(match[2], "base64"));
    }
  }
  console.log("Generated example illustrations. Review them before publishing.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
