import type { RequestHandler } from "express";
import { ApiError } from "../utils/response.js";

const schemaVerificationRequired: RequestHandler = (_request, _response, next) => {
  next(new ApiError(
    503,
    "DATABASE_SCHEMA_UNVERIFIED",
    "Invoice operations are unavailable until the live schema, authorization policies, and storage configuration are verified.",
  ));
};

export const invoiceController = {
  upload: schemaVerificationRequired,
  extract: schemaVerificationRequired,
  list: schemaVerificationRequired,
  getById: schemaVerificationRequired,
};
