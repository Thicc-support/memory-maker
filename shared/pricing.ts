export const BOOK_PRICES = {
  digital: { amount: 1999, name: "Digital PDF Keepsake" },
  softcover: { amount: 3999, name: "Softcover Keepsake Book" },
  hardcover: { amount: 5999, name: "Hardcover Keepsake Book" },
} as const;

export const DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT = 25;

export type BookFormat = keyof typeof BOOK_PRICES;

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
