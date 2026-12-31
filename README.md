# IT Asset Management

## Deploy publicly with GitHub Pages

The `main` branch is published automatically to GitHub Pages by `.github/workflows/deploy-pages.yml`.

1. In the GitHub repository, add these repository secrets under **Settings → Secrets and variables → Actions**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
2. After creating the Render backend, add the non-secret repository Actions variable `VITE_API_BASE_URL` with its actual absolute service origin, without a path. The Pages workflow blocks deployment if it is unset, malformed, or still set to the `.env.example` placeholder.
3. Under **Settings → Pages**, set the build and deployment source to **GitHub Actions**.
4. Push to `main` or run **Deploy to GitHub Pages** from the Actions tab.

The project site URL is `https://kumarchitnis-cpu.github.io/itasssetmanagement/`. Add that URL (including `/auth`) to the Supabase project's allowed authentication redirect URLs. The frontend publishable key is intended for browser use; never add a Supabase service role key to these secrets or the frontend build.

## Local development

## Procurement feature rollout

The sourcing-event, invoice approval, three-way match, payment-hold, and software-license extraction features require the Supabase migrations and updated Edge Functions to be deployed along with the frontend:

```sh
supabase db push
supabase functions deploy rfq-public
supabase functions deploy upload-invoice
npm run build
```

Do not represent GSTIN format checks as a live GSTN registration lookup. Direct e-invoice integration requires separately registered taxpayer GSTINs and an API-integrator account; see the [official GST e-invoice API integration guide](https://einvoice6.gst.gov.in/content/api-integration/). Sourcing workflow design also references [Coupa Strategic Sourcing](https://www.coupa.com/products/source-to-contract/sourcing/) and [SAP Ariba award guidance](https://help.sap.com/docs/strategic-sourcing/event-management/about-awarding-events).

Company SSO appears as a configured Supabase SSO flow; it will work only after an administrator configures the organization's identity provider in Supabase Auth.

## Project info

**URL**: https://lovable.dev/projects/04d394a4-e64a-4f24-9f47-5b1f5ac7c604

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/04d394a4-e64a-4f24-9f47-5b1f5ac7c604) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/04d394a4-e64a-4f24-9f47-5b1f5ac7c604) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)
