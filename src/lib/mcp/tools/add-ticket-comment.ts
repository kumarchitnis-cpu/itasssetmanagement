import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "add_ticket_comment",
  title: "Add ticket comment",
  description: "Add a comment to an existing ticket as the signed-in user.",
  inputSchema: {
    ticket_id: z.string().uuid(),
    comment: z.string().trim().min(1).max(5000),
  },
  annotations: { readOnlyHint: false, idempotentHint: false },
  handler: async ({ ticket_id, comment }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const { data, error } = await supabaseForUser(ctx)
      .from("ticket_comments")
      .insert({ ticket_id, comment, user_id: ctx.getUserId() })
      .select()
      .single();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: `Comment added: ${data.id}` }],
      structuredContent: { comment: data },
    };
  },
});
