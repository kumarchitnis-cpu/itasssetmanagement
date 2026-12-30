import { supabase } from "@/integrations/supabase/client";

export const logAudit = async (
  action: string,
  tableName: string,
  recordId: string,
  oldData?: any,
  newData?: any,
) => {
  const { error } = await supabase.rpc("log_audit_entry" as any, {
    _action: action,
    _table_name: tableName,
    _record_id: recordId,
    _old_data: oldData || null,
    _new_data: newData || null,
    _user_agent: navigator.userAgent,
  });
  if (error) {
    console.error("Failed to log audit:", error);
  }
};
