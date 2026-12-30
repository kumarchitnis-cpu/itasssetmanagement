import { supabase } from "@/integrations/supabase/client";

export type ApprovalCcConfig = {
  enabled: boolean;
  cc_emails: string[];
  bcc_emails: string[];
};

export async function getApprovalCcConfig(): Promise<ApprovalCcConfig> {
  const { data } = await supabase
    .from("app_settings" as any)
    .select("value")
    .eq("key", "approval_notifications")
    .maybeSingle();
  const v = ((data as any)?.value as any) || {};
  return {
    enabled: v.enabled !== false,
    cc_emails: Array.isArray(v.cc_emails) ? v.cc_emails : [],
    bcc_emails: Array.isArray(v.bcc_emails) ? v.bcc_emails : [],
  };
}

/**
 * Fan out an in-app notification to every stakeholder CC/BCC that maps to a
 * profile by email. Used alongside the requester/approver notifications so
 * finance/admin teams see approval + rejection events in real time.
 * The `cc`/`bcc` lists are also stored on the notification row so a future
 * email-hook can populate the actual message headers.
 */
export async function notifyApprovalStakeholders(payload: {
  title: string;
  message: string;
  link?: string;
  priority?: "low" | "normal" | "high";
}) {
  const cfg = await getApprovalCcConfig();
  if (!cfg.enabled) return { cc: [], bcc: [], notified: 0 };
  const all = Array.from(new Set([...cfg.cc_emails, ...cfg.bcc_emails].map((e) => e.toLowerCase())));
  if (all.length === 0) return { cc: cfg.cc_emails, bcc: cfg.bcc_emails, notified: 0 };

  const { data: profs } = await supabase
    .from("profiles")
    .select("id, email")
    .in("email", all);

  const rows = (profs || []).map((p: any) => ({
    user_id: p.id,
    type: "approval",
    priority: payload.priority || "normal",
    title: `[CC] ${payload.title}`,
    message: payload.message,
    link: payload.link,
    metadata: { cc: cfg.cc_emails, bcc: cfg.bcc_emails, reason: "stakeholder_cc" },
  }));
  if (rows.length) await supabase.from("notifications" as any).insert(rows);
  return { cc: cfg.cc_emails, bcc: cfg.bcc_emails, notified: rows.length };
}
