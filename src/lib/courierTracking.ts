/**
 * Courier integration registry.
 * Each courier exposes a tracking-URL builder and an optional tracking-number
 * pattern used to auto-detect the carrier from a pasted tracking number.
 */
export type Courier = {
  code: string;
  name: string;
  url: (tracking: string) => string;
  pattern?: RegExp;
};

export const COURIERS: Courier[] = [
  {
    code: "bluedart",
    name: "Blue Dart",
    url: (t) => `https://www.bluedart.com/web/guest/trackdartresult?trackFor=0&trackNo=${t}`,
    pattern: /^\d{11}$/,
  },
  {
    code: "delhivery",
    name: "Delhivery",
    url: (t) => `https://www.delhivery.com/track/package/${t}`,
    pattern: /^\d{12,14}$/,
  },
  {
    code: "dtdc",
    name: "DTDC",
    url: (t) => `https://www.dtdc.in/tracking.asp?strCnno=${t}`,
    pattern: /^[A-Z]\d{8}$/i,
  },
  {
    code: "fedex",
    name: "FedEx",
    url: (t) => `https://www.fedex.com/fedextrack/?trknbr=${t}`,
    pattern: /^\d{12}$|^\d{15}$/,
  },
  {
    code: "dhl",
    name: "DHL Express",
    url: (t) => `https://www.dhl.com/in-en/home/tracking.html?tracking-id=${t}`,
    pattern: /^\d{10}$/,
  },
  {
    code: "ups",
    name: "UPS",
    url: (t) => `https://www.ups.com/track?tracknum=${t}`,
    pattern: /^1Z[0-9A-Z]{16}$/i,
  },
  {
    code: "tnt",
    name: "TNT",
    url: (t) => `https://www.tnt.com/express/en_in/site/shipping-tools/tracking.html?searchType=con&cons=${t}`,
  },
  {
    code: "gati",
    name: "Gati",
    url: (t) => `https://www.gati.com/single-docket-tracking/?docket=${t}`,
  },
  {
    code: "safexpress",
    name: "Safexpress",
    url: (t) => `https://www.safexpress.com/Tracking.aspx?wb=${t}`,
  },
  {
    code: "indiapost",
    name: "India Post",
    url: (t) => `https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx?id=${t}`,
    pattern: /^[A-Z]{2}\d{9}[A-Z]{2}$/i,
  },
  {
    code: "aramex",
    name: "Aramex",
    url: (t) => `https://www.aramex.com/us/en/track/results?ShipmentNumber=${t}`,
  },
  {
    code: "other",
    name: "Other / Manual",
    url: (t) => `https://www.google.com/search?q=track+shipment+${encodeURIComponent(t)}`,
  },
];

export const courierByCode = (code?: string | null) =>
  COURIERS.find((c) => c.code === code);

/** Best-effort carrier detection from a tracking number. */
export function detectCourier(tracking: string): Courier | undefined {
  const t = tracking.trim();
  if (!t) return undefined;
  return COURIERS.find((c) => c.pattern?.test(t));
}

/** Resolve the public tracking URL for a shipment row. */
export function trackingUrlFor(s: {
  tracking_url?: string | null;
  courier_code?: string | null;
  tracking_number?: string | null;
}): string | null {
  if (s.tracking_url) return s.tracking_url;
  if (!s.tracking_number) return null;
  const c = courierByCode(s.courier_code) ?? detectCourier(s.tracking_number);
  return c ? c.url(s.tracking_number.trim()) : null;
}

export const SHIPMENT_STATUSES = [
  "created",
  "picked_up",
  "in_transit",
  "customs_hold",
  "out_for_delivery",
  "delivered",
  "exception",
  "returned",
  "cancelled",
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const statusLabel = (s?: string | null) =>
  (s || "created").replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

export const statusVariant = (
  s?: string | null,
): "default" | "secondary" | "destructive" | "outline" => {
  switch (s) {
    case "delivered":
      return "default";
    case "exception":
    case "returned":
    case "cancelled":
      return "destructive";
    case "customs_hold":
      return "outline";
    default:
      return "secondary";
  }
};

/** Days until ETA (negative = overdue). */
export const etaDays = (eta?: string | null) =>
  eta ? Math.ceil((new Date(eta).getTime() - Date.now()) / 86400000) : null;

export const CUSTOMS_STATUSES = [
  "not_applicable",
  "docs_pending",
  "filed",
  "under_assessment",
  "duty_payable",
  "cleared",
  "held",
];

export const DOC_TYPES = [
  "delivery_proof",
  "packing_list",
  "airway_bill",
  "commercial_invoice",
  "bill_of_entry",
  "customs_declaration",
  "certificate_of_origin",
  "other",
];

export const INCOTERMS = ["EXW", "FCA", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"];
