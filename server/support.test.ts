import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { decideSupportAction, signSupportReply } from "./supportTriage";
import { parseInboundSupportEmail } from "./supportService";

const safe = {
  autoReplyEnabled: true,
  category: "pricing",
  sentiment: "neutral",
  grounded: true,
  confidence: 0.93,
  citedKbIds: ["pricing"],
  safeCategories: ["order_status", "shipping_time", "pricing", "how_it_works", "styles"],
  confidenceThreshold: 0.85,
  autoAnsweredFollowUp: false,
  legalIssue: false,
};

describe("support triage gating", () => {
  test("auto-sends a grounded safe pricing answer", () => {
    assert.equal(decideSupportAction(safe).action, "auto_send");
  });

  test("escalates when auto-reply is off", () => {
    assert.equal(decideSupportAction({ ...safe, autoReplyEnabled: false }).action, "escalate");
  });

  test("escalates refunds, damage, complaints, and privacy requests", () => {
    for (const category of ["refund_return", "print_quality", "complaint", "photo_privacy", "other"]) {
      assert.equal(decideSupportAction({ ...safe, category, citedKbIds: ["refund-policy"] }).action, "escalate");
    }
  });

  test("escalates negative or angry messages", () => {
    assert.equal(decideSupportAction({ ...safe, sentiment: "angry" }).action, "escalate");
    assert.equal(decideSupportAction({ ...safe, sentiment: "negative" }).action, "escalate");
  });

  test("escalates low confidence, ungrounded, or uncited drafts", () => {
    assert.equal(decideSupportAction({ ...safe, confidence: 0.5 }).action, "escalate");
    assert.equal(decideSupportAction({ ...safe, grounded: false }).action, "escalate");
    assert.equal(decideSupportAction({ ...safe, citedKbIds: [] }).action, "escalate");
    assert.equal(decideSupportAction({ ...safe, citedKbIds: ["not-a-real-entry"] }).action, "escalate");
  });

  test("escalates legal issues and follow-ups on auto-answered threads", () => {
    assert.equal(decideSupportAction({ ...safe, legalIssue: true }).action, "escalate");
    assert.equal(decideSupportAction({ ...safe, autoAnsweredFollowUp: true }).action, "escalate");
  });

  test("escalates a category removed from the safe list", () => {
    assert.equal(decideSupportAction({ ...safe, safeCategories: ["styles"] }).action, "escalate");
  });

  test("signs auto replies as TaleWeaver Support", () => {
    assert.match(signSupportReply("Digital books are $19.99."), /TaleWeaver Support$/);
  });

  test("parses Postmark, Resend, and SendGrid inbound payloads", () => {
    assert.equal(parseInboundSupportEmail({
      From: "Ada <ada@example.com>",
      Subject: "Price?",
      TextBody: "How much is a digital book?",
    })?.fromEmail, "ada@example.com");
    assert.equal(parseInboundSupportEmail({
      from: "ada@example.com",
      subject: "Price?",
      text: "How much is a digital book?",
    })?.text, "How much is a digital book?");
    assert.equal(parseInboundSupportEmail({
      from: "ada@example.com",
      subject: "Price?",
      "body-plain": "How much is a digital book?",
    })?.fromEmail, "ada@example.com");
  });
});
