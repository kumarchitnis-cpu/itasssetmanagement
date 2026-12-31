# Backend Setup

This backend authenticates the Supabase token, checks the caller's admin/manager role, validates invoice files, and calls the existing Lovable AI Gateway provider. `POST /api/invoices/upload` stores the original file, extracts and validates invoice data, inserts a row using only the owner-approved columns, and preserves the existing best-effort asset, audit, and warranty-lookup side effects. Invoice/license extraction details without corresponding invoice columns are returned but not persisted. List/detail use the caller's RLS-scoped client.

## Requirements

- Node.js 22 LTS or newer
- npm
- Supabase project URL, publishable key, and server-only service-role credential for local runtime configuration

## Local setup

```powershell
Set-Location backend
npm install
Copy-Item .env.example .env
```

Fill `.env` locally; never commit it. `SUPABASE_SERVICE_ROLE_KEY` and `LOVABLE_API_KEY` must never be placed in Vite variables or frontend code.

```powershell
npm test
npm run build
npm start
```

The health endpoint is `GET http://localhost:5000/health`. Invoice API routes require an admin/manager Supabase bearer token. Upload uses `POST http://localhost:5000/api/invoices/upload` with a multipart `file` field and an `Idempotency-Key` header; it extracts and inserts the invoice. Invoice number and valid invoice date are required. Duplicate invoice numbers return `409`; verified retries using the same key and identical file return the existing record. Extraction-only requests use `POST http://localhost:5000/api/invoices/extract`. Set `LOVABLE_API_KEY` to the existing provider credential to enable extraction. The API has not been deployed; verify effective RLS and Storage policies in staging first.
