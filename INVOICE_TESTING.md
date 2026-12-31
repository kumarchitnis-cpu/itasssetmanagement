# Invoice Backend Testing

## Current scaffold tests

From `backend`:

```powershell
npm install
npm test
npm run build
```

The current automated tests cover health behavior, authentication and role gating, RLS-scoped invoice list/detail access, pagination validation, idempotent private Storage upload/replay, upload-to-extraction-to-insert mapping restricted to approved columns, vendor-aware duplicate preflight and global duplicate conflicts, duplicate cleanup, missing required extraction fields and cleanup, asset/audit/warranty side effects, MIME/extension and file-signature validation, upload-size enforcement, mocked Lovable Gateway extraction, provider retries, and timeout handling. API tests use mocks and do not access production files or records.

## Required staging coverage before cutover

Use a staging Supabase project or staging-only dataset. Do not run test uploads, inserts, or destructive tests against production. Current tests mock Storage, database, and provider responses; actual private-bucket policies, RLS behavior, historical invoice files, asset side effects, and newly uploaded files still require staging end-to-end verification after Render configuration. Never include real invoice contents or secrets in test logs.
