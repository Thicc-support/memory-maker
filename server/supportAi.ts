import { formatSupportKb, SUPPORT_CATEGORIES } from "@shared/support-kb";
import { completeAnthropicText } from "./ai";
import { messageLooksLegal, normalizeCategory, normalizeSentiment, type SupportSentiment } from "./supportTriage";

export type SupportModelResult = {
  category: string;
  sentiment: SupportSentiment;
  confidence: number;
  grounded: boolean;
  citedKbIds: string[];
  legalIssue: boolean;
  draft: string;
  reasoning: string;
};

function mockTriage(message: string): SupportModelResult {
  const text = message.toLowerCase();
  if (messageLooksLegal(message)) {
    return {
      category: "other",
      sentiment: "neutral",
      confidence: 0.4,
      grounded: false,
      citedKbIds: [],
      legalIssue: true,
      draft: "This looks like a legal question. The owner should reply.",
      reasoning: "Mock triage detected legal language.",
    };
  }
  if (/refund|return|damaged|misprint|torn|complaint|angry|terrible/.test(text)) {
    const category = /refund|return/.test(text) ? "refund_return" : /damaged|misprint|torn/.test(text) ? "print_quality" : "complaint";
    return {
      category,
      sentiment: /angry|terrible/.test(text) ? "angry" : "negative",
      confidence: 0.9,
      grounded: true,
      citedKbIds: ["refund-policy"],
      legalIssue: false,
      draft: "Thank you for writing. The owner will review this and reply.",
      reasoning: "Mock triage escalated a refund, damage, or complaint.",
    };
  }
  if (/photo|privacy|delete/.test(text)) {
    return {
      category: "photo_privacy",
      sentiment: "neutral",
      confidence: 0.9,
      grounded: true,
      citedKbIds: ["photo-privacy"],
      legalIssue: false,
      draft: "Reference photos are deleted after the book is illustrated. The owner will confirm any deletion request.",
      reasoning: "Mock triage treated this as a photo privacy request.",
    };
  }
  if (/price|cost|how much|\$/.test(text)) {
    return {
      category: "pricing",
      sentiment: "neutral",
      confidence: 0.93,
      grounded: true,
      citedKbIds: ["pricing"],
      legalIssue: false,
      draft: "Digital books are $19.99, softcover is $39.99, and hardcover is $59.99.",
      reasoning: "Mock triage answered from the pricing knowledge-base entry.",
    };
  }
  if (/ship|shipping|how long|arrive/.test(text)) {
    return {
      category: "shipping_time",
      sentiment: "neutral",
      confidence: 0.9,
      grounded: true,
      citedKbIds: ["shipping-regions", "preview-before-buy"],
      legalIssue: false,
      draft: "Printed books are reviewed before printing and ship to the United States and Canada. A specific delivery date is not published.",
      reasoning: "Mock triage answered from the shipping knowledge-base entry.",
    };
  }
  if (/style/.test(text)) {
    return {
      category: "styles",
      sentiment: "positive",
      confidence: 0.91,
      grounded: true,
      citedKbIds: ["styles"],
      legalIssue: false,
      draft: "You can choose Classic Timeless, Playful & Whimsical, Clean Modern, Epic Fantasy, or Family Memories.",
      reasoning: "Mock triage answered from the styles knowledge-base entry.",
    };
  }
  if (/how do|how does|how it works|preview/.test(text)) {
    return {
      category: "how_it_works",
      sentiment: "neutral",
      confidence: 0.9,
      grounded: true,
      citedKbIds: ["how-it-works", "preview-before-buy"],
      legalIssue: false,
      draft: "You answer the story questions, choose a style, then preview and edit the book before ordering.",
      reasoning: "Mock triage answered from the how-it-works knowledge-base entry.",
    };
  }
  if (/order|status|tracking/.test(text)) {
    return {
      category: "order_status",
      sentiment: "neutral",
      confidence: 0.9,
      grounded: true,
      citedKbIds: ["order-status-help"],
      legalIssue: false,
      draft: "I can share the status of your own order from the details on file.",
      reasoning: "Mock triage answered from the order-status knowledge-base entry.",
    };
  }
  return {
    category: "other",
    sentiment: "neutral",
    confidence: 0.4,
    grounded: false,
    citedKbIds: [],
    legalIssue: false,
    draft: "The owner should review this question.",
    reasoning: "Mock triage could not ground the question.",
  };
}

function parseModelJson(raw: string): SupportModelResult {
  const match = raw.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(match ? match[0] : raw) as Partial<SupportModelResult>;
  const confidence = Number(parsed.confidence);
  return {
    category: normalizeCategory(parsed.category),
    sentiment: normalizeSentiment(parsed.sentiment),
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0,
    grounded: parsed.grounded === true,
    citedKbIds: Array.isArray(parsed.citedKbIds) ? parsed.citedKbIds.map(String) : [],
    legalIssue: parsed.legalIssue === true,
    draft: String(parsed.draft || "").trim(),
    reasoning: String(parsed.reasoning || "").trim(),
  };
}

export async function triageSupportMessage(input: {
  message: string;
  orderContext?: string | null;
}): Promise<SupportModelResult> {
  if (process.env.NODE_ENV !== "production" && process.env.AI_MOCK === "1") {
    return mockTriage(input.message);
  }

  const prompt = `You are TaleWeaver support triage. Use ONLY the knowledge base and the customer's own order context. Never invent prices, discounts, policies, shipping dates, or order facts.

Knowledge base:
${formatSupportKb()}

Customer order context:
${input.orderContext || "No order was attached."}

Customer message:
${input.message}

Return ONLY JSON:
{"category":"${SUPPORT_CATEGORIES.join("|")}","sentiment":"positive|neutral|negative|angry","confidence":0.0,"grounded":true,"citedKbIds":["pricing"],"legalIssue":false,"draft":"...","reasoning":"..."}

Rules:
- grounded is true only if every factual claim in the draft is supported by cited knowledge-base entries or the order context.
- citedKbIds must be ids from the knowledge base.
- If the question needs a policy that is not in the knowledge base, set grounded to false.
- Refunds, damage, complaints, privacy deletions, and legal issues still need a draft, but they will be escalated.`;

  try {
    return parseModelJson(await completeAnthropicText(prompt));
  } catch (err) {
    console.error("[support] triage model failed", err);
    return {
      category: "other",
      sentiment: "neutral",
      confidence: 0,
      grounded: false,
      citedKbIds: [],
      legalIssue: messageLooksLegal(input.message),
      draft: "",
      reasoning: "The triage model was unavailable.",
    };
  }
}
