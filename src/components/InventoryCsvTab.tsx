import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, Upload, FileSpreadsheet } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { downloadCsv, parseCsv, num, bool } from "@/lib/csvUtils";

const ITEM_COLUMNS = [
  "sku", "name", "category", "uom", "unit_cost", "reorder_level", "min_stock", "max_stock",
  "asset_tag_prefix", "barcode_value", "is_active",
];
const STOCK_COLUMNS = ["sku", "item_description", "warehouse_code", "qty_on_hand", "qty_reserved"];

type Result = { inserted: number; updated: number; skipped: number; errors: string[] };

export function InventoryCsvTab({ onChanged }: { onChanged: () => void }) {
  const itemInput = useRef<HTMLInputElement>(null);
  const stockInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: string; r: Result } | null>(null);

  const exportItems = async () => {
    const { data } = await supabase.from("inventory_items" as any).select("*").order("sku");
    downloadCsv("item-master.csv", ((data as any[]) || []).map((i) => ({
      sku: i.sku, name: i.name, category: i.category || "", uom: i.uom || "EA",
      unit_cost: i.unit_cost ?? 0, reorder_level: i.reorder_level ?? 0, min_stock: i.min_stock ?? 0,
      max_stock: i.max_stock ?? "", asset_tag_prefix: i.asset_tag_prefix || "",
      barcode_value: i.barcode_value || "", is_active: i.is_active !== false,
    })), ITEM_COLUMNS);
    toast({ title: "Item master exported" });
  };

  const exportStock = async () => {
    const { data } = await supabase.from("inventory_stock" as any)
      .select("*, item:inventory_items(sku, name), warehouse:warehouses(code, name)");
    downloadCsv("warehouse-stock-levels.csv", ((data as any[]) || []).map((s) => ({
      sku: s.item?.sku || "", item_description: s.item?.name || s.item_description || "",
      warehouse_code: s.warehouse?.code || "", qty_on_hand: s.qty_on_hand ?? 0, qty_reserved: s.qty_reserved ?? 0,
    })), STOCK_COLUMNS);
    toast({ title: "Stock levels exported" });
  };

  const importItems = async (file: File) => {
    setBusy("items");
    const r: Result = { inserted: 0, updated: 0, skipped: 0, errors: [] };
    try {
      const rows = parseCsv(await file.text());
      const { data: existing } = await supabase.from("inventory_items" as any).select("id, sku");
      const bySku = new Map(((existing as any[]) || []).map((i: any) => [String(i.sku).toLowerCase(), i.id]));
      for (const [idx, row] of rows.entries()) {
        const sku = (row.sku || "").trim();
        const name = (row.name || "").trim();
        if (!sku || !name) { r.skipped++; r.errors.push(`Row ${idx + 2}: sku and name are required`); continue; }
        const payload: any = {
          sku, name,
          category: row.category || null,
          uom: row.uom || "EA",
          unit_cost: num(row.unit_cost),
          reorder_level: num(row.reorder_level),
          min_stock: num(row.min_stock),
          max_stock: row.max_stock ? num(row.max_stock) : null,
          asset_tag_prefix: row.asset_tag_prefix || null,
          barcode_value: row.barcode_value || sku,
          qr_value: JSON.stringify({ sku, name }),
          is_active: bool(row.is_active),
        };
        const id = bySku.get(sku.toLowerCase());
        const { error } = id
          ? await supabase.from("inventory_items" as any).update(payload).eq("id", id)
          : await supabase.from("inventory_items" as any).insert(payload);
        if (error) { r.skipped++; r.errors.push(`Row ${idx + 2}: ${error.message}`); }
        else if (id) r.updated++; else r.inserted++;
      }
    } catch (e: any) {
      r.errors.push(e?.message || "Import failed");
    }
    setResult({ kind: "Item master", r });
    setBusy(null);
    onChanged();
    toast({ title: `Import finished`, description: `${r.inserted} added · ${r.updated} updated · ${r.skipped} skipped` });
  };

  const importStock = async (file: File) => {
    setBusy("stock");
    const r: Result = { inserted: 0, updated: 0, skipped: 0, errors: [] };
    try {
      const rows = parseCsv(await file.text());
      const [{ data: items }, { data: whs }, { data: stock }] = await Promise.all([
        supabase.from("inventory_items" as any).select("id, sku, name"),
        supabase.from("warehouses" as any).select("id, code, name"),
        supabase.from("inventory_stock" as any).select("id, item_id, warehouse_id, item_description"),
      ]);
      const itemBySku = new Map(((items as any[]) || []).map((i: any) => [String(i.sku).toLowerCase(), i]));
      const whByCode = new Map(((whs as any[]) || []).flatMap((w: any) => [
        [String(w.code || "").toLowerCase(), w.id],
        [String(w.name || "").toLowerCase(), w.id],
      ]));
      const stockRows = (stock as any[]) || [];

      for (const [idx, row] of rows.entries()) {
        const item = itemBySku.get((row.sku || "").trim().toLowerCase());
        const desc = row.item_description || item?.name;
        if (!item && !desc) { r.skipped++; r.errors.push(`Row ${idx + 2}: unknown sku and no item_description`); continue; }
        const whId = row.warehouse_code ? whByCode.get(row.warehouse_code.trim().toLowerCase()) || null : null;
        if (row.warehouse_code && !whId) { r.skipped++; r.errors.push(`Row ${idx + 2}: unknown warehouse "${row.warehouse_code}"`); continue; }
        const payload: any = {
          item_id: item?.id || null,
          item_description: desc || null,
          warehouse_id: whId,
          qty_on_hand: num(row.qty_on_hand),
          qty_reserved: num(row.qty_reserved),
        };
        const match = stockRows.find((s) =>
          (item ? s.item_id === item.id : String(s.item_description || "").toLowerCase() === String(desc).toLowerCase()) &&
          (s.warehouse_id || null) === whId);
        const { error } = match
          ? await supabase.from("inventory_stock" as any).update(payload).eq("id", match.id)
          : await supabase.from("inventory_stock" as any).insert(payload);
        if (error) { r.skipped++; r.errors.push(`Row ${idx + 2}: ${error.message}`); }
        else if (match) r.updated++; else r.inserted++;
      }
    } catch (e: any) {
      r.errors.push(e?.message || "Import failed");
    }
    setResult({ kind: "Warehouse stock levels", r });
    setBusy(null);
    onChanged();
    toast({ title: "Import finished", description: `${r.inserted} added · ${r.updated} updated · ${r.skipped} skipped` });
  };

  return (
    <Card className="p-6 mt-4 space-y-6">
      <div>
        <h3 className="font-semibold">Bulk Import / Export</h3>
        <p className="text-sm text-muted-foreground">
          Update the item master and warehouse stock levels in bulk. Export first to get a template with the expected columns.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="border rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2 font-medium"><FileSpreadsheet className="w-4 h-4" /> Item Master</div>
          <p className="text-xs text-muted-foreground font-mono break-words">{ITEM_COLUMNS.join(", ")}</p>
          <p className="text-xs text-muted-foreground">Rows are matched on SKU — existing SKUs are updated, new ones created.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={exportItems}><Download className="w-4 h-4 mr-1" /> Export</Button>
            <Button size="sm" disabled={busy === "items"} onClick={() => itemInput.current?.click()}>
              <Upload className="w-4 h-4 mr-1" /> {busy === "items" ? "Importing…" : "Import CSV"}
            </Button>
            <input ref={itemInput} type="file" accept=".csv,text/csv" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importItems(f); e.target.value = ""; }} />
          </div>
        </div>

        <div className="border rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2 font-medium"><FileSpreadsheet className="w-4 h-4" /> Warehouse Stock Levels</div>
          <p className="text-xs text-muted-foreground font-mono break-words">{STOCK_COLUMNS.join(", ")}</p>
          <p className="text-xs text-muted-foreground">Matched on SKU (or description) + warehouse code. Quantities are overwritten.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={exportStock}><Download className="w-4 h-4 mr-1" /> Export</Button>
            <Button size="sm" disabled={busy === "stock"} onClick={() => stockInput.current?.click()}>
              <Upload className="w-4 h-4 mr-1" /> {busy === "stock" ? "Importing…" : "Import CSV"}
            </Button>
            <input ref={stockInput} type="file" accept=".csv,text/csv" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importStock(f); e.target.value = ""; }} />
          </div>
        </div>
      </div>

      {result && (
        <div className="border rounded-lg p-4 space-y-2">
          <div className="flex items-center gap-2">
            <span className="font-medium">{result.kind} import</span>
            <Badge className="bg-emerald-600">{result.r.inserted} added</Badge>
            <Badge className="bg-sky-600">{result.r.updated} updated</Badge>
            {result.r.skipped > 0 && <Badge variant="destructive">{result.r.skipped} skipped</Badge>}
          </div>
          {!!result.r.errors.length && (
            <ul className="text-xs text-destructive list-disc pl-5 max-h-40 overflow-y-auto">
              {result.r.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
