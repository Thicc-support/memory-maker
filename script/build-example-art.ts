import fs from "fs";
import path from "path";
import { EXAMPLE_BOOKS } from "../shared/examples";

const PALETTES: Record<string, { sky: string; ground: string; accent: string; ink: string }> = {
  "dads-sky-day": { sky: "#8ec5f0", ground: "#8fbf7a", accent: "#f0a202", ink: "#1f3b57" },
  "grandpas-life-story": { sky: "#f3e0c4", ground: "#cbb48a", accent: "#c4513a", ink: "#4a3428" },
  "the-lake-trip": { sky: "#9fd4ef", ground: "#3d8b8b", accent: "#f4d35e", ink: "#16324f" },
  "pepper-comes-home": { sky: "#f7e3c8", ground: "#d7b48a", accent: "#b5651d", ink: "#5c3b24" },
  "moms-night-shift": { sky: "#243656", ground: "#d9c7a3", accent: "#f2c14e", ink: "#f7f1e3" },
};

function motif(scene: string, accent: string, ink: string): string {
  if (scene === "title-page" || /plane|airfield|climb|exit/.test(scene)) {
    return `<ellipse cx="400" cy="250" rx="150" ry="36" fill="#f7f4ee"/><rect x="250" y="236" width="300" height="18" fill="${accent}"/><polygon points="540,245 620,210 620,280" fill="#f7f4ee"/>`;
  }
  if (/freefall|altimeter|sky/.test(scene)) {
    return `<circle cx="400" cy="300" r="28" fill="${ink}"/><rect x="372" y="328" width="56" height="70" rx="16" fill="${accent}"/><line x1="340" y1="350" x2="460" y2="350" stroke="${ink}" stroke-width="10"/>`;
  }
  if (/canopy|steer|landing|mia-watches/.test(scene)) {
    return `<path d="M250 250 Q400 140 550 250" fill="${accent}"/><line x1="270" y1="250" x2="400" y2="360" stroke="${ink}" stroke-width="4"/><line x1="530" y1="250" x2="400" y2="360" stroke="${ink}" stroke-width="4"/><circle cx="400" cy="380" r="22" fill="${ink}"/>`;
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
