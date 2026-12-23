import { BOOK_PRICES, DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT } from "@shared/pricing";

export type BookFormat = keyof typeof BOOK_PRICES;
export { BOOK_PRICES };

export function extraCopyDiscountPercent(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number(env.EXTRA_COPY_DISCOUNT_PERCENT);
  if (!Number.isFinite(parsed)) return DEFAULT_EXTRA_COPY_DISCOUNT_PERCENT;
  return Math.min(90, Math.max(0, parsed));
}

export function quoteBookOrder(options: {
  format: BookFormat;
  quantity?: number;
  paidDigitalCents?: number;
  alreadyCredited?: boolean;
  subscriptionTier?: string | null;
  env?: NodeJS.ProcessEnv;
}): { amount: number; creditCents: number; quantity: number; unitAmount: number } {
  const quantity = Math.min(10, Math.max(1, Math.floor(options.quantity || 1)));
  const unitAmount = BOOK_PRICES[options.format].amount;
  const printFormat = options.format === "softcover" || options.format === "hardcover";
  const creditCents = printFormat && !options.alreadyCredited && (options.paidDigitalCents || 0) > 0
    ? Math.min(options.paidDigitalCents || 0, unitAmount)
    : 0;
  const firstCopy = Math.max(0, unitAmount - creditCents);
  const extraUnit = Math.round(unitAmount * (1 - extraCopyDiscountPercent(options.env) / 100));
  let amount = firstCopy + extraUnit * (quantity - 1);
  if (options.subscriptionTier === "storyteller") amount = Math.round(amount * 0.8);
  if (options.subscriptionTier === "family") amount = Math.round(amount * 0.7);
  return { amount, creditCents, quantity, unitAmount };
}
