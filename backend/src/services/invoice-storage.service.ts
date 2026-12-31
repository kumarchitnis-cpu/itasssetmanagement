import { ApiError } from "../utils/response.js";

export function storeInvoiceFile(): never {
  throw new ApiError(
    503,
    "STORAGE_CONFIGURATION_UNVERIFIED",
    "Invoice storage is disabled until the live bucket and storage policies are verified.",
  );
}
