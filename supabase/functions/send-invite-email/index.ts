// Sends the vendor onboarding invite email via Resend.
// Requires the caller to be admin/manager (verified via JWT).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const authed = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: uErr } = await authed.auth.getUser();
  if (uErr || !userData.user) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: roles } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);
  const isPriv = (roles ?? []).some((r) => r.role === "admin" || r.role === "manager");
  if (!isPriv) return json({ error: "Forbidden" }, 403);

  const body = await req.json().catch(() => ({}));
  const { invite_id, to_email, vendor_name, invite_url, expires_at, notes, sender_name } = body ?? {};
  if (!invite_id || !to_email || !invite_url) {
    return json({ error: "Missing invite_id, to_email or invite_url" }, 400);
  }

  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!RESEND_API_KEY) {
    return json({ error: "Email sender is not configured (RESEND_API_KEY missing)." }, 503);
  }

  const brandName = sender_name || "Procure Management";
  const expiryStr = expires_at ? new Date(expires_at).toLocaleString() : "soon";
  const safeVendor = vendor_name ? String(vendor_name) : "there";

  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#f6f7fb;padding:24px;color:#0f172a">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
      <div style="background:linear-gradient(135deg,#0f172a,#1e40af);color:#fff;padding:20px 24px">
        <div style="font-size:12px;letter-spacing:1px;opacity:.8">${brandName.replace(/</g, "&lt;")}</div>
        <div style="font-size:20px;font-weight:600;margin-top:4px">Vendor Onboarding Invitation</div>
      </div>
      <div style="padding:24px">
        <p>Hi ${safeVendor.replace(/</g, "&lt;")},</p>
        <p>You've been invited to complete a vendor onboarding request. Please use the secure link below to submit your company, contact, tax and banking details.</p>
        <p style="text-align:center;margin:24px 0">
          <a href="${invite_url}" style="background:#2563eb;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Complete Onboarding</a>
        </p>
        <p style="font-size:13px;color:#475569">Or copy this URL into your browser:<br><span style="word-break:break-all">${invite_url}</span></p>
        <p style="font-size:13px;color:#475569">This link expires on <strong>${expiryStr}</strong> and can be used once.</p>
        ${notes ? `<div style="margin-top:16px;padding:12px;background:#f1f5f9;border-radius:8px;font-size:13px"><strong>Note:</strong> ${String(notes).replace(/</g, "&lt;")}</div>` : ""}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0">
        <p style="font-size:12px;color:#64748b">If you didn't expect this email, you can safely ignore it.</p>
      </div>
    </div>
  </body></html>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: `${brandName} <onboarding@resend.dev>`,
      to: [to_email],
      subject: `Vendor onboarding invitation from ${brandName}`,
      html,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    return json({ error: "Email send failed", status: res.status, details: text }, res.status);
  }

  // Mark invite as email-sent and log audit
  await admin
    .from("vendor_onboarding_invites")
    .update({ email_sent_at: new Date().toISOString() })
    .eq("id", invite_id);

  await admin.from("vendor_onboarding_invite_audit").insert({
    invite_id,
    event: "email_sent",
    actor_id: userData.user.id,
    metadata: { to: to_email },
  });

  return json({ success: true });
});
