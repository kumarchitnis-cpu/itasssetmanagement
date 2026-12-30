// Scheduled budget report exports: emails CSV/PDF of budget audit trails and
// transfer requests to selected approvers on a daily/weekly/monthly cadence.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type Schedule = {
  id: string;
  name: string;
  report_type: string;
  frequency: string;
  export_format: string;
  recipients: string[];
  filters: Record<string, any>;
  is_active: boolean;
  last_run_at: string | null;
};

const csvEscape = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const toCsv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return "no data";
  const cols = Object.keys(rows[0]);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(","))].join("\r\n");
};

/** Returns true when the schedule is due relative to `now`. */
function isDue(s: Schedule, now: Date) {
  if (!s.last_run_at) return true;
  const last = new Date(s.last_run_at).getTime();
  const hours = (now.getTime() - last) / 3_600_000;
  if (s.frequency === "daily") return hours >= 23;
  if (s.frequency === "weekly") return hours >= 24 * 6.5;
  return hours >= 24 * 27;
}

function inRange(dateStr: string, f: Record<string, any>) {
  const ts = new Date(dateStr).getTime();
  if (f.from && ts < new Date(`${f.from}T00:00:00Z`).getTime()) return false;
  if (f.to && ts > new Date(`${f.to}T23:59:59Z`).getTime()) return false;
  return true;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  const cronSecret = Deno.env.get("BUDGET_REPORT_CRON_SECRET");
  let manualScheduleId: string | null = null;
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  manualScheduleId = body?.schedule_id ?? null;

  if (!cronSecret || req.headers.get("x-cron-secret") !== cronSecret) {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "unauthorized" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: u } = await userClient.auth.getUser();
    const { data: role } = u?.user
      ? await userClient.from("user_roles").select("role").eq("user_id", u.user.id)
          .in("role", ["admin", "manager"]).maybeSingle()
      : ({ data: null } as any);
    if (!role) return json({ error: "forbidden" }, 403);
  }

  try {
    const now = new Date();
    let q = supabase.from("budget_report_schedules").select("*").eq("is_active", true);
    if (manualScheduleId) q = q.eq("id", manualScheduleId);
    const { data: schedules, error } = await q;
    if (error) throw error;

    const { data: brandingRow } = await supabase
      .from("app_settings").select("value").eq("key", "export_branding").maybeSingle();
    const branding = (brandingRow?.value as any) || {};
    const note = branding.note_enabled === false
      ? ""
      : (branding.confidentiality_note ||
        "Confidential — internal finance use only. Do not distribute outside the organisation.");
    const watermark = branding.watermark_enabled === false ? "" : (branding.watermark_text || "CONFIDENTIAL");

    const { data: budgets } = await supabase
      .from("budgets").select("id, budget_name, department, cost_center, status");
    const budgetById = new Map((budgets || []).map((b: any) => [b.id, b]));

    const { data: profiles } = await supabase.from("profiles").select("id, full_name, email");
    const nameById = new Map((profiles || []).map((p: any) => [p.id, p.full_name || p.email || p.id]));

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const results: any[] = [];

    for (const s of ((schedules || []) as Schedule[])) {
      if (!manualScheduleId && !isDue(s, now)) continue;
      const f = s.filters || {};
      let rows: Record<string, unknown>[] = [];

      if (s.report_type === "transfers") {
        const { data } = await supabase
          .from("budget_transfers").select("*").order("created_at", { ascending: false }).limit(1000);
        rows = ((data as any[]) || [])
          .filter((t) => {
            const date = t.decided_at || t.requested_at || t.created_at;
            if (!inRange(date, f)) return false;
            if (f.status && t.status !== f.status) return false;
            if (f.user && t.created_by !== f.user) return false;
            if (f.department) {
              const a = budgetById.get(t.from_budget_id)?.department || "Unassigned";
              const b = budgetById.get(t.to_budget_id)?.department || "Unassigned";
              if (a !== f.department && b !== f.department) return false;
            }
            return true;
          })
          .map((t) => ({
            date: (t.decided_at || t.requested_at || t.created_at || "").slice(0, 16).replace("T", " "),
            from_budget: budgetById.get(t.from_budget_id)?.budget_name || t.from_budget_id,
            to_budget: budgetById.get(t.to_budget_id)?.budget_name || t.to_budget_id,
            amount: Number(t.amount || 0),
            status: t.status,
            reason: t.reason || "",
            requested_by: nameById.get(t.created_by) || "",
            decision_notes: t.decision_notes || "",
          }));
      } else {
        const { data } = await supabase
          .from("budget_audit_log").select("*").order("created_at", { ascending: false }).limit(2000);
        rows = ((data as any[]) || [])
          .filter((e) => {
            if (!inRange(e.created_at, f)) return false;
            if (f.user && e.actor_id !== f.user) return false;
            if (f.status && !String(e.action).includes(f.status)) return false;
            if (f.department) {
              const dept = e.budget_id ? (budgetById.get(e.budget_id)?.department || "Unassigned") : "Unassigned";
              if (dept !== f.department) return false;
            }
            return true;
          })
          .map((e) => ({
            date_time: String(e.created_at).slice(0, 16).replace("T", " "),
            action: String(e.action).replace(/_/g, " "),
            user: e.actor_id ? (nameById.get(e.actor_id) || "User") : "System",
            amount: e.amount != null ? Number(e.amount) : "",
            budget: e.budget_id ? (budgetById.get(e.budget_id)?.budget_name || "") : "",
            notes: e.notes || "",
          }));
      }

      const filterLine = [
        f.from || f.to ? `Dates: ${f.from || "any"} → ${f.to || "any"}` : "",
        f.department ? `Department: ${f.department}` : "",
        f.status ? `Status: ${f.status}` : "",
        f.user ? `User: ${nameById.get(f.user) || f.user}` : "",
      ].filter(Boolean).join(" · ") || "No filters applied";

      const stamp = now.toISOString().slice(0, 10);
      const base = `${s.report_type === "transfers" ? "budget-transfers" : "budget-audit-trail"}-${stamp}`;
      const attachments: { filename: string; content: string }[] = [];
      const wantCsv = s.export_format === "csv" || s.export_format === "both";
      const wantPdf = s.export_format === "pdf" || s.export_format === "both";

      if (wantCsv) {
        attachments.push({
          filename: `${base}.csv`,
          content: btoa(unescape(encodeURIComponent(toCsv(rows)))),
        });
      }

      let pdfSkipped = false;
      if (wantPdf) {
        try {
          const { jsPDF } = await import("https://esm.sh/jspdf@2.5.1");
          const autoTable = (await import("https://esm.sh/jspdf-autotable@3.8.2")).default;
          const doc = new jsPDF({ orientation: "landscape" });
          const w = doc.internal.pageSize.getWidth();
          const h = doc.internal.pageSize.getHeight();
          doc.setFontSize(16); doc.setFont("helvetica", "bold");
          doc.text(s.report_type === "transfers" ? "Budget Transfer Requests" : "Budget Audit Trail", w / 2, 18, { align: "center" });
          doc.setFontSize(9); doc.setFont("helvetica", "normal");
          doc.text(`${s.name} · ${s.frequency} schedule`, w / 2, 24, { align: "center" });
          doc.setFontSize(8);
          doc.text(filterLine, w / 2, 29, { align: "center", maxWidth: w - 30 });
          const cols = rows.length ? Object.keys(rows[0]) : ["no data"];
          autoTable(doc, {
            startY: 34,
            head: [cols.map((c) => c.replace(/_/g, " "))],
            body: rows.map((r) => cols.map((c) => String(r[c] ?? ""))),
            theme: "grid",
            styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak" },
            headStyles: { fillColor: [59, 130, 246] },
            margin: { left: 12, right: 12, bottom: 20 },
          });
          const total = (doc as any).internal.pages.length - 1;
          for (let i = 1; i <= total; i++) {
            doc.setPage(i);
            if (watermark) {
              doc.saveGraphicsState();
              (doc as any).setGState(new (doc as any).GState({ opacity: Number(branding.watermark_opacity) || 0.08 }));
              doc.setFontSize(48); doc.setFont("helvetica", "bold"); doc.setTextColor(59, 130, 246);
              doc.text(watermark, w / 2, h / 2, { align: "center", angle: 35 });
              doc.restoreGraphicsState();
            }
            doc.setFontSize(7); doc.setFont("helvetica", "normal"); doc.setTextColor(120, 120, 120);
            if (note) doc.text(note, w / 2, h - 10, { align: "center", maxWidth: w - 24 });
            doc.text(`Page ${i} of ${total}`, w - 14, h - 5, { align: "right" });
          }
          attachments.push({
            filename: `${base}.pdf`,
            content: doc.output("datauristring").split(",")[1],
          });
        } catch (e) {
          pdfSkipped = true;
          console.error("pdf generation failed", e);
        }
      }

      let emailed = 0;
      let emailError: string | null = null;
      if (RESEND_API_KEY && s.recipients.length) {
        const html = `
          <div style="font-family:Arial,sans-serif;color:#0f172a">
            <h2 style="color:#1e40af;margin-bottom:4px">${s.name}</h2>
            <p style="margin:0 0 12px">Scheduled ${s.frequency} ${s.report_type === "transfers" ? "budget transfer" : "budget audit trail"} report from Procure Management.</p>
            <p style="margin:0 0 4px"><strong>Rows:</strong> ${rows.length}</p>
            <p style="margin:0 0 12px"><strong>Filters:</strong> ${filterLine}</p>
            ${pdfSkipped ? `<p style="color:#b45309">PDF attachment could not be generated for this run; the CSV is attached.</p>` : ""}
            ${note ? `<p style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px">${note}</p>` : ""}
          </div>`;
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "Procure Management <onboarding@resend.dev>",
            to: s.recipients,
            subject: `${s.name} — ${s.frequency} budget report (${stamp})`,
            html,
            attachments,
          }),
        });
        if (res.ok) emailed = s.recipients.length;
        else emailError = await res.text();
      } else if (!RESEND_API_KEY) {
        emailError = "RESEND_API_KEY not configured";
      } else {
        emailError = "no recipients configured";
      }

      await supabase.from("budget_report_schedules").update({
        last_run_at: now.toISOString(),
        last_status: emailError
          ? `failed: ${emailError.slice(0, 180)}`
          : `sent ${rows.length} rows to ${emailed} recipient(s)`,
      }).eq("id", s.id);

      results.push({ schedule: s.name, rows: rows.length, emailed, error: emailError });
    }

    return json({ ok: true, processed: results.length, results });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
