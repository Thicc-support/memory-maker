import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth";
import { Loader2 } from "lucide-react";

type ReviewOrder = {
  id: string;
  format: string;
  amount: number;
  fulfillmentStatus: string | null;
  printSku: string | null;
  printPageCount: number | null;
  reviewNote: string | null;
  printError: string | null;
  shippingAddress: {
    name: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  } | null;
  customer: { name: string; email: string } | null;
  book: {
    id: string;
    title: string;
    recipientName: string | null;
    theme: string | null;
    style: string | null;
    pages: Array<{ text: string; image: string }>;
  } | null;
  coverPdfUrl: string | null;
  interiorPdfUrl: string | null;
};

export default function AdminPrintReview() {
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<ReviewOrder[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = orders.find((order) => order.id === selectedId) || orders[0] || null;

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/print-orders", { credentials: "include" });
      if (res.status === 401 || res.status === 403) {
        setOrders([]);
        setError("This review screen is limited to the owner account.");
        return;
      }
      if (!res.ok) throw new Error("Could not load print orders");
      const data = await res.json() as { orders: ReviewOrder[] };
      setOrders(data.orders || []);
      setSelectedId((current) => current || data.orders?.[0]?.id || null);
    } catch (err: any) {
      setError(err.message || "Could not load print orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      setError("Sign in with the owner account to review print orders.");
      return;
    }
    void load();
  }, [user, authLoading]);

  const act = async (action: "approve" | "reject") => {
    if (!selected) return;
    setActing(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/print-orders/${selected.id}/${action}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: action === "reject" ? JSON.stringify({ note }) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Could not ${action} this order`);
      setNote("");
      await load();
    } catch (err: any) {
      setError(err.message || "Action failed");
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <section className="container mx-auto px-6 py-12">
        <h1 className="font-heading text-4xl font-bold mb-2 text-primary-foreground">Print review</h1>
        <p className="text-muted-foreground mb-8">Review each paid print order before it is sent to RPI Print.</p>

        {error && <p className="mb-6 text-destructive" data-testid="text-review-error">{error}</p>}
        {(authLoading || loading) && (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" size={18} /> Loading orders…</div>
        )}

        {!loading && !error && orders.length === 0 && (
          <p className="text-muted-foreground">No print orders are waiting for review.</p>
        )}

        {orders.length > 0 && (
          <div className="grid lg:grid-cols-[280px_1fr] gap-6">
            <div className="space-y-3">
              {orders.map((order) => (
                <button
                  key={order.id}
                  className={`w-full text-left rounded-xl border p-4 ${selected?.id === order.id ? "border-primary bg-primary/5" : "border-border bg-white"}`}
                  onClick={() => setSelectedId(order.id)}
                  data-testid={`button-review-order-${order.id}`}
                >
                  <div className="font-bold">{order.book?.title || "Untitled book"}</div>
                  <div className="text-sm text-muted-foreground capitalize">{order.format} · {(order.fulfillmentStatus || "").replace(/_/g, " ")}</div>
                </button>
              ))}
            </div>

            {selected && (
              <div className="bg-white rounded-2xl border border-border p-6 space-y-6" data-testid="card-review-detail">
                <div>
                  <h2 className="font-heading text-2xl font-bold">{selected.book?.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    {selected.customer?.name} · {selected.customer?.email} · ${(selected.amount / 100).toFixed(2)}
                  </p>
                </div>

                <div className="grid md:grid-cols-2 gap-4 text-sm">
                  <div>
                    <h3 className="font-bold mb-2">Book</h3>
                    <p>Recipient: {selected.book?.recipientName || "—"}</p>
                    <p>Theme: {selected.book?.theme || "—"}</p>
                    <p>Style: {selected.book?.style || "—"}</p>
                    <p>Format: {selected.format}</p>
                    <p>SKU: {selected.printSku || "—"}</p>
                    <p>Print pages: {selected.printPageCount || "—"}</p>
                    {selected.book && <Link href={`/book/${selected.book.id}`} className="text-primary underline">Open book</Link>}
                  </div>
                  <div>
                    <h3 className="font-bold mb-2">Shipping address</h3>
                    {selected.shippingAddress ? (
                      <p>
                        {selected.shippingAddress.name}<br />
                        {selected.shippingAddress.line1}<br />
                        {selected.shippingAddress.line2 ? <>{selected.shippingAddress.line2}<br /></> : null}
                        {selected.shippingAddress.city}, {selected.shippingAddress.state} {selected.shippingAddress.zip}<br />
                        {selected.shippingAddress.country}
                      </p>
                    ) : <p>No shipping address saved.</p>}
                  </div>
                </div>

                {selected.reviewNote && (
                  <p className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">Hold note: {selected.reviewNote}</p>
                )}
                {selected.printError && (
                  <p className="text-sm bg-red-50 border border-red-200 rounded-lg p-3">{selected.printError}</p>
                )}

                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <h3 className="font-bold mb-2">Cover PDF</h3>
                    {selected.coverPdfUrl ? (
                      <iframe title="Cover PDF" src={selected.coverPdfUrl} className="w-full h-[28rem] rounded-lg border" />
                    ) : <p className="text-sm text-muted-foreground">Cover PDF is not ready yet.</p>}
                  </div>
                  <div>
                    <h3 className="font-bold mb-2">Interior PDF</h3>
                    {selected.interiorPdfUrl ? (
                      <iframe title="Interior PDF" src={selected.interiorPdfUrl} className="w-full h-[28rem] rounded-lg border" />
                    ) : <p className="text-sm text-muted-foreground">Interior PDF is not ready yet.</p>}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold mb-2">Page images</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {(selected.book?.pages || []).map((page, index) => (
                      <div key={index} className="rounded-lg border overflow-hidden bg-slate-50">
                        {page.image ? <img src={page.image} alt={`Page ${index + 1}`} className="w-full h-28 object-cover" /> : <div className="h-28" />}
                        <p className="text-xs p-2 line-clamp-3">{page.text}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <Textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Note required to reject or hold this order"
                    data-testid="input-review-note"
                  />
                  <div className="flex flex-wrap gap-3">
                    <Button onClick={() => act("approve")} disabled={acting} data-testid="button-approve-print">
                      {acting ? <Loader2 className="animate-spin mr-2" size={16} /> : null}
                      Approve and send to print
                    </Button>
                    <Button variant="outline" onClick={() => act("reject")} disabled={acting || !note.trim()} data-testid="button-reject-print">
                      Reject / Hold
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
      <Footer />
    </div>
  );
}
