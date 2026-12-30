import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { autoCreateAssetsFromGRN } from "@/lib/assetAutoCreate";
import { z } from "zod";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Upload, X, FileText } from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface GRNDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grn?: any;
  onSuccess: () => void;
}

const STATUSES = ["Draft", "Pending Inspection", "Approved", "Partially Received", "Completed", "Cancelled", "Rejected"];
const INSPECT_RESULTS = ["Accepted", "Rejected", "Hold", "Partial Acceptance"];
const CONDITIONS = ["New", "Damaged", "Refurbished", "Used"];

type LineItem = {
  id?: string;
  po_line_item_id?: string | null;
  item_code: string;
  description: string;
  ordered_qty: number;
  received_qty: number;
  accepted_qty: number;
  rejected_qty: number;
  unit_price: number;
  tax_pct: number;
  serial_number: string;
  asset_tag: string;
  batch_number: string;
  manufacture_date: string;
  expiry_date: string;
  warranty_start: string;
  warranty_end: string;
  condition: string;
  location: string;
  remarks: string;
};

const emptyLine = (): LineItem => ({
  item_code: "", description: "", ordered_qty: 0, received_qty: 0, accepted_qty: 0,
  rejected_qty: 0, unit_price: 0, tax_pct: 0, serial_number: "", asset_tag: "",
  batch_number: "", manufacture_date: "", expiry_date: "", warranty_start: "",
  warranty_end: "", condition: "New", location: "", remarks: "",
});

export function GRNDialog({ open, onOpenChange, grn, onSuccess }: GRNDialogProps) {
  const [tab, setTab] = useState("header");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    po_id: "", received_date: new Date().toISOString().slice(0, 10),
    warehouse: "", delivery_challan: "", status: "Draft", remarks: "", discount: 0, freight: 0,
    inspection_packaging_ok: false, inspection_physical_ok: false, inspection_working_ok: false,
    inspection_accessories_ok: false, inspection_serial_ok: false, inspection_config_ok: false,
    inspection_cosmetic_ok: false, inspection_result: "", inspector_name: "",
    inspection_date: "", inspection_remarks: "", invoice_id: "",
  });
  const [lines, setLines] = useState<LineItem[]>([]);
  const [attachments, setAttachments] = useState<{ path: string; name: string; kind: string }[]>([]);
  const [uploadKind, setUploadKind] = useState<string>("Invoice");

  const { data: purchaseOrders } = useQuery({
    queryKey: ["grn-po-list"],
    queryFn: async () => (await supabase.from("purchase_orders").select("id, po_number, vendor_id")).data ?? [],
  });

  const { data: invoicesForPO } = useQuery({
    queryKey: ["grn-invoices", form.po_id],
    enabled: !!form.po_id,
    queryFn: async () => (await supabase.from("invoices").select("id, invoice_number").eq("po_id", form.po_id)).data ?? [],
  });

  const { data: warehouseList } = useQuery({
    queryKey: ["grn-warehouses"],
    queryFn: async () => (await supabase.from("warehouses").select("id, code, name").eq("is_active", true).order("name")).data ?? [],
  });

  // Load existing GRN or auto-fetch PO line items
  useEffect(() => {
    if (!open) return;
    (async () => {
      if (grn?.id) {
        setForm({
          po_id: grn.po_id || "",
          received_date: grn.received_date || new Date().toISOString().slice(0, 10),
          warehouse: grn.warehouse || "", delivery_challan: grn.delivery_challan || "",
          status: grn.status || "Draft", remarks: grn.remarks || "",
          discount: Number(grn.discount || 0), freight: Number(grn.freight || 0),
          inspection_packaging_ok: !!grn.inspection_packaging_ok,
          inspection_physical_ok: !!grn.inspection_physical_ok,
          inspection_working_ok: !!grn.inspection_working_ok,
          inspection_accessories_ok: !!grn.inspection_accessories_ok,
          inspection_serial_ok: !!grn.inspection_serial_ok,
          inspection_config_ok: !!grn.inspection_config_ok,
          inspection_cosmetic_ok: !!grn.inspection_cosmetic_ok,
          inspection_result: grn.inspection_result || "",
          inspector_name: grn.inspector_name || "",
          inspection_date: grn.inspection_date || "",
          inspection_remarks: grn.inspection_remarks || "",
          invoice_id: grn.invoice_id || "",
        });
        setAttachments(Array.isArray(grn.attachments) ? grn.attachments : []);
        const { data: li } = await supabase.from("grn_line_items").select("*").eq("grn_id", grn.id).order("created_at");
        setLines((li || []).map((r: any) => ({
          id: r.id, po_line_item_id: r.po_line_item_id, item_code: r.item_code || "",
          description: r.description || "", ordered_qty: Number(r.ordered_qty || 0),
          received_qty: Number(r.received_qty || 0), accepted_qty: Number(r.accepted_qty || 0),
          rejected_qty: Number(r.rejected_qty || 0), unit_price: Number(r.unit_price || 0),
          tax_pct: Number(r.tax_pct || 0), serial_number: r.serial_number || "",
          asset_tag: r.asset_tag || "", batch_number: r.batch_number || "",
          manufacture_date: r.manufacture_date || "", expiry_date: r.expiry_date || "",
          warranty_start: r.warranty_start || "", warranty_end: r.warranty_end || "",
          condition: r.condition || "New", location: r.location || "", remarks: r.remarks || "",
        })));
      } else {
        setForm((f) => ({ ...f, po_id: "", received_date: new Date().toISOString().slice(0, 10) }));
        setLines([]); setAttachments([]);
      }
      setTab("header");
    })();
  }, [grn, open]);

  // Auto-load PO line items when PO selected on a new GRN
  useEffect(() => {
    if (grn?.id || !form.po_id) return;
    (async () => {
      const { data } = await supabase.from("po_line_items").select("*").eq("po_id", form.po_id);
      setLines((data || []).map((p: any) => ({
        ...emptyLine(),
        po_line_item_id: p.id,
        item_code: p.hsn || "",
        description: p.item_description || "",
        ordered_qty: Number(p.quantity || 0),
        received_qty: Number(p.quantity || 0),
        accepted_qty: Number(p.quantity || 0),
        unit_price: Number(p.unit_price || 0),
      })));
    })();
  }, [form.po_id, grn?.id]);

  const updateLine = (i: number, patch: Partial<LineItem>) => {
    setLines((cur) => cur.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };

  const totals = (() => {
    const subtotal = lines.reduce((s, l) => s + Number(l.accepted_qty) * Number(l.unit_price), 0);
    const tax_total = lines.reduce((s, l) => s + Number(l.accepted_qty) * Number(l.unit_price) * (Number(l.tax_pct) / 100), 0);
    const grand = subtotal + tax_total - Number(form.discount || 0) + Number(form.freight || 0);
    return { subtotal, tax_total, grand };
  })();

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const path = `${crypto.randomUUID()}-${file.name}`;
      const { error } = await supabase.storage.from("grn-attachments").upload(path, file);
      if (error) { toast({ title: "Upload failed", description: error.message, variant: "destructive" }); continue; }
      setAttachments((a) => [...a, { path, name: file.name, kind: uploadKind }]);
    }
  };
  const removeAttachment = async (path: string) => {
    await supabase.storage.from("grn-attachments").remove([path]);
    setAttachments((a) => a.filter((x) => x.path !== path));
  };

  const handleSave = async () => {
    if (!form.po_id) { toast({ title: "Select a Purchase Order", variant: "destructive" }); return; }
    if (!lines.length) { toast({ title: "Add at least one line item", variant: "destructive" }); return; }
    setSaving(true);
    try {
      // Duplicate-serial check within accepted lines
      const serials = lines.filter(l => l.serial_number && l.accepted_qty > 0).map(l => l.serial_number);
      if (new Set(serials).size !== serials.length) {
        toast({ title: "Duplicate serial numbers in line items", variant: "destructive" }); setSaving(false); return;
      }
      if (serials.length) {
        const { data: existing } = await supabase.from("assets").select("serial_number").in("serial_number", serials);
        const dup = (existing || []).map((r: any) => r.serial_number).filter((s: string) => !grn?.id);
        if (dup.length) {
          toast({ title: "Serial already registered", description: dup.join(", "), variant: "destructive" });
          setSaving(false); return;
        }
      }

      const payload: any = {
        po_id: form.po_id, received_date: form.received_date,
        warehouse: form.warehouse || null, delivery_challan: form.delivery_challan || null,
        status: form.status, remarks: form.remarks || null,
        discount: form.discount, freight: form.freight,
        subtotal: totals.subtotal, tax_total: totals.tax_total, grand_total: totals.grand,
        inspection_packaging_ok: form.inspection_packaging_ok,
        inspection_physical_ok: form.inspection_physical_ok,
        inspection_working_ok: form.inspection_working_ok,
        inspection_accessories_ok: form.inspection_accessories_ok,
        inspection_serial_ok: form.inspection_serial_ok,
        inspection_config_ok: form.inspection_config_ok,
        inspection_cosmetic_ok: form.inspection_cosmetic_ok,
        inspection_result: form.inspection_result || null,
        inspector_name: form.inspector_name || null,
        inspection_date: form.inspection_date || null,
        inspection_remarks: form.inspection_remarks || null,
        invoice_id: form.invoice_id || null,
        attachments: attachments,
      };

      let grnId = grn?.id;
      if (grnId) {
        const { error } = await supabase.from("grn").update(payload).eq("id", grnId);
        if (error) throw error;
        await supabase.from("grn_line_items").delete().eq("grn_id", grnId);
      } else {
        const { data: numRow } = await supabase.rpc("generate_grn_number" as any);
        const grn_number = (numRow as unknown as string) || `GRN-${Date.now()}`;
        const { data, error } = await supabase.from("grn").insert({ ...payload, grn_number }).select("id").maybeSingle();
        if (error) throw error;
        grnId = data!.id;
      }

      const rows = lines.map((l) => ({
        grn_id: grnId, po_line_item_id: l.po_line_item_id || null,
        item_code: l.item_code || null, description: l.description || null,
        ordered_qty: l.ordered_qty, received_qty: l.received_qty,
        accepted_qty: l.accepted_qty, rejected_qty: l.rejected_qty,
        unit_price: l.unit_price, tax_pct: l.tax_pct,
        serial_number: l.serial_number || null, asset_tag: l.asset_tag || null,
        batch_number: l.batch_number || null,
        manufacture_date: l.manufacture_date || null, expiry_date: l.expiry_date || null,
        warranty_start: l.warranty_start || null, warranty_end: l.warranty_end || null,
        condition: l.condition || null, location: l.location || null, remarks: l.remarks || null,
      }));
      if (rows.length) {
        const { error: liErr } = await supabase.from("grn_line_items").insert(rows);
        if (liErr) throw liErr;
      }

      // Auto asset creation on Approved/Completed
      if (["Approved", "Completed"].includes(form.status)) {
        const po = purchaseOrders?.find((p: any) => p.id === form.po_id);
        const { data: freshLines } = await supabase.from("grn_line_items").select("*").eq("grn_id", grnId);
        const { data: userRes } = await supabase.auth.getUser();
        const grnNum = (grn?.grn_number) || (await supabase.from("grn").select("grn_number").eq("id", grnId).maybeSingle()).data?.grn_number || "";
        const res = await autoCreateAssetsFromGRN({
          grnId: grnId!, grnNumber: grnNum,
          poId: form.po_id, vendorId: po?.vendor_id || null,
          invoiceId: form.invoice_id || null, warehouse: form.warehouse || null,
          lines: (freshLines || []) as any,
          userId: userRes.user?.id || null,
        });
        if (res.createdSerials.length) {
          toast({ title: `${res.createdSerials.length} asset(s) created automatically` });
        }
      }

      toast({ title: `GRN ${grn ? "updated" : "created"} successfully` });
      onSuccess(); onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const previewAttachment = async (path: string) => {
    const { data } = await supabase.storage.from("grn-attachments").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            {grn ? `Edit ${grn.grn_number}` : "New Goods Receipt Note"}
            {grn && <Badge variant="outline">{grn.status}</Badge>}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid grid-cols-4 w-full">
            <TabsTrigger value="header">Header</TabsTrigger>
            <TabsTrigger value="items">Line Items ({lines.length})</TabsTrigger>
            <TabsTrigger value="inspection">Inspection</TabsTrigger>
            <TabsTrigger value="attachments">Attachments ({attachments.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="header" className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Purchase Order *</Label>
                <Select value={form.po_id} onValueChange={(v) => setForm({ ...form, po_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Select PO" /></SelectTrigger>
                  <SelectContent>
                    {purchaseOrders?.map((po: any) => (
                      <SelectItem key={po.id} value={po.id}>{po.po_number}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Received Date *</Label>
                <Input type="date" value={form.received_date} onChange={(e) => setForm({ ...form, received_date: e.target.value })} />
              </div>
              <div>
                <Label>Warehouse</Label>
                <Select value={form.warehouse || "__custom"} onValueChange={(v) => setForm({ ...form, warehouse: v === "__custom" ? "" : v })}>
                  <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__custom">Custom / free text</SelectItem>
                    {warehouseList?.map((w: any) => (
                      <SelectItem key={w.id} value={w.name}>{w.code} — {w.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(!form.warehouse || !warehouseList?.some((w: any) => w.name === form.warehouse)) && (
                  <Input className="mt-2" value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })} placeholder="Main Warehouse" />
                )}
              </div>
              <div>
                <Label>Delivery Challan #</Label>
                <Input value={form.delivery_challan} onChange={(e) => setForm({ ...form, delivery_challan: e.target.value })} />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Link Invoice (optional)</Label>
                <Select value={form.invoice_id || "__none"} onValueChange={(v) => setForm({ ...form, invoice_id: v === "__none" ? "" : v })}>
                  <SelectTrigger><SelectValue placeholder="No invoice" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">None</SelectItem>
                    {invoicesForPO?.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.invoice_number}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Discount</Label>
                <Input type="number" value={form.discount} onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })} />
              </div>
              <div>
                <Label>Freight</Label>
                <Input type="number" value={form.freight} onChange={(e) => setForm({ ...form, freight: Number(e.target.value) })} />
              </div>
            </div>
            <div>
              <Label>Remarks</Label>
              <Textarea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t text-sm">
              <div><span className="text-muted-foreground">Subtotal:</span> <span className="font-medium">₹{totals.subtotal.toLocaleString()}</span></div>
              <div><span className="text-muted-foreground">Tax:</span> <span className="font-medium">₹{totals.tax_total.toLocaleString()}</span></div>
              <div><span className="text-muted-foreground">Grand Total:</span> <span className="font-bold text-primary">₹{totals.grand.toLocaleString()}</span></div>
            </div>
          </TabsContent>

          <TabsContent value="items" className="space-y-2 pt-4">
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setLines([...lines, emptyLine()])}>
                <Plus className="h-3 w-3 mr-1" /> Add Line
              </Button>
            </div>
            <div className="overflow-x-auto border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[180px]">Description</TableHead>
                    <TableHead>Ord</TableHead>
                    <TableHead>Recv</TableHead>
                    <TableHead>Acc</TableHead>
                    <TableHead>Rej</TableHead>
                    <TableHead>Unit ₹</TableHead>
                    <TableHead>Tax %</TableHead>
                    <TableHead className="min-w-[140px]">Serial</TableHead>
                    <TableHead>Asset Tag</TableHead>
                    <TableHead>Batch #</TableHead>
                    <TableHead>Mfg Date</TableHead>
                    <TableHead>Expiry</TableHead>
                    <TableHead>Warranty Start</TableHead>
                    <TableHead>Warranty End</TableHead>
                    <TableHead>Condition</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell><Input value={l.description} onChange={(e) => updateLine(i, { description: e.target.value })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.ordered_qty} onChange={(e) => updateLine(i, { ordered_qty: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.received_qty} onChange={(e) => updateLine(i, { received_qty: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.accepted_qty} onChange={(e) => updateLine(i, { accepted_qty: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.rejected_qty} onChange={(e) => updateLine(i, { rejected_qty: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-24" value={l.unit_price} onChange={(e) => updateLine(i, { unit_price: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.tax_pct} onChange={(e) => updateLine(i, { tax_pct: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input value={l.serial_number} onChange={(e) => updateLine(i, { serial_number: e.target.value })} /></TableCell>
                      <TableCell><Input className="w-28" value={l.asset_tag} onChange={(e) => updateLine(i, { asset_tag: e.target.value })} /></TableCell>
                      <TableCell><Input className="w-28" value={l.batch_number} onChange={(e) => updateLine(i, { batch_number: e.target.value })} /></TableCell>
                      <TableCell><Input type="date" className="w-36" value={l.manufacture_date} onChange={(e) => updateLine(i, { manufacture_date: e.target.value })} /></TableCell>
                      <TableCell><Input type="date" className="w-36" value={l.expiry_date} onChange={(e) => updateLine(i, { expiry_date: e.target.value })} /></TableCell>
                      <TableCell><Input type="date" className="w-36" value={l.warranty_start} onChange={(e) => updateLine(i, { warranty_start: e.target.value })} /></TableCell>
                      <TableCell><Input type="date" className="w-36" value={l.warranty_end} onChange={(e) => updateLine(i, { warranty_end: e.target.value })} /></TableCell>
                      <TableCell>
                        <Select value={l.condition} onValueChange={(v) => updateLine(i, { condition: v })}>
                          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                          <SelectContent>{CONDITIONS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell><Input className="w-28" value={l.location} onChange={(e) => updateLine(i, { location: e.target.value })} /></TableCell>
                      <TableCell>
                        {Number(l.received_qty) < Number(l.ordered_qty) && (
                          <Badge variant="destructive" className="text-[10px]">Missing {Number(l.ordered_qty) - Number(l.received_qty)}</Badge>
                        )}
                        {Number(l.rejected_qty) > 0 && (
                          <Badge variant="outline" className="text-[10px] ml-1 border-amber-500 text-amber-700">Rej {l.rejected_qty}</Badge>
                        )}
                        {l.condition === "Damaged" && (
                          <Badge variant="outline" className="text-[10px] ml-1 border-red-500 text-red-700">Damaged</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => setLines(lines.filter((_, x) => x !== i))}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!lines.length && <TableRow><TableCell colSpan={17} className="text-center text-muted-foreground py-8">Select a PO to auto-load items, or click "Add Line".</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="inspection" className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              {([
                ["inspection_packaging_ok", "Packaging OK"],
                ["inspection_physical_ok", "No Physical Damage"],
                ["inspection_working_ok", "Working Condition"],
                ["inspection_accessories_ok", "Accessories Complete"],
                ["inspection_serial_ok", "Serial Numbers Match"],
                ["inspection_config_ok", "Configuration Matches"],
                ["inspection_cosmetic_ok", "Cosmetic Condition OK"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer">
                  <Checkbox checked={(form as any)[key]} onCheckedChange={(v) => setForm({ ...form, [key]: !!v })} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-4 pt-4 border-t">
              <div>
                <Label>Inspection Result</Label>
                <Select value={form.inspection_result || "__none"} onValueChange={(v) => setForm({ ...form, inspection_result: v === "__none" ? "" : v })}>
                  <SelectTrigger><SelectValue placeholder="Pending" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Pending</SelectItem>
                    {INSPECT_RESULTS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Inspector</Label>
                <Input value={form.inspector_name} onChange={(e) => setForm({ ...form, inspector_name: e.target.value })} />
              </div>
              <div>
                <Label>Inspection Date</Label>
                <Input type="date" value={form.inspection_date} onChange={(e) => setForm({ ...form, inspection_date: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Inspection Remarks</Label>
              <Textarea value={form.inspection_remarks} onChange={(e) => setForm({ ...form, inspection_remarks: e.target.value })} />
            </div>
          </TabsContent>

          <TabsContent value="attachments" className="space-y-4 pt-4">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label>Attachment type</Label>
                <Select value={uploadKind} onValueChange={setUploadKind}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Invoice", "Delivery Challan", "Photos", "Packing Slip", "Inspection Report"].map(k => (
                      <SelectItem key={k} value={k}>{k}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="cursor-pointer">
                <input type="file" multiple className="hidden" onChange={(e) => { handleUpload(e.target.files); e.target.value = ""; }} />
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-md border bg-primary text-primary-foreground hover:bg-primary/90">
                  <Upload className="h-4 w-4" /> Upload
                </div>
              </label>
            </div>
            <div className="space-y-1">
              {attachments.map((a) => (
                <div key={a.path} className="flex items-center justify-between p-2 border rounded">
                  <div className="flex items-center gap-2 text-sm">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <Badge variant="secondary">{a.kind}</Badge>
                    <button onClick={() => previewAttachment(a.path)} className="text-primary hover:underline">{a.name}</button>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => removeAttachment(a.path)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {!attachments.length && <p className="text-sm text-muted-foreground text-center py-6">No attachments</p>}
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : (grn ? "Update GRN" : "Create GRN")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
