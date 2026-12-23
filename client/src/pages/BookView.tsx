import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { Navbar } from "@/components/Navbar";
import { BookPreview } from "@/components/BookPreview";
import { useAuth } from "@/lib/auth";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PrintOrder {
  id: string;
  format: string;
  status: string;
  fulfillmentStatus?: string | null;
  trackingNumber?: string | null;
  trackingCarrier?: string | null;
  trackingUrl?: string | null;
}

interface Book {
  id: string;
  title: string;
  pages: Array<{ text: string; image: string }>;
  canDownloadPdf?: boolean;
  canDownloadBooklet?: boolean;
  castUploadIds?: string[] | null;
  printOrders?: PrintOrder[];
}

export default function BookView() {
  const params = useParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(true);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    fetch(`/api/books/${params.id}`, { credentials: "include" })
      .then(r => {
        if (r.ok) return r.json();
        throw new Error("Not found");
      })
      .then(setBook)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [params.id, user, authLoading]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-50/50">
        <Navbar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-primary" size={32} />
        </div>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="min-h-screen bg-slate-50/50">
        <Navbar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <p className="text-muted-foreground">Book not found</p>
        </div>
      </div>
    );
  }

  const createShareLink = async () => {
    const res = await fetch(`/api/books/${book.id}/share`, { method: "POST", credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    setShareUrl(`${window.location.origin}${data.url}`);
  };

  const revokeShareLink = async () => {
    await fetch(`/api/books/${book.id}/share`, { method: "DELETE", credentials: "include" });
    setShareUrl(null);
  };

  const handleFavorite = async () => {
    try {
      await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id }),
        credentials: "include",
      });
    } catch (err) {
      console.error("Failed to favorite:", err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50">
      <Navbar />
      <div className="container mx-auto px-6 py-12">
        {(book.printOrders || []).filter((order) => order.status === "paid").map((order) => (
          <div key={order.id} className="mb-6 bg-white rounded-2xl border border-border p-5" data-testid={`card-print-order-${order.id}`}>
            <p className="font-heading font-bold capitalize">{order.format} print order</p>
            <p className="text-sm text-muted-foreground mt-1">
              Status: {order.fulfillmentStatus || order.status}
            </p>
            {order.trackingNumber && (
              <p className="text-sm mt-1">
                Tracking: {order.trackingCarrier ? `${order.trackingCarrier} · ` : ""}
                {order.trackingUrl ? (
                  <a className="text-primary underline" href={order.trackingUrl} target="_blank" rel="noreferrer">{order.trackingNumber}</a>
                ) : order.trackingNumber}
              </p>
            )}
          </div>
        ))}
        <div className="mb-6 bg-white rounded-2xl border border-border p-5 flex flex-wrap gap-3 items-center">
          <Button variant="outline" className="rounded-full" onClick={createShareLink}>Create share link</Button>
          <Button variant="outline" className="rounded-full" onClick={revokeShareLink}>Revoke share link</Button>
          {shareUrl && <a className="text-sm text-primary underline break-all" href={shareUrl}>{shareUrl}</a>}
          {(book.castUploadIds || []).length > 0 && (
            <Button className="rounded-full" onClick={() => window.location.assign(`/create?people=${(book.castUploadIds || []).join(",")}`)}>
              Start a new story with these people
            </Button>
          )}
        </div>
        <BookPreview
          bookId={book.id}
          title={book.title}
          pages={book.pages}
          canDownloadPdf={Boolean(book.canDownloadPdf)}
          canDownloadBooklet={Boolean(book.canDownloadBooklet)}
          onFavorite={handleFavorite}
        />
      </div>
    </div>
  );
}
