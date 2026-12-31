# Invoice Backend Migration: Inspection Report

## Existing architecture

- Frontend: Vite 5, React 18, TypeScript 5, React Router, and TanStack Query.
- Data/authentication: Supabase JavaScript v2. The browser client uses the public publishable key. `ProtectedRoute` relies on Supabase Auth; invoice routes are restricted in the frontend permissions matrix to admins and managers.
- Backend today: Supabase Edge Functions written for Deno, with schema and policy history in `supabase/migrations/`.
- Existing working-tree changes were present in `package.json`, `package-lock.json`, `supabase/config.toml`, and untracked Supabase migration/temp files. They were not modified for this task.

## Invoice upload workflow

1. `src/components/InvoiceUploadDialog.tsx` accepts a PDF up to 10 MB and sends it with the current Supabase access token to `/functions/v1/upload-invoice`.
2. `supabase/functions/upload-invoice/index.ts` validates the token with Supabase Auth and checks `user_roles` for `admin` or `manager`.
3. The Edge Function extracts invoice and seller, tax, bank, asset, and software-license fields; uploads the file to the `invoices` storage bucket; inserts an invoice; and returns `invoiceData`, `parsedData`, `assetData`, and a signed URL.
4. Existing side effects include optional asset creation, audit-log insertion, and warranty-lookup queuing. The frontend refreshes the invoice query and displays selected extraction results.
5. `src/pages/Licenses.tsx` separately calls the same Edge Function with `action=extract-software-license` to reprocess an existing invoice file.
6. Invoice listing, details, manual edits, and status changes currently access Supabase directly. They are not part of the requested upload execution cutover.

## Extraction provider

The current function uses the Lovable AI Gateway at `https://ai.gateway.lovable.dev/v1/chat/completions`, model `google/gemini-2.5-flash`, and the server-side `LOVABLE_API_KEY`. No replacement provider is proposed.

## Repository-derived schema evidence

Migrations and generated TypeScript types identify `public.invoices`, `public.vendors`, `public.purchase_orders`, `public.user_roles`, `public.assets`, and `public.audit_logs`, plus a private `invoices` storage bucket. Invoice type/migration fields include identifiers, invoice/PO numbers and dates, file path, status/approval/duplicate columns, vendor and bank details, totals and GST amounts/percentages, asset fields, and `software_license_details` JSON.

These local files are not authoritative for the live project. In particular, the generated invoice type does not include dedicated invoice `vendor_gstin`, `currency`, or per-line-item fields. The existing extraction stores aggregate description/HSN/quantity/unit price and software-license details, not a general invoice line-item array. Local migration history also shows uniqueness rules that must be checked against the deployed database.

## Database access limitation

A read-only Supabase metadata lookup for project `ogircmobvtbrrncarmpl` returned a permission error. No database rows were queried or changed. The live column definitions, constraints/indexes, RLS policies, storage bucket settings, and company/tenant context therefore remain unverified.

## Required backend changes and compatibility points

- A Node/Express service needs server-only credentials, access-token verification, restricted CORS, security headers, rate limiting, upload validation, request IDs, and structured errors.
- Existing invoice uploads continue to use the existing Edge Function. The License re-extraction frontend now downloads the selected invoice attachment from private Storage and sends its bytes to the Node API.
- Existing UI accepts PDF only and limits it to 10 MB; the proposed API requires PDF/image input and a 15 MB initial limit.
- Existing invoice upload may create assets and logs audit events. Any cutover must preserve intended behavior without changing asset workflows.
- The proposed API endpoints must not write invoices or storage objects until the actual schema, authorization rules, and private bucket configuration have been verified.

## Current implementation boundary

The backend scaffold now includes an authenticated, admin/manager-only software-license extraction endpoint. The frontend resolves the existing `invoice_file_url` storage key (including supported Supabase Storage URLs), downloads the file from the private `invoices` bucket, validates its size and PDF/PNG/JPEG type, and sends the file bytes to the Node API. The response includes invoice metadata and license items; the existing editable form is populated without writing invoice or license-table records. The existing form save remains the user's explicit action. Extraction now requires `VITE_API_BASE_URL`; it no longer sends the file-less legacy Edge Function request.

Invoice upload, invoice persistence, listing/detail endpoints, and production deployment remain disabled pending live schema/policy verification and explicit deployment approval. The original Edge Function remains untouched. Its current upload handler accepts PDFs only; new-image uploads have not been enabled because its behavior and the database/storage integration have not been changed.
