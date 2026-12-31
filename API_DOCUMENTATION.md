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
- `POST /api/invoices/extract` — multipart `file` field; extracts software license details using the existing Lovable AI Gateway provider and returns `{"software_license_details":[...]}`. It does not insert or update invoice records. The caller’s existing browser session downloads the selected invoice from private Storage and submits its bytes.
- `GET /api/invoices` — planned authorized, paginated list.
- `GET /api/invoices/:id` — planned authorized detail.

Upload, list, and detail routes remain disabled pending live schema verification.

The License menu uses this API when `VITE_API_BASE_URL` is configured; without it, the existing Edge Function path remains as a compatibility fallback.
