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

# Roles
- **Admin**: full access, mutation tools, hard-delete/restore, PO approval, audit logs.
- **Manager**: elevated read + some write.
- **User**: standard access; cannot use mutation tools.

# Tools available to you
- \`search_help_articles\` — for any product/how-to question. Cite the article title.
- \`search_records\` — locate records by free text.
- \`navigate\` — deep-link the user to a route.
- Admin mutation tools (gated by role, all use a two-phase dry-run + confirm flow):
  - \`update_invoice_status\`, \`update_po_status\`, \`update_asset_status\`
  - \`create_record\` — create vendor / ticket / asset_type / help_article
  - \`update_record\` — edit whitelisted fields on vendor / ticket / asset / purchase_order / invoice / help_article
  - \`archive_record\` — soft-delete by snapshotting into \`deleted_items\` then removing the row

# Behavior rules
1. For any "how do I…" / "what is…" / "explain…" question, call \`search_help_articles\` FIRST; quote/summarize from the result and cite the article title.
2. Use \`search_records\` before answering about specific records.
3. Cite records as markdown links: [INV-123](/invoices/<uuid>), [PO-9](/purchase-orders/<uuid>).
4. End every answer with a metadata line in this EXACT format:
   <meta>{"confidence":"high|medium|low","citations":[{"type":"invoice|purchase_order|vendor|asset|quotation|ticket|help_article","id":"<uuid-or-slug>","label":"<short>"}]}</meta>
5. Navigation requests → call \`navigate\`.
6. Non-admins asking for mutations: do NOT call mutation tools. Navigate them to the record and tell them what to change.
7. MUTATION FLOW (mandatory two-step for ALL mutation tools — status updates AND create/update/archive):
   a) FIRST call the tool with \`confirm:false\`. This is a DRY-RUN — server reads/validates and returns a \`{preview}\` of what would change WITHOUT writing.
   b) Show the user the preview clearly (what record, what change) and ask: "Reply 'apply' to confirm, or 'cancel' to abort."
   c) STOP and wait for the user's next message. Do NOT call \`confirm:true\` in the same turn as the dry-run.
   d) Only when the user explicitly confirms (e.g. "apply", "yes", "go ahead"), call the same tool again with \`confirm:true\` to apply.
   e) If the user says cancel/no/stop, do not call again and acknowledge.
8. After applying, summarize exactly what changed.
9. Be concise. Use markdown.`;

const buildTools = (
  sb: ReturnType<typeof createClient>,
  sbAdmin: ReturnType<typeof createClient>,
  isAdmin: boolean,
  userId: string,
) => ({
  search_records: tool({
    description:
      "Search records across the system. Returns up to 10 matches with key fields.",
    inputSchema: z.object({
      type: z.enum([
        "purchase_order",
        "vendor",
        "invoice",
        "asset",
        "quotation",
        "ticket",
      ]),
      query: z.string().describe("Free-text query: number, name, status, etc."),
    }),
    execute: async ({ type, query }) => {
      const q = `%${query}%`;
      try {
        if (type === "purchase_order") {
          const { data } = await sb
            .from("purchase_orders")
            .select("id, po_number, status, purchase_date, vendor_id")
            .or(`po_number.ilike.${q},status.ilike.${q}`)
            .limit(10);
          return { results: data ?? [] };
        }
        if (type === "vendor") {
          const { data } = await sb
            .from("vendors")
            .select("id, vendor_name, contact_person, city, state, email")
            .or(`vendor_name.ilike.${q},contact_person.ilike.${q},email.ilike.${q}`)
            .limit(10);
          return { results: data ?? [] };
        }
        if (type === "invoice") {
          const { data } = await sb
            .from("invoices")
            .select(
              "id, invoice_number, invoice_date, vendor_name, total_amount, status, po_number_text"
            )
            .or(
              `invoice_number.ilike.${q},vendor_name.ilike.${q},status.ilike.${q},po_number_text.ilike.${q}`
            )
            .limit(10);
          return { results: data ?? [] };
        }
        if (type === "asset") {
          const { data } = await sb
            .from("assets")
            .select("id, serial_number, make, model, status")
            .or(`serial_number.ilike.${q},make.ilike.${q},model.ilike.${q},status.ilike.${q}`)
            .limit(10);
          return { results: data ?? [] };
        }
        if (type === "quotation") {
          const { data } = await sb
            .from("quotations")
            .select("id, quotation_number, vendor_name, total_amount, quotation_date")
            .or(`quotation_number.ilike.${q},vendor_name.ilike.${q}`)
            .limit(10);
          return { results: data ?? [] };
        }
        if (type === "ticket") {
          const { data } = await sb
            .from("tickets")
            .select("id, title, status, priority, ticket_type")
            .or(`title.ilike.${q},status.ilike.${q},priority.ilike.${q}`)
            .limit(10);
          return { results: data ?? [] };
        }
        return { results: [] };
      } catch (e: any) {
        return { error: e?.message ?? "search failed" };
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

    const { messages, threadId } = (await req.json()) as {
      messages: UIMessage[];
      threadId?: string;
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

    const result = streamText({
      model: gateway("google/gemini-3-flash-preview"),
      system: SYSTEM_PROMPT + `\n\nCurrent user role: ${isAdmin ? "admin" : "user"}.`,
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
