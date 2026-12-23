export type BookletSide = {
  sheetIndex: number;
  side: "front" | "back";
  left: number;
  right: number;
};

export type BookletPageKind = "cover" | "story" | "blank" | "back";

export type BookletPage = {
  kind: BookletPageKind;
  storyIndex?: number;
};

export function padToMultipleOfFour(pageCount: number): number {
  if (pageCount < 0) throw new Error("Page count cannot be negative");
  const remainder = pageCount % 4;
  return remainder === 0 ? pageCount : pageCount + (4 - remainder);
}

export function buildBookletPages(storyPageCount: number): BookletPage[] {
  const pages: BookletPage[] = [{ kind: "cover" }];
  for (let index = 0; index < storyPageCount; index += 1) {
    pages.push({ kind: "story", storyIndex: index });
  }
  const withBack = pages.length + 1;
  const padded = padToMultipleOfFour(withBack);
  const blanks = padded - withBack;
  for (let index = 0; index < blanks; index += 1) {
    pages.push({ kind: "blank" });
  }
  pages.push({ kind: "back" });
  return pages;
}

export function imposeSaddleStitch(pageCount: number): BookletSide[] {
  if (pageCount <= 0 || pageCount % 4 !== 0) {
    throw new Error("Saddle-stitch imposition needs a positive page count divisible by 4");
  }
  const sheets: BookletSide[] = [];
  const sheetCount = pageCount / 4;
  for (let sheetIndex = 0; sheetIndex < sheetCount; sheetIndex += 1) {
    sheets.push({
      sheetIndex,
      side: "front",
      left: pageCount - 2 * sheetIndex,
      right: 1 + 2 * sheetIndex,
    });
    sheets.push({
      sheetIndex,
      side: "back",
      left: 2 + 2 * sheetIndex,
      right: pageCount - 1 - 2 * sheetIndex,
    });
  }
  return sheets;
}

export function bookletPrintOrder(sides: BookletSide[], mode: "duplex" | "simplex"): BookletSide[] {
  if (mode === "duplex") return sides;
  const fronts = sides.filter((side) => side.side === "front");
  const backs = sides.filter((side) => side.side === "back").slice().reverse();
  return [...fronts, ...backs];
}

export function impositionSignature(sides: BookletSide[]): string[] {
  return sides.map((side) => `${side.left}|${side.right}`);
}
