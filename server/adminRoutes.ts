import type { Express, NextFunction, Request, Response } from "express";
import { storage } from "./storage";
import { isAdminUser } from "./owner";
import { loadBookPageImage } from "./bookImages";
import {
  buildOrderTimeline,
  getAdminOverview,
  listAdminBooks,
  listAdminCustomers,
  listAdminFulfillment,
  listAdminOrders,
  ordersToCsv,
  stripePaymentUrl,
} from "./adminQueries";
import { retryPhysicalOrder } from "./fulfillment";

function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return res.status(401).json({ message: "Not authenticated" });
  }
  if (!isAdminUser(req.user as { email?: string })) {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}

export function registerAdminRoutes(app: Express) {
  app.get("/api/admin/overview", requireAdmin, async (_req, res, next) => {
    try {
      res.json(await getAdminOverview());
    } catch (err) { next(err); }
  });

  app.get("/api/admin/orders", requireAdmin, async (req, res, next) => {
    try {
      const orders = await listAdminOrders({
        q: typeof req.query.q === "string" ? req.query.q : undefined,
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        format: typeof req.query.format === "string" ? req.query.format : undefined,
        fulfillmentStatus: typeof req.query.fulfillmentStatus === "string" ? req.query.fulfillmentStatus : undefined,
        from: typeof req.query.from === "string" ? req.query.from : undefined,
        to: typeof req.query.to === "string" ? req.query.to : undefined,
      });
      res.json({ orders });
    } catch (err) { next(err); }
  });

  app.get("/api/admin/orders.csv", requireAdmin, async (req, res, next) => {
    try {
      const orders = await listAdminOrders({
        q: typeof req.query.q === "string" ? req.query.q : undefined,
        status: typeof req.query.status === "string" ? req.query.status : undefined,
        format: typeof req.query.format === "string" ? req.query.format : undefined,
        fulfillmentStatus: typeof req.query.fulfillmentStatus === "string" ? req.query.fulfillmentStatus : undefined,
        from: typeof req.query.from === "string" ? req.query.from : undefined,
        to: typeof req.query.to === "string" ? req.query.to : undefined,
        limit: 500,
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=\"taleweaver-orders.csv\"");
      res.send(ordersToCsv(orders));
    } catch (err) { next(err); }
  });

  app.get("/api/admin/orders/:id", requireAdmin, async (req, res, next) => {
    try {
      const order = await storage.getOrder(routeParam(req, "id"));
      if (!order) return res.status(404).json({ message: "Order not found" });
      const [user, book] = await Promise.all([
        storage.getUser(order.userId),
        storage.getBook(order.bookId),
      ]);
      res.json({
        ...order,
        customer: user ? { id: user.id, name: user.name, email: user.email } : null,
        book: book ? { id: book.id, title: book.title, recipientName: book.recipientName } : null,
        stripePaymentUrl: stripePaymentUrl(order.stripePaymentId || order.stripeSessionId),
        timeline: buildOrderTimeline(order),
      });
    } catch (err) { next(err); }
  });

  app.get("/api/admin/fulfillment", requireAdmin, async (_req, res, next) => {
    try {
      res.json({ orders: await listAdminFulfillment() });
    } catch (err) { next(err); }
  });

  app.post("/api/admin/print-orders/:id/retry", requireAdmin, async (req, res, next) => {
    try {
      const order = await retryPhysicalOrder(routeParam(req, "id"));
      if (!order) return res.status(404).json({ message: "Order not found" });
      res.json(order);
    } catch (err: any) {
      if (err?.message) return res.status(400).json({ message: err.message });
      next(err);
    }
  });

  app.get("/api/admin/customers", requireAdmin, async (_req, res, next) => {
    try {
      res.json({ customers: await listAdminCustomers() });
    } catch (err) { next(err); }
  });

  app.get("/api/admin/books", requireAdmin, async (_req, res, next) => {
    try {
      res.json(await listAdminBooks());
    } catch (err) { next(err); }
  });

  app.get("/api/admin/books/:id", requireAdmin, async (req, res, next) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book) return res.status(404).json({ message: "Book not found" });
      const user = await storage.getUser(book.userId);
      res.json({
        id: book.id,
        title: book.title,
        recipientName: book.recipientName,
        theme: book.theme,
        style: book.style,
        status: book.status,
        createdAt: book.createdAt,
        customer: user ? { id: user.id, name: user.name, email: user.email } : null,
        pages: (book.pages || []).map((page, index) => ({
          text: page.text,
          image: `/api/admin/books/${book.id}/pages/${index}/image`,
        })),
      });
    } catch (err) { next(err); }
  });

  app.get("/api/admin/books/:id/pages/:pageIndex/image", requireAdmin, async (req, res, next) => {
    try {
      const book = await storage.getBook(routeParam(req, "id"));
      if (!book) return res.status(404).json({ message: "Book not found" });
      const pageIndex = Number.parseInt(routeParam(req, "pageIndex"), 10);
      const pages = book.pages || [];
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pages.length) {
        return res.status(404).json({ message: "Page not found" });
      }
      const loaded = await loadBookPageImage(pages[pageIndex]?.image);
      if (!loaded) return res.status(404).json({ message: "Image not found" });
      res.setHeader("Content-Type", loaded.contentType);
      res.setHeader("Cache-Control", "private, no-store");
      res.send(loaded.body);
    } catch (err) { next(err); }
  });
}
