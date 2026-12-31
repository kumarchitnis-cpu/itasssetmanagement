import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { InvoiceDetails } from "./invoice-extraction.service.js";
import { logger } from "../utils/logger.js";

export interface InvoiceAssetResult {
  assetData: Record<string, unknown> | null;
  warning?: string;
}

async function insertAuditLog(
  supabase: SupabaseClient,
  userId: string,
  action: string,
  tableName: string,
  recordId: string,
  newData: Record<string, string | number>,
  requestId?: string,
): Promise<void> {
  try {
    const { error } = await supabase.from("audit_logs").insert({
      user_id: userId,
      action,
      table_name: tableName,
      record_id: recordId,
      new_data: newData,
    });
    if (error) {
      logger.warn("invoice_audit_log_failed", {
        requestId,
        action,
        databaseErrorCode: error.code,
      });
    }
  } catch (error) {
    logger.warn("invoice_audit_log_failed", {
      requestId,
      action,
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

export async function createAssetFromInvoice(
  supabase: SupabaseClient,
  invoiceId: string,
  userId: string,
  invoiceDetails: InvoiceDetails,
  requestId?: string,
): Promise<InvoiceAssetResult> {
  const make = invoiceDetails.make?.trim() || null;
  const model = invoiceDetails.model?.trim() || null;
  const serialNumber = invoiceDetails.serial_number?.trim() || null;
  if (!make && !model && !serialNumber) return { assetData: null };

  const assetData = {
    id: randomUUID(),
    invoice_id: invoiceId,
    make,
    model,
    serial_number: serialNumber,
    status: "Active",
    warranty_lookup_status: "pending",
  };

  try {
    const { error } = await supabase.from("assets").insert(assetData);
    if (error) {
      logger.error("invoice_asset_auto_create_failed", {
        requestId,
        databaseErrorCode: error.code,
      });
      return {
        assetData: null,
        warning: "Asset details were extracted, but the asset record could not be created.",
      };
    }
  } catch (error) {
    logger.error("invoice_asset_auto_create_status_unknown", {
      requestId,
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      assetData: null,
      warning: "Asset creation could not be confirmed. Check the asset list before retrying.",
    };
  }

  await insertAuditLog(
    supabase,
    userId,
    "asset_auto_create",
    "assets",
    assetData.id,
    { source: "invoice_upload", invoice_id: invoiceId },
    requestId,
  );

  if (make && serialNumber) {
    void supabase.functions.invoke("warranty-lookup", {
      body: {
        asset_id: assetData.id,
        make,
        serial_number: serialNumber,
      },
    }).then(({ error }) => {
      if (error) {
        logger.warn("invoice_warranty_lookup_queue_failed", {
          requestId,
          errorType: error.name,
        });
      }
    }).catch((error: unknown) => {
      logger.warn("invoice_warranty_lookup_queue_failed", {
        requestId,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    });
  }

  return { assetData };
}

export async function recordInvoiceUploadAudit(
  supabase: SupabaseClient,
  userId: string,
  invoiceId: string,
  fileSize: number,
  licenseCount: number,
  requestId?: string,
): Promise<void> {
  await insertAuditLog(
    supabase,
    userId,
    "invoice_upload",
    "invoices",
    invoiceId,
    {
      source: "node_invoice_api",
      file_size: fileSize,
      extracted_license_count: licenseCount,
    },
    requestId,
  );
}
