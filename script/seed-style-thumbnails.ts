/**
 * Seed style-picker thumbnails.
 *
 * Each style uses the same fictional child so customers can compare looks.
 * If image-generation keys are missing, this writes labeled placeholder SVGs
 * only when a thumbnail file is absent.
 *
 * Usage:
 *   npx tsx script/seed-style-thumbnails.ts
 */
import fs from "node:fs";
import path from "node:path";
import { BOOK_STYLES } from "../shared/bookStyles";

const CHARACTER =
  "the same original fictional child, about 6 years old, dark wavy hair, yellow raincoat, yellow boots, holding a red paper airplane, standing on a grassy hill";

function placeholderSvg(name: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800" role="img" aria-label="${name} style placeholder">
  <rect width="800" height="800" fill="#f6f0e6"/>
  <circle cx="400" cy="300" r="90" fill="#f2c14e"/>
  <rect x="310" y="400" width="180" height="220" rx="40" fill="#f0a202"/>
  <text x="400" y="720" text-anchor="middle" font-family="Georgia, serif" font-size="28" fill="#3d3126">${name}</text>
  <text x="400" y="756" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#6b5b4b">Placeholder thumbnail</text>
</svg>
`;
}

async function main() {
  const dir = path.join(process.cwd(), "client/public/images/styles");
  fs.mkdirSync(dir, { recursive: true });
  const hasImageKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.OPENAI_API_KEY);

  if (!hasImageKey) {
    for (const style of BOOK_STYLES) {
      const jpg = path.join(dir, `${style.key}.jpg`);
      const svg = path.join(dir, `${style.key}.svg`);
      if (!fs.existsSync(jpg) && !fs.existsSync(svg)) {
        fs.writeFileSync(svg, placeholderSvg(style.name));
        console.log(`Wrote placeholder for ${style.key}`);
      }
    }
    console.log("Image keys are not set. Existing thumbnails were left in place.");
    return;
  }

  const { generateIllustration } = await import("../server/ai");
  for (const style of BOOK_STYLES) {
    console.log(`Generating ${style.key} thumbnail...`);
    const image = await generateIllustration(
      `${CHARACTER}. Style sample for ${style.name}.`,
      style.key,
      "the sample child",
      "Style comparison",
      1,
      1,
    );
    const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) continue;
    fs.writeFileSync(path.join(dir, `${style.key}.jpg`), Buffer.from(match[2], "base64"));
  }
  console.log("Generated style thumbnails. Review them before publishing.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
