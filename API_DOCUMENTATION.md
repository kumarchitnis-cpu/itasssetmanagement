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

All invoice routes require `Authorization: Bearer <Supabase access token>`. The current scaffold authenticates the token but deliberately returns `503 DATABASE_SCHEMA_UNVERIFIED` after authentication; no invoice or storage operations are enabled.

- `POST /api/invoices/upload` — planned multipart upload (`file` field).
- `POST /api/invoices/extract` — planned extraction/persistence workflow.
- `GET /api/invoices` — planned authorized, paginated list.
- `GET /api/invoices/:id` — planned authorized detail.

The API contract and response fields must be finalized against the live schema before frontend cutover.
