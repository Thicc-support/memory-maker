export type SupportKbEntry = {
  id: string;
  title: string;
  body: string;
};

export const SUPPORT_CATEGORIES = [
  "order_status",
  "shipping_time",
  "pricing",
  "how_it_works",
  "styles",
  "photo_privacy",
  "refund_return",
  "print_quality",
  "complaint",
  "other",
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const DEFAULT_SAFE_CATEGORIES: SupportCategory[] = [
  "order_status",
  "shipping_time",
  "pricing",
  "how_it_works",
  "styles",
];

export const ALWAYS_ESCALATE_CATEGORIES: SupportCategory[] = [
  "photo_privacy",
  "refund_return",
  "print_quality",
  "complaint",
];

export const SUPPORT_KB: SupportKbEntry[] = [
  {
    id: "pricing",
    title: "Book prices",
    body: "Digital PDF keepsake books are $19.99. Softcover keepsake books are $39.99. Hardcover keepsake books are $59.99. These are the current listed prices.",
  },
  {
    id: "page-counts",
    title: "Page counts",
    body: "Books are 10 to 24 illustrated pages. Mini keepsakes are 10 pages. The customer chooses the length that fits the reader.",
  },
  {
    id: "styles",
    title: "Illustration styles",
    body: "Customers can choose Classic Timeless, Playful & Whimsical, Clean Modern, Epic Fantasy, or Family Memories before the book is generated. The chosen style is saved with that book.",
  },
  {
    id: "how-it-works",
    title: "How a book is made",
    body: "A customer answers guided story questions, may upload reference photos, chooses a title, cover direction, and illustration style, then previews the generated book before ordering.",
  },
  {
    id: "preview-before-buy",
    title: "Preview before buying",
    body: "Customers can preview the generated book and edit pages before ordering. Printed books are reviewed before printing.",
  },
  {
    id: "shipping-regions",
    title: "Where printed books ship",
    body: "Printed softcover and hardcover books ship to addresses in the United States and Canada. Exact production-day and transit-day counts are not published in the current product settings, so support must not invent a delivery date.",
  },
  {
    id: "photo-privacy",
    title: "Reference photos",
    body: "Character reference photos are used only to illustrate the book and are deleted from TaleWeaver servers after use. Unused uploads are also removed after the upload expiry window. Photo deletion and privacy requests go to the owner.",
  },
  {
    id: "refund-policy",
    title: "Refunds and print problems",
    body: "Digital purchases are non-refundable, except a failed or corrupted download is re-delivered at no charge. Physical books are made to order. If a printed book arrives damaged, defective, or with a printing error, the customer should contact support within 30 days of delivery with photos; the published policy is a reprint and reship at no cost, or a full refund. Refund, return, damage, and reprint decisions are made by the owner, not by automated support.",
  },
  {
    id: "order-status-help",
    title: "Order status",
    body: "A signed-in customer can see order status, format, payment state, print status, and tracking on the order page and in My Account. Support may repeat only the status fields supplied for that customer's own order.",
  },
];

export function supportKbById(id: string): SupportKbEntry | undefined {
  return SUPPORT_KB.find((entry) => entry.id === id);
}

export function formatSupportKb(): string {
  return SUPPORT_KB.map((entry) => `- ${entry.id}: ${entry.title}. ${entry.body}`).join("\n");
}
