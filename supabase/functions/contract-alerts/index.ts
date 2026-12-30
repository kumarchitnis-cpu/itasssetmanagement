// Daily cron: contract expiry alerts + auto-renewal reminders (in-app notifications).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  const cronSecret = Deno.env.get("CONTRACT_CRON_SECRET");
  if (cronSecret && req.headers.get("x-cron-secret") !== cronSecret) {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: u } = await userClient.auth.getUser();
    const { data: role } = u.user
      ? await userClient.from("user_roles").select("role").eq("user_id", u.user.id).in("role", ["admin", "manager"]).maybeSingle()
      : { data: null } as any;
    if (!role) {
      return new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  try {
    const today = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const todayIso = iso(today);

    const { data: contracts, error } = await supabase
      .from("contracts")
      .select("id, contract_number, title, end_date, auto_renew, renewal_notice_days, status, renewal_status, renewed_to_id, created_by")
      .not("end_date", "is", null)
      .neq("status", "terminated");
    if (error) throw error;

    const { data: admins } = await supabase.from("user_roles").select("user_id").in("role", ["admin", "manager"]);

    const notifications: any[] = [];
    for (const c of contracts || []) {
      const days = Math.ceil((new Date(String(c.end_date)).getTime() - new Date(todayIso).getTime()) / 86400000);
      const notice = Number(c.renewal_notice_days || 30);
      let kind: string | null = null;
      let title = "";
      if (days < 0) { kind = "contract_expired"; title = `Contract ${c.contract_number} has expired`; }
      else if (days === 0) { kind = "contract_expiring_today"; title = `Contract ${c.contract_number} expires today`; }
      else if (days <= notice) { kind = "contract_renewal_due"; title = `Contract ${c.contract_number} expires in ${days} days`; }
      if (!kind) continue;

      const { data: existing } = await supabase
        .from("notifications").select("id")
        .eq("entity_type", "contract").eq("entity_id", c.id).eq("type", kind)
        .gte("created_at", `${todayIso}T00:00:00Z`).maybeSingle();
      if (existing) continue;

      const recipients = new Set<string>();
      if (c.created_by) recipients.add(c.created_by);
      (admins || []).forEach((r: any) => recipients.add(r.user_id));

      const msg = `${c.title} ends on ${String(c.end_date).slice(0, 10)}.` +
        (c.auto_renew ? " Auto-renewal is enabled — confirm the renewal terms." : " Start the renewal workflow if this contract should continue.") +
        (c.renewed_to_id ? " A renewal draft already exists." : "");

      for (const uid of recipients) {
        notifications.push({
          user_id: uid, type: kind, priority: days < 0 ? "urgent" : "high",
          title, message: msg, link: "/contracts",
          entity_type: "contract", entity_id: c.id, is_read: false,
        });
      }

      if (days < 0 && c.status !== "expired") {
        await supabase.from("contracts").update({ status: "expired" }).eq("id", c.id);
      }
    }

    if (notifications.length) await supabase.from("notifications").insert(notifications);

    return new Response(JSON.stringify({ ok: true, sent: notifications.length }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("contract-alerts error", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
