import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listAssets from "./tools/list-assets";
import getAsset from "./tools/get-asset";
import listTickets from "./tools/list-tickets";
import createTicket from "./tools/create-ticket";
import addTicketComment from "./tools/add-ticket-comment";
import listVendors from "./tools/list-vendors";
import listPurchaseOrders from "./tools/list-purchase-orders";
import listInvoices from "./tools/list-invoices";

// Build the direct Supabase issuer from the project ref (Vite inlines this at build time).
// SUPABASE_URL may be the .lovable.cloud proxy in Cloud apps, which mcp-js rejects.
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "it-asset-management-mcp",
  title: "Procure Management MCP",
  version: "0.1.0",
  instructions:
    "Tools for the Procure Management app. Read and manage assets, tickets, vendors, purchase orders, and invoices as the signed-in user. All calls respect the user's role and RLS.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listAssets,
    getAsset,
    listTickets,
    createTicket,
    addTicketComment,
    listVendors,
    listPurchaseOrders,
    listInvoices,
  ],
});
