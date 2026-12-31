import type { RequestHandler } from "express";
import { logger } from "../utils/logger.js";
import { ApiError } from "../utils/response.js";
import { extractInvoiceData } from "../services/invoice-extraction.service.js";

export function createInvoiceController(apiKey: string) {
  const schemaVerificationRequired: RequestHandler = (_request, _response, next) => {
    next(new ApiError(
      503,
      "DATABASE_SCHEMA_UNVERIFIED",
      "Invoice operations are unavailable until the live schema, authorization policies, and storage configuration are verified.",
    ));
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

  return {
    upload: schemaVerificationRequired,
    extract,
    list: schemaVerificationRequired,
    getById: schemaVerificationRequired,
  };
}
