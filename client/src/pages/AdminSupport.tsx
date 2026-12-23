import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";

type Thread = {
  id: string;
  customerEmail: string;
  customerName: string | null;
  subject: string;
  status: string;
  category: string | null;
  sentiment: string | null;
};

type ThreadDetail = Thread & {
  messages: Array<{ id: string; author: string; body: string; createdAt: string }>;
  decisions: Array<{
    id: string;
    category: string;
    sentiment: string;
    confidence: number;
    grounded: boolean;
    citedKbIds: string[] | null;
    action: string;
    reason: string;
    draft: string | null;
    reasoning: string | null;
  }>;
};

type Settings = {
  autoReplyEnabled: boolean;
  safeCategories: string[];
  confidenceThreshold: number;
  categories: string[];
};

const tabs = [
  { id: "needs_you", label: "Needs you" },
  { id: "ai_answered", label: "AI answered" },
  { id: "closed", label: "Closed" },
];

export default function AdminSupport() {
  const [tab, setTab] = useState("needs_you");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selected, setSelected] = useState<ThreadDetail | null>(null);
  const [reply, setReply] = useState("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadThreads(status = tab) {
    const res = await fetch(`/api/admin/support/threads?status=${status}`, { credentials: "include" });
    if (!res.ok) throw new Error("Could not load support threads");
    const data = await res.json();
    setThreads(data.threads || []);
  }

  async function openThread(id: string) {
    const res = await fetch(`/api/admin/support/threads/${id}`, { credentials: "include" });
    if (!res.ok) throw new Error("Could not load that thread");
    const data = await res.json();
    setSelected(data);
    setReply(data.decisions?.[0]?.draft || "");
  }

  useEffect(() => {
    loadThreads(tab).catch((err) => setError(err.message));
  }, [tab]);

  useEffect(() => {
    fetch("/api/admin/support/settings", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data && setSettings(data))
      .catch(() => {});
  }, []);

  async function saveSettings() {
    if (!settings) return;
    const res = await fetch("/api/admin/support/settings", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!res.ok) setError("Could not save support settings");
  }

  async function sendReply() {
    if (!selected || !reply.trim()) return;
    const res = await fetch(`/api/admin/support/threads/${selected.id}/reply`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: reply }),
    });
    if (!res.ok) {
      setError("Could not send the reply");
      return;
    }
    setSelected(await res.json());
    setReply("");
    await loadThreads(tab);
  }

  async function takeOver() {
    if (!selected) return;
    await fetch(`/api/admin/support/threads/${selected.id}/take-over`, { method: "POST", credentials: "include" });
    await openThread(selected.id);
    setTab("needs_you");
  }

  return (
    <AdminLayout>
      {error && <p className="text-destructive mb-4">{error}</p>}
      {settings && (
        <section className="bg-white rounded-2xl border border-border p-5 mb-6 space-y-3">
          <h2 className="font-heading text-xl font-bold">Support settings</h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.autoReplyEnabled}
              onChange={(e) => setSettings({ ...settings, autoReplyEnabled: e.target.checked })}
            />
            Auto-reply is {settings.autoReplyEnabled ? "on" : "off"}
          </label>
          <label className="block text-sm">
            Confidence threshold
            <input
              className="ml-2 w-24 px-2 py-1 border rounded"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={settings.confidenceThreshold}
              onChange={(e) => setSettings({ ...settings, confidenceThreshold: Number(e.target.value) })}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {settings.categories.map((category) => {
              const checked = settings.safeCategories.includes(category);
              return (
                <label key={category} className="text-xs border rounded-full px-3 py-1">
                  <input
                    type="checkbox"
                    className="mr-1"
                    checked={checked}
                    onChange={() => setSettings({
                      ...settings,
                      safeCategories: checked
                        ? settings.safeCategories.filter((value) => value !== category)
                        : [...settings.safeCategories, category],
                    })}
                  />
                  {category}
                </label>
              );
            })}
          </div>
          <Button className="rounded-full" onClick={saveSettings}>Save settings</Button>
        </section>
      )}

      <div className="flex gap-2 mb-4">
        {tabs.map((item) => (
          <button
            key={item.id}
            className={`rounded-full px-4 py-2 text-sm border ${tab === item.id ? "bg-primary text-white border-primary" : "bg-white border-border"}`}
            onClick={() => { setTab(item.id); setSelected(null); }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-6">
        <div className="space-y-3">
          {threads.length === 0 && <p className="text-muted-foreground">No threads in this tab.</p>}
          {threads.map((thread) => (
            <button key={thread.id} className="w-full text-left bg-white rounded-2xl border border-border p-4" onClick={() => openThread(thread.id)}>
              <p className="font-bold">{thread.subject}</p>
              <p className="text-sm text-muted-foreground">{thread.customerName || thread.customerEmail} · {thread.category || "unclassified"}</p>
            </button>
          ))}
        </div>
        {selected && (
          <section className="bg-white rounded-2xl border border-border p-5 space-y-4">
            <div className="flex justify-between gap-3">
              <div>
                <h2 className="font-heading text-2xl font-bold">{selected.subject}</h2>
                <p className="text-sm text-muted-foreground">{selected.customerEmail}</p>
              </div>
              {selected.status === "ai_answered" && (
                <Button variant="outline" className="rounded-full" onClick={takeOver}>Take over</Button>
              )}
            </div>
            {selected.decisions[0] && (
              <div className="rounded-xl bg-slate-50 p-4 text-sm space-y-1">
                <p><strong>Category:</strong> {selected.decisions[0].category}</p>
                <p><strong>Sentiment:</strong> {selected.decisions[0].sentiment}</p>
                <p><strong>Confidence:</strong> {(selected.decisions[0].confidence / 1000).toFixed(2)}</p>
                <p><strong>Decision:</strong> {selected.decisions[0].action} — {selected.decisions[0].reason}</p>
                <p><strong>Reasoning:</strong> {selected.decisions[0].reasoning}</p>
                <p><strong>Cited:</strong> {(selected.decisions[0].citedKbIds || []).join(", ") || "none"}</p>
              </div>
            )}
            <div className="space-y-3">
              {selected.messages.map((message) => (
                <div key={message.id} className="rounded-xl border border-border p-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{message.author}</p>
                  <p className="whitespace-pre-wrap text-sm mt-1">{message.body}</p>
                </div>
              ))}
            </div>
            <textarea className="w-full min-h-28 px-3 py-2 border rounded-lg text-sm" value={reply} onChange={(e) => setReply(e.target.value)} />
            <Button className="rounded-full" onClick={sendReply}>Send reply</Button>
          </section>
        )}
      </div>
    </AdminLayout>
  );
}
