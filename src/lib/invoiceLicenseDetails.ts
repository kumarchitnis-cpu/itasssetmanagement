import { z } from "zod";

const invoiceLicenseDetailSchema = z.object({
  product_name: z.string(),
  publisher: z.string().nullable().optional(),
  license_key: z.string().nullable().optional(),
  license_type: z.string().nullable().optional(),
  seats_total: z.number().nullable().optional(),
  start_date: z.string().nullable().optional(),
  expiry_date: z.string().nullable().optional(),
  support_term: z.string().nullable().optional(),
  cost: z.number().nullable().optional(),
}).passthrough();

export type InvoiceLicenseDetail = z.infer<typeof invoiceLicenseDetailSchema>;

export function normalizeInvoiceLicenseDetails(value: unknown): InvoiceLicenseDetail[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const result = invoiceLicenseDetailSchema.safeParse(item);
    return result.success ? [result.data] : [];
  });
}

export function getInvoiceLicenseDetails(
  invoiceId: string,
  storedDetails: unknown,
  fetched: { invoiceId: string; items: unknown[] } | null,
): InvoiceLicenseDetail[] {
  if (fetched?.invoiceId === invoiceId) {
    return normalizeInvoiceLicenseDetails(fetched.items);
  }
  return normalizeInvoiceLicenseDetails(storedDetails);
}
