// Public vendor onboarding endpoint. No JWT required.
// GET  ?token=xxx   -> validate invite (logs "opened")
// POST { token, form } -> submit onboarding request, binds it to invite

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Central invite-state check. Auto-expires the row when past expiry.
async function loadInvite(admin: any, token: string) {
  const { data, error } = await admin
    .from("vendor_onboarding_invites")
    .select(
      "id, email, vendor_name, notes, expires_at, used_at, status, revoked_at, created_request_id"
    )
    .eq("token", token)
    .maybeSingle();
  if (error) return { error: error.message, status: 500 } as const;
  if (!data) return { error: "Invite not found", status: 404 } as const;

  // Auto-expire
  if (
    data.status === "pending" &&
    new Date(data.expires_at) < new Date()
  ) {
    await admin
      .from("vendor_onboarding_invites")
      .update({ status: "expired" })
      .eq("id", data.id);
    await admin.from("vendor_onboarding_invite_audit").insert({
      invite_id: data.id,
      event: "expired",
      metadata: { auto: true },
    });
    return { error: "This invite has expired", status: 410 } as const;
  }

  if (data.status === "revoked")
    return { error: "This invite has been revoked", status: 410 } as const;
  if (data.status === "used" || data.used_at)
    return { error: "This invite has already been used", status: 410 } as const;
  if (data.status === "expired")
    return { error: "This invite has expired", status: 410 } as const;

  return { invite: data } as const;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceRole, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const url = new URL(req.url);

    if (req.method === "GET") {
      const token = url.searchParams.get("token");
      if (!token) return json({ valid: false, error: "Missing token" }, 400);
      const r = await loadInvite(admin, token);
      if ("error" in r) return json({ valid: false, error: r.error }, r.status);

      // Log open (best-effort)
      await admin
        .from("vendor_onboarding_invites")
        .update({
          last_opened_at: new Date().toISOString(),
          open_count: ((r.invite as any).open_count ?? 0) + 1,
        })
        .eq("id", r.invite.id);
      await admin.from("vendor_onboarding_invite_audit").insert({
        invite_id: r.invite.id,
        event: "opened",
        metadata: {
          ua: req.headers.get("user-agent") ?? null,
          ip: req.headers.get("x-forwarded-for") ?? null,
        },
      });

      return json({
        valid: true,
        email: r.invite.email,
        vendor_name: r.invite.vendor_name,
        notes: r.invite.notes,
        expires_at: r.invite.expires_at,
      });
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const { token, form } = body ?? {};
      if (!token || !form) return json({ error: "Missing token or form" }, 400);

      const r = await loadInvite(admin, token);
      if ("error" in r) return json({ error: r.error }, r.status);
      const invite = r.invite;

      const req_fields = [
        "vendor_name",
        "contact_person",
        "contact_email",
        "contact_phone",
        "address_line1",
        "city",
        "country",
      ];
      for (const f of req_fields) {
        if (!form[f] || String(form[f]).trim().length < 1) {
          return json({ error: `Field "${f}" is required` }, 400);
        }
      }

      const payload: Record<string, unknown> = {
        vendor_name: form.vendor_name,
        contact_person: form.contact_person ?? null,
        contact_email: form.contact_email ?? null,
        contact_phone: form.contact_phone ?? null,
        address_line1: form.address_line1 ?? null,
        address_line2: form.address_line2 ?? null,
        city: form.city ?? null,
        state: form.state ?? null,
        country: form.country ?? null,
        zip_code: form.zip_code ?? null,
        website: form.website ?? null,
        category: form.category ?? null,
        gst_number: form.gst_number ?? null,
        pan_number: form.pan_number ?? null,
        tax_id: form.tax_id ?? null,
        bank_name: form.bank_name ?? null,
        bank_account_number: form.bank_account_number ?? null,
        bank_ifsc: form.bank_ifsc ?? null,
        bank_branch: form.bank_branch ?? null,
        certifications: form.certifications ?? null,
        notes: form.notes ?? null,
        documents: [],
        status: "submitted",
        submitted_at: new Date().toISOString(),
        submitted_by: null,
      };

      // Reuse existing bound request if any; otherwise insert a fresh one.
      let requestId = invite.created_request_id as string | null;
      if (requestId) {
        const { error: upErr } = await admin
          .from("vendor_onboarding_requests")
          .update(payload)
          .eq("id", requestId);
        if (upErr) return json({ error: upErr.message }, 500);
      } else {
        const { data: inserted, error: insErr } = await admin
          .from("vendor_onboarding_requests")
          .insert(payload)
          .select("id")
          .single();
        if (insErr) return json({ error: insErr.message }, 500);
        requestId = inserted.id;
      }

      await admin
        .from("vendor_onboarding_invites")
        .update({
          used_at: new Date().toISOString(),
          status: "used",
          created_request_id: requestId,
        })
        .eq("id", invite.id);

      await admin.from("vendor_onboarding_invite_audit").insert({
        invite_id: invite.id,
        event: "submitted",
        metadata: { request_id: requestId, vendor_name: form.vendor_name },
      });

      return json({ success: true, request_id: requestId });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
