import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_asset",
  title: "Get asset",
  description: "Fetch a single asset by its id, asset_tag, or serial_number.",
  inputSchema: {
    identifier: z.string().trim().min(1).describe("Asset UUID, asset_tag, or serial_number."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ identifier }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const sb = supabaseForUser(ctx);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const filter = uuid.test(identifier)
      ? `id.eq.${identifier}`
      : `asset_tag.eq.${identifier},serial_number.eq.${identifier}`;
    const { data, error } = await sb.from("assets").select("*").or(filter).maybeSingle();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!data) return { content: [{ type: "text", text: "No asset found" }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: { asset: data },
    };
  },
});
