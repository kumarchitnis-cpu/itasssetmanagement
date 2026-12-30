import { supabase } from "@/integrations/supabase/client";

export type NotifyType =
  | "warranty" | "license" | "amc" | "ticket" | "approval"
  | "low_stock" | "maintenance" | "info";

export async function createNotification(opts: {
  userId: string;
  type: NotifyType;
  title: string;
  message?: string;
  link?: string;
  entityType?: string;
  entityId?: string;
  priority?: "low" | "normal" | "high" | "urgent";
}) {
  const { error } = await supabase.from("notifications" as any).insert({
    user_id: opts.userId,
    type: opts.type,
    title: opts.title,
    message: opts.message,
    link: opts.link,
    entity_type: opts.entityType,
    entity_id: opts.entityId,
    priority: opts.priority || "normal",
  });
  if (error) console.error("notify failed", error);
}

export async function notifyAdmins(payload: Omit<Parameters<typeof createNotification>[0], "userId">) {
  const { data } = await supabase.from("user_roles").select("user_id").in("role", ["admin", "manager"]);
  await Promise.all((data || []).map((r) => createNotification({ ...payload, userId: r.user_id })));
}
