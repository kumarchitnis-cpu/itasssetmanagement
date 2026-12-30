import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

/** Snapshot a PO's current state into po_revisions before edits or on revision. */
export async function snapshotPORevision(poId: string, notes?: string): Promise<boolean> {
  const { data: po } = await supabase.from("purchase_orders").select("*").eq("id", poId).maybeSingle();
  if (!po) return false;
  const { data: items } = await supabase.from("po_line_items").select("*").eq("po_id", poId);
  const nextRev = ((po as any).revision_no || 0) + 1;
  const { data: userRes } = await supabase.auth.getUser();
  const { error } = await supabase.from("po_revisions" as any).insert({
    po_id: poId,
    revision_no: nextRev,
    snapshot: { po, line_items: items || [] },
    notes: notes || null,
    revised_by: userRes.user?.id || null,
  });
  if (error) { console.error(error); return false; }
  await supabase
    .from("purchase_orders" as any)
    .update({ revision_no: nextRev, revision_notes: notes || null })
    .eq("id", poId);
  return true;
}

export async function cancelPO(poId: string, poNumber: string, reason: string): Promise<boolean> {
  if (!reason?.trim()) {
    toast({ title: "Cancellation reason required", variant: "destructive" });
    return false;
  }
  const { data: userRes } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("purchase_orders" as any)
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: userRes.user?.id || null,
      cancelled_reason: reason.trim(),
    })
    .eq("id", poId);
  if (error) {
    toast({ title: "Cancel failed", description: error.message, variant: "destructive" });
    return false;
  }
  toast({ title: `PO ${poNumber} cancelled` });
  return true;
}

/** Convert an approved PR to a draft PO, copying line items. */
export async function convertPRToPO(pr: any, vendorId: string | null): Promise<string | null> {
  if (!vendorId) {
    toast({ title: "Pick a vendor first", description: "Award an RFQ or select a vendor on the PR.", variant: "destructive" });
    return null;
  }
  const { data: prLines } = await supabase.from("pr_line_items").select("*").eq("pr_id", pr.id);
  const { data: numRes } = await supabase.rpc("generate_po_number" as any);
  const poNumber = (numRes as unknown as string) || `PO-${Date.now()}`;
  const { data: userRes } = await supabase.auth.getUser();

  const { data: newPO, error } = await supabase
    .from("purchase_orders" as any)
    .insert({
      po_number: poNumber,
      vendor_id: vendorId,
      purchase_date: new Date().toISOString().slice(0, 10),
      status: "draft",
      created_by: userRes.user?.id || null,
    })
    .select("id, po_number")
    .single();

  if (error || !newPO) {
    toast({ title: "PO conversion failed", description: error?.message, variant: "destructive" });
    return null;
  }

  const items = (prLines || []).map((l: any) => ({
    po_id: (newPO as any).id,
    item_description: l.item_description,
    quantity: Number(l.quantity) || 1,
    unit_price: Number(l.estimated_unit_price) || 0,
    amount: (Number(l.quantity) || 1) * (Number(l.estimated_unit_price) || 0),
  }));
  if (items.length) await supabase.from("po_line_items").insert(items);

  await supabase
    .from("purchase_requisitions" as any)
    .update({ linked_po_id: (newPO as any).id, status: "Converted to PO" })
    .eq("id", pr.id);

  toast({ title: `PO ${(newPO as any).po_number} created from PR` });
  return (newPO as any).id;
}
