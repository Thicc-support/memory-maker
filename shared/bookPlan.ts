export type BookPageType = "story" | "action" | "front-matter" | "end";

export type PlannedBookPage = {
  type: BookPageType;
  text: string;
  image?: string;
  caption?: string;
  imagePrompt?: string;
  frontMatterKind?: "title" | "dedication" | "belongs";
};

export const BOOK_LENGTHS = [24, 32, 40] as const;
export type BookLengthPages = (typeof BOOK_LENGTHS)[number];

export function suggestedLengthForAge(recipientAge?: string | null): BookLengthPages {
  const age = (recipientAge || "").toLowerCase();
  const numbers = age.match(/\d+/g)?.map((value) => Number.parseInt(value, 10)) || [];
  const youngest = numbers[0];
  if (age.includes("0-3") || (youngest !== undefined && youngest <= 3 && !age.includes("4-"))) return 24;
  if (age.includes("4-7") || age.includes("4-6") || (youngest !== undefined && youngest >= 4 && youngest <= 6)) return 32;
  if (youngest !== undefined && youngest >= 7) return 40;
  if (age.includes("8-12") || age.includes("13") || age.includes("adult")) return 40;
  return 32;
}

export function totalPagesForLength(bookLength?: string | null, recipientAge?: string | null): BookLengthPages {
  const length = (bookLength || "").toLowerCase();
  if (length.includes("40") || length.includes("epic") || length.includes("premium")) return 40;
  if (length.includes("24") || length.includes("mini") || length.includes("short")) return 24;
  if (length.includes("32") || length.includes("standard")) return 32;
  return suggestedLengthForAge(recipientAge);
}

export function planBookBody(totalPages: BookLengthPages) {
  const frontMatter = 3;
  const ending = 1;
  const body = totalPages - frontMatter - ending;
  let storyPages = body;
  let actionPages = 0;
  for (let story = body; story >= 1; story -= 1) {
    const actions = Math.max(1, Math.round(story / 3.5));
    if (story + actions === body) {
      storyPages = story;
      actionPages = actions;
      break;
    }
  }
  if (actionPages === 0 || storyPages + actionPages !== body) {
    actionPages = Math.max(1, Math.round(body / 4.5));
    storyPages = body - actionPages;
  }
  return { totalPages, frontMatter, ending, storyPages, actionPages };
}

export function dedicationFromInterview(interviewAnswers?: Record<string, string> | null, explicit?: string | null): string {
  if (explicit?.trim()) return explicit.trim();
  const entries = Object.entries(interviewAnswers || {});
  const match = entries.find(([question]) => /dedication|special message/i.test(question));
  return match?.[1]?.trim() || "";
}

export function defaultDedication(readerName?: string | null, subject?: string | null): string {
  return `For ${readerName || "you"}, so you can read about ${subject || "the grown-up in this story"}.`;
}

export function pageNeedsIllustration(page: { type?: string | null }): boolean {
  const type = page.type || "story";
  return type === "story" || type === "action";
}
