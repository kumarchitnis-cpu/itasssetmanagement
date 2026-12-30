// Approval engine: matches a policy for the entity, materializes approval steps,
// resolves delegation, and handles auto-approval.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type EntityType = "purchase_requisition" | "purchase_order" | "rfq" | "invoice";

interface StartPayload {
  action: "start";
  entity_type: EntityType;
  entity_id: string;
  entity_reference?: string;
  amount?: number | null;
  department?: string | null;
  category?: string | null;
  priority?: string | null;
  is_emergency?: boolean | null;
  requester_id?: string | null;
}

interface DecidePayload {
  action: "decide";
  approval_id: string;
  decision: "approved" | "rejected";
  notes?: string;
  signature_name?: string;
}

type Payload = StartPayload | DecidePayload;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return json({ error: "Unauthorized" }, 401);
    }
    const userClient = createClient(supabaseUrl, anon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userRes?.user) return json({ error: "Unauthorized" }, 401);
    const uid = userRes.user.id;

    const admin = createClient(supabaseUrl, service);
    const body = (await req.json()) as Payload;

    if (body.action === "start") {
      return await startWorkflow(admin, body, uid);
    }
    if (body.action === "decide") {
      return await decide(admin, userClient, body, uid, req);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("approval-engine error", e);
    return json({ error: (e as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function pickPolicy(admin: ReturnType<typeof createClient>, p: StartPayload) {
  const { data: policies } = await admin
    .from("approval_policies")
    .select("*")
    .eq("entity_type", p.entity_type)
    .eq("is_active", true)
    .order("priority_order", { ascending: true });
  if (!policies) return null;
  const amt = p.amount ?? 0;
  for (const pol of policies) {
    if (pol.min_amount != null && amt < Number(pol.min_amount)) continue;
    if (pol.max_amount != null && amt > Number(pol.max_amount)) continue;
    if (pol.department && p.department && pol.department !== p.department) continue;
    if (pol.category && p.category && pol.category !== p.category) continue;
    if (pol.priority && p.priority && pol.priority !== p.priority) continue;
    if (pol.is_emergency != null && !!pol.is_emergency !== !!p.is_emergency) continue;
    return pol;
  }
  return null;
}

async function resolveApprover(
  admin: ReturnType<typeof createClient>,
  step: { approver_role?: string | null; approver_user_id?: string | null },
  requesterId?: string | null,
): Promise<{ approverId: string | null; delegatedFrom: string | null }> {
  let approverId: string | null = step.approver_user_id ?? null;
  if (!approverId && step.approver_role) {
    // Pick any user with that role (excluding requester)
    const { data } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("role", step.approver_role)
      .limit(20);
    const candidate = data?.find((r) => r.user_id !== requesterId);
    approverId = candidate?.user_id ?? null;
  }
  let delegatedFrom: string | null = null;
  if (approverId) {
    const { data: del } = await admin.rpc("get_active_delegate", { _user_id: approverId });
    if (del) {
      delegatedFrom = approverId;
      approverId = del as unknown as string;
    }
  }
  return { approverId, delegatedFrom };
}

async function startWorkflow(
  admin: ReturnType<typeof createClient>,
  p: StartPayload,
  uid: string,
) {
  const policy = await pickPolicy(admin, p);
  if (!policy) {
    return json({ ok: true, matched: false, message: "No policy matched; falling back to legacy flow" });
  }
  if (policy.auto_approve) {
    // Skip approvals, mark entity approved
    await markEntityApproved(admin, p.entity_type, p.entity_id, uid);
    return json({ ok: true, matched: true, auto_approved: true, policy_id: policy.id });
  }
  const { data: steps } = await admin
    .from("approval_policy_steps")
    .select("*")
    .eq("policy_id", policy.id)
    .order("step_order", { ascending: true });
  if (!steps || steps.length === 0) {
    return json({ ok: true, matched: true, message: "Policy has no steps; nothing to do" });
  }
  const isParallel = policy.mode === "parallel";
  const rows: Record<string, unknown>[] = [];
  for (const s of steps) {
    const { approverId, delegatedFrom } = await resolveApprover(admin, s, p.requester_id);
    const sla = Number(s.sla_hours ?? 24);
    rows.push({
      entity_type: p.entity_type,
      entity_id: p.entity_id,
      entity_reference: p.entity_reference ?? null,
      step_order: s.step_order,
      approver_id: approverId,
      approver_role: s.approver_role,
      status: "pending",
      policy_id: policy.id,
      policy_step_id: s.id,
      is_parallel: isParallel,
      sla_hours: sla,
      sla_due_at: new Date(Date.now() + sla * 3600 * 1000).toISOString(),
      delegated_from: delegatedFrom,
    });
  }
  const { data: inserted, error } = await admin.from("approvals").insert(rows).select("id, approver_id, step_order");
  if (error) return json({ error: error.message }, 400);

  // Notify first step approver(s)
  const firstOrder = rows[0].step_order;
  const initial = inserted?.filter((r) => (isParallel ? true : r.step_order === firstOrder)) ?? [];
  for (const a of initial) {
    if (!a.approver_id) continue;
    await admin.from("notifications").insert({
      user_id: a.approver_id,
      type: "approval_request",
      priority: "high",
      title: `Approval required: ${p.entity_reference ?? p.entity_type}`,
      message: `You have a pending ${p.entity_type.replace(/_/g, " ")} to review.`,
      entity_type: p.entity_type,
      entity_id: p.entity_id,
      link: entityLink(p.entity_type, p.entity_id),
      is_read: false,
    });
  }
  return json({ ok: true, matched: true, policy_id: policy.id, count: inserted?.length ?? 0 });
}

async function decide(
  admin: ReturnType<typeof createClient>,
  userClient: ReturnType<typeof createClient>,
  p: DecidePayload,
  uid: string,
  req: Request,
) {
  const { data: appr, error: fetchErr } = await admin
    .from("approvals").select("*").eq("id", p.approval_id).maybeSingle();
  if (fetchErr || !appr) return json({ error: "Approval not found" }, 404);
  if (appr.status !== "pending") return json({ error: "Already decided" }, 409);
  if (appr.approver_id && appr.approver_id !== uid) {
    return json({ error: "You are not the assigned approver" }, 403);
  }
  // Sequential guard: earlier steps must be approved
  if (!appr.is_parallel && appr.step_order > 1) {
    const { data: prior } = await admin
      .from("approvals")
      .select("status,step_order")
      .eq("entity_type", appr.entity_type)
      .eq("entity_id", appr.entity_id)
      .lt("step_order", appr.step_order);
    if (prior?.some((r) => r.status !== "approved")) {
      return json({ error: "Previous step not approved yet" }, 409);
    }
  }
  // Digital signature
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const encoder = new TextEncoder();
  const rawSig = `${uid}|${p.approval_id}|${p.decision}|${Date.now()}`;
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(rawSig));
  const sigHex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");

  const { error: updErr } = await admin.from("approvals").update({
    status: p.decision,
    decision_notes: p.notes ?? null,
    decided_at: new Date().toISOString(),
    signature_hash: sigHex,
    signature_ip: ip,
    signature_name: p.signature_name ?? null,
    signed_at: new Date().toISOString(),
  }).eq("id", p.approval_id);
  if (updErr) return json({ error: updErr.message }, 400);

  // If rejected → reject entity, cancel other pending
  if (p.decision === "rejected") {
    await admin.from("approvals")
      .update({ status: "cancelled", decided_at: new Date().toISOString() })
      .eq("entity_type", appr.entity_type).eq("entity_id", appr.entity_id).eq("status", "pending");
    await markEntityRejected(admin, appr.entity_type, appr.entity_id, p.notes);
    return json({ ok: true, final: "rejected" });
  }

  // Approved: check if any other pending remain
  const { data: pending } = await admin.from("approvals")
    .select("id,step_order,approver_id,is_parallel")
    .eq("entity_type", appr.entity_type).eq("entity_id", appr.entity_id).eq("status", "pending");
  if (!pending || pending.length === 0) {
    await markEntityApproved(admin, appr.entity_type, appr.entity_id, uid);
    return json({ ok: true, final: "approved" });
  }
  // Sequential: notify next step approver
  if (!appr.is_parallel) {
    const next = pending.sort((a, b) => a.step_order - b.step_order)[0];
    if (next?.approver_id) {
      await admin.from("notifications").insert({
        user_id: next.approver_id,
        type: "approval_request",
        priority: "high",
        title: `Approval required (step ${next.step_order})`,
        message: `Previous step approved; your review is required.`,
        entity_type: appr.entity_type,
        entity_id: appr.entity_id,
        link: entityLink(appr.entity_type, appr.entity_id),
        is_read: false,
      });
    }
  }
  return json({ ok: true, final: "in_progress" });
}

function entityLink(type: string, id: string) {
  if (type === "purchase_requisition") return `/purchase-requisitions?id=${id}`;
  if (type === "purchase_order") return `/purchase-orders/${id}`;
  if (type === "invoice") return `/invoices/${id}`;
  if (type === "rfq") return `/rfq?id=${id}`;
  return "/notifications";
}

async function markEntityApproved(
  admin: ReturnType<typeof createClient>,
  type: string, id: string, uid: string,
) {
  if (type === "purchase_requisition") {
    await admin.from("purchase_requisitions")
      .update({ status: "Approved", approved_by: uid, approved_at: new Date().toISOString() })
      .eq("id", id);
  } else if (type === "purchase_order") {
    await admin.from("purchase_orders").update({ status: "Approved" }).eq("id", id);
  } else if (type === "invoice") {
    await admin.from("invoices").update({ status: "Approved" }).eq("id", id);
  } else if (type === "rfq") {
    await admin.from("rfqs").update({ status: "Approved" }).eq("id", id);
  }
}

async function markEntityRejected(
  admin: ReturnType<typeof createClient>,
  type: string, id: string, reason?: string,
) {
  if (type === "purchase_requisition") {
    await admin.from("purchase_requisitions")
      .update({ status: "Rejected", rejection_reason: reason ?? null }).eq("id", id);
  } else if (type === "purchase_order") {
    await admin.from("purchase_orders").update({ status: "Rejected" }).eq("id", id);
  } else if (type === "invoice") {
    await admin.from("invoices").update({ status: "Rejected" }).eq("id", id);
  } else if (type === "rfq") {
    await admin.from("rfqs").update({ status: "Rejected" }).eq("id", id);
  }
}
