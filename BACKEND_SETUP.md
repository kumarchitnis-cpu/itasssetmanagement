# Backend Setup

This is the database-independent scaffold for the invoice API. Invoice operations intentionally return `503` until the live database schema, RLS authorization, and storage configuration are verified.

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

The health endpoint is `GET http://localhost:5000/health`. Invoice routes require a valid Supabase bearer token, but remain unavailable until schema verification is complete.
