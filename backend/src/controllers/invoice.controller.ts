import type { RequestHandler } from "express";
import { ApiError } from "../utils/response.js";
import { extractInvoiceSoftwareLicenses } from "../services/invoice-extraction.service.js";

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

    const softwareLicenseDetails = await extractInvoiceSoftwareLicenses(
      request.file.buffer,
      request.file.mimetype,
      apiKey,
    );
    response.status(200).json({ software_license_details: softwareLicenseDetails });
  };

  return {
    upload: schemaVerificationRequired,
    extract,
    list: schemaVerificationRequired,
    getById: schemaVerificationRequired,
  };
}
