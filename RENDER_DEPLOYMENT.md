# Render Deployment

Production deployment is not authorized or performed. Do not deploy this scaffold as the invoice-processing replacement yet: invoice routes intentionally return `503` pending live schema, policy, and storage verification.

After the database integration and staging tests are complete and deployment is explicitly approved:

- **Root directory:** `backend`
- **Runtime:** Node
- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/health`

Configure the environment variables documented in [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) in Render's service settings. Do not put service-role or extraction-provider keys in frontend build variables.
