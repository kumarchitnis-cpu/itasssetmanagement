import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

/**
 * Sends the PO copy to the vendor's contact email via the send-po-email
 * edge function. Used for the automatic email on PO approval.
 */
export async function sendPOEmailToVendor(poId: string): Promise<boolean> {
  const { data: po, error } = await supabase
    .from("purchase_orders")
    .select("id, po_number, purchase_date, vendors(vendor_name, contact_email)")
    .eq("id", poId)
    .maybeSingle();

  if (error || !po) {
    toast({
      title: "Couldn't send PO email",
      description: "Failed to load PO details.",
      variant: "destructive",
    });
    return false;
  }

  const vendor = (po as any).vendors;
  const to = vendor?.contact_email;
  if (!to) {
    toast({
      title: "PO approved — email not sent",
      description: `No contact email on file for ${vendor?.vendor_name || "the vendor"}.`,
      variant: "destructive",
    });
    return false;
  }

  const subject = `Purchase Order ${po.po_number}`;
  const body_text =
    `Dear ${vendor?.vendor_name || "Vendor"},\n\n` +
    `Please find the details of Purchase Order ${po.po_number} dated ` +
    `${new Date(po.purchase_date).toLocaleDateString()} below. This PO has been approved.\n\n` +
    `Please review and confirm.\n\nBest regards,\nProcure Management`;

  const { data, error: invokeError } = await supabase.functions.invoke("send-po-email", {
    body: { to, subject, body_text, po_id: po.id, po_number: po.po_number },
  });

  if (invokeError || (data as any)?.error) {
    toast({
      title: "Couldn't send PO email",
      description: (invokeError?.message || (data as any)?.error) ?? "Unknown error",
      variant: "destructive",
    });
    return false;
  }

  toast({ title: `PO ${po.po_number} emailed to ${to}` });
  return true;
}
