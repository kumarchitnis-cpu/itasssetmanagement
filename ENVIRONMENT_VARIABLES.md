# Environment Variables

Configure these only in the backend environment (local ignored `.env` or Render service settings). Never expose backend secrets through `VITE_*`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP port; defaults to `5000`. |
| `NODE_ENV` | No | `development`, `test`, or `production`; defaults to `development`. |
| `SUPABASE_URL` | Yes | Existing Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key for backend Supabase access. |
| `FRONTEND_URL` | Yes | Comma-separated allowlist of frontend origins. |
| `MAX_FILE_SIZE_MB` | No | Initial upload cap; defaults to `15`. |
| `LOVABLE_API_KEY` | Required when extraction is enabled | Existing Lovable AI Gateway credential. Not used by the current scaffold. |

Use [backend/.env.example](./backend/.env.example) as the local template. It contains no real credentials.
