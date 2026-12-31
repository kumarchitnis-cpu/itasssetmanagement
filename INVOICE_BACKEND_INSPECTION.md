# Invoice Backend Migration: Phase 1 Inspection Report

## Scope and repository layout

Inspection covered the tracked application and backend files, invoice-related Supabase migrations/functions, and the existing generated database types. The repository has 405 tracked files. Its main areas are `src/` (React UI, components, pages, hooks, Supabase integration and utilities), `backend/src/` (Express API), `supabase/functions/` (Deno Edge Functions), `supabase/migrations/`, `public/`, and `.github/workflows/`, plus root-level setup and deployment documentation.

No live database records were queried or changed. This report separates repository evidence from unverified production state.

## Existing architecture and authentication

- Frontend: Vite 5.4.19, React 18.3.1, TypeScript 5.8.3, React Router 6, TanStack Query 5, and Supabase JS 2.58.
- Browser Supabase client: `src/integrations/supabase/client.ts` reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; it persists sessions and refreshes access tokens. No service-role key is used in the frontend.
- Authentication: `ProtectedRoute` redirects users without a Supabase session to `/auth`. Role lookup uses `user_roles`; the invoice UI and existing Edge Function restrict invoice processing to admins/managers.
- Existing invoice data operations: listing, detail, edits, status changes, and related invoice selections still use the browser Supabase client and existing RLS. Invoice references occur in the invoice pages/components and asset, purchase-order, vendor-payment, GRN, credit/debit note, vendor, and related-record workflows.
- Existing processing backend: `supabase/functions/upload-invoice/index.ts`, a Deno Edge Function. The independent backend scaffold is `backend/`, a Node >=22, Express 5, TypeScript service.

## Current invoice and license workflows

### New invoice upload

1. `src/components/InvoiceUploadDialog.tsx` accepts a PDF up to 10 MB (client-side MIME/size checks) and posts multipart field `file` to the existing `/functions/v1/upload-invoice` with the user's Supabase access token.
2. The Edge Function verifies the token through Supabase Auth, checks `user_roles` for admin/manager, and extracts invoice and software-license fields.
3. It uploads the source file to the private Storage bucket `invoices`, using a generated `invoice-{timestamp}.{extension}` object name. The object key is stored in `invoices.invoice_file_url`; a signed URL is returned for one hour.
4. It inserts the invoice and may create an asset, write audit-log entries, and queue a warranty lookup. If invoice insertion fails after Storage upload, it attempts to remove the uploaded object. These operations are not one database transaction; asset and audit side-effect failures may not fail the invoice operation.
5. The UI refreshes the invoice list and displays extraction/upload status. The License dialog can receive the returned data and populate an editable license form; saving the software license remains a separate user action.

### Existing-invoice extraction for Software Licenses

- The current `src/pages/Licenses.tsx` invoice selector reads `invoice_file_url`. `src/lib/invoiceStorage.ts` resolves a Storage key from a key or supported Supabase Storage URL and downloads it from the private `invoices` bucket using the signed-in user's Supabase client.
- The page checks the stored file size (15 MB maximum) and PDF/JPG/JPEG/PNG extension/MIME consistency, then posts the file bytes and Supabase bearer token to `POST /api/invoices/extract`. The extracted invoice and license details are used to prefill the existing editable form; this request does not create or update an invoice or license record.
- Newly uploaded invoices in the License dialog still use `InvoiceUploadDialog` and therefore the existing Edge Function. Existing-file re-extraction uses the Node API.
- The Edge Function also retains an `action=extract-software-license` path that resolves `invoice_id` to `invoice_file_url`, downloads the object, and updates `software_license_details`. The current existing-invoice frontend path no longer sends that file-less request.

## Extraction provider and file handling

- Existing provider: Lovable AI Gateway, `https://ai.gateway.lovable.dev/v1/chat/completions`, model `google/gemini-2.5-flash`, configured with server-side `LOVABLE_API_KEY`. No new provider is proposed.
- The Edge Function extraction covers invoice number/date, PO number, seller contact/address, item description/HSN/quantity/unit price, taxable amount, discounts/freight, GST/TDS, total, bank details, asset details, and software-license items.
- The Node extraction service uses the same gateway/model and returns `invoice_details` plus `software_license_details`, validated by Zod. It retries provider failures up to three attempts and uses a 60-second request timeout. It accepts PDF, JPEG, PNG, and WebP when extension, MIME type, and file signature agree; the current License UI sends PDF/PNG/JPG.
- The existing Edge upload is PDF-only, 10 MB, and checks request MIME/size. The Node extraction middleware also verifies file signatures and uses the configured 15 MB limit.
- Edge errors are returned as JSON, but some provider and operational errors are logged with details; extracted non-license invoice fields are logged. The Node API uses structured error responses, request IDs, and logs error types/codes rather than invoice contents.

## Repository-derived database and Storage schema

The generated `src/integrations/supabase/types.ts` and local migrations identify these invoice-related objects: `public.invoices`, `public.vendors`, `public.purchase_orders`, `public.user_roles`, `public.assets`, `public.audit_logs`, and the private Storage bucket `invoices`. The bucket migration explicitly sets `public = false`. The local migration adding `software_license_details` defines it as `JSONB NOT NULL DEFAULT '[]'`.

Generated `invoices` row fields (repository evidence, not live confirmation):

`approval_notes`, `approval_status`, `approved_at`, `approved_by`, `bank_account_number`, `bank_branch`, `bank_ifsc`, `bank_name`, `cgst_amount`, `cgst_pct`, `created_at`, `created_by`, `discount`, `due_date`, `duplicate_of_invoice_id`, `freight`, `hsn`, `id`, `igst_amount`, `igst_pct`, `invoice_date`, `invoice_file_url`, `invoice_number`, `item_description`, `make`, `model`, `po_id`, `po_number_text`, `quantity`, `round_off`, `serial_number`, `software_license_details`, `sgst_amount`, `sgst_pct`, `status`, `taxable_amount`, `tds_amount`, `tds_pct`, `total_amount`, `unit_price`, `updated_at`, `vendor_address_line1`, `vendor_address_line2`, `vendor_city`, `vendor_contact_email`, `vendor_contact_person`, `vendor_contact_phone`, `vendor_country`, `vendor_id`, `vendor_name`, `vendor_state`, `vendor_zip_code`.

Local migrations/types show `po_id` referencing purchase orders, `vendor_id` referencing vendors, and `duplicate_of_invoice_id` referencing another invoice. The generated `software_licenses` type has license, vendor and PO fields but no `invoice_id`; invoice-to-license import currently prefills the form rather than creating a direct invoice relation.

The local generated invoice type has no dedicated `vendor_gstin`, `currency`, or general line-item array. Existing extracted license details are JSON; invoice-level description, HSN, quantity, and unit price are aggregate fields. Any API mapping must use only confirmed existing columns and must not invent columns for unrepresented extracted data.

### Duplicate and authorization migration cautions

- The initial invoice migration declares `invoice_number` globally `UNIQUE NOT NULL`. A later migration adds a partial unique index on `(vendor_id, upper(btrim(invoice_number)))`; no tracked migration drops the original global uniqueness. The Edge Function checks case-insensitive invoice number by vendor and marks `duplicate_of_invoice_id`, but still attempts an insert. The owner-supplied schema snapshot also specifies global invoice-number uniqueness, which the backend uses for race-safe duplicate rejection; validate this behavior against the active project during staging.
- Local invoice RLS policy history changes over time. The later ownership migration replaces the admin/manager-wide policy with authenticated insert, owner-or-admin read/update, and admin-only delete policies, and includes a `created_by` backfill. The Edge Function separately permits admins/managers. These local migrations do not establish which policies are active in production; manager access to older invoice rows and Storage objects must be checked before cutover.
- No migration was applied during this inspection.

## Independent backend status

- `GET /health` is implemented and returns process status.
- The project owner later supplied a schema snapshot for project `wpbsthjuvjmqhqlapvcl` and explicitly authorized that target instead of the originally named `ogircmobvtbrrncarmpl`. The approved `public.invoices` snapshot has `id`, `po_id`, `invoice_number`, `invoice_date`, timestamps, `invoice_file_url`, `status`, `po_number_text`, `vendor_name`, `item_description`, `hsn`, `quantity`, `unit_price`, `total_amount`, bank fields, and `make`/`model`/`serial_number`. It has a global unique `invoice_number`, a PO foreign key, and `status` values `pending`, `processing`, and `processed`. The owner approved persisting only these existing columns; no schema changes are needed or made.
- `POST /api/invoices/upload` validates and stores the file, extracts it with the existing provider, requires an invoice number and ISO date, performs a caller-scoped case-insensitive duplicate lookup with vendor-name context, resolves an accessible PO by number, and inserts only approved columns. The global unique constraint remains authoritative; known failures clean up newly uploaded objects, while ambiguous insert outcomes retain files for safe retry.
- The upload workflow also preserves best-effort asset creation, minimal audit-log entries, and authenticated warranty-lookup queuing. Audit records omit invoice contents and license keys. Existing-file retries verify that the stored bytes match the idempotency key and return an accessible invoice row rather than inserting again.
- `POST /api/invoices/extract` is active behind bearer-token verification and admin/manager role authorization. Its optional response fields include vendor GSTIN, due date, currency, and line items, without mapping them to assumed database columns.
- `GET /api/invoices` and `GET /api/invoices/:id` query as the caller, preserving database RLS. The list endpoint is paginated; detail validates UUIDs. The service-role client is not used for invoice data queries.
- The backend uses `SUPABASE_SERVICE_ROLE_KEY` only server-side for token validation, role checks, and narrowly scoped cleanup of a newly created upload after a known failure. It uses `SUPABASE_PUBLISHABLE_KEY` with the user's JWT for Storage, invoice/PO/asset/audit operations, and invoice queries. Express middleware configures Helmet, exact-origin CORS, API rate limiting, request IDs, structured errors, upload validation, and environment validation.
- `render.yaml` points Render at `backend/`, configures `/health`, sets auto-deploy off, and declares server secrets as unsynchronized environment values. The GitHub Pages workflow requires `VITE_API_BASE_URL`; the configured URL is `https://itasssetmanagement.onrender.com`. A previous health check returned HTTP 503, so deployment/availability is not confirmed. No production deployment was performed.

## Required backend work and compatibility boundaries

1. Verify the effective invoice/PO RLS policies and private bucket settings/policies in staging. Supplied `policy_metadata` was blank, and local backend credentials are not configured; no live database request has been made.
2. The insert, PO lookup, invoice list/detail, and storage upload use the caller's JWT and publishable key. Only token/role verification and bounded cleanup of a newly generated upload path use the service-role client.
3. The invoice upload dialog now calls the Node API and displays upload/extraction progress. Do not publish the frontend cutover until the backend is deployed and staging-verified; the legacy Edge Function remains unchanged as a rollback path.
4. Preserve direct Supabase invoice edit/status workflows unless a separately approved scope changes them. The standalone extraction endpoint returns data only; the upload endpoint saves the invoice but does not save a software-license record.
5. The backend enforces up to 15 MB and PDF/JPEG/PNG/WebP. Production deployment and Pages publication remain unapproved and must be ordered backend-first.

## Verification and data-safety status

The approved schema snapshot is user-provided, not verified by a live database connection. Effective invoice/PO RLS and Storage policies remain unverified; policy metadata was blank and credentials were unavailable locally. Automated tests use mocks. No production invoice/asset records, database schema, or Supabase permissions were changed, and no production requests or deployment were made. Production deployment remains unapproved.
