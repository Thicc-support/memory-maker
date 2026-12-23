export const RPI_CATALOG_URL = "https://products.api.rpiprint.com/catalog/v1/products.json";

export const DEFAULT_SOFTCOVER_SKU = "BKPH_SCIW_STD_8.000x8.000IN_10PT_MT_40_100T_GLS_44";
export const DEFAULT_HARDCOVER_SKU = "BKPH_HCIW_STD_8.000x8.000IN_80C_MT_40_100T_GLS_44";

export type PrintFormat = "softcover" | "hardcover";

export type BleedBox = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type PageBleedBox = {
  top: number;
  bottom: number;
  inside: number;
  outside: number;
};

export type CoverSpec = {
  bleeds: BleedBox;
  safe_zone: BleedBox;
  post_trim_width: number;
  post_trim_height: number;
  width_calculation_type: "CALCULATED_SOFTCOVER" | "BY_PAGECOUNT_RANGES" | string;
  hinge_width?: number;
  spine_safety_margin?: number;
  per_pagecount_specs?: Array<{ from: number; to: number; spine_width: number; flap_width?: number }>;
};

export type PagesSpec = {
  bleeds: PageBleedBox;
  safe_zone: PageBleedBox;
  max_page_count: number;
  min_page_count: number;
  page_count_mod: number;
  post_trim_width: number;
  post_trim_height: number;
};

export type CatalogProduct = {
  manufacturingSku: string;
  name: string;
  attributes: {
    coverType: string;
    dimensions: string;
    coverFinish: string;
    stockStyle: string;
    textStock: string;
  };
  specification: {
    rules: {
      paper_rules: {
        paper_sheets_per_inch: number;
        min_page_count_for_spine: number;
      };
      has_hinge?: boolean;
    };
    cover_spec: CoverSpec;
    pages_spec: PagesSpec;
  };
  basePrice: string;
  perPagePrice: string;
};

export type PrintProductSpec = {
  sku: string;
  format: PrintFormat;
  name: string;
  cover: CoverSpec;
  pages: PagesSpec;
  sheetsPerInch: number;
  minPageCountForSpine: number;
  hasHinge: boolean;
};

const FALLBACK_SPECS: Record<string, PrintProductSpec> = {
  [DEFAULT_SOFTCOVER_SKU]: {
    sku: DEFAULT_SOFTCOVER_SKU,
    format: "softcover",
    name: "8 x 8 Photobook with Matte Softcover (100# gloss, Color)",
    sheetsPerInch: 400,
    minPageCountForSpine: 20,
    hasHinge: false,
    cover: {
      bleeds: { top: 9, left: 9, right: 9, bottom: 9 },
      safe_zone: { top: 18, left: 18, right: 18, bottom: 18 },
      post_trim_width: 576,
      post_trim_height: 576,
      width_calculation_type: "CALCULATED_SOFTCOVER",
      hinge_width: 36,
      spine_safety_margin: 4.5,
    },
    pages: {
      bleeds: { top: 9, bottom: 9, inside: 9, outside: 9 },
      safe_zone: { top: 9, bottom: 9, inside: 27, outside: 9 },
      max_page_count: 550,
      min_page_count: 20,
      page_count_mod: 2,
      post_trim_width: 576,
      post_trim_height: 576,
    },
  },
  [DEFAULT_HARDCOVER_SKU]: {
    sku: DEFAULT_HARDCOVER_SKU,
    format: "hardcover",
    name: "8 x 8 Photobook with Matte ImageWrap Hardcover (100# gloss, Color)",
    sheetsPerInch: 400,
    minPageCountForSpine: 20,
    hasHinge: true,
    cover: {
      bleeds: { top: 54, left: 54, right: 54, bottom: 54 },
      safe_zone: { top: 18, left: 18, right: 18, bottom: 18 },
      post_trim_width: 594,
      post_trim_height: 594,
      width_calculation_type: "BY_PAGECOUNT_RANGES",
      hinge_width: 36,
      spine_safety_margin: 4.5,
      per_pagecount_specs: [
        { from: 20, to: 60, spine_width: 19.152 },
        { from: 62, to: 130, spine_width: 31.896 },
        { from: 132, to: 200, spine_width: 44.64 },
        { from: 202, to: 270, spine_width: 57.384 },
        { from: 272, to: 340, spine_width: 70.128 },
        { from: 342, to: 410, spine_width: 82.872 },
        { from: 412, to: 480, spine_width: 95.76 },
        { from: 482, to: 550, spine_width: 108.36 },
      ],
    },
    pages: {
      bleeds: { top: 9, bottom: 9, inside: 9, outside: 9 },
      safe_zone: { top: 9, bottom: 9, inside: 27, outside: 9 },
      max_page_count: 550,
      min_page_count: 20,
      page_count_mod: 2,
      post_trim_width: 576,
      post_trim_height: 576,
    },
  },
};

let catalogCache: { fetchedAt: number; products: CatalogProduct[] } | null = null;
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;

export function skuForFormat(format: PrintFormat, env: NodeJS.ProcessEnv = process.env): string {
  if (format === "hardcover") {
    return env.RPI_HARDCOVER_SKU?.trim() || DEFAULT_HARDCOVER_SKU;
  }
  return env.RPI_SOFTCOVER_SKU?.trim() || DEFAULT_SOFTCOVER_SKU;
}

export function fallbackSpecForSku(sku: string, format: PrintFormat): PrintProductSpec {
  return FALLBACK_SPECS[sku] || { ...FALLBACK_SPECS[format === "hardcover" ? DEFAULT_HARDCOVER_SKU : DEFAULT_SOFTCOVER_SKU], sku, format };
}

export function specFromCatalogProduct(product: CatalogProduct, format: PrintFormat): PrintProductSpec {
  return {
    sku: product.manufacturingSku,
    format,
    name: product.name,
    cover: product.specification.cover_spec,
    pages: product.specification.pages_spec,
    sheetsPerInch: product.specification.rules.paper_rules.paper_sheets_per_inch,
    minPageCountForSpine: product.specification.rules.paper_rules.min_page_count_for_spine,
    hasHinge: Boolean(product.specification.rules.has_hinge),
  };
}

export async function loadCatalogProducts(
  fetchImpl: typeof fetch = fetch,
): Promise<CatalogProduct[]> {
  if (catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache.products;
  }
  const response = await fetchImpl(RPI_CATALOG_URL);
  if (!response.ok) {
    throw new Error(`RPI catalog request failed with HTTP ${response.status}`);
  }
  const payload = await response.json() as { products?: CatalogProduct[] };
  const products = Array.isArray(payload.products) ? payload.products : [];
  catalogCache = { fetchedAt: Date.now(), products };
  return products;
}

export function resetCatalogCacheForTests(): void {
  catalogCache = null;
}

export async function resolvePrintProductSpec(
  format: PrintFormat,
  options?: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch },
): Promise<PrintProductSpec> {
  const env = options?.env || process.env;
  const sku = skuForFormat(format, env);
  try {
    const products = await loadCatalogProducts(options?.fetchImpl || fetch);
    const match = products.find((product) => product.manufacturingSku === sku);
    if (match?.specification?.cover_spec && match.specification.pages_spec) {
      return specFromCatalogProduct(match, format);
    }
  } catch {
    // Fall back to the catalog snapshot baked in for the default 8x8 SKUs.
  }
  return fallbackSpecForSku(sku, format);
}

export function interiorPageCountForStory(storyPages: number, spec: PrintProductSpec): number {
  const min = spec.pages.min_page_count;
  const step = spec.pages.page_count_mod || 2;
  if (storyPages >= min && storyPages % step === 0 && storyPages <= spec.pages.max_page_count) {
    return storyPages;
  }
  const withTitle = Math.max(0, storyPages) + 1;
  let count = Math.max(withTitle, min);
  const remainder = count % step;
  if (remainder !== 0) count += step - remainder;
  if (count > spec.pages.max_page_count) {
    throw new Error(`Print page count ${count} exceeds the ${spec.pages.max_page_count}-page maximum for ${spec.sku}`);
  }
  return count;
}

export function spineWidthPoints(pageCount: number, spec: PrintProductSpec): number {
  if (pageCount < spec.minPageCountForSpine) return 0;
  if (spec.cover.width_calculation_type === "CALCULATED_SOFTCOVER") {
    return Math.ceil((pageCount * 16) / spec.sheetsPerInch) * 72 / 16;
  }
  const ranges = spec.cover.per_pagecount_specs || [];
  const match = ranges.find((range) => pageCount >= range.from && pageCount <= range.to);
  if (!match) {
    throw new Error(`No spine width is published for ${spec.sku} at ${pageCount} pages`);
  }
  return match.spine_width;
}

export function interiorPageSize(spec: PrintProductSpec): { width: number; height: number } {
  return {
    width: spec.pages.post_trim_width + spec.pages.bleeds.outside + spec.pages.bleeds.inside,
    height: spec.pages.post_trim_height + spec.pages.bleeds.top + spec.pages.bleeds.bottom,
  };
}

export function coverPageSize(pageCount: number, spec: PrintProductSpec): { width: number; height: number; spine: number } {
  const spine = spineWidthPoints(pageCount, spec);
  return {
    spine,
    width: spec.cover.bleeds.left + spec.cover.post_trim_width + spine + spec.cover.post_trim_width + spec.cover.bleeds.right,
    height: spec.cover.bleeds.top + spec.cover.post_trim_height + spec.cover.bleeds.bottom,
  };
}
