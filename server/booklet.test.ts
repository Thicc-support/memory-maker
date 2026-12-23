import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  bookletPrintOrder,
  buildBookletPages,
  imposeSaddleStitch,
  impositionSignature,
  padToMultipleOfFour,
} from "./bookletImposition";
import { renderBookletGuidePdf, renderBookletPdf } from "./bookletPdf";

describe("booklet imposition", () => {
  test("pads page counts to a multiple of 4", () => {
    assert.equal(padToMultipleOfFour(8), 8);
    assert.equal(padToMultipleOfFour(12), 12);
    assert.equal(padToMultipleOfFour(24), 24);
    assert.equal(padToMultipleOfFour(30), 32);
  });

  test("imposes 8, 12, and 24 pages for short-edge duplex", () => {
    assert.deepEqual(impositionSignature(imposeSaddleStitch(8)), [
      "8|1", "2|7",
      "6|3", "4|5",
    ]);
    assert.deepEqual(impositionSignature(imposeSaddleStitch(12)), [
      "12|1", "2|11",
      "10|3", "4|9",
      "8|5", "6|7",
    ]);
    assert.deepEqual(impositionSignature(imposeSaddleStitch(24)), [
      "24|1", "2|23",
      "22|3", "4|21",
      "20|5", "6|19",
      "18|7", "8|17",
      "16|9", "10|15",
      "14|11", "12|13",
    ]);
  });

  test("pads a 30-page booklet to 32 and keeps the cover on the outside", () => {
    const padded = padToMultipleOfFour(30);
    assert.equal(padded, 32);
    const sides = imposeSaddleStitch(padded);
    assert.equal(sides[0].left, 32);
    assert.equal(sides[0].right, 1);
    assert.deepEqual(impositionSignature(sides).slice(0, 4), [
      "32|1", "2|31",
      "30|3", "4|29",
    ]);
  });

  test("places cover, story, end blanks, then back cover", () => {
    const pages = buildBookletPages(5);
    assert.equal(pages.length, 8);
    assert.equal(pages[0].kind, "cover");
    assert.deepEqual(pages.slice(1, 6).map((page) => page.kind), ["story", "story", "story", "story", "story"]);
    assert.equal(pages[6].kind, "blank");
    assert.equal(pages[7].kind, "back");
  });

  test("single-sided order prints fronts, then backs in reverse sheet order", () => {
    const sides = bookletPrintOrder(imposeSaddleStitch(8), "simplex");
    assert.deepEqual(impositionSignature(sides), [
      "8|1", "6|3",
      "4|5", "2|7",
    ]);
  });
});

describe("booklet PDF rendering", () => {
  test("renders a landscape booklet and a one-page guide", async () => {
    const booklet = await renderBookletPdf({
      id: "book-booklet",
      userId: "user-booklet",
      title: "Moon Picnic",
      recipientName: "Mia",
      theme: "Adventure",
      style: "watercolor",
      pages: Array.from({ length: 6 }, (_, index) => ({ text: `Page ${index + 1}`, image: "" })),
    });
    const guide = await renderBookletGuidePdf("letter");
    assert.equal(booklet.subarray(0, 5).toString("utf8"), "%PDF-");
    assert.equal(guide.subarray(0, 5).toString("utf8"), "%PDF-");
    const bookletPages = booklet.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || [];
    const guidePages = guide.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || [];
    // cover + 6 story + back = 8 booklet pages = 2 sheets = 4 imposed sides
    assert.equal(bookletPages.length, 4);
    assert.equal(guidePages.length, 1);
    assert.match(booklet.toString("latin1"), /\/MediaBox\s*\[\s*0\s+0\s+792\s+612\s*\]/);
  });

  test("renders a 24-page book that includes action and front-matter pages", async () => {
    const pages = [
      { type: "front-matter" as const, frontMatterKind: "title" as const, text: "Moon Picnic", image: "" },
      { type: "front-matter" as const, frontMatterKind: "dedication" as const, text: "For Mia", image: "" },
      { type: "front-matter" as const, frontMatterKind: "belongs" as const, text: "This book belongs to Mia.", image: "" },
      ...Array.from({ length: 16 }, (_, index) => ({ type: "story" as const, text: `Story ${index + 1}`, image: "" })),
      ...Array.from({ length: 4 }, () => ({ type: "action" as const, text: "Best day ever!", caption: "Best day ever!", image: "" })),
      { type: "end" as const, text: "The End", image: "" },
    ];
    const booklet = await renderBookletPdf({
      id: "book-long",
      userId: "user-long",
      title: "Moon Picnic",
      recipientName: "Mia",
      theme: "Adventure",
      style: "watercolor",
      pages,
    });
    const bookletPages = booklet.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || [];
    assert.equal(pages.length, 24);
    assert.equal(bookletPages.length, 12);
  });
});
