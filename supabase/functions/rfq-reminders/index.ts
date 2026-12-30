// Scheduled RFQ expiration reminders + auto-expire.
// Triggered by pg_cron via net.http_post with a shared secret header.
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const CRON_SECRET = Deno.env.get("RFQ_CRON_SECRET") || Deno.env.get("BACKFILL_CRON_SECRET");
  const provided = req.headers.get("x-cron-secret") || new URL(req.url).searchParams.get("secret");
  if (!CRON_SECRET || provided !== CRON_SECRET) return json({ error: "Unauthorized" }, 401);

  const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  const APP_URL = Deno.env.get("APP_PUBLIC_URL") || "https://itasssetmanagement.lovable.app";
  const now = new Date();

  // 1) Expire RFQs whose deadline has passed
  const { data: expired } = await svc
    .from("rfqs")
    .update({ status: "Cancelled" })
    .lt("deadline", now.toISOString().slice(0, 10))
    .in("status", ["Sent", "Responses In", "Draft"])
    .select("id, rfq_number");
  await svc
    .from("rfq_vendors")
    .update({ status: "Expired" })
    .in("status", ["Invited", "Sent"])
    .in("rfq_id", (expired as any[] || []).map((r) => r.id));

  // 2) Send reminders 48h and 24h before deadline for un-submitted invites
  const { data: openInvites } = await svc
    .from("rfq_vendors")
    .select("id, invite_token, invite_email, sent_at, submitted_at, last_reminder_at, vendors(vendor_name, contact_email, contact_person), rfqs!inner(rfq_number, title, deadline, status)")
    .in("status", ["Invited", "Sent"])
    .is("submitted_at", null);

  const reminded: string[] = [];
  for (const inv of (openInvites as any[]) || []) {
    if (!inv.rfqs?.deadline || inv.rfqs.status === "Cancelled" || inv.rfqs.status === "Awarded") continue;
    const to = inv.invite_email || inv.vendors?.contact_email;
    if (!to || !inv.invite_token) continue;

    const deadlineDate = new Date(inv.rfqs.deadline);
    const hoursLeft = (deadlineDate.getTime() - now.getTime()) / 3600_000;
    if (hoursLeft < 0 || hoursLeft > 72) continue;

    // Debounce: skip if reminded in the last 20h
    if (inv.last_reminder_at && (now.getTime() - new Date(inv.last_reminder_at).getTime()) < 20 * 3600_000) continue;

    const bucket = hoursLeft <= 6 ? "final" : hoursLeft <= 30 ? "24h" : "48h";
    const link = `${APP_URL}/rfq-quote/${inv.invite_token}`;
    const subject = bucket === "final"
      ? `⏰ Final reminder: RFQ ${inv.rfqs.rfq_number} closes soon`
      : `Reminder: RFQ ${inv.rfqs.rfq_number} closes on ${deadlineDate.toLocaleDateString()}`;
    const html = `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#0f172a;">
        <div style="background:linear-gradient(135deg,#b45309,#0f766e);color:#fff;padding:20px 24px;border-radius:12px;">
          <h1 style="margin:0;font-size:20px;">RFQ Reminder</h1>
          <p style="margin:6px 0 0;opacity:.9;">${inv.rfqs.rfq_number} — ${inv.rfqs.title || ""}</p>
        </div>
        <div style="padding:20px 4px;">
          <p>Hello ${inv.vendors?.contact_person || inv.vendors?.vendor_name || "Vendor"},</p>
          <p>This is a friendly reminder that your quotation for the above RFQ is still pending.
             The deadline is <strong>${deadlineDate.toLocaleString()}</strong>${bucket === "final" ? " — only a few hours remain." : "."}</p>
          <p style="margin:24px 0;">
            <a href="${link}" style="background:#0f766e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600;">Submit Quotation</a>
          </p>
          <p style="font-size:12px;color:#64748b;">If you have already submitted, please ignore this message.</p>
        </div>
      </div>`;

    if (RESEND_API_KEY) {
      try {
        const resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
          body: JSON.stringify({
            from: "Procure Management <onboarding@resend.dev>",
            to: [to], subject, html,
          }),
        });
        if (!resp.ok) console.error("Resend error", resp.status, await resp.text());
      } catch (e) { console.error(e); }
    }

    await svc.from("rfq_vendors").update({ last_reminder_at: now.toISOString() }).eq("id", inv.id);
    reminded.push(inv.id);
  }

  return json({ ok: true, expired: (expired as any[] || []).length, reminded: reminded.length });
});
