import { useEffect, useState } from "react";
import { AdminLayout, money } from "@/components/AdminLayout";
import { getBookStyle } from "@shared/bookStyles";

type Overview = {
  revenue: { today: number; days7: number; days30: number; allTime: number };
  paidOrders: number;
  averageOrderValue: number;
  ordersByTier: { digital: number; softcover: number; hardcover: number };
  booksCreated: number;
  booksPurchased: number;
  conversionRate: number;
  pendingReviewCount: number;
  booksByStyle: Array<{ style: string; count: number }>;
  salesOverTime: Array<{ day: string; orders: number; revenue: number }>;
};

export default function AdminDashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/overview", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).message || "Could not load overview");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <AdminLayout>
      {error && <p className="text-destructive mb-4">{error}</p>}
      {data && (
        <div className="space-y-8">
          <div className="grid md:grid-cols-4 gap-4">
            {[
              ["Today", data.revenue.today],
              ["7 days", data.revenue.days7],
              ["30 days", data.revenue.days30],
              ["All time", data.revenue.allTime],
            ].map(([label, value]) => (
              <div key={label} className="bg-white rounded-2xl border border-border p-5">
                <p className="text-sm text-muted-foreground">{label} revenue</p>
                <p className="font-heading text-3xl font-bold mt-1">{money(value as number)}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border p-5"><p className="text-sm text-muted-foreground">Paid orders</p><p className="text-2xl font-bold">{data.paidOrders}</p></div>
            <div className="bg-white rounded-2xl border p-5"><p className="text-sm text-muted-foreground">Average order</p><p className="text-2xl font-bold">{money(data.averageOrderValue)}</p></div>
            <div className="bg-white rounded-2xl border p-5"><p className="text-sm text-muted-foreground">Books created / purchased</p><p className="text-2xl font-bold">{data.booksCreated} / {data.booksPurchased}</p></div>
            <div className="bg-white rounded-2xl border p-5"><p className="text-sm text-muted-foreground">Conversion</p><p className="text-2xl font-bold">{Math.round(data.conversionRate * 100)}%</p></div>
          </div>

          <div className="bg-white rounded-2xl border p-5">
            <h2 className="font-bold mb-3">Orders by tier</h2>
            <div className="grid md:grid-cols-3 gap-3 text-sm">
              <p>Digital: {data.ordersByTier.digital}</p>
              <p>Softcover: {data.ordersByTier.softcover}</p>
              <p>Hardcover: {data.ordersByTier.hardcover}</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border p-5">
            <h2 className="font-bold mb-3">Books by style</h2>
            {(!data.booksByStyle || data.booksByStyle.length === 0) ? (
              <p className="text-sm text-muted-foreground">No books yet.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-2 text-sm">
                {data.booksByStyle.map((row) => (
                  <p key={row.style}>{getBookStyle(row.style).name}: {row.count}</p>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border p-5">
            <h2 className="font-bold mb-4">Sales over the last 30 days</h2>
            {data.salesOverTime.length === 0 ? (
              <p className="text-sm text-muted-foreground">No paid sales in the last 30 days.</p>
            ) : (
              <div className="flex items-end gap-2 h-56">
                {data.salesOverTime.map((row) => {
                  const max = Math.max(...data.salesOverTime.map((item) => item.revenue), 1);
                  const height = Math.max(8, Math.round((row.revenue / max) * 180));
                  return (
                    <div key={row.day} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                      <span className="text-xs text-muted-foreground">{money(row.revenue)}</span>
                      <div className="w-full max-w-16 rounded-t-md bg-primary" style={{ height }} title={`${row.day}: ${money(row.revenue)}`} />
                      <span className="text-xs text-muted-foreground truncate w-full text-center">{row.day.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
