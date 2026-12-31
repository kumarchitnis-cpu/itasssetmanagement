# Invoice Backend Testing

## Current scaffold tests

From `backend`:

```powershell
npm install
npm test
npm run build
```

The current automated tests cover health behavior, authentication gating, the schema-verification block, MIME/extension and file-signature validation, and configured upload-size enforcement. Invoice processing tests are not enabled because there is no verified schema/storage contract; the placeholder `503` responses prevent test traffic from touching production data.

## Required staging coverage before cutover

Use a staging Supabase project or a staging-only dataset. Do not run test uploads, inserts, or destructive tests against production. After schema verification, add tests for role authorization, PDF/image signatures, size limits, extraction results/timeouts/retries, duplicate behavior, storage errors, database errors, and existing invoice list/detail reads. Verify both new uploads and software-license re-extraction. Never include real invoice contents or secrets in test logs.
