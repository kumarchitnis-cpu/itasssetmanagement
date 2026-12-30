import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "create_ticket",
  title: "Create ticket",
  description: "Create a new IT support ticket as the signed-in user.",
  inputSchema: {
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(1).max(5000),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    ticket_type: z.string().trim().optional().describe("e.g. incident, request, problem, change"),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  handler: async ({ title, description, priority, ticket_type }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const payload: Record<string, unknown> = {
      title,
      description,
      priority,
      status: "open",
      created_by: ctx.getUserId(),
    };
    if (ticket_type) payload.ticket_type = ticket_type;

    const { data, error } = await supabaseForUser(ctx).from("tickets").insert(payload).select().single();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: `Ticket created: ${data.id}` }],
      structuredContent: { ticket: data },
    };
  },
});
