export const DEFAULT_BOOK_STYLE = "animated-movie";

export type BookStyle = {
  id: string;
  title: string;
  description: string;
  image: string;
  prompt: string;
};

export const BOOK_STYLES: BookStyle[] = [
  {
    id: "animated-movie",
    title: "Animated Movie",
    description: "Warm, polished 3D animated feature-film cartoon look with expressive eyes, cinematic lighting, and a likeness that still matches the real person.",
    image: "/images/style-animated-movie.jpg",
    prompt: "warm polished 3D animated feature-film cartoon, expressive oversized eyes, soft rounded features, cinematic lighting, vibrant colors, appealing exaggerated proportions, original character design, the person stays recognizable from the reference photos",
  },
  {
    id: "classic",
    title: "Classic Timeless",
    description: "Elegant leather-bound aesthetic with serif typography.",
    image: "/images/style-classic.png",
    prompt: "elegant traditional storybook illustration, loose watercolor and ink, warm colors, detailed backgrounds, classic children's book art",
  },
  {
    id: "whimsical",
    title: "Playful & Whimsical",
    description: "Bright colors and fun illustrations perfect for kids.",
    image: "/images/style-whimsical.png",
    prompt: "bright colorful storybook illustration, loose watercolor and ink, playful and fun, vibrant colors, cute characters",
  },
  {
    id: "modern",
    title: "Clean Modern",
    description: "Minimalist design with bold shapes and ample whitespace.",
    image: "/images/style-modern.png",
    prompt: "clean modern children's book illustration, soft textured paper, simple shapes, warm premium keepsake feeling",
  },
  {
    id: "fantasy",
    title: "Epic Fantasy",
    description: "Magical atmosphere with dramatic lighting and detail.",
    image: "/images/style-fantasy.png",
    prompt: "magical fantasy children's book illustration, loose watercolor and ink, gentle glow, enchanted atmosphere, family-safe",
  },
  {
    id: "family",
    title: "Family Memories",
    description: "Warm, nostalgic scrapbook style perfect for real-life adventures.",
    image: "/images/style-family.png",
    prompt: "warm watercolor and ink illustration, soft pastel tones, cozy family scenes, nostalgic keepsake feeling, textured paper",
  },
];

const TRADEMARK_PATTERN = /\b(disney|pixar|dreamworks|illumination|marvel|lucasfilm|dream works)\b/i;

export function getBookStyle(id: string | null | undefined): BookStyle {
  return BOOK_STYLES.find((style) => style.id === id) || BOOK_STYLES[0];
}

export function illustrationStylePrompt(id: string | null | undefined): string {
  return getBookStyle(id).prompt;
}

export function styleContainsTrademark(value: string): boolean {
  return TRADEMARK_PATTERN.test(value);
}
