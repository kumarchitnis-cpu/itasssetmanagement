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
| `LOVABLE_API_KEY` | Required when extraction is enabled | Existing Lovable AI Gateway credential. Used only by the backend extraction endpoint. |

Use [backend/.env.example](./backend/.env.example) as the local template. It contains no real credentials.

## Frontend build variable

| Variable | Required for Node extraction | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | Public base URL of the deployed Render API, for example `https://your-render-service.onrender.com`. This is a URL, not a secret. |

Set it as a frontend build-time variable (for GitHub Pages, a repository Actions variable). The Vite template is [.env.example](./.env.example). Do not place service-role or Lovable API keys in Vite variables.
