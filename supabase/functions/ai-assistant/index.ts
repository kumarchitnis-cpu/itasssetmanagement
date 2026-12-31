import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createOpenAICompatible } from "npm:@ai-sdk/openai-compatible";
import {
  convertToModelMessages,
  streamText,
  stepCountIs,
  tool,
  type UIMessage,
} from "npm:ai";
import { z } from "npm:zod";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const gateway = createOpenAICompatible({
  name: "lovable",
  baseURL: "https://ai.gateway.lovable.dev/v1",
  headers: { "Lovable-API-Key": Deno.env.get("LOVABLE_API_KEY") ?? "" },
});

const SYSTEM_PROMPT = `You are the in-app AI Assistant for an IT Procurement & Asset Management system.

# Modules you know about
- **Vendors** (\`vendors\`): supplier directory — name, contact, address, GST/PAN, payment terms.
- **Purchase Orders** (\`purchase_orders\` + \`po_line_items\`): PO lifecycle draft → pending_approval → approved → completed (or rejected). Admins approve. Branded PDF + vendor email supported.
- **Invoices** (\`invoices\`): uploaded PDFs are auto-extracted by Gemini OCR. Statuses pending → approved → paid (or rejected). Unresolved PO numbers are kept in \`po_number_text\`.
- **Assets** (\`assets\`): hardware inventory linked to invoices. Serial number, make/model, asset type, warranty dates, status. Bulk CSV import + duplicate detection. Admins write off.
- **Asset Types** (\`asset_types\`): config table for asset categories.
- **Quotations** (\`quotations\`): vendor quotes scanned by AI for side-by-side price comparison.
- **Tickets** (\`tickets\` + \`ticket_comments\`): IT helpdesk with type, priority, status, attachments via signed URLs.
- **Help Articles** (\`help_articles\`): admin-curated knowledge base — ALWAYS use search_help_articles for "how do I…" questions before answering from memory.

# Additional operational modules
- Requisitions, RFQs and bids, GRNs, PRNs, vendor onboarding, and payment records are available through cross-module search.
- Software licenses, contracts, AMCs, warranties, shipments, budgets, warehouses, inventory, maintenance, credit/debit notes, and notifications are also searchable.
- Records are linked by vendor, requisition, PO, invoice, asset, contract, and license IDs. Use linked-record lookup for questions that cross tabs; follow the IDs present in database results and never infer a relationship.

# Roles
- **Admin**: full access, mutation tools, hard-delete/restore, PO approval, audit logs.
- **Manager**: elevated read + some write.
- **User**: standard access; cannot use mutation tools.

# Tools available to you
- \`search_help_articles\` — for any product/how-to question. Cite the article title.
- \`search_records\` — locate records by free text across operational modules.
- \`get_related_records\` — follow links between vendors, requisitions, POs, invoices, assets, and software licenses.
- \`navigate\` — deep-link the user to a route.
- Admin mutation tools (gated by role, all use a two-phase dry-run + confirm flow):
  - \`update_invoice_status\`, \`update_po_status\`, \`update_asset_status\`
  - \`create_record\` — create vendor / ticket / asset_type / help_article
  - \`update_record\` — edit whitelisted fields on vendor / ticket / asset / purchase_order / invoice / help_article
  - \`archive_record\` — soft-delete by snapshotting into \`deleted_items\` then removing the row

# Behavior rules
1. For any "how do I…" / "what is…" / "explain…" question, call \`search_help_articles\` FIRST; quote/summarize from the result and cite the article title.
2. Use \`search_records\` before answering about specific records; use \`get_related_records\` for questions that depend on records in another tab.
3. Cite records as markdown links: [INV-123](/invoices/<uuid>), [PO-9](/purchase-orders/<uuid>).
4. End every answer with a metadata line in this EXACT format:
   <meta>{"confidence":"high|medium|low","citations":[{"type":"module type","id":"<uuid-or-slug>","label":"<short>"}]}</meta>
5. Navigation requests → call \`navigate\`.
6. Non-admins asking for mutations: do NOT call mutation tools. Navigate them to the record and tell them what to change.
7. MUTATION FLOW (mandatory two-step for ALL mutation tools — status updates AND create/update/archive):
   a) FIRST call the tool with \`confirm:false\`. This is a DRY-RUN — server reads/validates and returns a \`{preview}\` of what would change WITHOUT writing.
   b) Show the user the preview clearly (what record, what change) and ask: "Reply 'apply' to confirm, or 'cancel' to abort."
   c) STOP and wait for the user's next message. Do NOT call \`confirm:true\` in the same turn as the dry-run.
   d) Only when the user explicitly confirms (e.g. "apply", "yes", "go ahead"), call the same tool again with \`confirm:true\` to apply.
   e) If the user says cancel/no/stop, do not call again and acknowledge.
8. After applying, summarize exactly what changed.
9. Treat database results as the source of truth. If linked records are missing because of permissions or no relationship exists, say what is missing instead of inferring it.
10. If the current page context is provided, prioritize that module and record while following relevant links across tabs.
11. Be concise. Use markdown.`;

const SEARCH_MODULES = {
  purchase_order: { table: "purchase_orders", select: "id, po_number, status, purchase_date, vendor_id, vendors(vendor_name)", search: ["po_number"], exact: ["status"], order: "created_at", route: "/purchase-orders" },
  vendor: { table: "vendors", select: "id, vendor_name, contact_person, city, state, contact_email", search: ["vendor_name", "contact_person", "contact_email"], order: "updated_at", route: "/vendors" },
  invoice: { table: "invoices", select: "id, invoice_number, invoice_date, vendor_id, vendor_name, po_id, total_amount, status, approval_status, po_number_text, item_description", search: ["invoice_number", "vendor_name", "po_number_text", "item_description"], exact: ["status", "approval_status"], order: "invoice_date", route: "/invoices" },
  asset: { table: "assets", select: "id, serial_number, make, model, status, invoice_id, warranty_end", search: ["serial_number", "make", "model"], exact: ["status"], order: "created_at", route: "/assets" },
  quotation: { table: "quotations", select: "id, quotation_number, vendor_name, item_description, total_amount, quotation_date, status", search: ["quotation_number", "vendor_name", "item_description"], exact: ["status"], order: "quotation_date", route: "/rfq" },
  ticket: { table: "tickets", select: "id, ticket_number, title, status, priority, ticket_type, employee_name, asset_id", search: ["ticket_number", "title", "employee_name"], exact: ["status", "priority", "ticket_type"], order: "created_at", route: "/tickets" },
  requisition: { table: "purchase_requisitions", select: "id, pr_number, title, status, priority, department, estimated_total, linked_po_id, linked_rfq_id", search: ["pr_number", "title", "department"], exact: ["status", "priority"], order: "created_at", route: "/purchase-requisitions" },
  rfq: { table: "rfqs", select: "id, rfq_number, title, status, deadline, pr_id, awarded_vendor_id", search: ["rfq_number", "title"], exact: ["status"], order: "created_at", route: "/rfq" },
  grn: { table: "grn", select: "id, grn_number, status, po_id, invoice_id, received_date, grand_total, inspection_result, delivery_challan", search: ["grn_number", "inspection_result", "delivery_challan"], exact: ["status"], order: "received_date", route: "/grn" },
  prn: { table: "prn", select: "id, prn_number, status, po_id, grn_id, return_date, reason, grand_total, tracking_number", search: ["prn_number", "reason", "tracking_number"], exact: ["status"], order: "return_date", route: "/prn" },
  software_license: { table: "software_licenses", select: "id, license_number, product_name, publisher, license_type, seats_total, seats_used, expiry_date, status, cost, vendor_id, po_id", search: ["license_number", "product_name", "publisher"], exact: ["license_type", "status"], order: "created_at", route: "/licenses" },
  contract: { table: "contracts", select: "id, contract_number, title, contract_type, status, approval_status, contract_value, start_date, end_date, vendor_id, asset_id", search: ["contract_number", "title"], exact: ["contract_type", "status", "approval_status"], order: "updated_at", route: "/contracts" },
  amc: { table: "amc_contracts", select: "id, contract_number, title, contract_type, status, cost, start_date, end_date, vendor_id, asset_id", search: ["contract_number", "title"], exact: ["contract_type", "status"], order: "updated_at", route: "/amc" },
  warranty: { table: "warranties", select: "id, policy_number, provider, make, model, serial_number, warranty_type, status, start_date, end_date, asset_id", search: ["policy_number", "provider", "make", "model", "serial_number"], exact: ["warranty_type", "status"], order: "updated_at", route: "/warranties" },
  shipment: { table: "shipments", select: "id, shipment_number, status, tracking_number, courier_name, origin, destination, eta_date, po_id, grn_id", search: ["shipment_number", "tracking_number", "courier_name", "origin", "destination"], exact: ["status"], order: "created_at", route: "/shipments" },
  budget: { table: "budgets", select: "id, budget_name, budget_type, department, cost_center, fiscal_year, total_amount, status, period_start, period_end", search: ["budget_name", "department", "cost_center", "project_code"], exact: ["budget_type", "status"], order: "updated_at", route: "/budgets" },
  warehouse: { table: "warehouses", select: "id, code, name, city, country, is_active", search: ["code", "name", "city", "country"], exact: ["is_active"], order: "updated_at", route: "/warehouses" },
  inventory_item: { table: "inventory_items", select: "id, sku, name, category, unit_cost, uom, is_active, reorder_level", search: ["sku", "name", "category"], exact: ["is_active"], order: "updated_at", route: "/inventory" },
  payment: { table: "vendor_payments", select: "id, payment_date, payment_amount, payment_mode, transaction_reference, vendor_id, invoice_id, budget_id, cost_center", search: ["transaction_reference", "cost_center"], exact: ["payment_mode"], order: "payment_date", route: "/payments" },
  maintenance: { table: "maintenance_logs", select: "id, work_type, work_done, performed_at, performed_by_name, cost, asset_id, vendor_id, next_due_date", search: ["work_done", "performed_by_name"], exact: ["work_type"], order: "performed_at", route: "/maintenance" },
  credit_debit_note: { table: "credit_debit_notes", select: "id, note_number, note_type, status, note_date, total_amount, reason, invoice_id, vendor_id", search: ["note_number", "reason"], exact: ["note_type", "status"], order: "note_date", route: "/credit-debit-notes" },
  notification: { table: "notifications", select: "id, title, message, type, is_read, created_at", search: ["title", "message"], exact: ["type", "is_read"], order: "created_at", route: "/notifications" },
  stock_transfer: { table: "stock_transfers", select: "id, transfer_number, status, transfer_date, from_warehouse_id, to_warehouse_id, notes", search: ["transfer_number", "notes"], exact: ["status"], order: "created_at", route: "/stock-ops" },
  employee_asset: { table: "employee_assets", select: "id, emp_id, emp_name, department, designation, serial_number, asset_id, ticket_no", search: ["emp_id", "emp_name", "department", "designation", "serial_number", "ticket_no"], order: "updated_at", route: "/employee-assets" },
  inventory_movement: { table: "stock_movements", select: "id, movement_type, quantity, movement_date, reference_number, reference_type, item_description, location, notes, serial_number, asset_id", search: ["reference_number", "item_description", "location", "notes", "serial_number"], exact: ["movement_type", "reference_type"], order: "movement_date", route: "/inventory-history" },
  cycle_count: { table: "cycle_counts", select: "id, count_number, status, warehouse_id, count_date, notes, total_items, total_variance", search: ["count_number", "notes"], exact: ["status"], order: "created_at", route: "/inventory" },
  asset_write_off: { table: "asset_write_off", select: "id, asset_id, write_off_date, reason, approved_by", search: [], order: "created_at", route: "/write-off" },
  approval_policy: { table: "approval_policies", select: "id, name, entity_type, is_active, description, department, min_amount, max_amount", search: ["name", "entity_type", "description", "department"], order: "updated_at", route: "/approval-policies" },
  approval_delegation: { table: "approval_delegations", select: "id, user_id, delegate_id, starts_at, ends_at, is_active, reason", search: ["reason"], order: "starts_at", route: "/approval-delegations" },
  pr_template: { table: "pr_templates", select: "id, name, description, department, is_active", search: ["name", "description", "department"], order: "updated_at", route: "/pr-templates" },
  audit_log: { table: "audit_logs", select: "id, action, table_name, record_id, created_at, user_id", search: ["action", "table_name"], order: "created_at", route: "/audit-logs" },
  vendor_onboarding: { table: "vendor_onboarding_requests", select: "id, vendor_name, category, contact_person, contact_email, city, state, status, submitted_at, reviewed_at, created_vendor_id", search: ["vendor_name", "category", "contact_person", "contact_email", "city", "state"], exact: ["status"], order: "submitted_at", route: "/vendor-onboarding" },
  rfq_bid: { table: "rfq_bids", select: "id, rfq_id, vendor_id, bidder_name, bidder_email, bid_amount, is_leading, created_at", search: ["bidder_name", "bidder_email"], order: "created_at", route: "/rfq" },
} as const;

const SEARCH_MODULE_NAMES = Object.keys(SEARCH_MODULES) as [keyof typeof SEARCH_MODULES, ...(keyof typeof SEARCH_MODULES)[]];

const buildTools = (
  sb: ReturnType<typeof createClient>,
  sbAdmin: ReturnType<typeof createClient>,
  isAdmin: boolean,
  userId: string,
) => ({
  search_records: tool({
    description:
      "Search records in the requested app tab using the signed-in user's RLS permissions. Returns current record fields and IDs for cross-tab lookup.",
      inputSchema: z.object({
      type: z.enum(SEARCH_MODULE_NAMES),
      query: z.string().min(1).describe("Record number, name, status, description, or other searchable text."),
    }),
    execute: async ({ type, query }) => {
      const config = SEARCH_MODULES[type];
      const safeQuery = query.trim().replace(/[%,()]/g, " ").replace(/\s+/g, " ");
      if (!safeQuery) return { results: [], message: "Enter a search term." };
      try {
        let request = (sb.from(config.table) as any).select(config.select).limit(10);
        const filters = [
          ...config.search.map((column) => `${column}.ilike.%${safeQuery}%`),
          ...("exact" in config ? config.exact : []).map((column) => `${column}.eq.${safeQuery}`),
        ];
        if (filters.length) {
          request = request.or(filters.join(","));
        } else {
          const { data, error } = await request.eq("id", safeQuery).limit(10);
          return error ? { module: type, route: config.route, results: [], error: error.message } : { module: type, route: config.route, results: data ?? [] };
        }
        if (config.order) request = request.order(config.order, { ascending: false, nullsFirst: false });
        const { data, error } = await request;
        if (error) return { module: type, route: config.route, results: [], error: error.message };
        return { module: type, route: config.route, results: data ?? [] };
      } catch (e: any) {
        return { module: type, route: config.route, results: [], error: e?.message ?? "Search failed." };
      }
    },
  }),

  get_related_records: tool({
    description: "Read current records connected by stored foreign keys to a vendor, requisition, purchase order, invoice, asset, or software license. Use this to answer questions spanning tabs. Reads are scoped to the signed-in user's RLS permissions.",
    inputSchema: z.object({
      entity: z.enum(["vendor", "requisition", "purchase_order", "invoice", "asset", "software_license", "rfq"]),
      id: z.string().uuid(),
    }),
    execute: async ({ entity, id }) => {
      const first = async (table: string, select: string, rowId: string) => {
        const { data, error } = await (sb.from(table) as any).select(select).eq("id", rowId).maybeSingle();
        return error ? { error: error.message } : data;
      };
      const many = async (table: string, select: string, column: string, value: string) => {
        const { data, error } = await (sb.from(table) as any).select(select).eq(column, value).limit(20);
        return error ? { error: error.message } : data ?? [];
      };
      try {
        if (entity === "vendor") {
          const vendor = await first("vendors", "id, vendor_name, contact_person, contact_email, contact_phone", id);
          const [purchaseOrders, invoices, rfqResponses, rfqBids, payments, contracts] = await Promise.all([
            many("purchase_orders", "id, po_number, status, purchase_date", "vendor_id", id),
            many("invoices", "id, invoice_number, status, invoice_date, total_amount, po_id", "vendor_id", id),
            many("rfq_vendors", "id, rfq_id, status, total_quote, response_received_at, submitted_at", "vendor_id", id),
            many("rfq_bids", "id, rfq_id, bid_amount, is_leading, created_at", "vendor_id", id),
            many("vendor_payments", "id, payment_date, payment_amount, payment_mode, invoice_id", "vendor_id", id),
            many("contracts", "id, contract_number, title, status, contract_value, end_date", "vendor_id", id),
          ]);
          return { vendor, purchase_orders: purchaseOrders, invoices, rfq_responses: rfqResponses, rfq_bids: rfqBids, payments, contracts };
        }
        if (entity === "purchase_order") {
          const [purchaseOrder, lineItems, invoices, grns, prns, shipments, requisitions, match] = await Promise.all([
            first("purchase_orders", "id, po_number, status, purchase_date, vendor_id", id),
            many("po_line_items", "id, item_description, quantity, unit_price, amount", "po_id", id),
            many("invoices", "id, invoice_number, approval_status, status, total_amount, invoice_date", "po_id", id),
            many("grn", "id, grn_number, status, received_date, grand_total, inspection_result", "po_id", id),
            many("prn", "id, prn_number, status, return_date, reason, grand_total", "po_id", id),
            many("shipments", "id, shipment_number, status, eta_date, tracking_number", "po_id", id),
            many("purchase_requisitions", "id, pr_number, title, status, estimated_total", "linked_po_id", id),
            (async () => {
              const { data, error } = await sb.from("three_way_match").select("po_id, po_number, match_status, po_total, invoice_total, grn_accepted_value").eq("po_id", id).maybeSingle();
              return error ? { error: error.message } : data;
            })(),
          ]);
          return { purchase_order: purchaseOrder, line_items: lineItems, invoices, grns, prns, shipments, requisitions, three_way_match: match };
        }
        if (entity === "invoice") {
          const invoice = await first("invoices", "id, invoice_number, vendor_id, vendor_name, po_id, po_number_text, status, approval_status, invoice_date, due_date, total_amount, item_description", id);
          const poId = (invoice as any)?.po_id;
          const [payments, grns, assets, notes, licenses, purchaseOrder] = await Promise.all([
            many("vendor_payments", "id, payment_date, payment_amount, payment_mode, transaction_reference", "invoice_id", id),
            many("grn", "id, grn_number, status, received_date, grand_total", "invoice_id", id),
            many("assets", "id, serial_number, make, model, status", "invoice_id", id),
            many("credit_debit_notes", "id, note_number, note_type, status, total_amount", "invoice_id", id),
            poId ? many("software_licenses", "id, license_number, product_name, publisher, seats_total, seats_used, expiry_date, status, cost", "po_id", poId) : Promise.resolve([]),
            poId ? first("purchase_orders", "id, po_number, status, vendor_id", poId) : Promise.resolve(null),
          ]);
          return { invoice, purchase_order: purchaseOrder, payments, grns, assets, software_licenses: licenses, credit_debit_notes: notes };
        }
        if (entity === "requisition") {
          const requisition = await first("purchase_requisitions", "id, pr_number, title, status, priority, estimated_total, linked_po_id, linked_rfq_id", id);
          const [lineItems, po, rfq] = await Promise.all([
            many("pr_line_items", "id, item_description, quantity, estimated_unit_price", "pr_id", id),
            (requisition as any)?.linked_po_id ? first("purchase_orders", "id, po_number, status", (requisition as any).linked_po_id) : Promise.resolve(null),
            (requisition as any)?.linked_rfq_id ? first("rfqs", "id, rfq_number, title, status", (requisition as any).linked_rfq_id) : Promise.resolve(null),
          ]);
          return { requisition, line_items: lineItems, purchase_order: po, rfq };
        }
        if (entity === "asset") {
          const [asset, assignments, maintenance, warranties, tickets] = await Promise.all([
            first("assets", "id, serial_number, make, model, status, invoice_id, warranty_start, warranty_end", id),
            many("employee_assets", "id, emp_id, emp_name, department, designation, ticket_no", "asset_id", id),
            many("maintenance_logs", "id, work_type, work_done, performed_at, cost, next_due_date", "asset_id", id),
            many("warranties", "id, policy_number, provider, status, start_date, end_date", "asset_id", id),
            many("tickets", "id, ticket_number, title, status, priority", "asset_id", id),
          ]);
          return { asset, employee_assignments: assignments, maintenance, warranties, tickets };
        }
        if (entity === "rfq") {
          const rfq = await first("rfqs", "id, rfq_number, title, status, deadline, pr_id, awarded_vendor_id", id);
          const [requisition, vendorResponses, bids] = await Promise.all([
            (rfq as any)?.pr_id
              ? first("purchase_requisitions", "id, pr_number, title, status, estimated_total", (rfq as any).pr_id)
              : Promise.resolve(null),
            many("rfq_vendors", "id, vendor_id, status, total_quote, response_received_at, submitted_at", "rfq_id", id),
            many("rfq_bids", "id, vendor_id, bidder_name, bid_amount, is_leading, created_at", "rfq_id", id),
          ]);
          return { rfq, requisition, vendor_responses: vendorResponses, bids };
        }
        const [license, assignments] = await Promise.all([
          first("software_licenses", "id, license_number, product_name, publisher, license_type, seats_total, seats_used, status, start_date, expiry_date, cost, vendor_id, po_id", id),
          many("license_assignments", "id, assigned_to_name, assigned_to_email, device_hostname, assigned_date, revoked_date", "license_id", id),
        ]);
        const vendorId = (license as any)?.vendor_id;
        const poId = (license as any)?.po_id;
        const [vendor, po] = await Promise.all([
          vendorId ? first("vendors", "id, vendor_name", vendorId) : Promise.resolve(null),
          poId ? first("purchase_orders", "id, po_number, status", poId) : Promise.resolve(null),
        ]);
        return { software_license: license, assignments, vendor, purchase_order: po };
      } catch (e: any) {
        return { error: e?.message ?? "Unable to load linked records." };
      }
    },
  }),

  navigate: tool({
    description:
      "Return a route the client should navigate to. Use after locating a record.",
    inputSchema: z.object({
      route: z
        .string()
        .describe("App route, e.g. /invoices/<uuid> or /purchase-orders/<uuid>"),
      reason: z.string().optional(),
    }),
    execute: async ({ route, reason }) => ({ navigated: true, route, reason }),
  }),

  update_invoice_status: tool({
    description:
      "Update an invoice's status. ADMIN ONLY. Two-phase: call with confirm:false first for a dry-run preview, then confirm:true after the user approves.",
    inputSchema: z.object({
      id: z.string().uuid(),
      status: z.enum(["pending", "approved", "paid", "rejected"]),
      confirm: z
        .boolean()
        .default(false)
        .describe("false = dry-run preview only; true = apply the change"),
    }),
    execute: async ({ id, status, confirm }) =>
      runMutation({
        sbAdmin,
        isAdmin,
        table: "invoices",
        labelColumns: ["invoice_number", "vendor_name"],
        id,
        newStatus: status,
        confirm: !!confirm,
      }),
  }),

  update_po_status: tool({
    description:
      "Update a purchase order's status. ADMIN ONLY. Two-phase: call with confirm:false first for a dry-run preview, then confirm:true after the user approves.",
    inputSchema: z.object({
      id: z.string().uuid(),
      status: z.enum(["draft", "pending_approval", "approved", "rejected", "completed"]),
      confirm: z.boolean().default(false),
    }),
    execute: async ({ id, status, confirm }) =>
      runMutation({
        sbAdmin,
        isAdmin,
        table: "purchase_orders",
        labelColumns: ["po_number"],
        id,
        newStatus: status,
        confirm: !!confirm,
      }),
  }),

  update_asset_status: tool({
    description:
      "Update an asset's status. ADMIN ONLY. Two-phase: call with confirm:false first for a dry-run preview, then confirm:true after the user approves.",
    inputSchema: z.object({
      id: z.string().uuid(),
      status: z.string().min(1),
      confirm: z.boolean().default(false),
    }),
    execute: async ({ id, status, confirm }) =>
      runMutation({
        sbAdmin,
        isAdmin,
        table: "assets",
        labelColumns: ["serial_number", "make", "model"],
        id,
        newStatus: status,
        confirm: !!confirm,
      }),
  }),

  search_help_articles: tool({
    description:
      "Search admin-curated help articles for product/how-to knowledge. Use this BEFORE answering any 'how do I…' or 'explain…' question.",
    inputSchema: z.object({
      query: z.string().describe("Keywords or natural-language question."),
    }),
    execute: async ({ query }) => {
      const q = `%${query}%`;
      const { data, error } = await sb
        .from("help_articles")
        .select("id, slug, title, category, content, keywords")
        .or(`title.ilike.${q},keywords.ilike.${q},category.ilike.${q},content.ilike.${q}`)
        .eq("is_published", true)
        .limit(5);
      if (error) return { error: error.message };
      return { results: data ?? [] };
    },
  }),

  create_record: tool({
    description:
      "ADMIN ONLY. Create a new record. Two-phase: confirm:false first for dry-run preview, then confirm:true to apply.",
    inputSchema: z.object({
      entity: z.enum(["vendor", "ticket", "asset_type", "help_article"]),
      data: z.record(z.string(), z.any()).describe("Field values for the new record."),
      confirm: z.boolean().default(false),
    }),
    execute: async ({ entity, data, confirm }) =>
      runCreate({ sbAdmin, isAdmin, entity, data, confirm: !!confirm }),
  }),

  update_record: tool({
    description:
      "ADMIN ONLY. Update whitelisted fields on a record. Two-phase: confirm:false first for dry-run diff, then confirm:true to apply.",
    inputSchema: z.object({
      entity: z.enum([
        "vendor", "ticket", "asset", "purchase_order", "invoice", "help_article",
      ]),
      id: z.string().uuid(),
      data: z.record(z.string(), z.any()).describe("Fields to change."),
      confirm: z.boolean().default(false),
    }),
    execute: async ({ entity, id, data, confirm }) =>
      runUpdate({ sbAdmin, isAdmin, entity, id, data, confirm: !!confirm }),
  }),

  archive_record: tool({
    description:
      "ADMIN ONLY. Soft-delete a record (snapshot to deleted_items, then remove). Two-phase: confirm:false first, then confirm:true.",
    inputSchema: z.object({
      entity: z.enum(["vendor", "ticket", "asset", "purchase_order", "invoice", "help_article"]),
      id: z.string().uuid(),
      confirm: z.boolean().default(false),
    }),
    execute: async ({ entity, id, confirm }) =>
      runArchive({ sbAdmin, isAdmin, userId, entity, id, confirm: !!confirm }),
  }),
});

// ============ Entity registry ============
const ENTITIES: Record<
  string,
  { table: string; labelColumns: string[]; allowedFields: string[]; requiredOnCreate: string[] }
> = {
  vendor: {
    table: "vendors",
    labelColumns: ["vendor_name"],
    allowedFields: [
      "vendor_name", "contact_person", "email", "phone", "address",
      "city", "state", "country", "gst_number", "pan_number", "payment_terms", "notes",
    ],
    requiredOnCreate: ["vendor_name"],
  },
  ticket: {
    table: "tickets",
    labelColumns: ["title"],
    allowedFields: ["title", "description", "status", "priority", "ticket_type", "assigned_to"],
    requiredOnCreate: ["title", "ticket_type"],
  },
  asset: {
    table: "assets",
    labelColumns: ["serial_number", "make", "model"],
    allowedFields: [
      "serial_number", "make", "model", "status", "asset_type_id",
      "warranty_start", "warranty_end", "support_level",
    ],
    requiredOnCreate: [],
  },
  purchase_order: {
    table: "purchase_orders",
    labelColumns: ["po_number"],
    allowedFields: ["po_number", "status", "purchase_date", "vendor_id"],
    requiredOnCreate: [],
  },
  invoice: {
    table: "invoices",
    labelColumns: ["invoice_number", "vendor_name"],
    allowedFields: [
      "invoice_number", "invoice_date", "vendor_name", "status",
      "total_amount", "quantity", "unit_price", "po_number_text", "item_description", "hsn",
    ],
    requiredOnCreate: [],
  },
  asset_type: {
    table: "asset_types",
    labelColumns: ["name"],
    allowedFields: ["name", "description"],
    requiredOnCreate: ["name"],
  },
  help_article: {
    table: "help_articles",
    labelColumns: ["title"],
    allowedFields: ["title", "slug", "category", "content", "keywords", "is_published"],
    requiredOnCreate: ["title", "content"],
  },
};

function pickAllowed(entity: string, data: Record<string, any>) {
  const cfg = ENTITIES[entity];
  if (!cfg) return { allowed: {}, rejected: Object.keys(data) };
  const allowed: Record<string, any> = {};
  const rejected: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (cfg.allowedFields.includes(k)) allowed[k] = v;
    else rejected.push(k);
  }
  return { allowed, rejected };
}

async function runCreate({
  sbAdmin, isAdmin, entity, data, confirm,
}: {
  sbAdmin: ReturnType<typeof createClient>;
  isAdmin: boolean;
  entity: string;
  data: Record<string, any>;
  confirm: boolean;
}) {
  if (!isAdmin) return { error: "forbidden: admin role required" };
  const cfg = ENTITIES[entity];
  if (!cfg) return { error: `unknown entity: ${entity}` };

  const { allowed, rejected } = pickAllowed(entity, data);
  const missing = cfg.requiredOnCreate.filter((f) => !(f in allowed));
  if (missing.length) return { error: `missing required fields: ${missing.join(", ")}` };

  const preview = {
    action: "create",
    entity,
    table: cfg.table,
    data: allowed,
    rejected_fields: rejected,
  };

  if (!confirm) {
    return {
      applied: false,
      pending_confirmation: true,
      preview,
      message: `Dry-run: will create a new ${entity}. Reply 'apply' to confirm.`,
    };
  }

  const { data: created, error } = await sbAdmin
    .from(cfg.table)
    .insert(allowed)
    .select()
    .single();
  if (error) return { error: error.message, preview };
  return {
    applied: true,
    preview: { ...preview, id: (created as any)?.id },
    message: `Created ${entity}.`,
  };
}

async function runUpdate({
  sbAdmin, isAdmin, entity, id, data, confirm,
}: {
  sbAdmin: ReturnType<typeof createClient>;
  isAdmin: boolean;
  entity: string;
  id: string;
  data: Record<string, any>;
  confirm: boolean;
}) {
  if (!isAdmin) return { error: "forbidden: admin role required" };
  const cfg = ENTITIES[entity];
  if (!cfg) return { error: `unknown entity: ${entity}` };

  const { allowed, rejected } = pickAllowed(entity, data);
  if (!Object.keys(allowed).length) {
    return { error: `no allowed fields. allowed: ${cfg.allowedFields.join(", ")}` };
  }

  const { data: current, error: readErr } = await sbAdmin
    .from(cfg.table)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (readErr) return { error: readErr.message };
  if (!current) return { error: `record not found in ${cfg.table}` };

  const diff: Record<string, { from: any; to: any }> = {};
  for (const [k, v] of Object.entries(allowed)) {
    if ((current as any)[k] !== v) diff[k] = { from: (current as any)[k] ?? null, to: v };
  }

  const label = cfg.labelColumns
    .map((c) => (current as any)[c])
    .filter(Boolean)
    .join(" • ") || id;

  const preview = {
    action: "update",
    entity,
    table: cfg.table,
    id,
    label,
    diff,
    rejected_fields: rejected,
    no_change: Object.keys(diff).length === 0,
  };

  if (!confirm) {
    return {
      applied: false,
      pending_confirmation: true,
      preview,
      message: preview.no_change
        ? `No change — ${label} already matches.`
        : `Dry-run: ${Object.keys(diff).length} field(s) will change on ${label}. Reply 'apply' to confirm.`,
    };
  }
  if (preview.no_change) return { applied: false, preview, message: "Nothing to apply." };

  const { error } = await sbAdmin.from(cfg.table).update(allowed).eq("id", id);
  if (error) return { error: error.message, preview };
  return { applied: true, preview, message: `Updated ${label}.` };
}

async function runArchive({
  sbAdmin, isAdmin, userId, entity, id, confirm,
}: {
  sbAdmin: ReturnType<typeof createClient>;
  isAdmin: boolean;
  userId: string;
  entity: string;
  id: string;
  confirm: boolean;
}) {
  if (!isAdmin) return { error: "forbidden: admin role required" };
  const cfg = ENTITIES[entity];
  if (!cfg) return { error: `unknown entity: ${entity}` };

  const { data: current, error: readErr } = await sbAdmin
    .from(cfg.table)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (readErr) return { error: readErr.message };
  if (!current) return { error: `record not found in ${cfg.table}` };

  const label = cfg.labelColumns
    .map((c) => (current as any)[c])
    .filter(Boolean)
    .join(" • ") || id;

  const preview = { action: "archive", entity, table: cfg.table, id, label };

  if (!confirm) {
    return {
      applied: false,
      pending_confirmation: true,
      preview,
      message: `Dry-run: will archive ${label} (${entity}). Snapshot saved to deleted_items. Reply 'apply' to confirm.`,
    };
  }

  const { error: snapErr } = await sbAdmin.from("deleted_items").insert({
    table_name: cfg.table,
    record_id: id,
    record_data: current as any,
    deleted_by: userId,
  });
  if (snapErr) return { error: `snapshot failed: ${snapErr.message}`, preview };

  const { error: delErr } = await sbAdmin.from(cfg.table).delete().eq("id", id);
  if (delErr) return { error: `delete failed: ${delErr.message}`, preview };

  return { applied: true, preview, message: `Archived ${label}.` };
}

async function runMutation({
  sbAdmin,
  isAdmin,
  table,
  labelColumns,
  id,
  newStatus,
  confirm,
}: {
  sbAdmin: ReturnType<typeof createClient>;
  isAdmin: boolean;
  table: "invoices" | "purchase_orders" | "assets";
  labelColumns: string[];
  id: string;
  newStatus: string;
  confirm: boolean;
}) {
  if (!isAdmin) return { error: "forbidden: admin role required" };

  const { data: current, error: readErr } = await sbAdmin
    .from(table)
    .select(["id", "status", ...labelColumns].join(","))
    .eq("id", id)
    .maybeSingle();
  if (readErr) return { error: readErr.message };
  if (!current) return { error: `record not found in ${table}` };

  const label = labelColumns
    .map((c) => (current as any)[c])
    .filter(Boolean)
    .join(" • ") || id;

  const preview = {
    table,
    id,
    label,
    from_status: (current as any).status ?? null,
    to_status: newStatus,
    no_change: (current as any).status === newStatus,
  };

  if (!confirm) {
    return {
      applied: false,
      pending_confirmation: true,
      preview,
      message: preview.no_change
        ? `No change needed — ${label} is already "${newStatus}".`
        : `Dry-run only. Awaiting user confirmation to change ${label} from "${preview.from_status}" to "${newStatus}".`,
    };
  }

  if (preview.no_change) {
    return { applied: false, preview, message: "No change applied — already at target status." };
  }

  const { error } = await sbAdmin
    .from(table)
    .update({ status: newStatus })
    .eq("id", id);
  if (error) return { error: error.message, preview };
  return { applied: true, preview, message: `Updated ${label}: ${preview.from_status} → ${newStatus}` };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // RLS-scoped client for reads (uses caller JWT)
    const sbUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userErr } = await sbUser.auth.getUser(token);
    if (userErr || !userData?.user?.id) {
      console.error("auth.getUser failed", userErr);
      return new Response(JSON.stringify({ error: "Unauthorized", detail: userErr?.message }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = userData.user.id;

    // Admin client for role check + mutations (admin-gated in tools)
    const sbAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: roleRow } = await sbAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    const isAdmin = !!roleRow;

    const { messages, threadId, context } = (await req.json()) as {
      messages: UIMessage[];
      threadId?: string;
      context?: { route?: string; module?: string };
    };
    if (!Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Persist newest user message (defensive — client also writes optimistically)
    if (threadId) {
      const last = messages[messages.length - 1];
      if (last?.role === "user") {
        await sbUser.from("ai_chat_messages").insert({
          thread_id: threadId,
          role: "user",
          parts: last.parts as any,
        });
        await sbUser
          .from("ai_chat_threads")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", threadId);
      }
    }

    const safeRoute = typeof context?.route === "string" && context.route.startsWith("/")
      ? context.route.slice(0, 160)
      : null;
    const contextPrompt = safeRoute
      ? `\n\nCurrent page context (user interface only, not an authorization signal): ${safeRoute}. Use it to prioritize related module records.`
      : "";

    const result = streamText({
      model: gateway("google/gemini-3-flash-preview"),
      system: SYSTEM_PROMPT + `\n\nCurrent user role: ${isAdmin ? "admin" : "user"}.` + contextPrompt,
      messages: await convertToModelMessages(messages),
      tools: buildTools(sbUser, sbAdmin, isAdmin, userId),
      stopWhen: stepCountIs(20),
    });

    return result.toUIMessageStreamResponse({
      originalMessages: messages,
      onFinish: async ({ messages: finalMessages }) => {
        if (!threadId) return;
        const assistantNew = finalMessages.filter((m) => m.role === "assistant");
        // persist the latest assistant message
        const last = assistantNew[assistantNew.length - 1];
        if (last) {
          await sbUser.from("ai_chat_messages").insert({
            thread_id: threadId,
            role: "assistant",
            parts: last.parts as any,
          });
          await sbUser
            .from("ai_chat_threads")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", threadId);
        }
      },
      headers: corsHeaders,
    });
  } catch (e: any) {
    console.error("ai-assistant error", e);
    return new Response(
      JSON.stringify({ error: e?.message ?? "internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
