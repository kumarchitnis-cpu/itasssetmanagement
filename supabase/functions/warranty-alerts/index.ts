// Daily cron: warranty expiry alerts (in-app notifications) + status refresh.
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

  // Cron secret OR an authenticated admin/manager may trigger this.
  const cronSecret = Deno.env.get("WARRANTY_CRON_SECRET");
  if (!cronSecret || req.headers.get("x-cron-secret") !== cronSecret) {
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
      ? await userClient.from("user_roles").select("role").eq("user_id", u.user.id)
          .in("role", ["admin", "manager"]).maybeSingle()
      : ({ data: null } as any);
    if (!role) {
      return new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  try {
    const todayIso = new Date().toISOString().slice(0, 10);

    const { data: warranties, error } = await supabase
      .from("warranties")
      .select("id, asset_id, serial_number, make, model, warranty_type, provider, end_date, alert_days, status, created_by, amc_contract_id")
      .not("end_date", "is", null)
      .neq("status", "void");
    if (error) throw error;

    const { data: staff } = await supabase
      .from("user_roles").select("user_id").in("role", ["admin", "manager"]);

    const notifications: any[] = [];
    let statusUpdates = 0;

    for (const w of warranties || []) {
      const days = Math.ceil(
        (new Date(String(w.end_date)).getTime() - new Date(todayIso).getTime()) / 86400000,
      );
      const lead = Number(w.alert_days || 30);

      const nextStatus = days < 0 ? "expired" : days <= lead ? "expiring" : "active";
      if (nextStatus !== w.status) {
        await supabase.from("warranties").update({ status: nextStatus }).eq("id", w.id);
        statusUpdates++;
      }

      let kind: string | null = null;
      let title = "";
      const label = `${w.make || "Asset"} ${w.model || ""} ${w.serial_number ? `(${w.serial_number})` : ""}`.trim();
      if (days < 0) { kind = "warranty_expired"; title = `Warranty expired — ${label}`; }
      else if (days === 0) { kind = "warranty_expiring_today"; title = `Warranty expires today — ${label}`; }
      else if (days <= lead) { kind = "warranty_expiring"; title = `Warranty expires in ${days} days — ${label}`; }
      if (!kind) continue;

      const { data: existing } = await supabase
        .from("notifications").select("id")
        .eq("entity_type", "warranty").eq("entity_id", w.id).eq("type", kind)
        .gte("created_at", `${todayIso}T00:00:00Z`).maybeSingle();
      if (existing) continue;

      const recipients = new Set<string>();
      if (w.created_by) recipients.add(w.created_by);
      (staff || []).forEach((r: any) => recipients.add(r.user_id));

      const message =
        `${w.warranty_type === "extended" ? "Extended warranty" : "Warranty"} from ${w.provider || "vendor"} ends on ${String(w.end_date).slice(0, 10)}.` +
        (w.amc_contract_id ? " An AMC contract is linked — confirm continued coverage." : " Consider an extended warranty or AMC renewal.");

      for (const uid of recipients) {
        notifications.push({
          user_id: uid, type: kind, priority: days < 0 ? "urgent" : "high",
          title, message, link: "/warranties",
          entity_type: "warranty", entity_id: w.id, is_read: false,
        });
      }
      await supabase.from("warranties").update({ last_alert_sent_at: new Date().toISOString() }).eq("id", w.id);
    }

    if (notifications.length) await supabase.from("notifications").insert(notifications);

    return new Response(JSON.stringify({ ok: true, alerts: notifications.length, statusUpdates }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("warranty-alerts error", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
