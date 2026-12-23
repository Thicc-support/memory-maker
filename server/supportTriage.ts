import {
  ALWAYS_ESCALATE_CATEGORIES,
  DEFAULT_SAFE_CATEGORIES,
  SUPPORT_CATEGORIES,
  supportKbById,
  type SupportCategory,
} from "@shared/support-kb";

export type SupportSentiment = "positive" | "neutral" | "negative" | "angry";

export type SupportTriageInput = {
  autoReplyEnabled: boolean;
  category: string;
  sentiment: string;
  grounded: boolean;
  confidence: number;
  citedKbIds: string[];
  safeCategories: string[];
  confidenceThreshold: number;
  autoAnsweredFollowUp: boolean;
  legalIssue: boolean;
};

export type SupportTriageDecision = {
  action: "auto_send" | "escalate";
  reason: string;
};

const LEGAL_PATTERN = /\b(lawyer|attorney|lawsuit|sue|legal action|court)\b/i;

export function messageLooksLegal(text: string): boolean {
  return LEGAL_PATTERN.test(text);
}

export function normalizeCategory(value: string | null | undefined): SupportCategory {
  const key = (value || "").trim().toLowerCase().replace(/[\s/-]+/g, "_");
  return (SUPPORT_CATEGORIES as readonly string[]).includes(key) ? key as SupportCategory : "other";
}

export function normalizeSentiment(value: string | null | undefined): SupportSentiment {
  const key = (value || "").trim().toLowerCase();
  if (key === "positive" || key === "neutral" || key === "negative" || key === "angry") return key;
  return "neutral";
}

export function decideSupportAction(input: SupportTriageInput): SupportTriageDecision {
  const category = normalizeCategory(input.category);
  const sentiment = normalizeSentiment(input.sentiment);
  const cited = input.citedKbIds.filter((id) => Boolean(supportKbById(id)));

  if (!input.autoReplyEnabled) {
    return { action: "escalate", reason: "Auto-reply is turned off." };
  }
  if (input.legalIssue) {
    return { action: "escalate", reason: "Legal issues go to the owner." };
  }
  if (input.autoAnsweredFollowUp) {
    return { action: "escalate", reason: "A follow-up on an auto-answered thread goes to the owner." };
  }
  if (sentiment === "negative" || sentiment === "angry") {
    return { action: "escalate", reason: "Negative or angry messages go to the owner." };
  }
  if ((ALWAYS_ESCALATE_CATEGORIES as readonly string[]).includes(category) || category === "other") {
    return { action: "escalate", reason: `${category} messages go to the owner.` };
  }
  const safe = (input.safeCategories.length ? input.safeCategories : DEFAULT_SAFE_CATEGORIES)
    .map((value) => normalizeCategory(value));
  if (!safe.includes(category)) {
    return { action: "escalate", reason: "This category is not on the safe auto-reply list." };
  }
  if (!input.grounded) {
    return { action: "escalate", reason: "The draft was not grounded in the support knowledge base." };
  }
  if (cited.length === 0) {
    return { action: "escalate", reason: "The draft did not cite a knowledge-base entry." };
  }
  if (!(input.confidence >= input.confidenceThreshold)) {
    return { action: "escalate", reason: "Confidence is below the auto-reply threshold." };
  }
  return { action: "auto_send", reason: "Safe category, grounded answer, and calm sentiment." };
}

export function signSupportReply(body: string): string {
  const trimmed = body.trim();
  if (trimmed.endsWith("TaleWeaver Support")) return trimmed;
  return `${trimmed}\n\nTaleWeaver Support`;
}
