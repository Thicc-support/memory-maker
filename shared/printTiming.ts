// Verified against RPI Print API rates on 2026-12-23:
// standard productionDays 4, contiguous US minTransitDays 2, maxTransitDays 5.
// RPI also operates a facility in Eindhoven, so homepage copy does not claim every book is printed in the USA.
export const PRINT_PRODUCTION_BUSINESS_DAYS = 4;
export const PRINT_STANDARD_TRANSIT_DAYS = { min: 2, max: 5 } as const;

export const PRINT_TIMING_COPY =
  "After we approve a printed order, production usually takes about 4 business days. Standard shipping in the contiguous US then takes 2–5 days.";
