import { Link, useLocation } from "wouter";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/lib/auth";
import { useEffect, useState, type ReactNode } from "react";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/print-review", label: "Pending review" },
  { href: "/admin/fulfillment", label: "Print" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/books", label: "Books" },
  { href: "/admin/support", label: "Support" },
];

export function AdminLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [location] = useLocation();
  const [pendingCount, setPendingCount] = useState(0);
  const [needsYouCount, setNeedsYouCount] = useState(0);
  const isAdmin = Boolean(user?.isAdmin || user?.isOwner);

  useEffect(() => {
    if (!isAdmin) return;
    fetch("/api/admin/overview", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.pendingReviewCount != null) setPendingCount(data.pendingReviewCount);
      })
      .catch(() => {});
    fetch("/api/admin/support/summary", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.needsYou != null) setNeedsYouCount(data.needsYou);
      })
      .catch(() => {});
  }, [isAdmin, location]);

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="container mx-auto px-6 py-10">
        <div className="mb-8">
          <h1 className="font-heading text-4xl font-bold text-primary-foreground">Admin</h1>
          <p className="text-muted-foreground mt-1">Run TaleWeaver orders, print review, and customers.</p>
        </div>

        {loading ? (
          <p className="text-muted-foreground">Checking admin access…</p>
        ) : !user ? (
          <p className="text-destructive">Sign in with an admin account to open this dashboard.</p>
        ) : !isAdmin ? (
          <p className="text-destructive">This dashboard is limited to admin accounts.</p>
        ) : (
          <>
            <nav className="flex flex-wrap gap-2 mb-8">
              {links.map((link) => {
                const active = location === link.href || (link.href !== "/admin" && location.startsWith(link.href));
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`rounded-full px-4 py-2 text-sm border ${active ? "bg-primary text-white border-primary" : "bg-white border-border"}`}
                  >
                    {link.label}
                    {link.href === "/admin/print-review" && pendingCount > 0 && (
                      <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">
                        {pendingCount}
                      </span>
                    )}
                    {link.href === "/admin/support" && needsYouCount > 0 && (
                      <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">
                        {needsYouCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            {children}
          </>
        )}
      </div>
      <Footer />
    </div>
  );
}

export function money(cents: number | null | undefined) {
  return `$${((cents || 0) / 100).toFixed(2)}`;
}
