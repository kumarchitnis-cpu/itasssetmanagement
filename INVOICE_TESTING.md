# Invoice Backend Testing

## Current scaffold tests

From `backend`:

```powershell
npm install
npm test
npm run build
```

The current automated tests cover health behavior, authentication and role gating, the schema-verification block for persistence routes, MIME/extension and file-signature validation for PDF/PNG/JPEG, upload-size enforcement, storage-key resolution and missing-object errors, mocked Lovable Gateway invoice/license extraction results, provider retries, and timeout handling. The extraction endpoint does not write invoice records. No integration tests use production files or records.

## Required staging coverage before cutover

Use a staging Supabase project or a staging-only dataset. Do not run test uploads, inserts, or destructive tests against production. The browser download path and extraction endpoint are unit-tested with fake storage/provider responses; actual historical and newly uploaded invoice files still require staging end-to-end verification after Render configuration. The existing Edge upload flow currently accepts PDF only. Never include real invoice contents or secrets in test logs.
