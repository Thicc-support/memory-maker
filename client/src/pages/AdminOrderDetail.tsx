import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { AdminLayout, money } from "@/components/AdminLayout";

export default function AdminOrderDetail() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);

  useEffect(() => {
    fetch(`/api/admin/orders/${params.id}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then(setOrder);
  }, [params.id]);

  return (
    <AdminLayout>
      {!order ? <p>Order not found.</p> : (
        <div className="bg-white rounded-2xl border p-6 space-y-6">
          <div>
            <h2 className="font-heading text-2xl font-bold">Order {order.id.slice(0, 8)}</h2>
            <p className="text-muted-foreground">{order.customer?.name} · {order.customer?.email}</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4 text-sm">
            <p>Tier: {order.format}</p>
            <p>Amount: {money(order.amount)}</p>
            <p>Payment status: {order.status}</p>
            <p>Print status: {order.fulfillmentStatus || "—"}</p>
            <p>RPI order id: {order.rpiCustomerOrderId || "—"}</p>
            <p>RPI status: {order.rpiOrderStatus || "—"}</p>
            <p>Tracking: {order.trackingNumber || "—"} {order.trackingCarrier ? `(${order.trackingCarrier})` : ""}</p>
            <p>Book: {order.book ? <Link href={`/admin/books/${order.book.id}`} className="text-primary underline">{order.book.title}</Link> : "—"}</p>
            {order.stripePaymentUrl && <p><a className="text-primary underline" href={order.stripePaymentUrl} target="_blank" rel="noreferrer">Open Stripe payment</a></p>}
            {order.trackingUrl && <p><a className="text-primary underline" href={order.trackingUrl} target="_blank" rel="noreferrer">Track shipment</a></p>}
          </div>
          {order.shippingAddress && (
            <div className="text-sm">
              <h3 className="font-bold mb-1">Shipping</h3>
              <p>{order.shippingAddress.name}<br />{order.shippingAddress.line1}<br />{order.shippingAddress.city}, {order.shippingAddress.state} {order.shippingAddress.zip}<br />{order.shippingAddress.country}</p>
            </div>
          )}
          <div>
            <h3 className="font-bold mb-2">Status timeline</h3>
            <ol className="space-y-2 text-sm">
              {(order.timeline || []).map((event: any, index: number) => (
                <li key={index} className="border-l-2 border-primary/30 pl-3">
                  <p className="font-medium">{event.label}</p>
                  {event.detail && <p className="text-muted-foreground">{event.detail}</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
