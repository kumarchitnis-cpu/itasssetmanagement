# Backend Setup

This backend currently supports software-license extraction from an invoice file. It authenticates the Supabase token, checks the caller's admin/manager role, validates the file, and calls the existing Lovable AI Gateway provider. It does not write invoice or license records. Invoice upload, invoice persistence, list, and detail routes remain disabled until the live schema and policies are verified.

## Requirements

- Node.js LTS (20 or newer)
- npm
- Supabase project URL and server-only service-role credential for local runtime configuration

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

The health endpoint is `GET http://localhost:5000/health`. The extraction endpoint is `POST http://localhost:5000/api/invoices/extract` with a multipart `file` field and a valid admin/manager Supabase bearer token. Set `LOVABLE_API_KEY` to the existing provider credential to enable extraction.
