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

All invoice routes require `Authorization: Bearer <Supabase access token>`. The extraction endpoint additionally verifies the caller is an admin or manager.

- `POST /api/invoices/upload` — planned multipart upload (`file` field).
- `POST /api/invoices/extract` — multipart `file` field; accepts validated PDF, PNG, and JPEG bytes and extracts invoice metadata plus software license details using the existing Lovable AI Gateway provider. Returns `{"invoice_details":{...},"software_license_details":[...]}`. It does not insert or update invoice records. The authenticated frontend downloads the selected invoice object from the existing private `invoices` Storage bucket and submits its bytes.
- `GET /api/invoices` — planned authorized, paginated list.
- `GET /api/invoices/:id` — planned authorized detail.

Upload, list, and detail routes remain disabled pending live schema verification.

The License menu requires `VITE_API_BASE_URL` to use this API and reports a configuration error if it is unset. It does not fall back to the old Edge Function extraction request, which sent an invoice ID without the file bytes and caused the “Missing file” failure.
