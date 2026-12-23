import fs from "fs";
import path from "path";
import { EXAMPLE_BOOKS } from "../shared/examples";

const PALETTES: Record<string, { sky: string; ground: string; accent: string; ink: string }> = {
  "my-mom-the-hero": { sky: "#f3d7b0", ground: "#d9c7a3", accent: "#c4513a", ink: "#3b2a22" },
  "grandpas-garden-stories": { sky: "#dcecc8", ground: "#8fbf7a", accent: "#c4513a", ink: "#4a3428" },
  "moms-and-dads-pine-lake-tradition": { sky: "#c9d7c4", ground: "#3d6b4f", accent: "#f4d35e", ink: "#16324f" },
  "uncle-rays-taco-truck": { sky: "#f7e3c8", ground: "#d7b48a", accent: "#b5651d", ink: "#5c3b24" },
  "my-dad-the-firefighter": { sky: "#8ec5f0", ground: "#c4513a", accent: "#f0a202", ink: "#1f3b57" },
};

function motif(scene: string, accent: string, ink: string): string {
  if (scene === "title-page" || /school|classroom|cubby|teacher|recess/.test(scene)) {
    return `<rect x="250" y="280" width="300" height="220" fill="#f7f4ee"/><polygon points="240,280 400,180 560,280" fill="${accent}"/><rect x="370" y="380" width="60" height="120" fill="${ink}"/>`;
  }
  if (/wagon|tomato|garden/.test(scene)) {
    return `<rect x="280" y="430" width="240" height="90" rx="12" fill="${accent}"/><circle cx="330" cy="540" r="28" fill="${ink}"/><circle cx="470" cy="540" r="28" fill="${ink}"/>`;
  }
  if (/lake|paddle|cove|heron|cabin|boat/.test(scene)) {
    return `<ellipse cx="400" cy="620" rx="280" ry="50" fill="#2f6f9f"/><polygon points="300,560 500,560 470,610 330,610" fill="#f7f4ee"/>`;
  }
  if (/pepper|dog|walk|squirrel|bath|paw|shelter|fetch|treat/.test(scene)) {
    return `<ellipse cx="400" cy="470" rx="90" ry="50" fill="${accent}"/><circle cx="470" cy="430" r="36" fill="${accent}"/><circle cx="484" cy="424" r="5" fill="${ink}"/><path d="M320 470 Q280 430 300 400" stroke="${accent}" stroke-width="14" fill="none"/>`;
  }
  if (/hospital|nurse|night|toast|dawn|patient|monitor/.test(scene)) {
    return `<rect x="250" y="300" width="300" height="220" fill="#f7f4ee"/><rect x="370" y="360" width="60" height="160" fill="${accent}"/><rect x="300" y="340" width="40" height="40" fill="${accent}"/><rect x="460" y="340" width="40" height="40" fill="${accent}"/>`;
  }
  return `<circle cx="400" cy="400" r="70" fill="${accent}" opacity="0.85"/>`;
}

function svgFor(slug: string, scene: string, label: string): string {
  const palette = PALETTES[slug] || { sky: "#dbeafe", ground: "#d9c7a3", accent: "#f59e0b", ink: "#334155" };
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800" role="img" aria-label="${label.replace(/"/g, "")}">
  <rect width="800" height="800" fill="${palette.sky}"/>
  <circle cx="640" cy="130" r="48" fill="${palette.accent}"/>
  <rect y="560" width="800" height="240" fill="${palette.ground}"/>
  ${motif(scene, palette.accent, palette.ink)}
  <text x="400" y="48" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="${palette.ink}">Placeholder illustration</text>
</svg>
`;
}

const root = path.join(process.cwd(), "client/public/examples");
for (const book of EXAMPLE_BOOKS) {
  const dir = path.join(root, book.slug);
  fs.mkdirSync(dir, { recursive: true });
  book.pages.forEach((page, index) => {
    if (!page.image) return;
    if (page.image.endsWith(".jpg") || page.image.endsWith(".png")) return;
    const file = path.join(dir, `page-${String(index + 1).padStart(2, "0")}.svg`);
    fs.writeFileSync(file, svgFor(book.slug, page.scene, `${book.title}: ${page.text}`));
  });
}
console.log(`Wrote placeholder illustrations for ${EXAMPLE_BOOKS.length} example books.`);
