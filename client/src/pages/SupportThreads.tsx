import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

type Thread = { id: string; subject: string; status: string; updatedAt: string };
type ThreadDetail = Thread & { messages: Array<{ id: string; author: string; body: string }> };

export default function SupportThreads() {
  const { user, loading } = useAuth();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selected, setSelected] = useState<ThreadDetail | null>(null);
  const [reply, setReply] = useState("");

  useEffect(() => {
    if (!user) return;
    fetch("/api/support/threads", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : { threads: [] }))
      .then((data) => setThreads(data.threads || []));
  }, [user]);

  async function openThread(id: string) {
    const res = await fetch(`/api/support/threads/${id}`, { credentials: "include" });
    if (res.ok) setSelected(await res.json());
  }

  async function sendFollowUp() {
    if (!selected || !reply.trim()) return;
    await fetch(`/api/support/threads/${selected.id}/messages`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: reply }),
    });
    setReply("");
    await openThread(selected.id);
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <section className="container mx-auto px-6 py-16 max-w-3xl">
        <h1 className="font-heading text-4xl font-bold mb-2">Your support messages</h1>
        <p className="text-muted-foreground mb-6">Questions you sent to TaleWeaver, including AI answers and owner replies.</p>
        {loading ? <p>Loading…</p> : !user ? (
          <p>Sign in to see your support threads. You can still <Link href="/contact" className="text-primary underline">contact us</Link>.</p>
        ) : (
          <div className="space-y-4">
            {threads.length === 0 && <p className="text-muted-foreground">No messages yet.</p>}
            {threads.map((thread) => (
              <button key={thread.id} className="w-full text-left bg-white rounded-2xl border border-border p-4" onClick={() => openThread(thread.id)}>
                <p className="font-bold">{thread.subject}</p>
                <p className="text-sm text-muted-foreground">{thread.status.replace("_", " ")}</p>
              </button>
            ))}
            {selected && (
              <div className="bg-white rounded-2xl border border-border p-5 space-y-3">
                {selected.messages.map((message) => (
                  <div key={message.id}>
                    <p className="text-xs uppercase text-muted-foreground">{message.author}</p>
                    <p className="whitespace-pre-wrap text-sm">{message.body}</p>
                  </div>
                ))}
                <textarea className="w-full min-h-24 px-3 py-2 border rounded-lg text-sm" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Add a follow-up" />
                <Button className="rounded-full" onClick={sendFollowUp}>Send follow-up</Button>
              </div>
            )}
          </div>
        )}
      </section>
      <Footer />
    </div>
  );
}
