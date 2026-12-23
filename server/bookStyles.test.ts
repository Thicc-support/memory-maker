import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BOOK_STYLES,
  DEFAULT_BOOK_STYLE,
  CUSTOMER_BOOK_STYLES,
  getBookStyle,
  getCustomerBookStyle,
  resolveBookStyleKey,
  WILDCARD_BOOK_STYLE,
  styleContainsTrademark,
  validateBookStyles,
  type BookStyle,
} from "@shared/bookStyles";

describe("book style config", () => {
  test("the catalog validates and exposes the five launch styles", () => {
    assert.deepEqual(validateBookStyles(), []);
    assert.equal(BOOK_STYLES.length, 8);
    assert.deepEqual(CUSTOMER_BOOK_STYLES.map((style) => style.name), [
      "Animated Movie",
      "Classic Watercolor",
      "Comic Book Hero",
      "Crayon & Pencil",
      "Hand-Painted Anime",
    ]);
    assert.deepEqual(BOOK_STYLES.filter((style) => !style.enabled).map((style) => style.name), [
      "Paper Cutout",
      "Claymation",
      "Vintage Storybook",
    ]);
    assert.equal(DEFAULT_BOOK_STYLE, "animated-movie");
    assert.equal(WILDCARD_BOOK_STYLE, "hand-painted-anime");
    assert.equal(BOOK_STYLES.find((style) => style.wildcard)?.name, "Hand-Painted Anime");
    for (const style of BOOK_STYLES) {
      const file = path.join(process.cwd(), "client/public", style.thumbnail.replace(/^\//, ""));
      assert.equal(fs.existsSync(file), true, `${style.thumbnail} is missing`);
    }
  });

  test("validation rejects missing fields, duplicates, and trademark names", () => {
    const broken: BookStyle[] = [
      {
        key: "animated-movie",
        name: "Animated Movie",
        description: "Warm cartoon look.",
        prompt: "warm cartoon",
        thumbnail: "/images/styles/animated-movie.jpg",
        enabled: true,
        wildcard: true,
      },
      {
        key: "animated-movie",
        name: "",
        description: "Line one\nLine two",
        prompt: "a Pixar-like studio look",
        thumbnail: "/tmp/wrong.jpg",
        enabled: true,
      },
    ];
    const errors = validateBookStyles(broken);
    assert.ok(errors.some((error) => error.includes("Duplicate style key")));
    assert.ok(errors.some((error) => error.includes("customer name")));
    assert.ok(errors.some((error) => error.includes("one line")));
    assert.ok(errors.some((error) => error.includes("thumbnail")));
    assert.ok(errors.some((error) => error.includes("trademark")));
    assert.equal(styleContainsTrademark("Ghibli forest"), true);
    assert.equal(styleContainsTrademark("Marvel hero"), true);
    assert.equal(styleContainsTrademark("Little Golden Books print"), true);
  });

  test("legacy style keys resolve onto the current catalog", () => {
    assert.equal(resolveBookStyleKey("whimsical"), "classic-watercolor");
    assert.equal(resolveBookStyleKey("anime-adventure"), "hand-painted-anime");
    assert.equal(getBookStyle("classic").name, "Classic Watercolor");
    assert.equal(getBookStyle("claymation").name, "Claymation");
    assert.equal(getCustomerBookStyle("claymation").key, DEFAULT_BOOK_STYLE);
    assert.equal(getBookStyle("unknown-style").key, DEFAULT_BOOK_STYLE);
  });
});
