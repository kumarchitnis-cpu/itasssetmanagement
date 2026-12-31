import type { RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { logger } from "../utils/logger.js";
import { ApiError } from "../utils/response.js";
import { extractInvoiceData } from "../services/invoice-extraction.service.js";
import {
  findInvoiceNumberMatch,
  findPurchaseOrderId,
  getInvoiceRecordByStorageKey,
  getInvoiceRecord,
  insertInvoiceRecord,
  listInvoiceRecords,
} from "../services/invoice-database.service.js";
import {
  createAssetFromInvoice,
  recordInvoiceUploadAudit,
} from "../services/invoice-side-effects.service.js";
import { removeInvoiceFile, storeInvoiceFile } from "../services/invoice-storage.service.js";

const idempotencyKeySchema = z.string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

const requiredInvoiceFieldsSchema = z.object({
  invoice_number: z.string().trim().min(1).max(100),
  invoice_date: z.string().trim().refine(isValidIsoDate),
});

function normalizedVendorName(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US")
    : "";
}

function normalizedInvoiceNumber(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFKC").trim().toLocaleUpperCase("en-US")
    : "";
}

export function createInvoiceController(apiKey: string, adminSupabase: SupabaseClient) {
  const upload: RequestHandler = async (request, response) => {
    const idempotencyKey = idempotencyKeySchema.safeParse(request.header("Idempotency-Key"));
    if (!idempotencyKey.success) {
      throw new ApiError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Provide an Idempotency-Key header between 8 and 128 safe characters.",
      );
    }
    if (!request.file) {
      throw new ApiError(400, "FILE_REQUIRED", "Attach one invoice file in the 'file' field.");
    }
    if (!request.userSupabase || !request.authUser) {
      throw new ApiError(401, "AUTHENTICATION_REQUIRED", "A valid bearer token is required.");
    }

    const storedFile = await storeInvoiceFile(
      request.userSupabase,
      request.authUser.id,
      idempotencyKey.data,
      request.file,
    );

    let stage = "retry_lookup";
    let invoiceRecord;
    let extraction;
    let existingInvoice;
    try {
      if (storedFile.alreadyExisted) {
        existingInvoice = await getInvoiceRecordByStorageKey(
          request.userSupabase,
          storedFile.storageKey,
        );
      }

      stage = "extraction";
      extraction = await extractInvoiceData(
        request.file.buffer,
        request.file.mimetype,
        apiKey,
      );

      const requiredFields = requiredInvoiceFieldsSchema.safeParse(extraction.invoice_details);
      if (!requiredFields.success) {
        throw new ApiError(
          422,
          "INCOMPLETE_INVOICE_EXTRACTION",
          "The invoice number or valid invoice date could not be extracted. Review the document and retry.",
        );
      }

      if (existingInvoice) {
        if (
          normalizedInvoiceNumber(existingInvoice.invoice_number) !== normalizedInvoiceNumber(requiredFields.data.invoice_number)
          || existingInvoice.invoice_date !== requiredFields.data.invoice_date
        ) {
          throw new ApiError(
            409,
            "IDEMPOTENCY_REPLAY_MISMATCH",
            "The stored invoice already has a saved record with different extracted identifiers.",
          );
        }
        invoiceRecord = existingInvoice;
      } else {
        stage = "duplicate_check";
        const duplicate = await findInvoiceNumberMatch(
          request.userSupabase,
          requiredFields.data.invoice_number,
        );
        if (duplicate) {
          const sameVendor = normalizedVendorName(duplicate.vendor_name)
            && normalizedVendorName(duplicate.vendor_name) === normalizedVendorName(extraction.invoice_details.vendor_name);
          throw new ApiError(
            409,
            sameVendor ? "DUPLICATE_INVOICE" : "INVOICE_NUMBER_CONFLICT",
            sameVendor
              ? "An invoice with this vendor and invoice number already exists."
              : "This invoice number is already in use under the existing global uniqueness constraint.",
          );
        }

        stage = "purchase_order_lookup";
        const poId = await findPurchaseOrderId(
          request.userSupabase,
          extraction.invoice_details.po_number,
        );

        stage = "database_insert";
        invoiceRecord = await insertInvoiceRecord(
          request.userSupabase,
          storedFile.storageKey,
          {
            ...extraction.invoice_details,
            ...requiredFields.data,
          },
          poId,
        );
      }
    } catch (error) {
      logger.error("invoice_upload_processing_failed", {
        requestId: request.requestId,
        stage,
        errorType: error instanceof Error ? error.name : "UnknownError",
        errorCode: error instanceof ApiError ? error.code : "INVOICE_PROCESSING_FAILED",
      });
      if (
        storedFile.alreadyExisted
        || (error instanceof ApiError && error.code === "INVOICE_INSERT_UNCONFIRMED")
      ) {
        throw error;
      }
      await removeInvoiceFile(adminSupabase, request.authUser.id, storedFile.storageKey);
      throw error;
    }

    const parsedData = {
      ...extraction.invoice_details,
      software_licenses: extraction.software_license_details,
    };
    const uploadResponse = {
      uploadId: storedFile.uploadId,
      storageKey: storedFile.storageKey,
      fileName: storedFile.fileName,
      mimeType: storedFile.mimeType,
      fileSize: storedFile.fileSize,
    };
    let assetData: Record<string, unknown> | null = null;
    let warnings: string[] = [];
    if (!existingInvoice) {
      await recordInvoiceUploadAudit(
        request.userSupabase,
        request.authUser.id,
        invoiceRecord.id,
        storedFile.fileSize,
        extraction.software_license_details.length,
        request.requestId,
      );
      const assetResult = await createAssetFromInvoice(
        request.userSupabase,
        invoiceRecord.id,
        request.authUser.id,
        extraction.invoice_details,
        request.requestId,
      );
      assetData = assetResult.assetData;
      if (assetResult.warning) warnings = [assetResult.warning];
    }
    response.status(existingInvoice ? 200 : 201).json({
      success: true,
      data: {
        ...uploadResponse,
        assetData,
        warnings,
        invoiceData: {
          ...invoiceRecord,
          software_license_details: extraction.software_license_details,
        },
        parsedData,
      },
    });
  };

  const extract: RequestHandler = async (request, response) => {
    if (!request.file) {
      throw new ApiError(400, "FILE_REQUIRED", "Attach one invoice file in the 'file' field.");
    }

    try {
      const extraction = await extractInvoiceData(
        request.file.buffer,
        request.file.mimetype,
        apiKey,
      );
      response.status(200).json(extraction);
    } catch (error) {
      logger.error("invoice_extraction_failed", {
        requestId: request.requestId,
        errorType: error instanceof Error ? error.name : "UnknownError",
        errorCode: error instanceof ApiError ? error.code : "EXTRACTION_FAILED",
      });
      throw error;
    }
  };

  const list: RequestHandler = async (request, response) => {
    const query = listQuerySchema.safeParse(request.query);
    if (!query.success) {
      throw new ApiError(400, "INVALID_PAGINATION", "Use a positive page and a limit between 1 and 100.");
    }
    if (!request.userSupabase) {
      throw new ApiError(401, "AUTHENTICATION_REQUIRED", "A valid bearer token is required.");
    }

    const result = await listInvoiceRecords(request.userSupabase, query.data.page, query.data.limit);
    response.status(200).json({ success: true, data: result });
  };

  const getById: RequestHandler = async (request, response) => {
    const invoiceId = z.string().uuid().safeParse(request.params.id);
    if (!invoiceId.success) {
      throw new ApiError(400, "INVALID_INVOICE_ID", "The invoice ID must be a valid UUID.");
    }
    if (!request.userSupabase) {
      throw new ApiError(401, "AUTHENTICATION_REQUIRED", "A valid bearer token is required.");
    }

    const invoice = await getInvoiceRecord(request.userSupabase, invoiceId.data);
    if (!invoice) {
      throw new ApiError(404, "INVOICE_NOT_FOUND", "The invoice was not found or is not accessible.");
    }
    response.status(200).json({ success: true, data: invoice });
  };

  return {
    upload,
    extract,
    list,
    getById,
  };
}
