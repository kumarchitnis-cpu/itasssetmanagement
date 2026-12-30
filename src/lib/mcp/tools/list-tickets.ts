import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_tickets",
  title: "List tickets",
  description: "List IT support tickets visible to the signed-in user, optionally filtered by status or priority.",
  inputSchema: {
    status: z.string().trim().optional().describe("e.g. open, in_progress, resolved, closed"),
    priority: z.string().trim().optional().describe("e.g. low, medium, high, urgent"),
    mine_only: z.boolean().default(false).describe("Only tickets created by or assigned to the current user."),
    limit: z.number().int().min(1).max(100).default(25),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, priority, mine_only, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    let q = supabaseForUser(ctx).from("tickets").select("*").order("created_at", { ascending: false }).limit(limit);
    if (status) q = q.eq("status", status);
    if (priority) q = q.eq("priority", priority);
    if (mine_only) {
      const uid = ctx.getUserId();
      q = q.or(`created_by.eq.${uid},assigned_to.eq.${uid}`);
    }
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: { tickets: data ?? [], count: data?.length ?? 0 },
    };
  },
});
