import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { logger } from "../utils/logger.js";
import { ApiError } from "../utils/response.js";
import type { InvoiceDetails } from "./invoice-extraction.service.js";

export interface PersistableInvoiceDetails extends Omit<InvoiceDetails, "invoice_number" | "invoice_date"> {
  invoice_number: string;
  invoice_date: string;
}

function queryFailed(operation: string, code?: string): ApiError {
  logger.error("invoice_query_failed", {
    operation,
    databaseErrorCode: code,
  });

  if (code === "42501") {
    return new ApiError(403, "INVOICE_ACCESS_DENIED", "You do not have permission to access these invoice records.");
  }

  return new ApiError(503, "INVOICE_DATABASE_UNAVAILABLE", "Invoice records are temporarily unavailable.");
}

export async function listInvoiceRecords(
  supabase: SupabaseClient,
  page: number,
  limit: number,
) {
  const firstRow = (page - 1) * limit;
  const { data, error, count } = await supabase
    .from("invoices")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(firstRow, firstRow + limit - 1);

  if (error) throw queryFailed("list", error.code);

  const total = count ?? 0;
  return {
    invoices: data ?? [],
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getInvoiceRecord(supabase: SupabaseClient, invoiceId: string) {
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .maybeSingle();

  if (error) throw queryFailed("detail", error.code);
  return data;
}

export async function getInvoiceRecordByStorageKey(supabase: SupabaseClient, storageKey: string) {
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("invoice_file_url", storageKey)
    .maybeSingle();

  if (error) throw queryFailed("storage_key_lookup", error.code);
  return data;
}

export async function findInvoiceNumberMatch(
  supabase: SupabaseClient,
  invoiceNumber: string,
) {
  const escapedInvoiceNumber = invoiceNumber.replace(/[\\%_]/g, "\\$&");
  const { data, error } = await supabase
    .from("invoices")
    .select("id, invoice_number, vendor_name")
    .ilike("invoice_number", escapedInvoiceNumber)
    .limit(1)
    .maybeSingle();

  if (error) throw queryFailed("duplicate_check", error.code);
  return data;
}

export async function findPurchaseOrderId(supabase: SupabaseClient, poNumber?: string | null) {
  const normalizedPoNumber = poNumber?.trim();
  if (!normalizedPoNumber) return null;

  const { data, error } = await supabase
    .from("purchase_orders")
    .select("id")
    .eq("po_number", normalizedPoNumber)
    .maybeSingle();

  if (error) throw queryFailed("purchase_order_lookup", error.code);
  return data?.id ?? null;
}

export async function insertInvoiceRecord(
  supabase: SupabaseClient,
  storageKey: string,
  invoiceDetails: PersistableInvoiceDetails,
  poId: string | null,
) {
  const lineItems = invoiceDetails.line_items ?? [];
  const lineItemQuantities = lineItems
    .map((item) => item.quantity)
    .filter((quantity): quantity is number => typeof quantity === "number");
  const lineItemHsnCodes = [...new Set(lineItems
    .map((item) => item.hsn_sac_code?.trim())
    .filter((hsn): hsn is string => Boolean(hsn)))];
  const itemDescription = invoiceDetails.item_description?.trim()
    || lineItems.map((item) => item.description?.trim()).filter(Boolean).join("; ")
    || null;
  const row = {
    id: randomUUID(),
    po_id: poId,
    invoice_number: invoiceDetails.invoice_number.trim(),
    invoice_date: invoiceDetails.invoice_date,
    invoice_file_url: storageKey,
    status: "processed",
    po_number_text: invoiceDetails.po_number?.trim() || null,
    vendor_name: invoiceDetails.vendor_name?.trim() || null,
    item_description: itemDescription,
    hsn: invoiceDetails.hsn?.trim() || lineItemHsnCodes.join(", ") || null,
    quantity: invoiceDetails.quantity ?? (
      lineItemQuantities.length > 0
        ? lineItemQuantities.reduce((total, quantity) => total + quantity, 0)
        : null
    ),
    unit_price: invoiceDetails.unit_price ?? (
      lineItems.length === 1 ? lineItems[0]?.unit_price ?? null : null
    ),
    total_amount: invoiceDetails.total_amount ?? null,
    bank_name: invoiceDetails.bank_name?.trim() || null,
    bank_account_number: invoiceDetails.bank_account_number?.trim() || null,
    bank_ifsc: invoiceDetails.bank_ifsc?.trim() || null,
    bank_branch: invoiceDetails.bank_branch?.trim() || null,
    make: invoiceDetails.make?.trim() || null,
    model: invoiceDetails.model?.trim() || null,
    serial_number: invoiceDetails.serial_number?.trim() || null,
  };

  let insertError: { code: string } | null = null;
  try {
    const result = await supabase.from("invoices").insert(row);
    insertError = result.error;
  } catch (error) {
    logger.error("invoice_insert_status_unknown", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    throw new ApiError(
      503,
      "INVOICE_INSERT_UNCONFIRMED",
      "The invoice save result could not be confirmed. The uploaded file was retained to avoid breaking a possible invoice record.",
    );
  }

  if (insertError) {
    logger.error("invoice_insert_failed", {
      databaseErrorCode: insertError.code,
    });
    if (insertError.code === "23505") {
      throw new ApiError(409, "DUPLICATE_INVOICE", "An invoice with this invoice number already exists.");
    }
    if (insertError.code === "42501") {
      throw new ApiError(403, "INVOICE_ACCESS_DENIED", "You do not have permission to save this invoice.");
    }
    if (insertError.code === "23503") {
      throw new ApiError(422, "INVALID_PURCHASE_ORDER_REFERENCE", "The purchase order reference is no longer valid.");
    }
    if (insertError.code === "23502" || insertError.code === "23514") {
      throw new ApiError(422, "INVOICE_CONSTRAINT_VIOLATION", "The extracted invoice data does not satisfy the existing invoice requirements.");
    }
    throw new ApiError(503, "INVOICE_DATABASE_UNAVAILABLE", "The invoice could not be saved right now.");
  }

  return row;
}
