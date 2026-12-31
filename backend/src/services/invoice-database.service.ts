import { ApiError } from "../utils/response.js";

export function accessInvoiceDatabase(): never {
  throw new ApiError(
    503,
    "DATABASE_SCHEMA_UNVERIFIED",
    "Invoice database access is disabled until the live schema and policies are verified.",
  );
}
