// Send RFQ invitations to vendors via Resend. Auth required (admin/manager).
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const authed = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const token = authHeader.replace("Bearer ", "");
  const { data: claims, error: cErr } = await authed.auth.getClaims(token);
  if (cErr || !claims?.claims?.sub) return json({ error: "Unauthorized" }, 401);

  const svc = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: isMgr } = await svc.rpc("is_admin_or_manager", {
    _user_id: claims.claims.sub,
  });
  if (!isMgr) return json({ error: "Forbidden" }, 403);

  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!RESEND_API_KEY) return json({ error: "Email service not configured" }, 503);

  try {
    const { rfqInviteId, appUrl } = await req.json();
    if (!rfqInviteId) return json({ error: "rfqInviteId required" }, 400);

    const { data: invite } = await svc
      .from("rfq_vendors")
      .select("*, vendors(vendor_name, contact_email, contact_person), rfqs(rfq_number, title, deadline)")
      .eq("id", rfqInviteId)
      .maybeSingle();
    if (!invite) return json({ error: "Invite not found" }, 404);

    const to = invite.invite_email || invite.vendors?.contact_email;
    if (!to) return json({ error: "No vendor email on file" }, 400);
    if (!invite.invite_token) return json({ error: "Invite token missing" }, 400);

    const link = `${appUrl || ""}/rfq-quote/${invite.invite_token}`;
    const deadline = invite.rfqs?.deadline ? new Date(invite.rfqs.deadline).toLocaleDateString() : "TBD";
    const html = `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
        <div style="background:linear-gradient(135deg,#0f766e,#0284c7);color:#fff;padding:20px 24px;border-radius:12px;">
          <h1 style="margin:0;font-size:20px;">Request for Quotation</h1>
          <p style="margin:6px 0 0;opacity:.9;">${invite.rfqs?.rfq_number || ""} — ${invite.rfqs?.title || ""}</p>
        </div>
        <div style="padding:20px 4px;">
          <p>Hello ${invite.vendors?.contact_person || invite.vendors?.vendor_name || "Vendor"},</p>
          <p>You are invited to submit a quotation for the above request. Please open the secure link below to review the requirements and submit your quote.</p>
          <p><strong>Deadline:</strong> ${deadline}</p>
          <p style="margin:24px 0;">
            <a href="${link}" style="background:#0f766e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600;">Submit Quotation</a>
          </p>
          <p style="font-size:12px;color:#64748b;">Or copy this link into your browser:<br/>${link}</p>
          <p style="font-size:12px;color:#64748b;">This link is unique to your organization. Do not share it.</p>
        </div>
      </div>`;

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "Procure Management <onboarding@resend.dev>",
        to: [to],
        subject: `RFQ ${invite.rfqs?.rfq_number || ""}: ${invite.rfqs?.title || "Quotation invited"}`,
        html,
      }),
    });
    if (!resp.ok) {
      const t = await resp.text();
      console.error("Resend error", resp.status, t);
      return json({ error: "Failed to send email", details: t }, resp.status);
    }

    await svc
      .from("rfq_vendors")
      .update({ sent_at: new Date().toISOString(), status: "Sent", invite_email: to })
      .eq("id", rfqInviteId);

    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
