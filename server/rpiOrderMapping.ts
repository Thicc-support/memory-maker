import type { Order, OrderShippingAddress, User } from "@shared/schema";
import type { RpiCreateOrderRequest, RpiDestination } from "./rpi";
import { skuForFormat, type PrintFormat } from "./rpiCatalog";

const MILITARY_STATES = new Set(["AA", "AE", "AP"]);
const US_STATE_CODES = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY", "PR", "VI", "GU", "AS", "MP",
]);
const CA_PROVINCE_CODES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"]);

export function isPhysicalFormat(format: string): format is PrintFormat {
  return format === "softcover" || format === "hardcover";
}

export function customerOrderIdForOrder(orderId: string): string {
  const cleaned = orderId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  if (!cleaned) throw new Error("Order id cannot be used as an RPI customerOrderId");
  return cleaned;
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function splitAddressLines(line1: string, line2?: string): { address1: string; address2?: string } {
  const first = line1.trim();
  const second = (line2 || "").trim();
  if (first.length <= 50) {
    return { address1: first, address2: second ? clip(second, 50) : undefined };
  }
  const overflow = first.slice(50).trim();
  return {
    address1: first.slice(0, 50),
    address2: clip([overflow, second].filter(Boolean).join(" "), 50) || undefined,
  };
}

export function mapShippingAddressToRpiDestination(
  address: OrderShippingAddress,
  user?: Pick<User, "email" | "name"> | null,
): RpiDestination {
  const country = (address.country || "").trim().toUpperCase();
  if (country !== "US" && country !== "CA") {
    throw new Error("RPI Print ships only to the United States and Canada");
  }
  const region = (address.state || "").trim().toUpperCase();
  if (MILITARY_STATES.has(region)) {
    throw new Error("RPI Print does not ship to military addresses");
  }
  if (!address.line1?.trim() || !address.city?.trim() || !address.zip?.trim() || !address.name?.trim()) {
    throw new Error("A complete shipping address is required before print fulfillment");
  }

  const lines = splitAddressLines(address.line1, address.line2);
  const destination: RpiDestination = {
    name: clip(address.name || user?.name || "TaleWeaver customer", 200),
    address1: lines.address1,
    city: clip(address.city, 50),
    postal: clip(address.zip, 20),
    country,
  };
  if (lines.address2) destination.address2 = lines.address2;
  if (address.phone) destination.phone = clip(address.phone, 20);
  if (user?.email) destination.email = clip(user.email, 100);

  const knownCode = country === "US" ? US_STATE_CODES.has(region) : CA_PROVINCE_CODES.has(region);
  if (knownCode) {
    destination.regionCode = region;
  } else if (address.state?.trim()) {
    destination.state = clip(address.state, 50);
  } else {
    throw new Error("Shipping state or province is required");
  }
  return destination;
}

export function retailPriceFromCents(amount: number): string {
  return (amount / 100).toFixed(2);
}

export function httpsWebhookUrl(publicUrl: string | null | undefined, orderId: string): string | undefined {
  if (!publicUrl) return undefined;
  try {
    const url = new URL("/api/webhooks/rpi", publicUrl);
    if (url.protocol !== "https:") return undefined;
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return undefined;
    url.searchParams.set("orderId", orderId);
    return url.toString();
  } catch {
    return undefined;
  }
}

export function buildRpiCreateOrderRequest(options: {
  order: Order;
  user?: Pick<User, "email" | "name"> | null;
  bookTitle: string;
  coverUrl: string;
  gutsUrl: string;
  env?: NodeJS.ProcessEnv;
  publicAppUrl?: string | null;
}): RpiCreateOrderRequest {
  if (!isPhysicalFormat(options.order.format)) {
    throw new Error("Only softcover and hardcover orders are sent to RPI Print");
  }
  if (!options.order.shippingAddress) {
    throw new Error("A shipping address is required before print fulfillment");
  }
  if (!options.coverUrl.startsWith("https://") || !options.gutsUrl.startsWith("https://")) {
    throw new Error("RPI Print requires public HTTPS URLs for the cover and interior PDFs");
  }

  const env = options.env || process.env;
  const request: RpiCreateOrderRequest = {
    currency: "USD",
    shippingClassification: (env.RPI_SHIPPING_CLASSIFICATION || "standard").trim().toLowerCase(),
    customerOrderId: customerOrderIdForOrder(options.order.id),
    payload: options.order.id.slice(0, 512),
    destination: mapShippingAddressToRpiDestination(options.order.shippingAddress, options.user),
    orderItems: [
      {
        sku: skuForFormat(options.order.format, env),
        quantity: Math.max(1, options.order.quantity || 1),
        retailPrice: retailPriceFromCents(options.order.amount),
        itemDescription: clip(options.bookTitle || "TaleWeaver keepsake", 255),
        product: {
          coverUrl: options.coverUrl,
          gutsUrl: options.gutsUrl,
        },
      },
    ],
  };
  const webhookUrl = httpsWebhookUrl(options.publicAppUrl, options.order.id);
  if (webhookUrl) request.webhookUrl = webhookUrl;
  return request;
}
