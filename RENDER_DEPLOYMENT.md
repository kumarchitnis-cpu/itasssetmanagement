# Render Deployment

Production deployment is not authorized or performed. The software-license extraction endpoint is implemented without invoice database writes. Upload, invoice-list, and invoice-detail routes remain disabled pending live schema, policy, and storage verification.

After the database integration and staging tests are complete and deployment is explicitly approved:

- **Root directory:** `backend`
- **Runtime:** Node
- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/health`

Configure the backend variables documented in [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) in Render's service settings. After the API has been approved and deployed, configure the frontend build variable `VITE_API_BASE_URL` to the Render service URL. Do not put service-role or extraction-provider keys in frontend build variables.
