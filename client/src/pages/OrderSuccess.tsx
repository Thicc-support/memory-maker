import { useEffect, useState } from "react";
import { Link, useSearch } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { CheckCircle2, BookOpen, Home as HomeIcon, Download, Loader2, Clock3 } from "lucide-react";
import { downloadBookPdf } from "@/lib/pdfDownload";
import { isPhysicalFormat, printStatusLabel, printStatusMessage, type PrintOrderSummary } from "@/lib/printStatus";
import { useToast } from "@/hooks/use-toast";

type OrderRecord = PrintOrderSummary & {
  bookId: string;
  amount: number;
};

export default function OrderSuccess() {
  const search = useSearch();
  const params = new URLSearchParams(search);
  const orderId = params.get("order_id");
  const sessionId = params.get("session_id");
  const isSubscription = params.get("subscription") === "true";
  const tier = params.get("tier");
  const { toast } = useToast();

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(!isSubscription);
  const [paymentStatus, setPaymentStatus] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (isSubscription) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        if (sessionId) {
          const res = await fetch(`/api/checkout/session/${sessionId}`, { credentials: "include" });
          const data = res.ok ? await res.json() : null;
          if (!cancelled) {
            if (data?.order) setOrder(data.order);
            if (data?.paymentStatus) setPaymentStatus(data.paymentStatus);
          }
          return data?.order as OrderRecord | undefined;
        }
        if (!orderId) return undefined;
        const res = await fetch(`/api/orders/${orderId}`, { credentials: "include" });
        const data = res.ok ? await res.json() : null;
        if (!cancelled && data) setOrder(data);
        return data as OrderRecord | undefined;
      } catch {
        return undefined;
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [orderId, sessionId, isSubscription]);

  const paid = order?.status === "paid" || paymentStatus === "paid";
  const digitalPaid = Boolean(order && order.format === "digital" && paid);
  const physicalPaid = Boolean(order && isPhysicalFormat(order.format) && paid);
  const processing = Boolean(!isSubscription && (!order || !paid));

  const handleDownload = async (path?: string) => {
    if (!order?.bookId) return;
    setDownloading(true);
    try {
      await downloadBookPdf(order.bookId, path);
      toast({ title: "PDF download started" });
    } catch (err: any) {
      toast({ title: "Download failed", description: err.message, variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  };

  let title = "Payment Successful!";
  let message = printStatusMessage(order);

  if (isSubscription) {
    title = "Subscription Active!";
    message = `Welcome to TaleWeaver ${tier === "family" ? "Family Bundle" : "Storyteller"}. Your free books are ready to create.`;
  } else if (loading) {
    title = "Checking payment…";
    message = "We are verifying this checkout before showing download or fulfillment details.";
  } else if (!order) {
    title = "Order status unavailable";
    message = "We could not load this order. Open your library or try the checkout link again.";
  } else if (processing) {
    title = "Payment processing";
    message = "Payment is still processing. Download and print updates appear after payment is verified.";
  } else if (digitalPaid) {
    title = "Payment Successful!";
    message = "Your digital keepsake is ready. Open the book and download the PDF.";
  } else if (physicalPaid) {
    title = order.fulfillmentStatus === "shipped" ? "Your book has shipped!" : "Payment Successful!";
    message = printStatusMessage(order);
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <section className="container mx-auto px-6 py-20 max-w-2xl text-center">
        <div className={`w-20 h-20 rounded-full mx-auto flex items-center justify-center mb-6 ${processing || loading || !order ? "bg-amber-100" : "bg-green-100"}`}>
          {loading ? (
            <Loader2 size={40} className="animate-spin text-amber-700" />
          ) : processing || !order ? (
            <Clock3 size={40} className="text-amber-700" />
          ) : (
            <CheckCircle2 size={48} className="text-green-600" />
          )}
        </div>
        <h1 className="font-heading text-4xl font-bold mb-3 text-primary-foreground" data-testid="text-order-success-title">
          {title}
        </h1>
        <p className="text-muted-foreground text-lg mb-8" data-testid="text-order-success-message">
          {message}
        </p>

        {order && (
          <div className="bg-white rounded-xl border border-border p-6 mb-8 text-left max-w-md mx-auto" data-testid="card-order-details">
            <h3 className="font-bold mb-3">Order Details</h3>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Order ID</span><span className="font-mono">{order.id.slice(0, 8)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Format</span><span className="capitalize">{order.format}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span>${(order.amount / 100).toFixed(2)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className={`capitalize font-medium ${paid ? "text-green-600" : "text-amber-700"}`}>{physicalPaid ? printStatusLabel(order) : order.status}</span></div>
              {physicalPaid && order.trackingNumber && (
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">Tracking</span><span className="font-medium text-right">{order.trackingCarrier ? `${order.trackingCarrier} · ` : ""}{order.trackingNumber}</span></div>
              )}
              {physicalPaid && order.trackingUrl && (
                <div className="pt-2">
                  <a className="text-primary underline" href={order.trackingUrl} target="_blank" rel="noreferrer">Track this shipment</a>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 justify-center">
          {digitalPaid && order && (
            <>
              <Button
                size="lg"
                className="rounded-full"
                onClick={() => handleDownload()}
                disabled={downloading}
                data-testid="button-download-pdf"
              >
                {downloading ? <Loader2 size={18} className="mr-2 animate-spin" /> : <Download size={18} className="mr-2" />}
                Download PDF
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="rounded-full"
                onClick={() => handleDownload(`/api/books/${order.bookId}/booklet.pdf?paper=letter&sides=duplex`)}
                disabled={downloading}
                data-testid="button-download-booklet"
              >
                Booklet PDF
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="rounded-full"
                onClick={() => handleDownload(`/api/books/${order.bookId}/booklet-guide.pdf`)}
                disabled={downloading}
              >
                Printing guide
              </Button>
              <Link href={`/book/${order.bookId}`}>
                <Button size="lg" variant="outline" className="rounded-full" data-testid="button-open-book">
                  <BookOpen size={18} className="mr-2" /> Open book
                </Button>
              </Link>
            </>
          )}
          {physicalPaid && order && (
            <>
              <Button
                size="lg"
                variant="outline"
                className="rounded-full"
                onClick={() => handleDownload(`/api/books/${order.bookId}/booklet.pdf?paper=letter&sides=duplex`)}
                disabled={downloading}
              >
                Print-at-home booklet
              </Button>
              <Link href={`/book/${order.bookId}`}>
                <Button size="lg" variant="outline" className="rounded-full" data-testid="button-open-book">
                  <BookOpen size={18} className="mr-2" /> Open book
                </Button>
              </Link>
            </>
          )}
          <Link href="/profile">
            <Button size="lg" variant={digitalPaid ? "outline" : "default"} className="rounded-full" data-testid="button-view-library">
              <BookOpen size={18} className="mr-2" /> View My Books
            </Button>
          </Link>
          <Link href="/">
            <Button size="lg" variant="outline" className="rounded-full" data-testid="button-back-home">
              <HomeIcon size={18} className="mr-2" /> Back Home
            </Button>
          </Link>
        </div>
      </section>
      <Footer />
    </div>
  );
}
