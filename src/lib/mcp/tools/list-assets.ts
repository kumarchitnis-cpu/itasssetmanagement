import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_assets",
  title: "List assets",
  description: "List IT assets visible to the signed-in user, optionally filtered by status or search text (matches asset_tag, serial_number, hostname, or name).",
  inputSchema: {
    search: z.string().trim().optional().describe("Free-text search across asset_tag, serial_number, hostname, name."),
    status: z.string().trim().optional().describe("Filter by asset status (e.g. active, in_stock, retired)."),
    limit: z.number().int().min(1).max(100).default(25),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search, status, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    let q = supabaseForUser(ctx).from("assets").select("*").order("created_at", { ascending: false }).limit(limit);
    if (status) q = q.eq("status", status);
    if (search) {
      const s = `%${search}%`;
      q = q.or(`asset_tag.ilike.${s},serial_number.ilike.${s},hostname.ilike.${s},name.ilike.${s}`);
    }
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: { assets: data ?? [], count: data?.length ?? 0 },
    };
  },
});
