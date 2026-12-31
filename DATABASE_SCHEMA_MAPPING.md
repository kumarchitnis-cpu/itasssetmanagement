# Database Schema Mapping

## Verification status

**Live schema not verified.** The read-only metadata request for the configured Supabase project was denied. Local migrations/generated types provide clues only and are not sufficient to enable invoice persistence. No schema changes or production data changes have been made.

## Evidence in the repository

The current client and migrations reference:

- `public.invoices`
- `public.vendors`
- `public.purchase_orders`
- `public.user_roles`
- `public.assets`
- `public.audit_logs`
- Private Storage bucket `invoices`

The generated `invoices` type includes invoice/PO identifiers, dates, `invoice_file_url`, `vendor_id`, vendor contact/address details, bank fields, aggregate item fields, subtotal/tax/tax percentage/total fields, approval and duplicate fields, asset fields, and `software_license_details` JSON.

The generated invoice type does **not** show dedicated invoice `vendor_gstin`, `currency`, `total_gst`, or a general-purpose invoice line-item column/table. GST components are represented as amounts/percentages; software-license line data is JSON. These observations are not claims about the live database.

## Required before implementing persistence

The license-only extraction endpoint does not access invoice rows or write invoice data. The browser downloads the selected file through the existing Supabase session; the backend verifies `user_roles` and sends the file to the existing extraction provider. Full invoice persistence/list/detail endpoints still require schema-only live metadata for the tables above, including columns/types/nullability/defaults, primary and foreign keys, unique constraints/indexes, RLS policies, and private bucket settings/policies. Do not provide row data or credentials.

If the live schema lacks a column required for the agreed behavior, stop and request explicit approval before any database migration. This project will not create replacement tables or alter the existing schema automatically.
