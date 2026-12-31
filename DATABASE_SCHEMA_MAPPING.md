# Database Schema Mapping

## Schema evidence and scope

The project owner supplied a schema snapshot for target project `wpbsthjuvjmqhqlapvcl` and approved persistence limited to the columns in that snapshot. This explicitly supersedes the original target reference `ogircmobvtbrrncarmpl`; deployment configuration must still be supplied outside source code. No database schema or production records have been changed.

The approved `public.invoices` columns are `id`, `po_id`, `invoice_number`, `invoice_date`, `created_at`, `updated_at`, `invoice_file_url`, `status`, `po_number_text`, `vendor_name`, `item_description`, `hsn`, `quantity`, `unit_price`, `total_amount`, `bank_name`, `bank_account_number`, `bank_ifsc`, `bank_branch`, `make`, `model`, and `serial_number`. The supplied schema has a global unique constraint on `invoice_number`, `po_id` references `purchase_orders`, and `status` permits `pending`, `processing`, or `processed`.

Repository-generated types and local migrations describe a wider/different invoice shape; they are not used to add unapproved columns. The supplied schema has no `vendor_id`, vendor contact/address columns, GST/tax fields, `due_date`, approval or duplicate-reference fields, `created_by`, or `software_license_details` JSON. Extracted values for those fields remain response-only. No replacement tables or schema changes are introduced.

## Approved backend mapping

| Extracted/supplied value | Existing column | Behavior |
| --- | --- | --- |
| generated UUID | `id` | Included in the insert so the response can identify the row without requesting a row representation. |
| PO number | `po_number_text` | Kept even when there is no visible matching PO. |
| matching visible PO | `po_id` | Set only after caller-scoped lookup in `purchase_orders`. |
| invoice number/date | `invoice_number`, `invoice_date` | Required; invalid/missing values reject persistence. |
| private Storage object key | `invoice_file_url` | Stored as the existing object-key reference. |
| completion state | `status` | Set to the schema-approved value `processed`. |
| vendor/item/HSN/quantity/unit price/total | matching columns | Persisted only when extracted. |
| bank and asset identifiers | matching columns | Persisted only when extracted. |
| GST, due date, vendor GSTIN, currency, software-license details | none in supplied schema | Returned as extraction data only; never written to nonexistent columns. |

Duplicate preflight uses the caller-scoped invoice rows and compares case-insensitive invoice numbers, matching vendor names where available. The supplied schema has no company discriminator or `vendor_id` column and globally uniquifies invoice numbers, so company-scoped duplicates or same-number invoices from distinct vendors cannot be represented. The backend returns a conflict rather than changing this rule. The insert uses the caller-scoped client, does not call `upsert`, and relies on the existing unique constraint for race-safe exact duplicate prevention. The insert omits `.select()` so it does not require a SELECT policy just to return the inserted record.

## RLS and verification limits

Effective invoice, purchase-order, and Storage policies were not supplied (`policy_metadata` was blank), and local backend credentials are not configured. The API runs data operations through the user's JWT and therefore does not bypass RLS; policy-denied inserts/reads return errors rather than using service-role access. Staging verification is required before deployment. No live database request or production data change has been made.

The backend uses the server-only service-role client for authentication/role verification and to remove only the authenticated user's newly generated upload path after a known failure. It does not use that client to insert or read invoice rows.
