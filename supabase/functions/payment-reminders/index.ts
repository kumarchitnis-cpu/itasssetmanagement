// Payment reminder cron: creates in-app notifications for invoices whose due_date
// is approaching (T-7, T-3, T-0) or overdue. Idempotent per (invoice_id, kind, day).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  renderTemplate,
  resolveTemplate,
  type EscalationTemplates,
} from "../_shared/escalationTemplates.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Cron secret guard (allow JWT-authenticated admin/manager as fallback)
  const cronSecret = Deno.env.get("PAYMENT_REMINDER_CRON_SECRET");
  const supplied = req.headers.get("x-cron-secret");
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  if (cronSecret) {
    if (supplied !== cronSecret) {
      // Fallback: allow signed-in admin/manager
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const userClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_ANON_KEY") ?? "",
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: u } = await userClient.auth.getUser();
      if (!u.user) {
        return new Response(JSON.stringify({ error: "unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: role } = await userClient
        .from("user_roles")
        .select("role")
        .eq("user_id", u.user.id)
        .in("role", ["admin", "manager"])
        .maybeSingle();
      if (!role) {
        return new Response(JSON.stringify({ error: "forbidden" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }
  }

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const plusDays = (n: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + n);
      return iso(d);
    };

    // Only consider invoices that are not fully paid.
    // We approximate "unpaid" as approval_status != 'rejected' AND total_amount > sum(payments).
    const { data: invoices, error } = await supabase
      .from("invoices")
      .select(
        "id, invoice_number, vendor_id, total_amount, due_date, created_by, approval_status",
      )
      .not("due_date", "is", null)
      .neq("approval_status", "rejected");

    if (error) throw error;

    // Load AP escalation config
    const { data: apCfg } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "ap_escalation")
      .maybeSingle();
    const escalation = ((apCfg as any)?.value || {}) as {
      enabled?: boolean;
      ap_owner_id?: string;
      backup_contact_id?: string;
      levels?: { days_overdue: number; label: string; channels?: string[] }[];
      templates?: EscalationTemplates;
    };
    const escalationLevels = (escalation.enabled !== false && escalation.ap_owner_id)
      ? (escalation.levels || []).filter((l) => Number.isFinite(l.days_overdue) && l.days_overdue > 0)
          .sort((a, b) => a.days_overdue - b.days_overdue)
      : [];
    const templates = escalation.templates;

    // Vendor names for {{vendor_name}} substitution
    const vendorIds = Array.from(
      new Set(((invoices || []) as any[]).map((i) => i.vendor_id).filter(Boolean)),
    );
    const vendorNameMap = new Map<string, string>();
    if (vendorIds.length) {
      const { data: vendorRows } = await supabase
        .from("vendors")
        .select("id, vendor_name")
        .in("id", vendorIds);
      (vendorRows || []).forEach((v: any) => vendorNameMap.set(v.id, v.vendor_name || "Vendor"));
    }
    const APP_URL = Deno.env.get("APP_PUBLIC_URL") || "https://itasssetmanagement.lovable.app";

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const dispatched = { email: 0, slack: 0, sms: 0 };

    const sendEmail = async (to: string, subject: string, html: string) => {
      if (!RESEND_API_KEY || !to) return;
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
          body: JSON.stringify({ from: "Procure Management <onboarding@resend.dev>", to: [to], subject, html }),
        });
        if (r.ok) dispatched.email++;
        else console.error("escalation email failed", await r.text());
      } catch (e) { console.error("escalation email error", e); }
    };

    const sendSlack = async (webhook: string, text: string) => {
      if (!webhook) return;
      try {
        const r = await fetch(webhook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (r.ok) dispatched.slack++;
        else console.error("escalation slack failed", await r.text());
      } catch (e) { console.error("escalation slack error", e); }
    };


    const notifications: any[] = [];
    const buckets = [
      { kind: "invoice_due_7", offset: 7, priority: "normal", label: "in 7 days" },
      { kind: "invoice_due_3", offset: 3, priority: "high", label: "in 3 days" },
      { kind: "invoice_due_0", offset: 0, priority: "high", label: "today" },
      { kind: "invoice_overdue", offset: -1, priority: "high", label: "overdue" },
    ];

    const daysBetween = (a: string, b: Date) => {
      const d1 = new Date(a + "T00:00:00Z").getTime();
      const d2 = new Date(iso(b) + "T00:00:00Z").getTime();
      return Math.floor((d2 - d1) / 86400000);
    };

    for (const inv of invoices || []) {
      if (!inv.due_date) continue;
      const dueIso = String(inv.due_date).slice(0, 10);

      // Sum payments
      const { data: pays } = await supabase
        .from("vendor_payments")
        .select("payment_amount")
        .eq("invoice_id", inv.id);
      const paid = (pays || []).reduce(
        (s: number, r: any) => s + Number(r.payment_amount || 0),
        0,
      );
      if (Number(inv.total_amount || 0) > 0 && paid >= Number(inv.total_amount)) continue;

      let bucket: (typeof buckets)[number] | null = null;
      if (dueIso === plusDays(7)) bucket = buckets[0];
      else if (dueIso === plusDays(3)) bucket = buckets[1];
      else if (dueIso === plusDays(0)) bucket = buckets[2];
      else if (dueIso < iso(today)) bucket = buckets[3];

      if (bucket) {
        // Idempotency: skip if a notification of this kind already exists today
        const { data: existing } = await supabase
          .from("notifications")
          .select("id")
          .eq("entity_type", "invoice")
          .eq("entity_id", inv.id)
          .eq("type", bucket.kind)
          .gte("created_at", `${iso(today)}T00:00:00Z`)
          .maybeSingle();
        if (!existing) {
          // Notify creator and all admins/managers
          const recipients = new Set<string>();
          if (inv.created_by) recipients.add(inv.created_by);
          const { data: admins } = await supabase
            .from("user_roles")
            .select("user_id")
            .in("role", ["admin", "manager"]);
          (admins || []).forEach((r: any) => recipients.add(r.user_id));

          const isOverdue = bucket.kind === "invoice_overdue";
          const recipientIds = Array.from(recipients);
          const { data: prefsRows } = await supabase
            .from("notification_preferences")
            .select("user_id, in_app_enabled, invoice_due_alerts, invoice_overdue_alerts")
            .in("user_id", recipientIds);
          const prefsMap = new Map<string, any>((prefsRows || []).map((r: any) => [r.user_id, r]));

          for (const uid of recipientIds) {
            const p = prefsMap.get(uid);
            if (p) {
              if (p.in_app_enabled === false) continue;
              if (isOverdue && p.invoice_overdue_alerts === false) continue;
              if (!isOverdue && p.invoice_due_alerts === false) continue;
            }
            notifications.push({
              user_id: uid,
              type: bucket.kind,
              priority: bucket.priority,
              title: `Invoice ${inv.invoice_number} — payment ${bucket.label}`,
              message: `Payment of ₹${Number(inv.total_amount || 0).toLocaleString()} is due on ${dueIso}.`,
              link: `/invoices/${inv.id}`,
              entity_type: "invoice",
              entity_id: inv.id,
              is_read: false,
            });
          }
        }
      }

      // Escalation workflow: fire once per (invoice, level) when overdue crosses threshold
      if (dueIso < iso(today) && escalationLevels.length > 0) {
        const daysOverdue = daysBetween(dueIso, today);
        for (let i = 0; i < escalationLevels.length; i++) {
          const lvl = escalationLevels[i];
          if (daysOverdue < lvl.days_overdue) break;
          const kind = `invoice_escalation_L${i + 1}`;

          const { data: alreadyFired } = await supabase
            .from("notifications")
            .select("id")
            .eq("entity_type", "invoice")
            .eq("entity_id", inv.id)
            .eq("type", kind)
            .maybeSingle();
          if (alreadyFired) continue;

          // Recipients: AP owner always; backup from level 2; admins from last level
          const escRecipients = new Set<string>();
          if (escalation.ap_owner_id) escRecipients.add(escalation.ap_owner_id);
          if (i >= 1 && escalation.backup_contact_id) escRecipients.add(escalation.backup_contact_id);
          if (i >= escalationLevels.length - 1) {
            const { data: adminIds } = await supabase
              .from("user_roles")
              .select("user_id")
              .eq("role", "admin");
            (adminIds || []).forEach((r: any) => escRecipients.add(r.user_id));
          }

          const escIds = Array.from(escRecipients);
          if (escIds.length === 0) continue;

          // Channels configured for this escalation level (progressive: in_app -> email -> slack ...)
          const levelChannels = (lvl.channels && lvl.channels.length ? lvl.channels : ["in_app"]).map((c) => String(c));

          const { data: prefsRows } = await supabase
            .from("notification_preferences")
            .select("user_id, in_app_enabled, email_enabled, slack_enabled, sms_enabled, invoice_overdue_alerts")
            .in("user_id", escIds);
          const prefsMap = new Map<string, any>((prefsRows || []).map((r: any) => [r.user_id, r]));

          const { data: chanRows } = await supabase
            .from("notification_channels")
            .select("user_id, slack_webhook_url, sms_phone")
            .in("user_id", escIds);
          const chanMap = new Map<string, any>((chanRows || []).map((r: any) => [r.user_id, r]));

          const { data: profileRows } = await supabase
            .from("profiles")
            .select("id, email, full_name")
            .in("id", escIds);
          const profileMap = new Map<string, any>((profileRows || []).map((r: any) => [r.id, r]));

          const baseVars: Record<string, string> = {
            vendor_name: vendorNameMap.get(inv.vendor_id) || "Vendor",
            invoice_number: String(inv.invoice_number ?? ""),
            invoice_amount: `₹${Number(inv.total_amount || 0).toLocaleString()}`,
            due_date: dueIso,
            days_overdue: String(daysOverdue),
            escalation_level: String(i + 1),
            level_label: lvl.label || "Escalation triggered",
            invoice_link: `${APP_URL}/invoices/${inv.id}`,
          };
          const usedChannels: string[] = [];

          for (const uid of escIds) {
            const p = prefsMap.get(uid);
            if (p && p.invoice_overdue_alerts === false) continue;

            const profile = profileMap.get(uid);
            const vars = {
              ...baseVars,
              recipient_name: profile?.full_name || profile?.email || "there",
            };

            if (levelChannels.includes("in_app") && !(p && p.in_app_enabled === false)) {
              const tpl = resolveTemplate(templates, "in_app");
              usedChannels.push("in_app");
              notifications.push({
                user_id: uid,
                type: kind,
                priority: "urgent",
                title: renderTemplate(tpl.title || "", vars),
                message: renderTemplate(tpl.body, vars),
                link: `/invoices/${inv.id}`,
                entity_type: "invoice",
                entity_id: inv.id,
                is_read: false,
              });
            }

            if (levelChannels.includes("email") && !(p && p.email_enabled === false)) {
              const email = profile?.email;
              if (email) {
                const tpl = resolveTemplate(templates, "email");
                usedChannels.push("email");
                await sendEmail(
                  email,
                  renderTemplate(tpl.subject || "", vars),
                  renderTemplate(tpl.body, vars),
                );
              }
            }

            if (levelChannels.includes("slack") && p?.slack_enabled !== false) {
              const hook = chanMap.get(uid)?.slack_webhook_url;
              if (hook) {
                const tpl = resolveTemplate(templates, "slack");
                usedChannels.push("slack");
                await sendSlack(hook, renderTemplate(tpl.body, vars));
              }
            }

            if (levelChannels.includes("sms") && p?.sms_enabled === true && chanMap.get(uid)?.sms_phone) {
              // SMS provider not configured; message rendered and recorded for audit only.
              const tpl = resolveTemplate(templates, "sms");
              renderTemplate(tpl.body, vars);
              usedChannels.push("sms_skipped");
            }
          }

          try {
            await supabase.rpc("log_audit_entry", {
              _action: "escalate",
              _table_name: "invoices",
              _record_id: inv.id,
              _new_data: {
                level: i + 1,
                days_overdue: daysOverdue,
                kind,
                recipients: escIds,
                configured_channels: levelChannels,
                delivered_channels: Array.from(new Set(usedChannels)),
              },
            });
          } catch (_) { /* audit best-effort */ }

        }
      }
    }

    if (notifications.length) {
      await supabase.from("notifications").insert(notifications);
    }

    return new Response(
      JSON.stringify({ ok: true, sent: notifications.length, dispatched }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err: any) {
    console.error("payment-reminders error", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
