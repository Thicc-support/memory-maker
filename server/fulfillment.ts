import type { Order } from "@shared/schema";
import { storage } from "./storage";
import { getObjectStorage } from "./objectStorage";
import { createPublicPrintAssetUrl, publicAppUrl } from "./printAssets";
import { renderPrintPdfs } from "./printPdf";
import { resolvePrintProductSpec, skuForFormat } from "./rpiCatalog";
import {
  createRpiOrder,
  extractTracking,
  getRpiOrder,
  RpiApiError,
  rpiStatusToFulfillment,
  type RpiClientOptions,
  type RpiOrderFullResponse,
} from "./rpi";
import {
  buildRpiCreateOrderRequest,
  customerOrderIdForOrder,
  isPhysicalFormat,
} from "./rpiOrderMapping";

export function rpiAutoSubmitEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return /^(1|true|yes|on)$/i.test((env.RPI_AUTO_SUBMIT || "").trim());
}

export function isPhysicalOrder(order: Pick<Order, "format">): boolean {
  return isPhysicalFormat(order.format);
}

function printObjectKey(userId: string, bookId: string, orderId: string, kind: "cover" | "interior"): string {
  return `print/${userId}/${bookId}/${orderId}/${kind}.pdf`;
}

async function persistRpiOrder(order: Order, remote: RpiOrderFullResponse | null, fallbackStatus?: string) {
  const rpiStatus = remote?.order?.status || fallbackStatus || order.rpiOrderStatus;
  const tracking = extractTracking(remote);
  const failedMessage = remote?.validations?.find((item) => item.fatalError)?.humanReadableString
    || remote?.validations?.[0]?.humanReadableString
    || null;
  return storage.updateOrder(order.id, {
    rpiCustomerOrderId: remote?.order?.customerOrderId || order.rpiCustomerOrderId || customerOrderIdForOrder(order.id),
    rpiOrderStatus: rpiStatus || null,
    fulfillmentStatus: rpiStatusToFulfillment(rpiStatus),
    trackingNumber: tracking.trackingNumber,
    trackingUrl: tracking.trackingUrl,
    trackingCarrier: tracking.trackingCarrier,
    printError: rpiStatusToFulfillment(rpiStatus) === "failed" ? (failedMessage || order.printError) : null,
    fulfillmentUpdatedAt: new Date(),
  });
}

export async function refreshRpiOrderStatus(order: Order, client?: RpiClientOptions): Promise<Order> {
  if (!order.rpiCustomerOrderId) return order;
  const remote = await getRpiOrder(order.rpiCustomerOrderId, client);
  if (!remote) return order;
  return (await persistRpiOrder(order, remote)) || order;
}

export async function preparePrintFiles(orderId: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order || !isPhysicalOrder(order) || order.status !== "paid") return order;
  if (order.coverObjectKey && order.interiorObjectKey && order.printPageCount) {
    return order;
  }

  await storage.updateOrder(order.id, {
    fulfillmentStatus: "preparing",
    fulfillmentUpdatedAt: new Date(),
    printError: null,
  });

  try {
    const book = await storage.getBook(order.bookId);
    if (!book) throw new Error("Book not found for print fulfillment");
    if (!order.shippingAddress) throw new Error("A shipping address is required before print fulfillment");

    const format = order.format as "softcover" | "hardcover";
    const spec = await resolvePrintProductSpec(format);
    const rendered = await renderPrintPdfs(book, spec);
    const coverKey = printObjectKey(order.userId, order.bookId, order.id, "cover");
    const interiorKey = printObjectKey(order.userId, order.bookId, order.id, "interior");
    const objectStorage = getObjectStorage();
    await objectStorage.putObject(coverKey, rendered.coverPdf, "application/pdf");
    await objectStorage.putObject(interiorKey, rendered.interiorPdf, "application/pdf");

    return storage.updateOrder(order.id, {
      coverObjectKey: coverKey,
      interiorObjectKey: interiorKey,
      printPageCount: rendered.pageCount,
      printSku: skuForFormat(format),
      fulfillmentUpdatedAt: new Date(),
    });
  } catch (err: any) {
    const message = err?.message || "Print file preparation failed";
    console.error("Print file preparation failed:", message);
    return storage.updateOrder(order.id, {
      fulfillmentStatus: "failed",
      printError: message.slice(0, 500),
      fulfillmentUpdatedAt: new Date(),
    });
  }
}

export async function markPhysicalOrderPaid(orderId: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order || !isPhysicalOrder(order) || order.status !== "paid") return order;
  if (order.rpiCustomerOrderId) {
    return refreshRpiOrderStatus(order);
  }
  if (order.fulfillmentStatus === "held") {
    return order;
  }

  const prepared = await preparePrintFiles(order.id);
  if (!prepared || prepared.fulfillmentStatus === "failed") return prepared;

  if (rpiAutoSubmitEnabled()) {
    return fulfillPhysicalOrder(order.id, { allowReview: true });
  }

  if (prepared.fulfillmentStatus === "pending_review") return prepared;
  return storage.updateOrder(order.id, {
    fulfillmentStatus: "pending_review",
    fulfillmentUpdatedAt: new Date(),
  });
}

export async function approvePhysicalOrder(orderId: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order) return undefined;
  if (!isPhysicalOrder(order) || order.status !== "paid") {
    throw new Error("Only paid physical orders can be approved for print");
  }
  if (order.rpiCustomerOrderId) return refreshRpiOrderStatus(order);
  if (!["pending_review", "held", "failed", "queued"].includes(order.fulfillmentStatus || "")) {
    throw new Error("This order is not waiting for owner review");
  }
  const prepared = await preparePrintFiles(order.id);
  if (!prepared || prepared.fulfillmentStatus === "failed") return prepared;
  await storage.updateOrder(order.id, {
    fulfillmentStatus: "queued",
    fulfillmentUpdatedAt: new Date(),
    printError: null,
  });
  return fulfillPhysicalOrder(order.id, { allowReview: true });
}

export async function rejectPhysicalOrder(orderId: string, note: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order) return undefined;
  if (!isPhysicalOrder(order) || order.status !== "paid") {
    throw new Error("Only paid physical orders can be held");
  }
  if (order.rpiCustomerOrderId) {
    throw new Error("This order has already been submitted to print");
  }
  const reviewNote = note.trim().slice(0, 1000);
  if (!reviewNote) {
    throw new Error("A review note is required to reject or hold an order");
  }
  return storage.updateOrder(order.id, {
    fulfillmentStatus: "held",
    reviewNote,
    fulfillmentUpdatedAt: new Date(),
  });
}

export async function retryPhysicalOrder(orderId: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order) return undefined;
  if (!isPhysicalOrder(order) || order.status !== "paid") {
    throw new Error("Only paid physical orders can be retried");
  }
  if (order.rpiCustomerOrderId) {
    return refreshRpiOrderStatus(order);
  }
  if (order.fulfillmentStatus !== "failed") {
    throw new Error("Only failed print orders that have not been submitted can be retried");
  }
  await storage.updateOrder(order.id, {
    fulfillmentStatus: "queued",
    printError: null,
    fulfillmentUpdatedAt: new Date(),
  });
  return markPhysicalOrderPaid(order.id);
}

export async function fulfillPhysicalOrder(
  orderId: string,
  options?: { allowReview?: boolean; client?: RpiClientOptions },
): Promise<Order | undefined> {
  const existing = await storage.getOrder(orderId);
  if (!existing) return undefined;
  if (!isPhysicalOrder(existing) || existing.status !== "paid") return existing;

  if (existing.rpiCustomerOrderId) {
    return refreshRpiOrderStatus(existing, options?.client);
  }

  if (!rpiAutoSubmitEnabled() && !options?.allowReview) {
    return existing;
  }

  const claimed = await storage.claimOrderForFulfillment(orderId, { allowReview: options?.allowReview });
  if (!claimed) {
    const latest = await storage.getOrder(orderId);
    if (latest?.rpiCustomerOrderId) return refreshRpiOrderStatus(latest, options?.client);
    return latest;
  }

  try {
    const prepared = claimed.coverObjectKey && claimed.interiorObjectKey
      ? claimed
      : await preparePrintFiles(claimed.id);
    if (!prepared || prepared.fulfillmentStatus === "failed" || !prepared.coverObjectKey || !prepared.interiorObjectKey) {
      throw new Error(prepared?.printError || "Print files are not ready");
    }

    const book = await storage.getBook(prepared.bookId);
    const user = await storage.getUser(prepared.userId);
    if (!book) throw new Error("Book not found for print fulfillment");
    if (!prepared.shippingAddress) throw new Error("A shipping address is required before print fulfillment");

    const coverUrl = await createPublicPrintAssetUrl(prepared.coverObjectKey);
    const gutsUrl = await createPublicPrintAssetUrl(prepared.interiorObjectKey);
    const customerOrderId = customerOrderIdForOrder(prepared.id);

    const alreadyCreated = await getRpiOrder(customerOrderId, options?.client);
    if (alreadyCreated) {
      return persistRpiOrder({ ...prepared, rpiCustomerOrderId: customerOrderId }, alreadyCreated);
    }

    const request = buildRpiCreateOrderRequest({
      order: { ...prepared, shippingAddress: prepared.shippingAddress },
      user,
      bookTitle: book.title,
      coverUrl,
      gutsUrl,
      publicAppUrl: publicAppUrl(),
    });

    try {
      const created = await createRpiOrder(request, options?.client);
      const remote = await getRpiOrder(created.customerOrderId || customerOrderId, options?.client);
      return persistRpiOrder(
        { ...prepared, rpiCustomerOrderId: created.customerOrderId || customerOrderId },
        remote,
        remote?.order?.status || "RECEIVED",
      );
    } catch (err) {
      if (err instanceof RpiApiError && (err.status === 400 || err.status >= 500)) {
        const recovered = await getRpiOrder(customerOrderId, options?.client);
        if (recovered) {
          return persistRpiOrder({ ...prepared, rpiCustomerOrderId: customerOrderId }, recovered);
        }
      }
      throw err;
    }
  } catch (err: any) {
    const message = err?.message || "Print fulfillment failed";
    console.error("Print fulfillment failed:", message);
    return storage.updateOrder(claimed.id, {
      fulfillmentStatus: "failed",
      printError: message.slice(0, 500),
      fulfillmentUpdatedAt: new Date(),
    });
  }
}

export function schedulePhysicalFulfillment(orderId: string): void {
  void markPhysicalOrderPaid(orderId).catch((err) => {
    console.error("Print fulfillment scheduling failed:", err?.message || err);
  });
}
