# Rollback Plan

No production deployment, database change, or frontend cutover has been made.

When a future cutover is approved:

1. Keep `supabase/functions/upload-invoice/index.ts` intact until the Node service has passed staging tests and production migration is approved.
2. Roll back the frontend API base URL/configuration to the existing Supabase Edge Function path if the Node service is unhealthy or invoice processing fails.
3. Keep the existing Supabase project, tables, records, storage objects, and asset workflows unchanged. Do not run schema rollback or data cleanup as part of application rollback.
4. Review correlated backend errors and Render health before retrying; do not resubmit an invoice unless duplicate status is checked.
5. Disable the backend route/cutover only after preserving audit evidence; do not delete uploaded files or invoice records as an automatic rollback action.

Render deployment must wait for explicit user approval.
