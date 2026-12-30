import { supabase } from "@/integrations/supabase/client";
import { logAudit } from "@/lib/auditHelper";

// Known columns for each table — only these are stored/restored
const TABLE_COLUMNS: Record<string, string[]> = {
  purchase_orders: ["id","po_number","vendor_id","purchase_date","status","billing_address","shipping_address","created_at","updated_at"],
  vendors: ["id","vendor_name","contact_person","contact_email","contact_phone","address_line1","address_line2","city","state","zip_code","country","created_at","updated_at"],
  invoices: ["id","invoice_number","invoice_date","po_id","po_number_text","vendor_name","item_description","hsn","quantity","unit_price","total_amount","status","invoice_file_url","bank_name","bank_account_number","bank_ifsc","bank_branch","created_at","updated_at"],
  assets: ["id","invoice_id","asset_type_id","serial_number","make","model","status","warranty_start","warranty_end","created_at","updated_at"],
  grn: ["id","grn_number","po_id","received_date","remarks","created_at","updated_at"],
  prn: ["id","prn_number","po_id","return_date","remarks","created_at","updated_at"],
  vendor_payments: ["id","vendor_id","invoice_id","payment_date","payment_amount","payment_mode","transaction_reference","created_at","updated_at"],
  asset_write_off: ["id","asset_id","write_off_date","reason","approved_by","created_at","updated_at"],
  employee_assets: ["id","emp_id","emp_name","department","designation","doj","asset_id","ticket_no","remarks","created_at","updated_at"],
};

export const stripJoinedFields = (tableName: string, data: any): any => {
  const cols = TABLE_COLUMNS[tableName];
  if (!cols) return data;
  const clean: any = {};
  for (const key of cols) {
    if (key in data) clean[key] = data[key];
  }
  return clean;
};

export const archiveBeforeDelete = async (tableName: string, recordId: string, recordData: any) => {
  const { data: { user } } = await supabase.auth.getUser();
  const cleanData = stripJoinedFields(tableName, recordData);
  const { error } = await supabase.from("deleted_items").insert({
    table_name: tableName,
    record_id: recordId,
    record_data: cleanData,
    deleted_by: user?.id || null,
  } as any);
  if (error) {
    console.error("Failed to archive deleted item:", error);
  } else {
    await logAudit("DELETE", tableName, recordId, cleanData, null);
  }
};
