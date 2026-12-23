export const DEFAULT_BOOK_STYLE = "animated-movie";
export const WILDCARD_BOOK_STYLE = "hand-painted-anime";

export type BookStyle = {
  key: string;
  name: string;
  description: string;
  prompt: string;
  thumbnail: string;
  enabled: boolean;
  wildcard?: boolean;
};

export const BOOK_STYLES: BookStyle[] = [
  {
    key: "animated-movie",
    name: "Animated Movie",
    description: "Warm, polished 3D animated feature-film cartoon with expressive eyes and cinematic lighting.",
    prompt: "warm polished 3D animated feature-film cartoon, expressive oversized eyes, soft rounded features, cinematic lighting, vibrant colors, appealing exaggerated proportions, original character design",
    thumbnail: "/images/styles/animated-movie.jpg",
    enabled: true,
  },
  {
    key: "classic-watercolor",
    name: "Classic Watercolor",
    description: "Soft storybook watercolor with gentle washes and warm paper texture.",
    prompt: "soft storybook watercolor illustration, translucent washes, gentle ink lines, warm paper texture, classic children's picture-book art",
    thumbnail: "/images/styles/classic-watercolor.jpg",
    enabled: true,
  },
  {
    key: "comic-book-hero",
    name: "Comic Book Hero",
    description: "Bold inks, halftone dots, and action-panel energy, especially strong on action pages.",
    prompt: "comic book illustration, bold black inks, halftone dots, dynamic action composition, bright primary colors, original character design",
    thumbnail: "/images/styles/comic-book-hero.jpg",
    enabled: true,
  },
  {
    key: "crayon-pencil",
    name: "Crayon & Pencil",
    description: "Hand-drawn kid-art feel with crayon color and pencil lines.",
    prompt: "hand-drawn crayon and pencil illustration, visible crayon strokes, pencil outlines, charming kid-art feel, warm and playful",
    thumbnail: "/images/styles/crayon-pencil.jpg",
    enabled: true,
  },
  {
    key: "hand-painted-anime",
    name: "Hand-Painted Anime",
    description: "Whimsical hand-painted 2D animation with clean lines, small natural eyes, and lush painted backgrounds.",
    prompt: "whimsical hand-painted 2D Japanese animation film look, simple clean linework, small natural eyes, soft flat cel shading, lush gouache-style painted backgrounds, towering sunlit cumulus clouds, rich countryside greens, nostalgic peaceful atmosphere, original character design",
    thumbnail: "/images/styles/hand-painted-anime.jpg",
    enabled: true,
    wildcard: true,
  },
  {
    key: "paper-cutout",
    name: "Paper Cutout",
    description: "Layered paper collage with cut edges and soft shadows between layers.",
    prompt: "layered paper cutout collage, visible cut paper edges, soft shadows between layers, handmade craft illustration",
    thumbnail: "/images/styles/paper-cutout.jpg",
    enabled: false,
  },
  {
    key: "claymation",
    name: "Claymation",
    description: "Stop-motion clay look with handmade texture and miniature-set lighting.",
    prompt: "stop-motion clay animation look, handmade clay texture, fingerprints, miniature set lighting, tactile and warm",
    thumbnail: "/images/styles/claymation.jpg",
    enabled: false,
  },
  {
    key: "vintage-storybook",
    name: "Vintage Storybook",
    description: "Mid-century picture-book print style with limited inks and warm vintage paper.",
    prompt: "mid-century picture-book print illustration, limited ink colors, slightly off-register print texture, simple shapes, warm vintage paper",
    thumbnail: "/images/styles/vintage-storybook.jpg",
    enabled: false,
  },
];

export const CUSTOMER_BOOK_STYLES = BOOK_STYLES.filter((style) => style.enabled);

const LEGACY_STYLE_ALIASES: Record<string, string> = {
  classic: "classic-watercolor",
  whimsical: "classic-watercolor",
  modern: "classic-watercolor",
  fantasy: "classic-watercolor",
  family: "vintage-storybook",
  watercolor: "classic-watercolor",
  "anime-adventure": "hand-painted-anime",
};

const TRADEMARK_PATTERN = /\b(disney|pixar|dreamworks|dream works|illumination|marvel|lucasfilm|ghibli|miyazaki|golden books|little golden|dc comics|warner bros|nickelodeon|cartoon network|studio ghibli)\b/i;

export function resolveBookStyleKey(id: string | null | undefined): string {
  if (!id) return DEFAULT_BOOK_STYLE;
  if (BOOK_STYLES.some((style) => style.key === id)) return id;
  return LEGACY_STYLE_ALIASES[id] || DEFAULT_BOOK_STYLE;
}

export function getBookStyle(id: string | null | undefined): BookStyle {
  const key = resolveBookStyleKey(id);
  return BOOK_STYLES.find((style) => style.key === key) || BOOK_STYLES[0];
}

export function getCustomerBookStyle(id: string | null | undefined): BookStyle {
  const style = getBookStyle(id);
  return style.enabled ? style : getBookStyle(DEFAULT_BOOK_STYLE);
}

export function illustrationStylePrompt(id: string | null | undefined): string {
  return getBookStyle(id).prompt;
}

export function styleContainsTrademark(value: string): boolean {
  return TRADEMARK_PATTERN.test(value);
}

export function validateBookStyles(styles: BookStyle[] = BOOK_STYLES): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  if (styles.length === 0) errors.push("At least one style is required.");
  if (!styles.some((style) => style.key === DEFAULT_BOOK_STYLE && style.enabled)) {
    errors.push(`Default style ${DEFAULT_BOOK_STYLE} is missing or disabled.`);
  }
  const enabled = styles.filter((style) => style.enabled);
  if (enabled.length === 0) errors.push("At least one style must be enabled for customers.");
  const wildcards = styles.filter((style) => style.wildcard);
  if (wildcards.length !== 1) errors.push("Exactly one wildcard style is required.");
  if (wildcards[0] && !wildcards[0].enabled) errors.push("The wildcard style must be enabled.");
  for (const style of styles) {
    if (!style.key?.trim()) errors.push("Each style needs a key.");
    if (keys.has(style.key)) errors.push(`Duplicate style key: ${style.key}`);
    keys.add(style.key);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(style.key || "")) {
      errors.push(`Style key must be lowercase kebab-case: ${style.key}`);
    }
    if (!style.name?.trim()) errors.push(`Style ${style.key} needs a customer name.`);
    if (!style.description?.trim()) errors.push(`Style ${style.key} needs a one-line description.`);
    if (style.description?.includes("\n")) errors.push(`Style ${style.key} description must be one line.`);
    if (!style.prompt?.trim()) errors.push(`Style ${style.key} needs generic prompt text.`);
    if (typeof style.enabled !== "boolean") errors.push(`Style ${style.key} needs an enabled flag.`);
    if (!style.thumbnail?.startsWith("/images/styles/")) {
      errors.push(`Style ${style.key} needs a thumbnail under /images/styles/.`);
    }
    const blob = `${style.name} ${style.description} ${style.prompt} ${style.thumbnail}`;
    if (styleContainsTrademark(blob)) {
      errors.push(`Style ${style.key} names a studio, artist, franchise, or trademark.`);
    }
  }
  return errors;
}
