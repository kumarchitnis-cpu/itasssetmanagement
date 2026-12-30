// Runs the security-selftest endpoint against the live project as an admin
// and asserts every check passes.
//
// Requires these env vars (add to .env at repo root before running):
//   SELFTEST_ADMIN_EMAIL     - an existing admin user's email
//   SELFTEST_ADMIN_PASSWORD  - that admin's password
//
// VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are read from the
// repo .env (already committed by Lovable Cloud).

import "https://deno.land/std@0.224.0/dotenv/load.ts";
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("VITE_SUPABASE_URL")!;
const SUPABASE_ANON = Deno.env.get("VITE_SUPABASE_PUBLISHABLE_KEY")!;
const ADMIN_EMAIL = Deno.env.get("SELFTEST_ADMIN_EMAIL");
const ADMIN_PASSWORD = Deno.env.get("SELFTEST_ADMIN_PASSWORD");

Deno.test({
  name: "security-selftest: every authz rule passes",
  ignore: !ADMIN_EMAIL || !ADMIN_PASSWORD,
  fn: async () => {
    const supa = createClient(SUPABASE_URL, SUPABASE_ANON);
    const { data: session, error: signInErr } = await supa.auth.signInWithPassword({
      email: ADMIN_EMAIL!, password: ADMIN_PASSWORD!,
    });
    if (signInErr) throw signInErr;
    const token = session.session!.access_token;

    const res = await fetch(`${SUPABASE_URL}/functions/v1/security-selftest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON,
        "Content-Type": "application/json",
      },
    });
    const body = await res.json();
    assertEquals(res.status, 200, `non-200 response: ${JSON.stringify(body)}`);
    assert(Array.isArray(body.checks), `bad payload: ${JSON.stringify(body)}`);

    const failures = body.checks.filter((c: { pass: boolean }) => !c.pass);
    if (failures.length) {
      console.error("FAILED CHECKS:");
      for (const f of failures) console.error(` - ${f.name}: ${f.detail ?? ""}`);
    }
    assertEquals(
      body.failed, 0,
      `${body.failed}/${body.total} authorization checks failed`,
    );
    console.log(`✓ ${body.passed}/${body.total} authorization checks passed`);
  },
});

Deno.test("security-selftest: rejects anonymous callers", async () => {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/security-selftest`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON, "Content-Type": "application/json" },
  });
  await res.text();
  assertEquals(res.status, 401);
});

Deno.test({
  name: "security-selftest: rejects non-admin callers",
  ignore: true, // enable by providing a non-admin user's credentials via env
  fn: async () => {
    const email = Deno.env.get("SELFTEST_USER_EMAIL")!;
    const password = Deno.env.get("SELFTEST_USER_PASSWORD")!;
    const supa = createClient(SUPABASE_URL, SUPABASE_ANON);
    const { data } = await supa.auth.signInWithPassword({ email, password });
    const res = await fetch(`${SUPABASE_URL}/functions/v1/security-selftest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.session!.access_token}`,
        apikey: SUPABASE_ANON,
        "Content-Type": "application/json",
      },
    });
    await res.text();
    assertEquals(res.status, 403);
  },
});
