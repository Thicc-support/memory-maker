import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export function SupportContactForm({
  orderId,
  defaultSubject,
}: {
  orderId?: string | null;
  defaultSubject?: string;
}) {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [subject, setSubject] = useState(defaultSubject || (orderId ? `Help with order ${orderId.slice(0, 8)}` : "Need help"));
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (user?.name) setName(user.name);
    if (user?.email) setEmail(user.email);
  }, [user]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSending(true);
    setStatus(null);
    try {
      const res = await fetch("/api/support/contact", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, subject, message, orderId: orderId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not send your message.");
      setMessage("");
      setStatus(data.autoSent
        ? (user
          ? "Thanks. TaleWeaver Support answered this question. You can also find the thread in your account."
          : "Thanks. TaleWeaver Support answered this question.")
        : "Thanks. Your message is with the TaleWeaver owner, who will reply.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not send your message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-border p-6 space-y-4 text-left" data-testid="form-support-contact">
      <div>
        <h2 className="font-heading text-2xl font-bold">Contact us / Need help?</h2>
        <p className="text-sm text-muted-foreground mt-1">Ask about an order, shipping, pricing, or how a book is made.</p>
      </div>
      {!user && (
        <div className="grid md:grid-cols-2 gap-3">
          <input className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="Your email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      )}
      {orderId && <p className="text-sm text-muted-foreground">This message is attached to order {orderId.slice(0, 8)}.</p>}
      <input className="w-full px-3 py-2 border rounded-lg text-sm" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <textarea className="w-full min-h-32 px-3 py-2 border rounded-lg text-sm" required placeholder="How can we help?" value={message} onChange={(e) => setMessage(e.target.value)} />
      <Button type="submit" className="rounded-full" disabled={sending}>{sending ? "Sending…" : "Send message"}</Button>
      {status && <p className="text-sm text-muted-foreground">{status}</p>}
    </form>
  );
}
