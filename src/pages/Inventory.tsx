import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Boxes, MapPin, Lock, AlertTriangle, QrCode, FileSpreadsheet } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { StatsCard } from "@/components/StatsCard";
import { Barcode, QRImage } from "@/components/BarcodeLabel";
import { ScanButton, resolveInventoryScan } from "@/components/ScanCapture";
import { InventoryCsvTab } from "@/components/InventoryCsvTab";
import { LabelTemplatesTab } from "@/components/LabelTemplatesTab";
import { useQueryClient } from "@tanstack/react-query";


type Item = any;

function useWarehouses() {
  return useQuery({
    queryKey: ["inv-wh"],
    queryFn: async () => (await supabase.from("warehouses" as any).select("id, name, code").order("name")).data || [],
  });
}

function useItems() {
  return useQuery({
    queryKey: ["inv-items"],
    queryFn: async () =>
      (await supabase.from("inventory_items" as any).select("*").order("created_at", { ascending: false })).data || [],
  });
}

function useStock() {
  return useQuery({
    queryKey: ["inv-stock"],
    queryFn: async () =>
      (
        await supabase
          .from("inventory_stock" as any)
          .select("*, item:inventory_items(id, sku, name, reorder_level, min_stock, uom), warehouse:warehouses(id, name, code)")
          .order("updated_at", { ascending: false })
      ).data || [],
  });
}

export default function Inventory() {
  const { data: items } = useItems();
  const { data: stock } = useStock();
  const { data: warehouses } = useWarehouses();
  const qc = useQueryClient();

  const totals = useMemo(() => {
    const rows = (stock as any[]) || [];
    const onHand = rows.reduce((s, r) => s + Number(r.qty_on_hand || 0), 0);
    const reserved = rows.reduce((s, r) => s + Number(r.qty_reserved || 0), 0);
    const low = rows.filter((r) => {
      const threshold = Number(r.item?.reorder_level ?? r.item?.min_stock ?? 0);
      return threshold > 0 && Number(r.qty_on_hand || 0) - Number(r.qty_reserved || 0) <= threshold;
    }).length;
    const locations = new Set(rows.map((r) => r.warehouse_id || "unassigned")).size;
    return { onHand, reserved, low, locations, available: onHand - reserved };
  }, [stock]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Inventory</h1>
        <p className="text-muted-foreground">
          Multi-location stock, warehouse allocation, reservations, low-stock alerts, bulk CSV updates and label printing
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatsCard title="On Hand" value={String(totals.onHand)} icon={Boxes} />
        <StatsCard title="Available" value={String(totals.available)} icon={Boxes} />
        <StatsCard title="Reserved" value={String(totals.reserved)} icon={Lock} />
        <StatsCard title="Low Stock Alerts" value={String(totals.low)} icon={AlertTriangle} />
      </div>

      <Tabs defaultValue="stock">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="stock"><MapPin className="w-4 h-4 mr-1" /> Stock by Location</TabsTrigger>
          <TabsTrigger value="items"><Boxes className="w-4 h-4 mr-1" /> Items</TabsTrigger>
          <TabsTrigger value="reservations"><Lock className="w-4 h-4 mr-1" /> Reserved Stock</TabsTrigger>
          <TabsTrigger value="alerts"><AlertTriangle className="w-4 h-4 mr-1" /> Low Stock</TabsTrigger>
          <TabsTrigger value="labels"><QrCode className="w-4 h-4 mr-1" /> Labels &amp; Templates</TabsTrigger>
          <TabsTrigger value="csv"><FileSpreadsheet className="w-4 h-4 mr-1" /> Import / Export</TabsTrigger>
        </TabsList>
        <TabsContent value="stock"><StockTab /></TabsContent>
        <TabsContent value="items"><ItemsTab /></TabsContent>
        <TabsContent value="reservations"><ReservationsTab /></TabsContent>
        <TabsContent value="alerts"><LowStockTab /></TabsContent>
        <TabsContent value="labels">
          <LabelTemplatesTab items={(items as Item[]) || []} warehouses={(warehouses as any[]) || []} />
        </TabsContent>
        <TabsContent value="csv">
          <InventoryCsvTab onChanged={() => { qc.invalidateQueries({ queryKey: ["inv-items"] }); qc.invalidateQueries({ queryKey: ["inv-stock"] }); }} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ================= STOCK BY LOCATION ================= */
function StockTab() {
  const { data: stock, refetch } = useStock();

  const { data: warehouses } = useWarehouses();
  const { data: items } = useItems();
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<any | null>(null);
  const [wh, setWh] = useState<string>("all");

  const rows = useMemo(() => {
    const all = (stock as any[]) || [];
    return wh === "all" ? all : all.filter((r) => (wh === "unassigned" ? !r.warehouse_id : r.warehouse_id === wh));
  }, [stock, wh]);

  const onScan = async (code: string) => {
    const item = await resolveInventoryScan(code);
    if (!item) { toast({ title: "No item matched that code", description: code, variant: "destructive" }); return; }

    const existing = ((stock as any[]) || []).find(
      (r) => r.item_id === item.id && (wh === "all" || wh === "unassigned" ? true : r.warehouse_id === wh));
    setRow(existing || { item_id: item.id, item_description: item.name, warehouse_id: wh !== "all" && wh !== "unassigned" ? wh : null, qty_on_hand: 0, qty_reserved: 0 });
    setOpen(true);
    toast({ title: `Scanned ${item.sku}`, description: item.name });
  };

  return (
    <Card className="p-6 mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="font-semibold">Stock Levels</h3>
        <div className="flex items-center gap-2">
          <Select value={wh} onValueChange={setWh}>
            <SelectTrigger className="w-56"><SelectValue placeholder="All warehouses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All warehouses</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {((warehouses as any[]) || []).map((w) => (
                <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ScanButton label="Scan Item" title="Scan to receive / adjust stock" onScan={onScan} />
          <Button size="sm" onClick={() => { setRow(null); setOpen(true); }}>
            <Plus className="w-4 h-4 mr-1" /> Allocate Stock
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead><TableHead>SKU</TableHead><TableHead>Warehouse</TableHead>
              <TableHead className="text-right">On Hand</TableHead><TableHead className="text-right">Reserved</TableHead>
              <TableHead className="text-right">Available</TableHead><TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r: any) => {
              const avail = Number(r.qty_on_hand || 0) - Number(r.qty_reserved || 0);
              const threshold = Number(r.item?.reorder_level ?? r.item?.min_stock ?? 0);
              return (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.item?.name || r.item_description || "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{r.item?.sku || "—"}</TableCell>
                  <TableCell>{r.warehouse?.name || <Badge variant="secondary">Unassigned</Badge>}</TableCell>
                  <TableCell className="text-right">{Number(r.qty_on_hand || 0)}</TableCell>
                  <TableCell className="text-right">{Number(r.qty_reserved || 0)}</TableCell>
                  <TableCell className="text-right">
                    {threshold > 0 && avail <= threshold ? (
                      <Badge variant="destructive">{avail}</Badge>
                    ) : (
                      <span className="font-medium">{avail}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setRow(r); setOpen(true); }}>Edit</Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {!rows.length && (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No stock records yet — receipts from GRN and stock movements populate this automatically.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <StockDialog open={open} onOpenChange={setOpen} row={row} items={(items as Item[]) || []} warehouses={(warehouses as any[]) || []} onSuccess={refetch} />
    </Card>
  );
}

function StockDialog({ open, onOpenChange, row, items, warehouses, onSuccess }: any) {
  const [form, setForm] = useState<any>({ qty_on_hand: 0 });
  useMemo(() => {
    if (!open) return;
    setForm(row ? { ...row } : { qty_on_hand: 0, qty_reserved: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);

  const save = async () => {
    if (!form.item_id && !form.item_description) {
      return toast({ title: "Pick an item or enter a description", variant: "destructive" });
    }
    const payload = {
      item_id: form.item_id || null,
      item_description: form.item_description || items.find((i: any) => i.id === form.item_id)?.name || null,
      warehouse_id: form.warehouse_id || null,
      qty_on_hand: Number(form.qty_on_hand) || 0,
      qty_reserved: Number(form.qty_reserved) || 0,
      last_counted_at: form.last_counted_at || null,
    };
    const { error } = row?.id
      ? await supabase.from("inventory_stock" as any).update(payload).eq("id", row.id)
      : await supabase.from("inventory_stock" as any).insert(payload);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Stock saved" });
    onSuccess(); onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{row ? "Edit Stock Record" : "Allocate Stock"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Item</Label>
            <Select value={form.item_id || ""} onValueChange={(v) => setForm({ ...form, item_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
              <SelectContent>{items.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.sku} — {i.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Or free-text description</Label><Input value={form.item_description || ""} onChange={(e) => setForm({ ...form, item_description: e.target.value })} /></div>
          <div>
            <Label>Warehouse</Label>
            <Select value={form.warehouse_id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Qty On Hand</Label><Input type="number" value={form.qty_on_hand ?? 0} onChange={(e) => setForm({ ...form, qty_on_hand: e.target.value })} /></div>
            <div><Label>Qty Reserved</Label><Input type="number" value={form.qty_reserved ?? 0} onChange={(e) => setForm({ ...form, qty_reserved: e.target.value })} /></div>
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

/* ================= ITEMS ================= */
function ItemsTab() {
  const { data: items, refetch } = useItems();
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<any | null>(null);

  return (
    <Card className="p-6 mt-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Item Master</h3>
        <Button size="sm" onClick={() => { setRow(null); setOpen(true); }}><Plus className="w-4 h-4 mr-1" /> New Item</Button>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SKU</TableHead><TableHead>Name</TableHead><TableHead>Category</TableHead>
              <TableHead>UoM</TableHead><TableHead className="text-right">Reorder</TableHead>
              <TableHead>Tag Prefix</TableHead><TableHead>Active</TableHead><TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {((items as any[]) || []).map((i: any) => (
              <TableRow key={i.id}>
                <TableCell className="font-mono text-xs">{i.sku}</TableCell>
                <TableCell className="font-medium">{i.name}</TableCell>
                <TableCell>{i.category || "—"}</TableCell>
                <TableCell>{i.uom || "EA"}</TableCell>
                <TableCell className="text-right">{Number(i.reorder_level || 0)}</TableCell>
                <TableCell className="font-mono text-xs">{i.asset_tag_prefix || "—"}</TableCell>
                <TableCell>{i.is_active ? <Badge className="bg-emerald-600">Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => { setRow(i); setOpen(true); }}>Edit</Button>
                </TableCell>
              </TableRow>
            ))}
            {!items?.length && <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No items</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <ItemDialog open={open} onOpenChange={setOpen} row={row} onSuccess={refetch} />
    </Card>
  );
}

function ItemDialog({ open, onOpenChange, row, onSuccess }: any) {
  const [form, setForm] = useState<any>({ is_active: true, uom: "EA" });
  useMemo(() => {
    if (!open) return;
    setForm(row ? { ...row } : { is_active: true, uom: "EA", reorder_level: 0, min_stock: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row]);

  const save = async () => {
    if (!form.sku || !form.name) return toast({ title: "SKU and name are required", variant: "destructive" });
    const { data: { user } } = await supabase.auth.getUser();
    const payload: any = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category || null,
      uom: form.uom || "EA",
      barcode_value: form.barcode_value || form.sku.trim(),
      qr_value: form.qr_value || JSON.stringify({ sku: form.sku.trim(), name: form.name.trim() }),
      asset_tag_prefix: form.asset_tag_prefix || null,
      unit_cost: Number(form.unit_cost) || 0,
      reorder_level: Number(form.reorder_level) || 0,
      min_stock: Number(form.min_stock) || 0,
      max_stock: form.max_stock ? Number(form.max_stock) : null,
      is_active: form.is_active !== false,
    };
    if (!row?.id) payload.created_by = user?.id || null;
    const { error } = row?.id
      ? await supabase.from("inventory_items" as any).update(payload).eq("id", row.id)
      : await supabase.from("inventory_items" as any).insert(payload);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Item saved" });
    onSuccess(); onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? "Edit Item" : "New Item"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>SKU *</Label><Input value={form.sku || ""} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
            <div><Label>Name *</Label><Input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>Category</Label><Input value={form.category || ""} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div><Label>Unit of Measure</Label><Input value={form.uom || ""} onChange={(e) => setForm({ ...form, uom: e.target.value })} /></div>
            <div><Label>Unit Cost</Label><Input type="number" value={form.unit_cost ?? 0} onChange={(e) => setForm({ ...form, unit_cost: e.target.value })} /></div>
            <div><Label>Asset Tag Prefix</Label><Input placeholder="e.g. LAP" value={form.asset_tag_prefix || ""} onChange={(e) => setForm({ ...form, asset_tag_prefix: e.target.value })} /></div>
            <div><Label>Reorder Level</Label><Input type="number" value={form.reorder_level ?? 0} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} /></div>
            <div><Label>Min Stock</Label><Input type="number" value={form.min_stock ?? 0} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} /></div>
            <div><Label>Max Stock</Label><Input type="number" value={form.max_stock ?? ""} onChange={(e) => setForm({ ...form, max_stock: e.target.value })} /></div>
            <div className="flex items-end gap-2">
              <Switch checked={form.is_active !== false} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
              <Label>Active</Label>
            </div>
          </div>
          <div><Label>Barcode Value</Label><Input placeholder="Defaults to SKU" value={form.barcode_value || ""} onChange={(e) => setForm({ ...form, barcode_value: e.target.value })} /></div>
          {form.sku && (
            <div className="flex items-center gap-6 border rounded-md p-3">
              <Barcode value={form.barcode_value || form.sku} height={40} />
              <QRImage value={form.qr_value || JSON.stringify({ sku: form.sku, name: form.name || "" })} size={88} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================= RESERVATIONS ================= */
function ReservationsTab() {
  const { data: warehouses } = useWarehouses();
  const { data: items } = useItems();
  const [open, setOpen] = useState(false);
  const { data: rows, refetch } = useQuery({
    queryKey: ["inv-reservations"],
    queryFn: async () =>
      (
        await supabase
          .from("inventory_reservations" as any)
          .select("*, item:inventory_items(sku, name), warehouse:warehouses(name)")
          .order("created_at", { ascending: false })
      ).data || [],
  });

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("inventory_reservations" as any).update({ status }).eq("id", id);
    if (error) return toast({ title: "Update failed", description: error.message, variant: "destructive" });
    toast({ title: `Reservation ${status}` });
    refetch();
  };

  return (
    <Card className="p-6 mt-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold">Reserved Stock</h3>
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="w-4 h-4 mr-1" /> Reserve Stock</Button>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead><TableHead>Warehouse</TableHead><TableHead className="text-right">Qty</TableHead>
              <TableHead>Reference</TableHead><TableHead>Expires</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {((rows as any[]) || []).map((r: any) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.item?.name || r.item_description || "—"}</TableCell>
                <TableCell>{r.warehouse?.name || "—"}</TableCell>
                <TableCell className="text-right">{Number(r.quantity || 0)}</TableCell>
                <TableCell>{r.reference_number || r.reference_type || "—"}</TableCell>
                <TableCell>{r.expires_at ? String(r.expires_at).slice(0, 10) : "—"}</TableCell>
                <TableCell>
                  <Badge variant={r.status === "active" ? "default" : "secondary"}>{r.status}</Badge>
                </TableCell>
                <TableCell className="text-right space-x-1">
                  {r.status === "active" && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setStatus(r.id, "consumed")}>Consume</Button>
                      <Button size="sm" variant="ghost" onClick={() => setStatus(r.id, "released")}>Release</Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!rows?.length && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No reservations</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <ReservationDialog open={open} onOpenChange={setOpen} items={(items as Item[]) || []} warehouses={(warehouses as any[]) || []} onSuccess={refetch} />
    </Card>
  );
}

function ReservationDialog({ open, onOpenChange, items, warehouses, onSuccess }: any) {
  const [form, setForm] = useState<any>({ quantity: 1 });
  useMemo(() => { if (open) setForm({ quantity: 1 }); }, [open]);

  const save = async () => {
    if (!form.item_id && !form.item_description) return toast({ title: "Pick an item", variant: "destructive" });
    if (Number(form.quantity) <= 0) return toast({ title: "Quantity must be greater than zero", variant: "destructive" });

    // availability check
    const q = supabase.from("inventory_stock" as any).select("qty_on_hand, qty_reserved");
    const { data: stockRows } = form.item_id
      ? await q.eq("item_id", form.item_id)
      : await q.ilike("item_description", form.item_description);
    const avail = ((stockRows as any[]) || []).reduce(
      (s, r) => s + Number(r.qty_on_hand || 0) - Number(r.qty_reserved || 0), 0);
    if (avail < Number(form.quantity)) {
      return toast({ title: "Insufficient available stock", description: `Available: ${avail}`, variant: "destructive" });
    }

    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("inventory_reservations" as any).insert({
      item_id: form.item_id || null,
      item_description: form.item_description || items.find((i: any) => i.id === form.item_id)?.name || null,
      warehouse_id: form.warehouse_id || null,
      quantity: Number(form.quantity),
      status: "active",
      reference_type: form.reference_type || null,
      reference_number: form.reference_number || null,
      reason: form.reason || null,
      expires_at: form.expires_at || null,
      created_by: user?.id || null,
    });
    if (error) return toast({ title: "Reserve failed", description: error.message, variant: "destructive" });
    toast({ title: "Stock reserved" });
    onSuccess(); onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Reserve Stock</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <Label>Item</Label>
              <ScanButton
                label="Scan"
                variant="ghost"
                title="Scan item to reserve"
                onScan={async (code) => {
                  const item = await resolveInventoryScan(code);
                  if (!item) { toast({ title: "No item matched that code", description: code, variant: "destructive" }); return; }
                  setForm((f: any) => ({ ...f, item_id: item.id, item_description: item.name }));
                  toast({ title: `Scanned ${item.sku}`, description: item.name });
                }}
              />
            </div>
            <Select value={form.item_id || ""} onValueChange={(v) => setForm({ ...form, item_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
              <SelectContent>{items.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.sku} — {i.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>

          <div>
            <Label>Warehouse</Label>
            <Select value={form.warehouse_id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Quantity</Label><Input type="number" value={form.quantity ?? 1} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
            <div><Label>Expires</Label><Input type="date" value={form.expires_at || ""} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} /></div>
            <div><Label>Reference Type</Label>
              <Select value={form.reference_type || ""} onValueChange={(v) => setForm({ ...form, reference_type: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{["PR", "PO", "Transfer", "Ticket"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Reference No.</Label><Input value={form.reference_number || ""} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} /></div>
          </div>
          <div><Label>Reason</Label><Textarea value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save}>Reserve</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ================= LOW STOCK ================= */
function LowStockTab() {
  const { data: stock } = useStock();
  const low = useMemo(() => {
    return ((stock as any[]) || [])
      .map((r) => {
        const avail = Number(r.qty_on_hand || 0) - Number(r.qty_reserved || 0);
        const threshold = Number(r.item?.reorder_level ?? r.item?.min_stock ?? 0);
        return { ...r, avail, threshold };
      })
      .filter((r) => r.threshold > 0 && r.avail <= r.threshold)
      .sort((a, b) => a.avail - b.avail);
  }, [stock]);

  return (
    <Card className="p-6 mt-4">
      <h3 className="font-semibold mb-4">Low Stock Alerts</h3>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead><TableHead>Warehouse</TableHead>
              <TableHead className="text-right">Available</TableHead><TableHead className="text-right">Reorder Level</TableHead>
              <TableHead className="text-right">Shortfall</TableHead><TableHead>Severity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {low.map((r: any) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.item?.name || r.item_description}</TableCell>
                <TableCell>{r.warehouse?.name || "Unassigned"}</TableCell>
                <TableCell className="text-right">{r.avail}</TableCell>
                <TableCell className="text-right">{r.threshold}</TableCell>
                <TableCell className="text-right">{Math.max(r.threshold - r.avail, 0)}</TableCell>
                <TableCell>
                  {r.avail <= 0 ? <Badge variant="destructive">Out of stock</Badge> : <Badge className="bg-amber-500">Reorder</Badge>}
                </TableCell>
              </TableRow>
            ))}
            {!low.length && <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">All stock levels are healthy</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
