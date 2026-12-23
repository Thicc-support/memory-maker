import { useEffect, useState } from "react";
import { Link } from "wouter";
import { AdminLayout, money } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";

export default function AdminFulfillment() {
  const [orders, setOrders] = useState<any[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => {
    fetch("/api/admin/fulfillment", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => setOrders(data.orders || []));
  };

  useEffect(() => { load(); }, []);

  const retry = async (id: string) => {
    setMessage(null);
    const res = await fetch(`/api/admin/print-orders/${id}/retry`, { method: "POST", credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setMessage(data.message || "Retry failed");
    else setMessage("Retry started.");
    load();
  };

  const groups = [
    ["Submitted / in production", (order: any) => ["submitted", "printing", "queued", "submitting"].includes(order.fulfillmentStatus)],
    ["Shipped", (order: any) => order.fulfillmentStatus === "shipped"],
    ["Errors", (order: any) => order.fulfillmentStatus === "failed" || order.printError],
  ] as const;

  return (
    <AdminLayout>
      {message && <p className="mb-4 text-sm">{message}</p>}
      <p className="text-sm text-muted-foreground mb-6">RPI Print reports shipment, not delivery. Delivered status is not available from the printer.</p>
      {groups.map(([title, predicate]) => (
        <div key={title} className="mb-8">
          <h2 className="font-bold mb-3">{title}</h2>
          <div className="space-y-3">
            {orders.filter(predicate).map((order) => (
              <div key={order.id} className="bg-white rounded-xl border p-4 flex flex-wrap justify-between gap-3">
                <div>
                  <Link href={`/admin/orders/${order.id}`} className="font-medium text-primary underline">{order.book.title}</Link>
                  <p className="text-sm text-muted-foreground">{order.customer.email} · {order.fulfillmentStatus} · {money(order.amount)}</p>
                  {order.printError && <p className="text-sm text-destructive">{order.printError}</p>}
                  {order.trackingNumber && <p className="text-sm">Tracking: {order.trackingNumber}</p>}
                </div>
                {order.fulfillmentStatus === "failed" && !order.rpiCustomerOrderId && (
                  <Button variant="outline" onClick={() => retry(order.id)}>Retry</Button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </AdminLayout>
  );
}
