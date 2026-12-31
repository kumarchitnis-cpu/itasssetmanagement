# Invoice Backend Testing

## Current scaffold tests

From `backend`:

```powershell
npm install
npm test
npm run build
```

The current automated tests cover health behavior, authentication and role gating, the schema-verification block for persistence routes, MIME/extension and file-signature validation, upload-size enforcement, mocked Lovable Gateway extraction results, provider retries, and timeout handling. The extraction endpoint does not write invoice records. No integration tests use production files or records.

## Required staging coverage before cutover

Use a staging Supabase project or a staging-only dataset. Do not run test uploads, inserts, or destructive tests against production. After schema verification, add tests for role authorization, PDF/image signatures, size limits, extraction results/timeouts/retries, duplicate behavior, storage errors, database errors, and existing invoice list/detail reads. Verify both new uploads and software-license re-extraction. Never include real invoice contents or secrets in test logs.
