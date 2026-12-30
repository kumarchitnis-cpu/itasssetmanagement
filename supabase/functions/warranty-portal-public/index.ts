// Public vendor warranty portal: token-scoped read + claim updates. No JWT.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

async function resolveInvite(token: string) {
  if (!token) return { error: "Missing token" };
  const { data: invite } = await admin
    .from("warranty_portal_invites")
    .select("id, token, claim_id, vendor_id, vendor_email, expires_at, used_at, revoked_at")
    .eq("token", token)
    .maybeSingle();
  if (!invite) return { error: "This warranty portal link is not valid." };
  if (invite.revoked_at) return { error: "This link has been revoked by the asset team." };
  if (new Date(invite.expires_at).getTime() < Date.now()) return { error: "This link has expired." };
  return { invite };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (req.method === "GET") {
      const token = new URL(req.url).searchParams.get("token") || "";
      const { invite, error } = await resolveInvite(token);
      if (error) return json({ error }, 400);

      const { data: claim } = await admin
        .from("warranty_claims")
        .select("id, claim_number, claim_type, priority, issue_description, reported_at, status, vendor_reference, vendor_notes, resolution, replacement_serial, asset_id, warranty_id")
        .eq("id", invite!.claim_id)
        .maybeSingle();
      if (!claim) return json({ error: "The linked claim no longer exists." }, 404);

      const { data: asset } = claim.asset_id
        ? await admin.from("assets").select("make, model, serial_number").eq("id", claim.asset_id).maybeSingle()
        : { data: null };
      const { data: warranty } = claim.warranty_id
        ? await admin.from("warranties").select("warranty_type, provider, policy_number, coverage_level, start_date, end_date, status").eq("id", claim.warranty_id).maybeSingle()
        : { data: null };
      const { data: history } = await admin
        .from("warranty_service_history")
        .select("service_date, service_type, engineer_name, description, parts_replaced, downtime_hours, cost, covered_under_warranty")
        .eq("claim_id", claim.id)
        .order("service_date", { ascending: false });

      return json({ claim, asset, warranty, history: history || [], invite: { vendor_email: invite!.vendor_email, expires_at: invite!.expires_at } });
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const { invite, error } = await resolveInvite(String(body.token || ""));
      if (error) return json({ error }, 400);

      const allowed = ["submitted", "in_progress", "awaiting_parts", "resolved", "rejected"];
      const status = allowed.includes(String(body.status)) ? String(body.status) : undefined;

      const patch: Record<string, unknown> = {
        vendor_reference: body.vendor_reference ?? undefined,
        vendor_notes: body.vendor_notes ?? undefined,
        resolution: body.resolution ?? undefined,
        replacement_serial: body.replacement_serial ?? undefined,
      };
      if (status) {
        patch.status = status;
        if (status === "resolved") patch.resolved_at = new Date().toISOString();
      }
      Object.keys(patch).forEach((k) => patch[k] === undefined && delete patch[k]);

      if (Object.keys(patch).length) {
        const { error: upErr } = await admin.from("warranty_claims").update(patch).eq("id", invite!.claim_id);
        if (upErr) return json({ error: upErr.message }, 400);
      }

      if (body.service_entry && (body.service_entry.description || body.service_entry.service_type)) {
        const claimRow = await admin.from("warranty_claims").select("asset_id, warranty_id").eq("id", invite!.claim_id).maybeSingle();
        const { error: histErr } = await admin.from("warranty_service_history").insert({
          claim_id: invite!.claim_id,
          asset_id: claimRow.data?.asset_id ?? null,
          warranty_id: claimRow.data?.warranty_id ?? null,
          vendor_id: invite!.vendor_id,
          service_date: body.service_entry.service_date || new Date().toISOString().slice(0, 10),
          service_type: body.service_entry.service_type || "repair",
          engineer_name: body.service_entry.engineer_name || null,
          description: body.service_entry.description || null,
          parts_replaced: body.service_entry.parts_replaced || null,
          downtime_hours: Number(body.service_entry.downtime_hours || 0),
          cost: Number(body.service_entry.cost || 0),
          covered_under_warranty: body.service_entry.covered_under_warranty !== false,
          source: "vendor_portal",
        });
        if (histErr) return json({ error: histErr.message }, 400);
      }

      await admin.from("warranty_portal_invites").update({ used_at: new Date().toISOString() }).eq("id", invite!.id);
      return json({ ok: true });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err: any) {
    console.error("warranty-portal-public error", err);
    return json({ error: err.message }, 500);
  }
});
