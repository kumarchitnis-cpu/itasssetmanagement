import { createHash } from "node:crypto";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "../utils/logger.js";
import { ApiError } from "../utils/response.js";

export interface StoredInvoiceUpload {
  uploadId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  alreadyExisted: boolean;
}

export async function storeInvoiceFile(
  supabase: SupabaseClient,
  userId: string,
  idempotencyKey: string,
  file: Express.Multer.File,
): Promise<StoredInvoiceUpload> {
  const extension = path.extname(file.originalname).toLowerCase();
  const uploadId = createHash("sha256")
    .update(userId)
    .update("\0")
    .update(idempotencyKey)
    .digest("hex");
  const storageKey = `uploads/${userId}/${uploadId}${extension}`;
  const { error } = await supabase.storage
    .from("invoices")
    .upload(storageKey, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) {
    if (error.status === 409 || error.statusCode === "409") {
      try {
        const { data: existingFile, error: downloadError } = await supabase.storage
          .from("invoices")
          .download(storageKey);
        if (downloadError || !existingFile) {
          throw new ApiError(
            409,
            "DUPLICATE_SUBMISSION_UNVERIFIED",
            "This upload key already has a stored file that could not be verified. Check the invoice list before retrying.",
          );
        }

        const existingBuffer = Buffer.from(await existingFile.arrayBuffer());
        const existingHash = createHash("sha256").update(existingBuffer).digest("hex");
        const incomingHash = createHash("sha256").update(file.buffer).digest("hex");
        if (existingHash !== incomingHash) {
          throw new ApiError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This Idempotency-Key was already used for a different invoice file.",
          );
        }

        return {
          uploadId,
          storageKey,
          fileName: `invoice${extension}`,
          mimeType: file.mimetype,
          fileSize: file.size,
          alreadyExisted: true,
        };
      } catch (downloadError) {
        if (downloadError instanceof ApiError) throw downloadError;
        logger.error("invoice_storage_retry_verification_failed", {
          errorType: downloadError instanceof Error ? downloadError.name : "UnknownError",
        });
        throw new ApiError(
          503,
          "STORAGE_RETRY_VERIFICATION_FAILED",
          "The stored file could not be verified for a safe retry.",
        );
      }
    }
    logger.error("invoice_storage_upload_failed", {
      errorType: error.name,
      storageStatus: error.status,
      storageStatusCode: error.statusCode,
    });
    if (error.status === 403 || error.statusCode === "403") {
      throw new ApiError(
        403,
        "STORAGE_ACCESS_DENIED",
        "Your account is not permitted to upload files to invoice storage.",
      );
    }
    if (error.status === 404 || error.statusCode === "404") {
      throw new ApiError(
        503,
        "STORAGE_NOT_CONFIGURED",
        "The existing invoice storage bucket is unavailable.",
      );
    }
    if (error.status === 413 || error.statusCode === "413") {
      throw new ApiError(
        413,
        "FILE_TOO_LARGE",
        "Invoice storage rejected the file because it exceeds the supported size.",
      );
    }
    if (error.status === 429 || error.status === 503 || error.status === 500) {
      throw new ApiError(
        503,
        "STORAGE_TEMPORARILY_UNAVAILABLE",
        "Invoice storage is temporarily unavailable. Please retry with the same Idempotency-Key.",
      );
    }
    throw new ApiError(
      502,
      "STORAGE_UPLOAD_FAILED",
      "The invoice file could not be stored. Please retry with the same Idempotency-Key.",
    );
  }

  return {
    uploadId,
    storageKey,
    fileName: `invoice${extension}`,
    mimeType: file.mimetype,
    fileSize: file.size,
    alreadyExisted: false,
  };
}

export async function removeInvoiceFile(
  adminSupabase: SupabaseClient,
  userId: string,
  storageKey: string,
): Promise<void> {
  const [directory, ownerId, fileName, ...extraParts] = storageKey.split("/");
  if (
    directory !== "uploads"
    || ownerId !== userId
    || extraParts.length > 0
    || !/^[a-f0-9]{64}\.(pdf|jpg|jpeg|png|webp)$/.test(fileName ?? "")
  ) {
    throw new ApiError(500, "INVALID_CLEANUP_PATH", "The uploaded file could not be safely identified for cleanup.");
  }

  try {
    const { error } = await adminSupabase.storage.from("invoices").remove([storageKey]);
    if (error) {
      logger.error("invoice_storage_cleanup_failed", {
        errorType: error.name,
        storageStatus: error.status,
        storageStatusCode: error.statusCode,
      });
      throw new ApiError(503, "UPLOAD_CLEANUP_FAILED", "The invoice could not be saved and its uploaded file could not be removed.");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.error("invoice_storage_cleanup_failed", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    throw new ApiError(503, "UPLOAD_CLEANUP_FAILED", "The invoice could not be saved and its uploaded file could not be removed.");
  }
}
