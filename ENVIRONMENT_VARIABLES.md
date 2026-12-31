# Environment Variables

Configure these only in the backend environment (local ignored `.env` or Render service settings). Never expose backend secrets through `VITE_*`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | No | HTTP port; defaults to `5000`. |
| `NODE_ENV` | No | `development`, `test`, or `production`; defaults to `development`. |
| `SUPABASE_URL` | Yes | Existing Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Existing project's public key, used with the caller's JWT so Storage and invoice reads follow existing RLS policies. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only key for verifying access tokens and checking roles. Never use it for caller-scoped invoice or Storage operations. |
| `FRONTEND_URL` | Yes | Comma-separated allowlist of frontend origins. |
| `MAX_FILE_SIZE_MB` | No | Initial upload cap; defaults to `15`. |
| `LOVABLE_API_KEY` | Required when extraction is enabled | Existing Lovable AI Gateway credential. Used only by the backend extraction endpoint. |

Use [backend/.env.example](./backend/.env.example) as the local template. It contains no real credentials.

## Frontend build variable

| Variable | Required for Node extraction | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes for invoice extraction | The actual absolute HTTP(S) origin of the deployed Render API (no path, query, fragment, username, or password). This URL is public, not a secret. The value in `.env.example` is a template-only placeholder and must never be used for deployment. |

Set it as a frontend build-time variable. For GitHub Pages, create a repository Actions **variable** named `VITE_API_BASE_URL` under **Settings → Secrets and variables → Actions → Variables** and enter the actual Render service origin. The workflow injects it into the Vite build and blocks deployment when it is absent, malformed, or the template placeholder; changing the variable requires a new Pages build/deployment. For local builds, set the actual URL in `.env.local`. The Vite template is [.env.example](./.env.example). Do not place service-role or Lovable API keys in Vite variables.
