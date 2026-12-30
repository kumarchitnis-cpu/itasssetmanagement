// Runtime authorization self-test.
// Admin-gated. Provisions two ephemeral test users (admin + regular),
// exercises every RLS/edge-function rule that was tightened, then cleans up.
// Returns a JSON report of pass/fail per assertion.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

type Check = { name: string; pass: boolean; detail?: string };

function ok(name: string, detail?: string): Check {
  return { name, pass: true, detail };
}
function fail(name: string, detail: string): Check {
  return { name, pass: false, detail };
}

async function signInPassword(url: string, anon: string, email: string, password: string) {
  const c = createClient(url, anon);
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`signIn failed for ${email}: ${error?.message}`);
  return data.session.access_token;
}

function userClient(url: string, anon: string, token: string): SupabaseClient {
  return createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey);

  try {
    // ---- Caller must be an admin ----
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const caller = createClient(supabaseUrl, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: userRes } = await caller.auth.getUser();
    if (!userRes?.user) return json({ error: "Unauthorized" }, 401);
    const { data: roleRow } = await caller.from("user_roles").select("role").eq("user_id", userRes.user.id).eq("role", "admin").maybeSingle();
    if (!roleRow) return json({ error: "Only admins can run the self-test" }, 403);

    const checks: Check[] = [];
    const stamp = Date.now();
    const password = `Selftest!${stamp}Aa1`;
    const emailAdmin = `selftest-admin-${stamp}@example.test`;
    const emailUser = `selftest-user-${stamp}@example.test`;

    // ---- Provision ephemeral users ----
    const { data: u1, error: e1 } = await admin.auth.admin.createUser({
      email: emailAdmin, password, email_confirm: true,
    });
    if (e1 || !u1.user) return json({ error: `create admin test user: ${e1?.message}` }, 500);
    const adminId = u1.user.id;

    const { data: u2, error: e2 } = await admin.auth.admin.createUser({
      email: emailUser, password, email_confirm: true,
    });
    if (e2 || !u2.user) {
      await admin.auth.admin.deleteUser(adminId);
      return json({ error: `create regular test user: ${e2?.message}` }, 500);
    }
    const userId = u2.user.id;

    // handle_new_user() trigger assigns 'user' by default. Upgrade the first one to admin.
    await admin.from("user_roles").delete().eq("user_id", adminId);
    await admin.from("user_roles").insert({ user_id: adminId, role: "admin" });

    const cleanup = async () => {
      // profiles + user_roles cascade off auth.users delete
      await admin.auth.admin.deleteUser(adminId).catch(() => {});
      await admin.auth.admin.deleteUser(userId).catch(() => {});
    };

    try {
      const adminToken = await signInPassword(supabaseUrl, anon, emailAdmin, password);
      const userToken = await signInPassword(supabaseUrl, anon, emailUser, password);
      const adminC = userClient(supabaseUrl, anon, adminToken);
      const userC = userClient(supabaseUrl, anon, userToken);

      // ---- Seed one row per protected table via service role ----
      const { data: seedLic } = await admin.from("software_licenses").insert({
        software_name: `selftest-lic-${stamp}`, license_key: "SEED-KEY-XYZ",
        seats_total: 1, cost: 10,
      }).select("id").maybeSingle();

      const { data: seedAmc } = await admin.from("amc_contracts").insert({
        contract_number: `AMC-SELF-${stamp}`, cost: 100, start_date: "2025-01-01", end_date: "2026-01-01",
      }).select("id").maybeSingle();

      const { data: seedReqOther } = await admin.from("purchase_requisitions").insert({
        title: `PR-other-${stamp}`, requester_id: adminId,
      }).select("id").maybeSingle();

      const { data: seedReqOwn } = await admin.from("purchase_requisitions").insert({
        title: `PR-own-${stamp}`, requester_id: userId,
      }).select("id").maybeSingle();

      // ================= RLS: read scoping =================

      // software_licenses: regular user must NOT see keys
      {
        const { data } = await userC.from("software_licenses").select("id").eq("id", seedLic!.id);
        checks.push((data?.length ?? 0) === 0
          ? ok("software_licenses: regular user cannot read")
          : fail("software_licenses: regular user cannot read", "row was visible"));
        const { data: d2 } = await adminC.from("software_licenses").select("id").eq("id", seedLic!.id);
        checks.push((d2?.length ?? 0) === 1
          ? ok("software_licenses: admin can read")
          : fail("software_licenses: admin can read", "row not visible"));
      }

      // amc_contracts: regular user blocked
      {
        const { data } = await userC.from("amc_contracts").select("id").eq("id", seedAmc!.id);
        checks.push((data?.length ?? 0) === 0
          ? ok("amc_contracts: regular user cannot read")
          : fail("amc_contracts: regular user cannot read", "row was visible"));
        const { data: d2 } = await adminC.from("amc_contracts").select("id").eq("id", seedAmc!.id);
        checks.push((d2?.length ?? 0) === 1
          ? ok("amc_contracts: admin can read")
          : fail("amc_contracts: admin can read", "row not visible"));
      }

      // purchase_requisitions: regular user only sees own
      {
        const { data } = await userC.from("purchase_requisitions").select("id")
          .in("id", [seedReqOther!.id, seedReqOwn!.id]);
        const ids = (data || []).map((r: any) => r.id);
        const seesOwn = ids.includes(seedReqOwn!.id);
        const notOther = !ids.includes(seedReqOther!.id);
        checks.push(seesOwn && notOther
          ? ok("purchase_requisitions: user sees own, not others")
          : fail("purchase_requisitions: user sees own, not others", JSON.stringify(ids)));
      }

      // ================= RLS: write scoping =================

      // stock_adjustments INSERT: regular user blocked
      {
        const { error } = await userC.from("stock_adjustments").insert({ reason: "selftest" });
        checks.push(error
          ? ok("stock_adjustments: regular user INSERT blocked", error.message)
          : fail("stock_adjustments: regular user INSERT blocked", "insert succeeded"));
      }
      // stock_transfers INSERT: regular user blocked
      {
        const { error } = await userC.from("stock_transfers").insert({ status: "draft" });
        checks.push(error
          ? ok("stock_transfers: regular user INSERT blocked")
          : fail("stock_transfers: regular user INSERT blocked", "insert succeeded"));
      }
      // approvals INSERT: regular user blocked
      {
        const { error } = await userC.from("approvals").insert({
          entity_type: "purchase_requisition", entity_id: seedReqOwn!.id, action: "approve",
        });
        checks.push(error
          ? ok("approvals: regular user INSERT blocked")
          : fail("approvals: regular user INSERT blocked", "insert succeeded"));
      }
      // maintenance_logs INSERT: regular user blocked
      {
        const { error } = await userC.from("maintenance_logs").insert({
          performed_at: new Date().toISOString(), notes: "selftest",
        });
        checks.push(error
          ? ok("maintenance_logs: regular user INSERT blocked")
          : fail("maintenance_logs: regular user INSERT blocked", "insert succeeded"));
      }
      // stock_adjustment_items ALL: regular user blocked
      {
        // First seed a parent as admin
        const { data: sa } = await admin.from("stock_adjustments").insert({ reason: "selftest-parent" }).select("id").maybeSingle();
        const { error } = await userC.from("stock_adjustment_items").insert({
          adjustment_id: sa!.id, quantity_change: 1,
        });
        checks.push(error
          ? ok("stock_adjustment_items: regular user write blocked")
          : fail("stock_adjustment_items: regular user write blocked", "insert succeeded"));
        await admin.from("stock_adjustments").delete().eq("id", sa!.id);
      }

      // pr_line_items: user can write to own requisition, not to another's
      {
        const { error: e_own } = await userC.from("pr_line_items").insert({
          pr_id: seedReqOwn!.id, item_description: "own", quantity: 1,
        });
        checks.push(!e_own
          ? ok("pr_line_items: owner can write to own requisition")
          : fail("pr_line_items: owner can write to own requisition", e_own.message));
        const { error: e_other } = await userC.from("pr_line_items").insert({
          pr_id: seedReqOther!.id, item_description: "other", quantity: 1,
        });
        checks.push(e_other
          ? ok("pr_line_items: non-owner write blocked")
          : fail("pr_line_items: non-owner write blocked", "insert succeeded"));
      }

      // ================= Edge function authorization =================

      // send-po-email: regular user → 403; admin → not-401/403 (auth passes)
      {
        const call = async (token: string) => {
          const r = await fetch(`${supabaseUrl}/functions/v1/send-po-email`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json",
            },
            body: JSON.stringify({ to: "test@example.com", subject: "x", body_text: "x", po_id: "00000000-0000-0000-0000-000000000000", po_number: "TEST" }),
          });
          await r.text();
          return r.status;
        };
        const s1 = await call(userToken);
        checks.push(s1 === 403
          ? ok("send-po-email: regular user → 403")
          : fail("send-po-email: regular user → 403", `got ${s1}`));
        const s2 = await call(adminToken);
        checks.push(s2 !== 401 && s2 !== 403
          ? ok("send-po-email: admin passes authz", `status ${s2}`)
          : fail("send-po-email: admin passes authz", `got ${s2}`));
      }

      // warranty-lookup: no assetId → auth-only path returns 200 for both
      // (write path is only attempted with assetId; validated by 200 response with no throw)
      {
        const call = async (token: string) => {
          const r = await fetch(`${supabaseUrl}/functions/v1/warranty-lookup`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
            body: JSON.stringify({ serialNumber: "SELFTESTABC" }),
          });
          await r.text();
          return r.status;
        };
        const s1 = await call(userToken);
        const s2 = await call(adminToken);
        checks.push(s1 === 200 && s2 === 200
          ? ok("warranty-lookup: both roles callable without assetId")
          : fail("warranty-lookup: both roles callable without assetId", `user=${s1} admin=${s2}`));
      }

      // backfill-vendor-fields: cron:true without secret → 401
      {
        const r = await fetch(`${supabaseUrl}/functions/v1/backfill-vendor-fields`, {
          method: "POST",
          headers: { apikey: anon, "Content-Type": "application/json" },
          body: JSON.stringify({ cron: true }),
        });
        const status = r.status;
        await r.text();
        checks.push(status === 401
          ? ok("backfill-vendor-fields: cron without secret → 401")
          : fail("backfill-vendor-fields: cron without secret → 401", `got ${status}`));
      }

      // purge-deleted-items: no auth and no secret → 401
      {
        const r = await fetch(`${supabaseUrl}/functions/v1/purge-deleted-items`, {
          method: "POST",
          headers: { apikey: anon },
        });
        const status = r.status;
        await r.text();
        checks.push(status === 401
          ? ok("purge-deleted-items: anonymous → 401")
          : fail("purge-deleted-items: anonymous → 401", `got ${status}`));
      }

      // ---- Cleanup seed rows (service role) ----
      await admin.from("purchase_requisitions").delete().in("id", [seedReqOwn!.id, seedReqOther!.id]);
      await admin.from("amc_contracts").delete().eq("id", seedAmc!.id);
      await admin.from("software_licenses").delete().eq("id", seedLic!.id);

      const passed = checks.filter((c) => c.pass).length;
      const failed = checks.length - passed;
      return json({ passed, failed, total: checks.length, checks });
    } finally {
      await cleanup();
    }
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
