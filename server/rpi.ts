const DEFAULT_BASE_URL = "https://open.api.rpiprint.com";

export type RpiDestination = {
  name: string;
  address1: string;
  address2?: string;
  city: string;
  postal: string;
  country: "US" | "CA";
  regionCode?: string;
  state?: string;
  phone?: string;
  email?: string;
};

export type RpiOrderItem = {
  sku: string;
  quantity: number;
  retailPrice?: string;
  itemDescription?: string;
  product: {
    coverUrl: string;
    gutsUrl: string;
  };
};

export type RpiCreateOrderRequest = {
  currency: "USD";
  shippingClassification: string;
  customerOrderId: string;
  webhookUrl?: string;
  payload?: string;
  destination: RpiDestination;
  orderItems: RpiOrderItem[];
};

export type RpiTrackingPackage = {
  trackingNumber?: string | null;
  altTrackingNumber?: string | null;
  trackingUrl?: string | null;
};

export type RpiShipmentTracking = {
  masterTrackingNumber?: string | null;
  trackingNumbers?: RpiTrackingPackage[];
};

export type RpiOrderRecord = {
  customerOrderId?: string;
  status?: string;
  payload?: string;
};

export type RpiOrderFullResponse = {
  order?: RpiOrderRecord;
  shipmentTracking?: RpiShipmentTracking[];
  validations?: Array<{ humanReadableString?: string; fatalError?: boolean }>;
  selectedShipping?: {
    methodName?: string | null;
    methodClassification?: string | null;
  };
};

export type RpiCreateOrderResponse = {
  customerOrderId?: string;
  statusCode?: number;
  statusDescription?: string;
};

export class RpiApiError extends Error {
  status: number;
  body: string;
  constructor(message: string, status: number, body: string) {
    super(message);
    this.name = "RpiApiError";
    this.status = status;
    this.body = body;
  }
}

export type RpiClientOptions = {
  authHeader?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

function readAuthHeader(explicit?: string): string {
  const value = (explicit ?? process.env.RPI_AUTH_HEADER ?? "").trim();
  if (!value) {
    throw new Error("RPI_AUTH_HEADER is not configured");
  }
  return value;
}

function apiBaseUrl(explicit?: string): string {
  return (explicit ?? process.env.RPI_API_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
}

async function rpiFetch(
  path: string,
  init: RequestInit,
  options: RpiClientOptions = {},
): Promise<Response> {
  const fetchImpl = options.fetchImpl || fetch;
  const headers = new Headers(init.headers);
  headers.set("Authorization", readAuthHeader(options.authHeader));
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetchImpl(`${apiBaseUrl(options.baseUrl)}${path}`, {
    ...init,
    headers,
  });
}

async function readJsonOrThrow<T>(response: Response, action: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) {
    throw new RpiApiError(`${action} failed with HTTP ${response.status}`, response.status, text.slice(0, 2000));
  }
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RpiApiError(`${action} returned invalid JSON`, response.status, text.slice(0, 2000));
  }
}

export async function createRpiOrder(
  request: RpiCreateOrderRequest,
  options: RpiClientOptions = {},
): Promise<RpiCreateOrderResponse> {
  const response = await rpiFetch("/orders/create", {
    method: "POST",
    body: JSON.stringify(request),
  }, options);
  return readJsonOrThrow<RpiCreateOrderResponse>(response, "RPI create order");
}

export async function getRpiOrder(
  customerOrderId: string,
  options: RpiClientOptions = {},
): Promise<RpiOrderFullResponse | null> {
  const response = await rpiFetch(`/orders/${encodeURIComponent(customerOrderId)}`, {
    method: "GET",
  }, options);
  if (response.status === 404) return null;
  return readJsonOrThrow<RpiOrderFullResponse>(response, "RPI get order");
}

export async function estimateRpiShipping(
  body: Record<string, unknown>,
  options: RpiClientOptions = {},
): Promise<unknown> {
  const response = await rpiFetch("/orders/shipping/estimate", {
    method: "POST",
    body: JSON.stringify(body),
  }, options);
  return readJsonOrThrow(response, "RPI shipping estimate");
}

export async function estimateRpiPricing(
  body: Record<string, unknown>,
  options: RpiClientOptions = {},
): Promise<unknown> {
  const response = await rpiFetch("/orders/pricing/estimate", {
    method: "POST",
    body: JSON.stringify(body),
  }, options);
  return readJsonOrThrow(response, "RPI pricing estimate");
}

export function extractTracking(order: RpiOrderFullResponse | null | undefined): {
  trackingNumber: string | null;
  trackingUrl: string | null;
  trackingCarrier: string | null;
} {
  const shipment = order?.shipmentTracking?.[0];
  const pack = shipment?.trackingNumbers?.[0];
  const trackingNumber = pack?.trackingNumber || shipment?.masterTrackingNumber || pack?.altTrackingNumber || null;
  const trackingUrl = pack?.trackingUrl || null;
  const trackingCarrier = order?.selectedShipping?.methodName || order?.selectedShipping?.methodClassification || null;
  return {
    trackingNumber: trackingNumber || null,
    trackingUrl: trackingUrl || null,
    trackingCarrier: trackingCarrier || null,
  };
}

export function rpiStatusToFulfillment(status: string | null | undefined): string {
  switch ((status || "").toUpperCase()) {
    case "QUEUED":
    case "RECEIVED":
    case "VALIDATING":
    case "VALID_AWAITING_PAYMENT":
    case "VALID_HOLDING_BIN":
      return "submitted";
    case "PRINTING":
    case "RECEIVED_BY_PRINTER":
    case "IN_PRODUCTION":
    case "READY_TO_SHIP":
      return "printing";
    case "SHIPPED":
      return "shipped";
    case "FAILED":
    case "REJECTED":
    case "EXCEPTION":
      return "failed";
    case "CANCELLED":
    case "CANCELLATION_REQUESTED":
      return "cancelled";
    default:
      return status ? "submitted" : "submitted";
  }
}
