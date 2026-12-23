import { useEffect, useState } from "react";
import { Link } from "wouter";
import { AdminLayout, money } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type OrderRow = {
  id: string;
  format: string;
  status: string;
  amount: number;
  createdAt: string;
  fulfillmentStatus: string | null;
  customer: { email: string; name: string };
  book: { id: string; title: string };
};

export default function AdminOrders() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [format, setFormat] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (status) query.set("status", status);
  if (format) query.set("format", format);
  if (from) query.set("from", from);
  if (to) query.set("to", to);

  const load = () => {
    fetch(`/api/admin/orders?${query.toString()}`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => setOrders(data.orders || []))
      .catch(() => setOrders([]));
  };

  useEffect(() => { load(); }, []);

  return (
    <AdminLayout>
      <div className="bg-white rounded-2xl border p-5 mb-6 grid md:grid-cols-5 gap-3">
        <Input placeholder="Search orders" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="border rounded-md px-3" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
        </select>
        <select className="border rounded-md px-3" value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="">All tiers</option>
          <option value="digital">Digital</option>
          <option value="softcover">Softcover</option>
          <option value="hardcover">Hardcover</option>
        </select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <div className="md:col-span-5 flex gap-3">
          <Button onClick={load}>Filter</Button>
          <a href={`/api/admin/orders.csv?${query.toString()}`}>
            <Button variant="outline">Export CSV</Button>
          </a>
        </div>
      </div>

      <div className="bg-white rounded-2xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="p-3">Order</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Book</th>
              <th className="p-3">Tier</th>
              <th className="p-3">Status</th>
              <th className="p-3">Amount</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className="border-t">
                <td className="p-3"><Link href={`/admin/orders/${order.id}`} className="text-primary underline">{order.id.slice(0, 8)}</Link></td>
                <td className="p-3">{order.customer.email}</td>
                <td className="p-3">{order.book.title}</td>
                <td className="p-3 capitalize">{order.format}</td>
                <td className="p-3">{order.fulfillmentStatus || order.status}</td>
                <td className="p-3">{money(order.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  );
}
