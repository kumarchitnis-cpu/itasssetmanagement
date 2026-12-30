// Approval reminders + escalation. Runs on cron (secured via APPROVAL_CRON_SECRET).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const secret = Deno.env.get("APPROVAL_CRON_SECRET");
    const provided = req.headers.get("x-cron-secret");
    if (secret && provided !== secret) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    }
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const now = new Date();
    const soon = new Date(now.getTime() + 6 * 3600 * 1000).toISOString();

    // Pending approvals whose SLA is near or past
    const { data: pending } = await admin
      .from("approvals")
      .select("id, approver_id, entity_type, entity_id, entity_reference, step_order, sla_due_at, escalated_at, last_reminder_at, policy_step_id")
      .eq("status", "pending")
      .lt("sla_due_at", soon);
    if (!pending?.length) {
      return new Response(JSON.stringify({ ok: true, checked: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    let reminders = 0, escalations = 0;
    for (const a of pending) {
      const dueAt = a.sla_due_at ? new Date(a.sla_due_at).getTime() : 0;
      const overdue = dueAt < now.getTime();
      const lastRemind = a.last_reminder_at ? new Date(a.last_reminder_at).getTime() : 0;
      const hoursSince = (now.getTime() - lastRemind) / 3600 / 1000;

      // Send reminder if none in the last 12h
      if (hoursSince > 12 && a.approver_id) {
        await admin.from("notifications").insert({
          user_id: a.approver_id,
          type: "approval_reminder",
          priority: overdue ? "urgent" : "high",
          title: overdue ? "Approval overdue" : "Approval reminder",
          message: `${a.entity_reference ?? a.entity_type} step ${a.step_order} needs your attention.`,
          entity_type: a.entity_type,
          entity_id: a.entity_id,
          is_read: false,
        });
        await admin.from("approval_reminders_log").insert({
          approval_id: a.id, kind: "reminder", sent_to: a.approver_id, channel: "in_app",
        });
        await admin.from("approvals").update({ last_reminder_at: now.toISOString() }).eq("id", a.id);
        reminders++;
      }

      // Escalate once if overdue and not yet escalated
      if (overdue && !a.escalated_at && a.policy_step_id) {
        const { data: step } = await admin.from("approval_policy_steps")
          .select("escalate_to_role").eq("id", a.policy_step_id).maybeSingle();
        if (step?.escalate_to_role) {
          const { data: candidates } = await admin.from("user_roles")
            .select("user_id").eq("role", step.escalate_to_role).limit(10);
          const target = candidates?.[0]?.user_id;
          if (target) {
            await admin.from("approvals")
              .update({ escalated_at: now.toISOString(), escalated_to: target, approver_id: target })
              .eq("id", a.id);
            await admin.from("notifications").insert({
              user_id: target,
              type: "approval_escalation",
              priority: "urgent",
              title: `Escalated approval: ${a.entity_reference ?? a.entity_type}`,
              message: `Escalated from step ${a.step_order} for your action.`,
              entity_type: a.entity_type,
              entity_id: a.entity_id,
              is_read: false,
            });
            await admin.from("approval_reminders_log").insert({
              approval_id: a.id, kind: "escalation", sent_to: target, channel: "in_app",
            });
            escalations++;
          }
        }
      }
    }
    return new Response(JSON.stringify({ ok: true, reminders, escalations, checked: pending.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("approval-reminders", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
