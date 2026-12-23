export type SupportEmail = {
  to: string;
  subject: string;
  text: string;
};

export type SentSupportEmail = SupportEmail & { provider: string; delivered: boolean };

const sentLog: SentSupportEmail[] = [];

export function getSupportEmailLog(): SentSupportEmail[] {
  return [...sentLog];
}

export function resetSupportEmailLog(): void {
  sentLog.length = 0;
}

function fromAddress(): string {
  return process.env.SUPPORT_FROM_EMAIL?.trim() || "TaleWeaver Support <support@taleweaver.com>";
}

export function supportEmailProvider(): "resend" | "postmark" | "none" {
  const configured = (process.env.EMAIL_PROVIDER || "").trim().toLowerCase();
  if (configured === "resend" || configured === "postmark") return configured;
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.POSTMARK_SERVER_TOKEN) return "postmark";
  return "none";
}

async function sendResend(email: SupportEmail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend rejected the email with status ${res.status}`);
  }
}

async function sendPostmark(email: SupportEmail): Promise<void> {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  if (!token) throw new Error("POSTMARK_SERVER_TOKEN is not set");
  const res = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      "X-Postmark-Server-Token": token,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      From: fromAddress(),
      To: email.to,
      Subject: email.subject,
      TextBody: email.text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Postmark rejected the email with status ${res.status}`);
  }
}

export async function sendSupportEmail(email: SupportEmail): Promise<SentSupportEmail> {
  const provider = supportEmailProvider();
  if (provider === "none" || process.env.SUPPORT_EMAIL_DISABLED === "1") {
    const logged = { ...email, provider: "none", delivered: false };
    sentLog.push(logged);
    console.log(`[support-email] skipped send to ${email.to}: ${email.subject}`);
    return logged;
  }
  try {
    if (provider === "resend") await sendResend(email);
    else await sendPostmark(email);
    const sent = { ...email, provider, delivered: true };
    sentLog.push(sent);
    return sent;
  } catch (err) {
    console.error("[support-email] send failed", err);
    const failed = { ...email, provider, delivered: false };
    sentLog.push(failed);
    return failed;
  }
}

export function ownerNotifyAddress(): string | null {
  const owner = (process.env.OWNER_EMAIL || "").split(",")[0]?.trim();
  return owner || null;
}
