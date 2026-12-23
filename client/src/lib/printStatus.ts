export type PrintOrderSummary = {
  id: string;
  format: string;
  status: string;
  fulfillmentStatus?: string | null;
  rpiOrderStatus?: string | null;
  trackingNumber?: string | null;
  trackingCarrier?: string | null;
  trackingUrl?: string | null;
  printError?: string | null;
};

export function isPhysicalFormat(format: string | undefined): boolean {
  return format === "softcover" || format === "hardcover";
}

export function printStatusLabel(order: PrintOrderSummary | null | undefined): string {
  if (!order) return "Paid";
  if (order.status !== "paid" && order.status !== "pending") return order.status;
  if (order.status === "pending") return "Pending payment";
  switch (order.fulfillmentStatus) {
    case "preparing":
      return "Paid · preparing print files";
    case "pending_review":
    case "awaiting_review":
      return "Paid · pending owner review";
    case "held":
      return "Paid · on hold";
    case "queued":
    case "submitting":
      return "Paid · sending to print";
    case "submitted":
      return "Printing soon";
    case "printing":
      return "In production";
    case "shipped":
      return "Shipped";
    case "failed":
      return "Print needs attention";
    case "cancelled":
      return "Print cancelled";
    default:
      return "Paid";
  }
}

export function printStatusMessage(order: PrintOrderSummary | null | undefined): string {
  if (!order || !isPhysicalFormat(order.format)) {
    return "Your digital keepsake is ready. Open the book and download the PDF.";
  }
  if (order.fulfillmentStatus === "shipped") {
    return "Your printed keepsake has shipped. Tracking details are below.";
  }
  if (order.fulfillmentStatus === "failed") {
    return "Payment succeeded, but print fulfillment hit a problem. We will retry or contact you if needed.";
  }
  if (order.fulfillmentStatus === "preparing") {
    return "Your print order is paid. We are preparing the press-ready files for review before printing.";
  }
  if (order.fulfillmentStatus === "pending_review" || order.fulfillmentStatus === "awaiting_review" || !order.fulfillmentStatus) {
    return "Your print order is paid. The book is waiting for a final review, then it will be printed and shipped to you.";
  }
  if (order.fulfillmentStatus === "held") {
    return "Your print order is paid and currently on hold. We will contact you if anything needs to change before printing.";
  }
  if (order.fulfillmentStatus === "printing" || order.rpiOrderStatus === "IN_PRODUCTION") {
    return "Your book is being printed. Tracking will appear here when it ships.";
  }
  return "Your print order is paid. We are sending the book to print and will show tracking here when it ships.";
}
