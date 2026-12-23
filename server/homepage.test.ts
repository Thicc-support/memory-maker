import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { BOOK_PRICES, DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT, formatUsd } from "@shared/pricing";
import { HOMEPAGE_REVIEWS } from "@shared/reviews";
import { PRINT_PRODUCTION_BUSINESS_DAYS, PRINT_STANDARD_TRANSIT_DAYS, PRINT_TIMING_COPY } from "@shared/printTiming";
import { BOOK_STYLES, CUSTOMER_BOOK_STYLES } from "@shared/bookStyles";
import { EXAMPLE_BOOKS } from "@shared/examples";

describe("homepage config", () => {
  test("prices, print timing, and review slot come from shared config", () => {
    assert.equal(BOOK_PRICES.digital.amount, 1999);
    assert.equal(BOOK_PRICES.softcover.amount, 3999);
    assert.equal(BOOK_PRICES.hardcover.amount, 5999);
    assert.equal(formatUsd(1999), "$19.99");
    assert.equal(DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT, 25);
    assert.equal(PRINT_PRODUCTION_BUSINESS_DAYS, 4);
    assert.deepEqual(PRINT_STANDARD_TRANSIT_DAYS, { min: 2, max: 5 });
    assert.match(PRINT_TIMING_COPY, /4 business days/);
    assert.match(PRINT_TIMING_COPY, /2–5 days/);
    assert.doesNotMatch(PRINT_TIMING_COPY, /Printed in the USA/);
    assert.equal(HOMEPAGE_REVIEWS.length, 0);
    assert.equal(BOOK_STYLES.length, 8);
    assert.equal(CUSTOMER_BOOK_STYLES.length, 5);
    assert.equal(CUSTOMER_BOOK_STYLES.at(-1)?.name, "Hand-Painted Anime");
    assert.deepEqual(EXAMPLE_BOOKS.filter((book) => book.featured).map((book) => book.title), [
      "My Mom, the Hero",
      "Grandpa's Garden Stories",
      "Mom & Dad's Pine Lake Tradition",
      "Uncle Ray's Taco Truck",
    ]);
    assert.equal(EXAMPLE_BOOKS.find((book) => book.slug === "my-dad-the-firefighter")?.title, "My Dad, the Firefighter");
    assert.equal(EXAMPLE_BOOKS.some((book) => /skydiv|parachute|Biscuit|Super Leo/i.test(`${book.title} ${book.summary}`)), false);
    for (const book of EXAMPLE_BOOKS) {
      assert.match(book.subject, /Mom|Dad|Grandpa|Uncle/);
      assert.match(book.dedication, /^For .+, so you can read about .+\.$/);
    }
  });
});
