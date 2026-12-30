import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, ArrowRightLeft, Wrench, ClipboardList } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";
import { ScanButton, resolveInventoryScan } from "@/components/ScanCapture";


export default function StockOps() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Inventory Operations</h1>
        <p className="text-muted-foreground">Stock transfers, adjustments, and cycle counts</p>
      </div>
      <Tabs defaultValue="transfers">
        <TabsList>
          <TabsTrigger value="transfers"><ArrowRightLeft className="w-4 h-4 mr-1" /> Transfers</TabsTrigger>
          <TabsTrigger value="adjustments"><Wrench className="w-4 h-4 mr-1" /> Adjustments</TabsTrigger>
          <TabsTrigger value="cycle"><ClipboardList className="w-4 h-4 mr-1" /> Cycle Counts</TabsTrigger>
        </TabsList>
        <TabsContent value="transfers"><TransfersTab /></TabsContent>
        <TabsContent value="adjustments"><AdjustmentsTab /></TabsContent>
        <TabsContent value="cycle"><CycleCountsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function useWarehouses() {
  return useQuery({ queryKey: ["wh-list"], queryFn: async () => (await supabase.from("warehouses" as any).select("id, name, code")).data || [] });
}

/* ================== TRANSFERS ================== */
function TransfersTab() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const { data, refetch } = useQuery({
    queryKey: ["transfers"],
    queryFn: async () => (await supabase.from("stock_transfers" as any).select("*, from:warehouses!stock_transfers_from_warehouse_id_fkey(name), to:warehouses!stock_transfers_to_warehouse_id_fkey(name)").order("created_at", { ascending: false })).data || [],
  });
  return (
    <Card className="p-6 mt-4">
      <div className="flex justify-between mb-4"><h3 className="font-semibold">Stock Transfers</h3>
        <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-1" /> New Transfer</Button>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Date</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>{(data as any[] || []).map((t: any) => (
          <TableRow key={t.id}>
            <TableCell className="font-medium">{t.transfer_number}</TableCell>
            <TableCell>{t.transfer_date}</TableCell>
            <TableCell>{t.from?.name || "—"}</TableCell>
            <TableCell>{t.to?.name || "—"}</TableCell>
            <TableCell><Badge>{t.status}</Badge></TableCell>
            <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => { setEditing(t); setOpen(true); }}>Edit</Button></TableCell>
          </TableRow>
        ))}
        {!data?.length && <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No transfers</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <TransferDialog open={open} onOpenChange={setOpen} row={editing} onSuccess={refetch} />
    </Card>
  );
}
function TransferDialog({ open, onOpenChange, row, onSuccess }: any) {
  const [form, setForm] = useState<any>({ status: "Draft", transfer_date: new Date().toISOString().slice(0, 10) });
  const [items, setItems] = useState<any[]>([]);
  const { data: warehouses } = useWarehouses();
  useMemo(() => {
    (async () => {
      if (!open) return;
      if (row?.id) { setForm(row); const { data } = await supabase.from("stock_transfer_items" as any).select("*").eq("transfer_id", row.id); setItems((data as any[]) || []); }
      else { setForm({ status: "Draft", transfer_date: new Date().toISOString().slice(0, 10) }); setItems([]); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);
  const save = async () => {
    let id = row?.id;
    const payload: any = { ...form };
    if (id) await supabase.from("stock_transfers" as any).update(payload).eq("id", id);
    else {
      const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "TRF", seq: "transfer_number_seq" });
      payload.transfer_number = (n as unknown as string) || `TRF-${Date.now()}`;
      const { data: { user } } = await supabase.auth.getUser();
      payload.initiated_by = user?.id;
      const { data } = await supabase.from("stock_transfers" as any).insert(payload).select("id").maybeSingle();
      id = (data as any)?.id;
    }
    if (id) {
      await supabase.from("stock_transfer_items" as any).delete().eq("transfer_id", id);
      if (items.length) await supabase.from("stock_transfer_items" as any).insert(items.map((i) => ({ ...i, transfer_id: id })));
      if (form.status === "Received") {
        const { data: { user } } = await supabase.auth.getUser();
        await supabase.from("stock_movements" as any).insert(items.map((i) => ({
          movement_type: "Transfer", item_description: i.item_description, serial_number: i.serial_number,
          quantity: i.quantity, reference_type: "Transfer", reference_id: id, reference_number: payload.transfer_number,
          user_id: user?.id,
        })));
      }
    }
    toast({ title: "Saved" }); onSuccess(); onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? "Edit Transfer" : "New Transfer"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Date</Label><Input type="date" value={form.transfer_date || ""} onChange={(e) => setForm({ ...form, transfer_date: e.target.value })} /></div>
            <div><Label>From Warehouse</Label>
              <Select value={form.from_warehouse_id || ""} onValueChange={(v) => setForm({ ...form, from_warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{(warehouses as any[] || []).map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>To Warehouse</Label>
              <Select value={form.to_warehouse_id || ""} onValueChange={(v) => setForm({ ...form, to_warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{(warehouses as any[] || []).map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="col-span-3"><Label>Status</Label>
              <Select value={form.status || "Draft"} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{["Draft", "In Transit", "Received", "Cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div><Label>Notes</Label><Textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          <div>
            <div className="flex justify-between items-center mb-2"><Label>Items</Label>
              <Button size="sm" variant="outline" onClick={() => setItems([...items, { item_description: "", serial_number: "", quantity: 1 }])}><Plus className="w-3 h-3 mr-1" /> Add</Button>
            </div>
            <div className="border rounded overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Description</TableHead><TableHead>Serial</TableHead><TableHead>Qty</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>{items.map((it, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={it.item_description || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, item_description: e.target.value } : x))} /></TableCell>
                  <TableCell><Input value={it.serial_number || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, serial_number: e.target.value } : x))} /></TableCell>
                  <TableCell><Input type="number" className="w-20" value={it.quantity || 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, quantity: Number(e.target.value) } : x))} /></TableCell>
                  <TableCell><Button size="icon" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>×</Button></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================== ADJUSTMENTS ================== */
function AdjustmentsTab() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const { data, refetch } = useQuery({
    queryKey: ["adjustments"],
    queryFn: async () => (await supabase.from("stock_adjustments" as any).select("*, warehouses(name)").order("created_at", { ascending: false })).data || [],
  });
  return (
    <Card className="p-6 mt-4">
      <div className="flex justify-between mb-4"><h3 className="font-semibold">Stock Adjustments</h3>
        <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-1" /> New Adjustment</Button>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Date</TableHead><TableHead>Warehouse</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>{(data as any[] || []).map((a: any) => (
          <TableRow key={a.id}>
            <TableCell className="font-medium">{a.adjustment_number}</TableCell>
            <TableCell>{a.adjustment_date}</TableCell>
            <TableCell>{a.warehouses?.name || "—"}</TableCell>
            <TableCell>{a.reason || "—"}</TableCell>
            <TableCell><Badge>{a.status}</Badge></TableCell>
            <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => { setEditing(a); setOpen(true); }}>Edit</Button></TableCell>
          </TableRow>
        ))}
        {!data?.length && <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No adjustments</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <AdjustmentDialog open={open} onOpenChange={setOpen} row={editing} onSuccess={refetch} />
    </Card>
  );
}
function AdjustmentDialog({ open, onOpenChange, row, onSuccess }: any) {
  const [form, setForm] = useState<any>({ status: "Draft", adjustment_date: new Date().toISOString().slice(0, 10) });
  const [items, setItems] = useState<any[]>([]);
  const { data: warehouses } = useWarehouses();
  useMemo(() => {
    (async () => {
      if (!open) return;
      if (row?.id) { setForm(row); const { data } = await supabase.from("stock_adjustment_items" as any).select("*").eq("adjustment_id", row.id); setItems((data as any[]) || []); }
      else { setForm({ status: "Draft", adjustment_date: new Date().toISOString().slice(0, 10) }); setItems([]); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);
  const save = async () => {
    let id = row?.id;
    if (id) await supabase.from("stock_adjustments" as any).update(form).eq("id", id);
    else {
      const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "ADJ", seq: "adjustment_number_seq" });
      const { data: { user } } = await supabase.auth.getUser();
      const { data } = await supabase.from("stock_adjustments" as any).insert({ ...form, adjustment_number: (n as unknown as string) || `ADJ-${Date.now()}`, adjusted_by: user?.id }).select("id").maybeSingle();
      id = (data as any)?.id;
    }
    if (id) {
      await supabase.from("stock_adjustment_items" as any).delete().eq("adjustment_id", id);
      if (items.length) await supabase.from("stock_adjustment_items" as any).insert(items.map((i) => ({
        adjustment_id: id, item_description: i.item_description, serial_number: i.serial_number,
        system_qty: i.system_qty, physical_qty: i.physical_qty, notes: i.notes,
      })));
    }
    toast({ title: "Saved" }); onSuccess(); onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? "Edit Adjustment" : "New Adjustment"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Date</Label><Input type="date" value={form.adjustment_date || ""} onChange={(e) => setForm({ ...form, adjustment_date: e.target.value })} /></div>
            <div><Label>Warehouse</Label>
              <Select value={form.warehouse_id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{(warehouses as any[] || []).map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Status</Label>
              <Select value={form.status || "Draft"} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{["Draft", "Approved", "Posted", "Cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="col-span-3"><Label>Reason</Label><Input value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Damage, Theft, Physical count variance..." /></div>
          </div>
          <div>
            <div className="flex justify-between items-center mb-2"><Label>Items</Label>
              <Button size="sm" variant="outline" onClick={() => setItems([...items, { item_description: "", system_qty: 0, physical_qty: 0 }])}><Plus className="w-3 h-3 mr-1" /> Add</Button>
            </div>
            <div className="border rounded overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Description</TableHead><TableHead>Serial</TableHead><TableHead>System</TableHead><TableHead>Physical</TableHead><TableHead>Variance</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>{items.map((it, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={it.item_description || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, item_description: e.target.value } : x))} /></TableCell>
                  <TableCell><Input value={it.serial_number || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, serial_number: e.target.value } : x))} /></TableCell>
                  <TableCell><Input type="number" className="w-20" value={it.system_qty || 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, system_qty: Number(e.target.value) } : x))} /></TableCell>
                  <TableCell><Input type="number" className="w-20" value={it.physical_qty || 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, physical_qty: Number(e.target.value) } : x))} /></TableCell>
                  <TableCell><Badge variant={Number(it.physical_qty) - Number(it.system_qty) === 0 ? "outline" : "destructive"}>{Number(it.physical_qty || 0) - Number(it.system_qty || 0)}</Badge></TableCell>
                  <TableCell><Button size="icon" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>×</Button></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================== CYCLE COUNTS ================== */
function CycleCountsTab() {
  const { data: warehouses } = useWarehouses();
  const { data, refetch } = useQuery({
    queryKey: ["cycle-counts"],
    queryFn: async () => (await supabase.from("cycle_counts" as any).select("*, warehouses(name)").order("count_date", { ascending: false })).data || [],
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  return (
    <Card className="p-6 mt-4">
      <div className="flex justify-between mb-4">
        <div>
          <h3 className="font-semibold">Cycle Counts &amp; Reconciliation</h3>
          <p className="text-sm text-muted-foreground">Compare counted vs system quantities, approve variances, then post adjustments</p>
        </div>
        <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-1" /> Schedule Count</Button>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Date</TableHead><TableHead>Warehouse</TableHead><TableHead>Items</TableHead><TableHead>Variance</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>{(data as any[] || []).map((c: any) => (
          <TableRow key={c.id}>
            <TableCell className="font-medium">{c.count_number}</TableCell>
            <TableCell>{c.count_date}</TableCell>
            <TableCell>{c.warehouses?.name || "—"}</TableCell>
            <TableCell>{c.total_items || 0}</TableCell>
            <TableCell>
              {Number(c.total_variance || 0) === 0
                ? <Badge variant="outline">0</Badge>
                : <Badge variant="destructive">{Number(c.total_variance)}</Badge>}
            </TableCell>
            <TableCell><Badge>{c.status}</Badge></TableCell>
            <TableCell className="text-right">
              <Button size="sm" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}>Reconcile</Button>
            </TableCell>
          </TableRow>
        ))}
        {!data?.length && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No cycle counts</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <CycleCountDialog open={open} onOpenChange={setOpen} row={editing} warehouses={(warehouses as any[]) || []} onSuccess={refetch} />
    </Card>
  );
}

function CycleCountDialog({ open, onOpenChange, row, warehouses, onSuccess }: any) {
  const { role } = useUserRole();
  const canApprove = role === "admin" || role === "manager";
  const [form, setForm] = useState<any>({ status: "Planned", count_date: new Date().toISOString().slice(0, 10) });
  const [items, setItems] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  useMemo(() => {
    (async () => {
      if (!open) return;
      if (row?.id) {
        setForm(row);
        const { data } = await supabase.from("cycle_count_items" as any).select("*").eq("count_id", row.id).order("created_at");
        setItems((data as any[]) || []);
      } else {
        setForm({ status: "Planned", count_date: new Date().toISOString().slice(0, 10) });
        setItems([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);

  const status = form.status || "Planned";
  const locked = status === "Posted";
  const totalVariance = items.reduce((s, i) => s + (Number(i.counted_qty || 0) - Number(i.system_qty || 0)), 0);
  const varianceItems = items.filter((i) => Number(i.counted_qty || 0) - Number(i.system_qty || 0) !== 0);

  const loadStockSnapshot = async () => {
    if (!form.warehouse_id) { toast({ title: "Pick a warehouse first", variant: "destructive" }); return; }
    const { data } = await supabase.from("inventory_stock" as any)
      .select("id, item_id, item_description, qty_on_hand, warehouse_id, item:inventory_items(sku, name, unit_cost)")
      .eq("warehouse_id", form.warehouse_id);
    const rows = ((data as any[]) || []).map((s: any) => ({
      stock_id: s.id, item_id: s.item_id, sku: s.item?.sku || null,
      item_description: s.item?.name || s.item_description || "Unspecified",
      warehouse_id: s.warehouse_id, system_qty: Number(s.qty_on_hand || 0),
      counted_qty: Number(s.qty_on_hand || 0), unit_cost: Number(s.item?.unit_cost || 0), status: "counted",
    }));
    if (!rows.length) { toast({ title: "No stock records for this warehouse", variant: "destructive" }); return; }
    setItems(rows);
    toast({ title: `Loaded ${rows.length} stock lines` });
  };

  const scanCount = async (code: string) => {
    const item = await resolveInventoryScan(code);
    const key = item?.sku || code.trim();
    const idx = items.findIndex((i) => (item && i.item_id === item.id) || i.sku === key || i.item_description === item?.name);
    if (idx >= 0) {
      setItems(items.map((x, j) => j === idx ? { ...x, counted_qty: Number(x.counted_qty || 0) + 1 } : x));
      toast({ title: `+1 counted`, description: items[idx].item_description });
    } else {
      setItems([...items, {
        item_id: item?.id || null, sku: item?.sku || key,
        item_description: item?.name || key, warehouse_id: form.warehouse_id || null,
        system_qty: 0, counted_qty: 1, unit_cost: Number(item?.unit_cost || 0), status: "counted",
      }]);
      toast({ title: "New line added from scan", description: key });
    }
  };

  const persist = async (nextStatus: string, extra: any = {}) => {
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      let id = row?.id;
      const header: any = {
        count_date: form.count_date, warehouse_id: form.warehouse_id || null, notes: form.notes || null,
        status: nextStatus, total_items: items.length, total_variance: totalVariance, ...extra,
      };
      if (nextStatus === "Approved") header.reviewed_by = user?.id || null;

      if (id) {
        const { error } = await supabase.from("cycle_counts" as any).update(header).eq("id", id);
        if (error) throw error;
      } else {
        const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "CC", seq: "count_number_seq" });
        const { data, error } = await supabase.from("cycle_counts" as any)
          .insert({ ...header, count_number: (n as unknown as string) || `CC-${Date.now()}`, counted_by: user?.id, created_by: user?.id })
          .select("id").maybeSingle();
        if (error) throw error;
        id = (data as any)?.id;
      }
      if (id) {
        await supabase.from("cycle_count_items" as any).delete().eq("count_id", id);
        if (items.length) {
          const { error } = await supabase.from("cycle_count_items" as any).insert(items.map((i) => ({
            count_id: id, stock_id: i.stock_id || null, item_id: i.item_id || null, sku: i.sku || null,
            item_description: i.item_description || null, warehouse_id: i.warehouse_id || form.warehouse_id || null,
            system_qty: Number(i.system_qty || 0), counted_qty: Number(i.counted_qty || 0),
            unit_cost: Number(i.unit_cost || 0), status: i.status || "counted", notes: i.notes || null,
            created_by: user?.id || null,
          })));
          if (error) throw error;
        }

        if (nextStatus === "Posted") {
          for (const i of varianceItems) {
            const variance = Number(i.counted_qty || 0) - Number(i.system_qty || 0);
            if (i.stock_id) {
              await supabase.from("inventory_stock" as any)
                .update({ qty_on_hand: Number(i.counted_qty || 0), last_counted_at: new Date().toISOString() })
                .eq("id", i.stock_id);
            } else {
              await supabase.from("inventory_stock" as any).insert({
                item_id: i.item_id || null, item_description: i.item_description,
                warehouse_id: i.warehouse_id || form.warehouse_id || null,
                qty_on_hand: Number(i.counted_qty || 0), last_counted_at: new Date().toISOString(),
              });
            }
            await supabase.from("stock_movements" as any).insert({
              movement_type: "Cycle Count Adjustment", item_description: i.item_description,
              quantity: Math.abs(variance), reference_type: "Cycle Count",
              reference_id: id, reference_number: form.count_number || null,
              notes: `Counted ${i.counted_qty} vs system ${i.system_qty} (variance ${variance})`,
              user_id: user?.id,
            });
          }
        }
      }
      toast({ title: `Cycle count ${nextStatus.toLowerCase()}` });
      onSuccess(); onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Action failed", description: e?.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? `Reconcile ${row.count_number}` : "New Cycle Count"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Count Date</Label><Input type="date" disabled={locked} value={form.count_date || ""} onChange={(e) => setForm({ ...form, count_date: e.target.value })} /></div>
            <div><Label>Warehouse</Label>
              <Select value={form.warehouse_id || ""} disabled={locked} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{(warehouses as any[] || []).map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Status</Label><div className="pt-2"><Badge>{status}</Badge></div></div>
          </div>
          <div><Label>Notes</Label><Textarea disabled={locked} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

          <div>
            <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
              <Label>Counted Lines</Label>
              <div className="flex gap-2">
                {!locked && <Button size="sm" variant="outline" onClick={loadStockSnapshot}>Load system stock</Button>}
                {!locked && <ScanButton label="Scan to count" title="Scan item to count" onScan={scanCount} />}
                {!locked && <Button size="sm" variant="outline" onClick={() => setItems([...items, { item_description: "", system_qty: 0, counted_qty: 0, status: "counted" }])}>
                  <Plus className="w-3 h-3 mr-1" /> Add line
                </Button>}
              </div>
            </div>
            <div className="border rounded overflow-x-auto"><Table>
              <TableHeader><TableRow>
                <TableHead>Item</TableHead><TableHead>SKU</TableHead><TableHead>System</TableHead>
                <TableHead>Counted</TableHead><TableHead>Variance</TableHead><TableHead>Notes</TableHead><TableHead></TableHead>
              </TableRow></TableHeader>
              <TableBody>{items.map((it, i) => {
                const v = Number(it.counted_qty || 0) - Number(it.system_qty || 0);
                return (
                  <TableRow key={i}>
                    <TableCell><Input disabled={locked} value={it.item_description || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, item_description: e.target.value } : x))} /></TableCell>
                    <TableCell className="font-mono text-xs">{it.sku || "—"}</TableCell>
                    <TableCell><Input type="number" className="w-20" disabled={locked} value={it.system_qty ?? 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, system_qty: Number(e.target.value) } : x))} /></TableCell>
                    <TableCell><Input type="number" className="w-20" disabled={locked} value={it.counted_qty ?? 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, counted_qty: Number(e.target.value) } : x))} /></TableCell>
                    <TableCell><Badge variant={v === 0 ? "outline" : "destructive"}>{v}</Badge></TableCell>
                    <TableCell><Input disabled={locked} value={it.notes || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, notes: e.target.value } : x))} /></TableCell>
                    <TableCell>{!locked && <Button size="icon" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>×</Button>}</TableCell>
                  </TableRow>
                );
              })}
              {!items.length && <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Load system stock or scan items to start counting</TableCell></TableRow>}
              </TableBody>
            </Table></div>
            <p className="text-sm text-muted-foreground mt-2">
              {items.length} lines · {varianceItems.length} with variance · net variance {totalVariance}
            </p>
          </div>

          {(status === "Pending Approval" || status === "Approved" || status === "Posted") && (
            <div>
              <Label>Variance approval notes</Label>
              <Textarea disabled={locked || !canApprove} value={form.approval_notes || ""} onChange={(e) => setForm({ ...form, approval_notes: e.target.value })} />
              {!canApprove && status === "Pending Approval" && (
                <p className="text-sm text-destructive mt-1">Only a manager or admin can approve variances.</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {!locked && (
            <Button variant="outline" disabled={saving} onClick={() => persist(status === "Planned" ? "Counting" : status)}>
              Save draft
            </Button>
          )}
          {(status === "Planned" || status === "Counting") && (
            <Button disabled={saving || !items.length} onClick={() => persist("Pending Approval")}>Submit for approval</Button>
          )}
          {status === "Pending Approval" && canApprove && (
            <>
              <Button variant="outline" disabled={saving} onClick={() => persist("Counting", { approval_notes: form.approval_notes || null })}>
                Send back
              </Button>
              <Button disabled={saving} onClick={() => persist("Approved", {
                approval_notes: form.approval_notes || null, reviewed_at: new Date().toISOString(),
              })}>Approve variances</Button>
            </>
          )}
          {status === "Approved" && canApprove && (
            <Button disabled={saving} onClick={() => persist("Posted", { posted_at: new Date().toISOString() })}>
              Post adjustments
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

