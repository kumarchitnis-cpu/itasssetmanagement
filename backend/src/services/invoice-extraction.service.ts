import { ApiError } from "../utils/response.js";

export function extractInvoice(): never {
  throw new ApiError(
    503,
    "EXTRACTION_NOT_CONFIGURED",
    "Invoice extraction is not enabled in this scaffold.",
  );
}
