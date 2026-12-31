# Invoice API

Base URL: the deployed backend origin. Production deployment has not been performed.

Every request gets an `X-Request-ID` response header. Errors use:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "requestId": "..."
  }
}
```

## `GET /health`

Unauthenticated process-availability check. Returns `200` with `{"status":"ok"}`.

## Invoice routes

All invoice routes require `Authorization: Bearer <Supabase access token>` and an admin/manager role. Invoice inserts, purchase-order lookup, invoice reads, and Storage uploads are made with the caller's token and publishable key, so existing database/Storage RLS policies remain in force. The service-role client is used only for token/role verification and narrowly scoped cleanup of a newly uploaded object after a known processing failure.

- `POST /api/invoices/upload` — multipart `file` field, up to 15 MB. Accepts PDF, JPEG, PNG, and WebP with matching extension, MIME type, and file signature. Requires an `Idempotency-Key` header (8-128 safe characters). The API derives a stable upload ID from the authenticated user and key, stores the object under `uploads/<user-id>/` in the existing private `invoices` bucket with overwrite disabled, extracts it using the existing Lovable AI Gateway, and inserts one invoice row using only the approved existing columns. A valid invoice number and ISO invoice date are required; missing values return `422 INCOMPLETE_INVOICE_EXTRACTION`. The response contains `uploadId`, `storageKey`, `invoiceData`, `parsedData`, `assetData`, and any non-fatal `warnings`. Replaying the same bytes with the same key and extension verifies the stored object; if its invoice row is visible under RLS, the API returns it with `200` instead of inserting again. Reusing that key/extension for different bytes returns `409 IDEMPOTENCY_KEY_REUSED`. Case-insensitive duplicate lookup compares vendor names when available; the supplied schema has no company discriminator or `vendor_id` and globally uniquifies invoice numbers, so a number collision across vendors returns `409 INVOICE_NUMBER_CONFLICT`, and a same-vendor duplicate returns `409 DUPLICATE_INVOICE`. It never upserts or overwrites invoice rows. Known extraction/insert failures clean up newly uploaded objects; ambiguous insert outcomes retain the object so a retry can safely check for the saved row.
- `POST /api/invoices/extract` — multipart `file` field; accepts the same validated formats and extracts invoice metadata plus software license details using the existing Lovable AI Gateway provider. `invoice_details` supports invoice number, vendor, vendor GSTIN, invoice/due dates, PO number, item descriptions, HSN/SAC, quantity, unit price, subtotal/taxable amount, GST amounts, total GST, grand total, currency, bank details, and asset identifiers, plus optional line items. Missing fields are omitted; this extraction response does not imply those fields exist as database columns. Returns `{"invoice_details":{...},"software_license_details":[...]}` and does not insert or update invoice records.
- `GET /api/invoices?page=1&limit=25` — paginated invoice list; `page` must be positive and `limit` is 1-100. Returns invoice rows visible to the caller under existing RLS plus total/page metadata.
- `GET /api/invoices/:id` — returns one invoice visible to the caller under existing RLS; inaccessible or missing records return `404 INVOICE_NOT_FOUND`.

The approved invoice mapping is limited to `id`, `po_id`, `invoice_number`, `invoice_date`, `invoice_file_url`, `status`, `po_number_text`, `vendor_name`, `item_description`, `hsn`, `quantity`, `unit_price`, `total_amount`, bank fields, and `make`/`model`/`serial_number`. The extracted GST, due-date, vendor-GSTIN, currency, and license details are returned to the caller but are not persisted because those columns are absent from the supplied schema snapshot. `po_id` is set only when the matching PO is visible to the caller; its text reference is retained either way.

The `/health` endpoint is unauthenticated and reports process availability only; it does not verify Supabase connectivity. The backend has not been deployed. Live Storage/database behavior and effective RLS policies still need staging verification.

The License menu uses `VITE_API_BASE_URL` for extraction of already stored invoice files. The invoice upload dialog now uses the same API base URL for upload, extraction, and persistence; the legacy Edge Function remains unchanged and is not used by that dialog.
