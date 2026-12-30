import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Printer, Settings2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { Barcode, QRImage } from "@/components/BarcodeLabel";
import { DEFAULT_TEMPLATE, LABEL_FIELDS, LabelTemplate, printTemplatedLabels } from "@/lib/labelPrint";

function useTemplates() {
  return useQuery({
    queryKey: ["label-templates"],
    queryFn: async () =>
      (await supabase.from("label_templates" as any).select("*").order("is_default", { ascending: false })).data || [],
  });
}

export function LabelTemplatesTab({ items, warehouses }: { items: any[]; warehouses: any[] }) {
  const { data: templates, refetch } = useTemplates();
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [templateId, setTemplateId] = useState<string>("default");
  const [editing, setEditing] = useState<any | null>(null);
  const [open, setOpen] = useState(false);

  const list = (templates as any[]) || [];
  const active: LabelTemplate = useMemo(() => {
    const t = list.find((x) => x.id === templateId);
    if (!t) return DEFAULT_TEMPLATE;
    return { ...t, fields: Array.isArray(t.fields) ? t.fields : DEFAULT_TEMPLATE.fields } as LabelTemplate;
  }, [list, templateId]);

  const chosen = items.filter((i) => selected[i.id]);

  const print = async () => {
    if (!chosen.length) return toast({ title: "Select at least one item", variant: "destructive" });
    const prefix = active.tag_prefix || "";
    await printTemplatedLabels(
      chosen.map((i) => ({
        asset_tag: [prefix || i.asset_tag_prefix, i.sku].filter(Boolean).join("-"),
        name: i.name,
        sku: i.sku,
        category: i.category || "",
        uom: i.uom || "EA",
        unit_cost: i.unit_cost ?? "",
        serial_number: i.sku,
        barcode_value: i.barcode_value || i.sku,
        qr_value: i.qr_value || JSON.stringify({ sku: i.sku, name: i.name }),
      })),
      active,
    );
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from("label_templates" as any).delete().eq("id", id);
    if (error) return toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    if (templateId === id) setTemplateId("default");
    toast({ title: "Template deleted" });
    refetch();
  };

  return (
    <div className="space-y-4 mt-4">
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-semibold flex items-center gap-2"><Settings2 className="w-4 h-4" /> Label Templates</h3>
            <p className="text-sm text-muted-foreground">
              Configure size, code type, printed fields and tag prefixes per warehouse or asset type
            </p>
          </div>
          <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}>
            <Plus className="w-4 h-4 mr-1" /> New Template
          </Button>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead><TableHead>Size (mm)</TableHead><TableHead>Code</TableHead>
                <TableHead>Per Row</TableHead><TableHead>Fields</TableHead><TableHead>Prefix</TableHead>
                <TableHead>Scope</TableHead><TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((t: any) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">
                    {t.name} {t.is_default && <Badge className="ml-1 bg-emerald-600">Default</Badge>}
                  </TableCell>
                  <TableCell>{t.width_mm} × {t.height_mm}</TableCell>
                  <TableCell className="capitalize">{t.code_type}</TableCell>
                  <TableCell>{t.columns_per_row}</TableCell>
                  <TableCell className="text-xs">{(Array.isArray(t.fields) ? t.fields : []).join(", ") || "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{t.tag_prefix || "—"}</TableCell>
                  <TableCell className="text-xs">
                    {warehouses.find((w) => w.id === t.warehouse_id)?.name || t.asset_type || "All"}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(t); setOpen(true); }}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(t.id)}>Delete</Button>
                  </TableCell>
                </TableRow>
              ))}
              {!list.length && (
                <TableRow><TableCell colSpan={8} className="text-center py-6 text-muted-foreground">
                  No custom templates — the built-in 62 × 32 mm layout is used.
                </TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-semibold">Print Barcode / QR Labels</h3>
            <p className="text-sm text-muted-foreground">
              {active.name} · {active.width_mm}×{active.height_mm}mm · {active.code_type}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Built-in — {DEFAULT_TEMPLATE.name}</SelectItem>
                {list.map((t: any) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={print}><Printer className="w-4 h-4 mr-1" /> Print ({chosen.length})</Button>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => setSelected((s) => ({ ...s, [i.id]: !s[i.id] }))}
              className={`text-left border rounded-lg p-3 transition-colors ${selected[i.id] ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
            >
              <div className="text-sm font-medium">{i.name}</div>
              <div className="text-xs text-muted-foreground mb-2 font-mono">
                {[active.tag_prefix || i.asset_tag_prefix, i.sku].filter(Boolean).join("-")}
              </div>
              <div className="flex items-center gap-3">
                <Barcode value={i.barcode_value || i.sku} height={32} />
                <QRImage value={i.qr_value || i.sku} size={64} />
              </div>
            </button>
          ))}
          {!items.length && <p className="text-muted-foreground">Create items first to print labels.</p>}
        </div>
      </Card>

      <TemplateDialog open={open} onOpenChange={setOpen} row={editing} warehouses={warehouses} onSuccess={refetch} />
    </div>
  );
}

function TemplateDialog({ open, onOpenChange, row, warehouses, onSuccess }: any) {
  const [form, setForm] = useState<any>({ ...DEFAULT_TEMPLATE });
  useMemo(() => {
    if (!open) return;
    setForm(row ? { ...row, fields: Array.isArray(row.fields) ? row.fields : DEFAULT_TEMPLATE.fields } : { ...DEFAULT_TEMPLATE, name: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);

  const toggleField = (key: string) => {
    const fields: string[] = Array.isArray(form.fields) ? form.fields : [];
    setForm({ ...form, fields: fields.includes(key) ? fields.filter((f) => f !== key) : [...fields, key] });
  };

  const save = async () => {
    if (!String(form.name || "").trim()) return toast({ title: "Template name is required", variant: "destructive" });
    const { data: { user } } = await supabase.auth.getUser();
    const payload: any = {
      name: form.name.trim(),
      code_type: form.code_type || "both",
      width_mm: Number(form.width_mm) || 62,
      height_mm: Number(form.height_mm) || 32,
      font_size_pt: Number(form.font_size_pt) || 8,
      columns_per_row: Number(form.columns_per_row) || 3,
      fields: Array.isArray(form.fields) && form.fields.length ? form.fields : DEFAULT_TEMPLATE.fields,
      tag_prefix: form.tag_prefix || null,
      warehouse_id: form.warehouse_id || null,
      asset_type: form.asset_type || null,
      is_default: !!form.is_default,
    };
    if (!row?.id) payload.created_by = user?.id || null;
    const { error } = row?.id
      ? await supabase.from("label_templates" as any).update(payload).eq("id", row.id)
      : await supabase.from("label_templates" as any).insert(payload);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Template saved" });
    onSuccess(); onOpenChange(false);
  };

  const fields: string[] = Array.isArray(form.fields) ? form.fields : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? "Edit Label Template" : "New Label Template"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="lt-name">Name *</Label><Input id="lt-name" value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <Label>Code Type</Label>
              <Select value={form.code_type || "both"} onValueChange={(v) => setForm({ ...form, code_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="barcode">Barcode only</SelectItem>
                  <SelectItem value="qr">QR only</SelectItem>
                  <SelectItem value="both">Barcode + QR</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label htmlFor="lt-w">Width (mm)</Label><Input id="lt-w" type="number" value={form.width_mm ?? 62} onChange={(e) => setForm({ ...form, width_mm: e.target.value })} /></div>
            <div><Label htmlFor="lt-h">Height (mm)</Label><Input id="lt-h" type="number" value={form.height_mm ?? 32} onChange={(e) => setForm({ ...form, height_mm: e.target.value })} /></div>
            <div><Label htmlFor="lt-f">Font size (pt)</Label><Input id="lt-f" type="number" value={form.font_size_pt ?? 8} onChange={(e) => setForm({ ...form, font_size_pt: e.target.value })} /></div>
            <div><Label htmlFor="lt-c">Labels per row</Label><Input id="lt-c" type="number" value={form.columns_per_row ?? 3} onChange={(e) => setForm({ ...form, columns_per_row: e.target.value })} /></div>
            <div><Label htmlFor="lt-p">Tag prefix</Label><Input id="lt-p" placeholder="e.g. MUM-LAP" value={form.tag_prefix || ""} onChange={(e) => setForm({ ...form, tag_prefix: e.target.value })} /></div>
            <div><Label htmlFor="lt-at">Asset type scope</Label><Input id="lt-at" placeholder="Optional" value={form.asset_type || ""} onChange={(e) => setForm({ ...form, asset_type: e.target.value })} /></div>
            <div>
              <Label>Warehouse scope</Label>
              <Select value={form.warehouse_id || "none"} onValueChange={(v) => setForm({ ...form, warehouse_id: v === "none" ? null : v })}>
                <SelectTrigger><SelectValue placeholder="All warehouses" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">All warehouses</SelectItem>
                  {(warehouses || []).map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2">
              <Switch checked={!!form.is_default} onCheckedChange={(v) => setForm({ ...form, is_default: v })} />
              <Label>Default template</Label>
            </div>
          </div>
          <div>
            <Label>Printed fields</Label>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {LABEL_FIELDS.map((f) => (
                <label key={f.key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={fields.includes(f.key)} onCheckedChange={() => toggleField(f.key)} />
                  {f.label}
                </label>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
