# Render Deployment

Production deployment is not authorized or performed. Invoice upload now extracts and inserts using the owner-approved reduced schema mapping; invoice list/detail remain caller-RLS-scoped. Effective RLS and Storage policies, credentials, and staging behavior remain unverified. A root [render.yaml](./render.yaml) Blueprint describes the backend service and prompts for its server-only secrets; creating the Blueprint in Render is a separate, user-approved deployment action.

After staging tests are complete and deployment is explicitly approved:

- **Root directory:** `backend`
- **Runtime:** Node.js 22 LTS or newer
- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/health`

Configure the backend variables documented in [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) in Render's service settings. `FRONTEND_URL` must be the frontend origin `https://kumarchitnis-cpu.github.io` (no project path). After the API has been approved and deployed, add its absolute service origin to the GitHub repository Actions variable `VITE_API_BASE_URL`, then run the Pages workflow again. The invoice upload and existing-invoice extraction UI both use that origin. Do not put service-role or extraction-provider keys in frontend build variables.
