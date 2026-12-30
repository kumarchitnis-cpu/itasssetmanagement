import { supabase } from "@/integrations/supabase/client";

const ASSET_KEYWORDS = [
  "laptop", "desktop", "monitor", "printer", "router", "switch",
  "firewall", "server", "mobile", "tablet", "ups",
];

function detectAssetType(description: string): string | null {
  const d = description.toLowerCase();
  for (const kw of ASSET_KEYWORDS) if (d.includes(kw)) return kw.charAt(0).toUpperCase() + kw.slice(1);
  return null;
}

interface GRNLine {
  id: string;
  description: string | null;
  serial_number: string | null;
  asset_tag: string | null;
  accepted_qty: number;
  unit_price: number;
  warranty_start: string | null;
  warranty_end: string | null;
  location: string | null;
  condition: string | null;
}

/**
 * Auto-create asset rows + stock_movements entries for accepted GRN line items
 * that map to a recognized asset type and carry a serial number.
 * Idempotent: skips serials already present in the assets table.
 */
export async function autoCreateAssetsFromGRN(params: {
  grnId: string;
  grnNumber: string;
  poId: string | null;
  vendorId: string | null;
  invoiceId: string | null;
  warehouse: string | null;
  lines: GRNLine[];
  userId: string | null;
}) {
  const { grnId, grnNumber, poId, vendorId, invoiceId, warehouse, lines, userId } = params;
  const created: string[] = [];
  const movements: any[] = [];

  for (const li of lines) {
    if (!li.serial_number || Number(li.accepted_qty) <= 0) continue;
    const type = detectAssetType(li.description || "");
    if (!type) continue;

    const { data: existing } = await supabase
      .from("assets")
      .select("id")
      .eq("serial_number", li.serial_number)
      .maybeSingle();
    if (existing) continue;

    const { data: inserted, error } = await supabase.from("assets").insert({
      make: type,
      model: li.description || type,
      serial_number: li.serial_number,
      asset_tag: li.asset_tag || null,
      purchase_cost: li.unit_price || 0,
      warranty_start: li.warranty_start,
      warranty_end: li.warranty_end,
      location: li.location || warehouse || null,
      status: "Active",
      invoice_id: invoiceId,
      vendor_id: vendorId,
    } as any).select("id").maybeSingle();

    if (!error && inserted) {
      created.push(li.serial_number);
      movements.push({
        movement_type: "Receipt",
        asset_id: inserted.id,
        item_description: li.description,
        serial_number: li.serial_number,
        quantity: li.accepted_qty,
        location: li.location || warehouse,
        reference_type: "GRN",
        reference_id: grnId,
        reference_number: grnNumber,
        user_id: userId,
        notes: `Auto-created from ${grnNumber}`,
      });
    }
  }

  // Also log a general "Receipt" movement for non-asset lines
  for (const li of lines) {
    if (li.serial_number) continue; // already covered above OR non-asset serial
    if (Number(li.accepted_qty) <= 0) continue;
    movements.push({
      movement_type: "Receipt",
      item_description: li.description,
      quantity: li.accepted_qty,
      location: li.location || warehouse,
      reference_type: "GRN",
      reference_id: grnId,
      reference_number: grnNumber,
      user_id: userId,
    });
  }

  if (movements.length) {
    await supabase.from("stock_movements" as any).insert(movements);
  }

  return { createdSerials: created };
}
