import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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

interface PRNDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prn?: any;
  grnId?: string; // create PRN from a specific GRN
  onSuccess: () => void;
}

const STATUSES = ["Draft", "Pending Approval", "Approved", "Returned", "Replacement Received", "Closed", "Cancelled"];
const REASONS = ["Damaged", "Wrong Item", "Wrong Specification", "Short Life", "Expired", "DOA", "Quality Failure", "Duplicate Delivery", "Excess Quantity"];
const CONDITIONS = ["New", "Damaged", "Refurbished", "Used"];

type LineItem = {
  id?: string;
  grn_line_item_id?: string | null;
  item_code: string;
  description: string;
  returned_qty: number;
  unit_price: number;
  serial_number: string;
  condition: string;
  remarks: string;
};

const emptyLine = (): LineItem => ({
  item_code: "", description: "", returned_qty: 0, unit_price: 0,
  serial_number: "", condition: "Damaged", remarks: "",
});

export function PRNDialog({ open, onOpenChange, prn, grnId, onSuccess }: PRNDialogProps) {
  const [tab, setTab] = useState("header");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    po_id: "", grn_id: grnId || "", return_date: new Date().toISOString().slice(0, 10),
    received_date: "", status: "Draft", reason: "", remarks: "",
    replacement_required: false, refund_required: false, credit_note_required: false,
    courier: "", tracking_number: "", expected_replacement_date: "",
  });
  const [lines, setLines] = useState<LineItem[]>([]);
  const [attachments, setAttachments] = useState<{ path: string; name: string; kind: string }[]>([]);
  const [uploadKind, setUploadKind] = useState<string>("Photos");

  const { data: purchaseOrders } = useQuery({
    queryKey: ["prn-po-list"],
    queryFn: async () => (await supabase.from("purchase_orders").select("id, po_number")).data ?? [],
  });
  const { data: grnsForPO } = useQuery({
    queryKey: ["prn-grn-list", form.po_id],
    enabled: !!form.po_id,
    queryFn: async () => (await supabase.from("grn").select("id, grn_number").eq("po_id", form.po_id)).data ?? [],
  });

  useEffect(() => {
    if (!open) return;
    (async () => {
      if (prn?.id) {
        setForm({
          po_id: prn.po_id || "", grn_id: prn.grn_id || "",
          return_date: prn.return_date || new Date().toISOString().slice(0, 10),
          received_date: prn.received_date || "",
          status: prn.status || "Draft", reason: prn.reason || "", remarks: prn.remarks || "",
          replacement_required: !!prn.replacement_required,
          refund_required: !!prn.refund_required,
          credit_note_required: !!prn.credit_note_required,
          courier: prn.courier || "", tracking_number: prn.tracking_number || "",
          expected_replacement_date: prn.expected_replacement_date || "",
        });
        setAttachments(Array.isArray(prn.attachments) ? prn.attachments : []);
        const { data } = await supabase.from("prn_line_items").select("*").eq("prn_id", prn.id).order("created_at");
        setLines((data || []).map((r: any) => ({
          id: r.id, grn_line_item_id: r.grn_line_item_id, item_code: r.item_code || "",
          description: r.description || "", returned_qty: Number(r.returned_qty || 0),
          unit_price: Number(r.unit_price || 0), serial_number: r.serial_number || "",
          condition: r.condition || "Damaged", remarks: r.remarks || "",
        })));
      } else {
        setForm((f) => ({ ...f, grn_id: grnId || "" }));
        setLines([]); setAttachments([]);
      }
      setTab("header");
    })();
  }, [prn, open, grnId]);

  // When a GRN is selected on a new PRN, auto-load its rejected line items
  useEffect(() => {
    if (prn?.id || !form.grn_id) return;
    (async () => {
      const { data: g } = await supabase.from("grn").select("po_id").eq("id", form.grn_id).maybeSingle();
      if (g?.po_id && !form.po_id) setForm((f) => ({ ...f, po_id: g.po_id }));
      const { data } = await supabase.from("grn_line_items").select("*").eq("grn_id", form.grn_id);
      const eligible = (data || []).filter((r: any) => Number(r.rejected_qty || 0) > 0);
      setLines(eligible.map((r: any) => ({
        ...emptyLine(),
        grn_line_item_id: r.id,
        item_code: r.item_code || "",
        description: r.description || "",
        returned_qty: Number(r.rejected_qty || 0),
        unit_price: Number(r.unit_price || 0),
        serial_number: r.serial_number || "",
        condition: r.condition || "Damaged",
      })));
    })();
  }, [form.grn_id, prn?.id]);

  const updateLine = (i: number, patch: Partial<LineItem>) => {
    setLines((cur) => cur.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };
  const totals = (() => {
    const subtotal = lines.reduce((s, l) => s + Number(l.returned_qty) * Number(l.unit_price), 0);
    return { subtotal, grand: subtotal };
  })();

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const path = `${crypto.randomUUID()}-${file.name}`;
      const { error } = await supabase.storage.from("prn-attachments").upload(path, file);
      if (error) { toast({ title: "Upload failed", description: error.message, variant: "destructive" }); continue; }
      setAttachments((a) => [...a, { path, name: file.name, kind: uploadKind }]);
    }
  };
  const removeAttachment = async (path: string) => {
    await supabase.storage.from("prn-attachments").remove([path]);
    setAttachments((a) => a.filter((x) => x.path !== path));
  };
  const previewAttachment = async (path: string) => {
    const { data } = await supabase.storage.from("prn-attachments").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  };

  const handleSave = async () => {
    if (!form.po_id) { toast({ title: "Select a Purchase Order", variant: "destructive" }); return; }
    if (!lines.length) { toast({ title: "Add at least one line item", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const payload: any = {
        po_id: form.po_id, grn_id: form.grn_id || null, return_date: form.return_date,
        received_date: form.received_date || null, status: form.status, reason: form.reason || null,
        remarks: form.remarks || null, replacement_required: form.replacement_required,
        refund_required: form.refund_required, credit_note_required: form.credit_note_required,
        courier: form.courier || null, tracking_number: form.tracking_number || null,
        expected_replacement_date: form.expected_replacement_date || null,
        subtotal: totals.subtotal, grand_total: totals.grand, attachments,
      };
      let prnId = prn?.id;
      if (prnId) {
        const { error } = await supabase.from("prn").update(payload).eq("id", prnId);
        if (error) throw error;
        await supabase.from("prn_line_items").delete().eq("prn_id", prnId);
      } else {
        const { data: numRow } = await supabase.rpc("generate_prn_number" as any);
        const prn_number = (numRow as unknown as string) || `PRN-${Date.now()}`;
        const { data, error } = await supabase.from("prn").insert({ ...payload, prn_number }).select("id").maybeSingle();
        if (error) throw error;
        prnId = data!.id;
      }
      const rows = lines.map((l) => ({
        prn_id: prnId, grn_line_item_id: l.grn_line_item_id || null,
        item_code: l.item_code || null, description: l.description || null,
        returned_qty: l.returned_qty, unit_price: l.unit_price,
        serial_number: l.serial_number || null, condition: l.condition || null,
        remarks: l.remarks || null,
      }));
      if (rows.length) {
        const { error: liErr } = await supabase.from("prn_line_items").insert(rows);
        if (liErr) throw liErr;
      }

      // Stock movement: Return
      if (["Approved", "Returned", "Closed"].includes(form.status)) {
        const { data: userRes } = await supabase.auth.getUser();
        const prnNum = prn?.prn_number || (await supabase.from("prn").select("prn_number").eq("id", prnId).maybeSingle()).data?.prn_number || "";
        const movements = lines.map((l) => ({
          movement_type: "Return",
          item_description: l.description, serial_number: l.serial_number || null,
          quantity: -Math.abs(Number(l.returned_qty)),
          reference_type: "PRN", reference_id: prnId, reference_number: prnNum,
          notes: form.reason || undefined, user_id: userRes.user?.id || null,
        }));
        if (movements.length) await supabase.from("stock_movements" as any).insert(movements);
      }

      toast({ title: `PRN ${prn ? "updated" : "created"} successfully` });
      onSuccess(); onOpenChange(false);
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            {prn ? `Edit ${prn.prn_number}` : "New Purchase Return Note"}
            {prn && <Badge variant="outline">{prn.status}</Badge>}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="header">Header</TabsTrigger>
            <TabsTrigger value="items">Line Items ({lines.length})</TabsTrigger>
            <TabsTrigger value="attachments">Attachments ({attachments.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="header" className="space-y-4 pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Purchase Order *</Label>
                <Select value={form.po_id} onValueChange={(v) => setForm({ ...form, po_id: v, grn_id: "" })}>
                  <SelectTrigger><SelectValue placeholder="Select PO" /></SelectTrigger>
                  <SelectContent>
                    {purchaseOrders?.map((po: any) => <SelectItem key={po.id} value={po.id}>{po.po_number}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>From GRN (optional)</Label>
                <Select value={form.grn_id || "__none"} onValueChange={(v) => setForm({ ...form, grn_id: v === "__none" ? "" : v })}>
                  <SelectTrigger><SelectValue placeholder="No GRN" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">None</SelectItem>
                    {grnsForPO?.map((g: any) => <SelectItem key={g.id} value={g.id}>{g.grn_number}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Return Date *</Label><Input type="date" value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} /></div>
              <div><Label>Vendor Received On</Label><Input type="date" value={form.received_date} onChange={(e) => setForm({ ...form, received_date: e.target.value })} /></div>
              <div>
                <Label>Reason *</Label>
                <Select value={form.reason} onValueChange={(v) => setForm({ ...form, reason: v })}>
                  <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
                  <SelectContent>{REASONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Courier</Label><Input value={form.courier} onChange={(e) => setForm({ ...form, courier: e.target.value })} /></div>
              <div><Label>Tracking #</Label><Input value={form.tracking_number} onChange={(e) => setForm({ ...form, tracking_number: e.target.value })} /></div>
              <div><Label>Expected Replacement Date</Label><Input type="date" value={form.expected_replacement_date} onChange={(e) => setForm({ ...form, expected_replacement_date: e.target.value })} /></div>
            </div>
            <div className="flex gap-6 pt-2 border-t">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={form.replacement_required} onCheckedChange={(v) => setForm({ ...form, replacement_required: !!v })} />Replacement Required
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={form.refund_required} onCheckedChange={(v) => setForm({ ...form, refund_required: !!v })} />Refund Required
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={form.credit_note_required} onCheckedChange={(v) => setForm({ ...form, credit_note_required: !!v })} />Credit Note Required
              </label>
            </div>
            <div><Label>Remarks</Label><Textarea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></div>
            <div className="text-right text-sm">
              <span className="text-muted-foreground">Total Return Value:</span> <span className="font-bold text-primary ml-2">₹{totals.grand.toLocaleString()}</span>
            </div>
          </TabsContent>

          <TabsContent value="items" className="space-y-2 pt-4">
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setLines([...lines, emptyLine()])}><Plus className="h-3 w-3 mr-1" /> Add Line</Button>
            </div>
            <div className="overflow-x-auto border rounded-md">
              <Table>
                <TableHeader><TableRow>
                  <TableHead className="min-w-[180px]">Description</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Unit ₹</TableHead>
                  <TableHead>Serial</TableHead>
                  <TableHead>Condition</TableHead>
                  <TableHead>Remarks</TableHead>
                  <TableHead></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell><Input value={l.description} onChange={(e) => updateLine(i, { description: e.target.value })} /></TableCell>
                      <TableCell><Input type="number" className="w-16" value={l.returned_qty} onChange={(e) => updateLine(i, { returned_qty: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input type="number" className="w-24" value={l.unit_price} onChange={(e) => updateLine(i, { unit_price: Number(e.target.value) })} /></TableCell>
                      <TableCell><Input value={l.serial_number} onChange={(e) => updateLine(i, { serial_number: e.target.value })} /></TableCell>
                      <TableCell>
                        <Select value={l.condition} onValueChange={(v) => updateLine(i, { condition: v })}>
                          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                          <SelectContent>{CONDITIONS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell><Input value={l.remarks} onChange={(e) => updateLine(i, { remarks: e.target.value })} /></TableCell>
                      <TableCell><Button size="icon" variant="ghost" onClick={() => setLines(lines.filter((_, x) => x !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                    </TableRow>
                  ))}
                  {!lines.length && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Select a GRN to auto-load rejected items, or click "Add Line".</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="attachments" className="space-y-4 pt-4">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label>Attachment type</Label>
                <Select value={uploadKind} onValueChange={setUploadKind}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Photos", "Return Challan", "Credit Note", "Courier Receipt"].map(k => <SelectItem key={k} value={k}>{k}</SelectItem>)}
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
                  <Button size="icon" variant="ghost" onClick={() => removeAttachment(a.path)}><X className="h-4 w-4" /></Button>
                </div>
              ))}
              {!attachments.length && <p className="text-sm text-muted-foreground text-center py-6">No attachments</p>}
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : (prn ? "Update PRN" : "Create PRN")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
