// Public RFQ vendor quote portal. verify_jwt = false. Token-scoped access.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token") || "";
    if (!token) return json({ error: "Missing token" }, 400);

    // Load invite by token
    const { data: invite, error: inviteErr } = await supabase
      .from("rfq_vendors")
      .select("*, vendors(vendor_name, contact_email)")
      .eq("invite_token", token)
      .maybeSingle();

    if (inviteErr || !invite) return json({ error: "Invalid or expired link" }, 404);

    if (invite.token_expires_at && new Date(invite.token_expires_at) < new Date()) {
      return json({ error: "This RFQ invitation has expired" }, 410);
    }

    // Load parent RFQ
    const { data: rfq } = await supabase
      .from("rfqs")
      .select("id, rfq_number, title, description, deadline, status, is_awarded, event_type, current_round, sealed_bidding")
      .eq("id", invite.rfq_id)
      .maybeSingle();

    if (!rfq) return json({ error: "RFQ not found" }, 404);
    if (rfq.is_awarded || rfq.status === "Awarded" || rfq.status === "Cancelled") {
      return json({ error: "This RFQ is closed to new quotes", rfq, invite }, 410);
    }

    if (req.method === "GET") {
      const { data: lineItems } = await supabase
        .from("rfq_line_items")
        .select("*")
        .eq("rfq_id", rfq.id)
        .is("vendor_id", null)
        .order("created_at", { ascending: true });

      const { data: myLines } = await supabase
        .from("rfq_line_items")
        .select("*")
        .eq("rfq_id", rfq.id)
        .eq("vendor_id", invite.vendor_id);

      return json({ rfq, invite, lineItems: lineItems || [], myLines: myLines || [] });
    }

    if (req.method === "POST") {
      if (rfq.deadline && rfq.deadline < new Date().toISOString().slice(0, 10)) {
        return json({ error: "The submission deadline has passed" }, 410);
      }
      const body = await req.json();
      const {
        submitted_by_name,
        submitted_by_email,
        total_quote,
        delivery_days,
        payment_terms,
        warranty_months,
        technical_notes,
        commercial_terms,
        notes,
        lines, // [{ id: templateLineId, quoted_unit_price, quoted_lead_time_days, warranty_months, quote_notes, item_description, quantity }]
      } = body || {};

      if (!submitted_by_name || !submitted_by_email) {
        return json({ error: "Name and email are required" }, 400);
      }
      if (rfq.event_type === "RFI" && !String(technical_notes || notes || "").trim()) {
        return json({ error: "An information response is required for this RFI" }, 400);
      }
      if (rfq.event_type !== "RFI" && !(Number(total_quote) > 0)) {
        return json({ error: "A positive commercial quote is required" }, 400);
      }

      const nextVersion = (invite.version || 0) + 1;

      // Snapshot BEFORE update for history
      const { error: versionError } = await supabase.from("rfq_quote_versions").insert({
        rfq_id: rfq.id,
        rfq_vendor_id: invite.id,
        vendor_id: invite.vendor_id,
        version: nextVersion,
        round_number: rfq.current_round || 1,
        submitted_by_name,
        submitted_by_email,
        snapshot: {
          total_quote,
          delivery_days,
          payment_terms,
          warranty_months,
          technical_notes,
          commercial_terms,
          notes,
          lines,
          round_number: rfq.current_round || 1,
        },
      });
      if (versionError) throw versionError;

      // Update the invite row
      const { error: inviteUpdateError } = await supabase
        .from("rfq_vendors")
        .update({
          status: "Responded",
          response_received_at: new Date().toISOString(),
          submitted_at: new Date().toISOString(),
          submitted_by_name,
          submitted_by_email,
          total_quote: total_quote ?? null,
          delivery_days: delivery_days ?? null,
          payment_terms: payment_terms ?? null,
          warranty_months: warranty_months ?? null,
          technical_notes: technical_notes ?? null,
          commercial_terms: commercial_terms ?? null,
          notes: notes ?? null,
          version: nextVersion,
          round_number: rfq.current_round || 1,
        })
        .eq("id", invite.id);
      if (inviteUpdateError) throw inviteUpdateError;

      // Replace per-vendor line rows
      if (Array.isArray(lines)) {
        const { error: deleteLinesError } = await supabase
          .from("rfq_line_items")
          .delete()
          .eq("rfq_id", rfq.id)
          .eq("vendor_id", invite.vendor_id);
        if (deleteLinesError) throw deleteLinesError;

        const rows = lines.map((l: any) => ({
          rfq_id: rfq.id,
          vendor_id: invite.vendor_id,
          item_description: l.item_description || "",
          quantity: Number(l.quantity) || 1,
          quoted_unit_price: l.quoted_unit_price ?? null,
          quoted_lead_time_days: l.quoted_lead_time_days ?? null,
          warranty_months: l.warranty_months ?? null,
          quote_notes: l.quote_notes ?? null,
          unit_price: l.quoted_unit_price ?? null,
          lead_time_days: l.quoted_lead_time_days ?? null,
        }));
        if (rows.length) {
          const { error: insertLinesError } = await supabase.from("rfq_line_items").insert(rows);
          if (insertLinesError) throw insertLinesError;
        }
      }

      // Mark parent RFQ as "Responses In" if still open
      if (rfq.status === "Sent") {
        const { error: statusError } = await supabase.from("rfqs")
          .update({ status: "Responses In" }).eq("id", rfq.id);
        if (statusError) throw statusError;
      }

      return json({ ok: true, version: nextVersion });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (e) {
    console.error("rfq-public error", e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
