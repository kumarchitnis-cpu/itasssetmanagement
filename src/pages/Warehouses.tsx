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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Warehouse as WHIcon } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function Warehouses() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  const { data: warehouses, refetch } = useQuery({
    queryKey: ["warehouses"],
    queryFn: async () => (await supabase.from("warehouses" as any).select("*").order("created_at", { ascending: false })).data || [],
  });
  const { data: locations } = useQuery({
    queryKey: ["wh-locations"],
    queryFn: async () => (await supabase.from("warehouse_locations" as any).select("warehouse_id")).data || [],
  });
  const locationCounts = useMemo(() => {
    const m: Record<string, number> = {};
    ((locations as any[]) || []).forEach((l) => { m[l.warehouse_id] = (m[l.warehouse_id] || 0) + 1; });
    return m;
  }, [locations]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Warehouses</h1>
          <p className="text-muted-foreground">Manage storage locations, racks, and bins</p>
        </div>
        <Button onClick={() => { setEditing(null); setDialogOpen(true); }}><Plus className="w-4 h-4 mr-2" /> Add Warehouse</Button>
      </div>
      <Card className="p-6">
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow>
            <TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>City</TableHead>
            <TableHead>Manager</TableHead><TableHead>Locations</TableHead><TableHead>Active</TableHead><TableHead></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(warehouses as any[] || []).map((w: any) => (
              <TableRow key={w.id}>
                <TableCell className="font-mono">{w.code}</TableCell>
                <TableCell className="font-medium flex items-center gap-2"><WHIcon className="w-4 h-4 text-primary" />{w.name}</TableCell>
                <TableCell>{w.city || "—"}</TableCell>
                <TableCell>{w.manager_name || "—"}</TableCell>
                <TableCell><Badge variant="secondary">{locationCounts[w.id] || 0}</Badge></TableCell>
                <TableCell>{w.is_active ? <Badge className="bg-emerald-600">Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TableCell>
                <TableCell className="text-right"><Button size="sm" variant="ghost" onClick={() => { setEditing(w); setDialogOpen(true); }}>Edit</Button></TableCell>
              </TableRow>
            ))}
            {!warehouses?.length && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No warehouses</TableCell></TableRow>}
          </TableBody>
        </Table></div>
      </Card>
      <WarehouseDialog open={dialogOpen} onOpenChange={setDialogOpen} wh={editing} onSuccess={refetch} />
    </div>
  );
}

function WarehouseDialog({ open, onOpenChange, wh, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; wh: any; onSuccess: () => void }) {
  const [form, setForm] = useState<any>({ is_active: true });
  const [locs, setLocs] = useState<any[]>([]);

  useMemo(() => {
    (async () => {
      if (!open) return;
      if (wh?.id) {
        setForm(wh);
        const { data } = await supabase.from("warehouse_locations" as any).select("*").eq("warehouse_id", wh.id);
        setLocs((data as any[]) || []);
      } else { setForm({ is_active: true }); setLocs([]); }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, wh]);

  const save = async () => {
    if (!form.code || !form.name) return toast({ title: "Code and name required", variant: "destructive" });
    let id = wh?.id;
    if (id) await supabase.from("warehouses" as any).update(form).eq("id", id);
    else {
      const { data } = await supabase.from("warehouses" as any).insert(form).select("id").maybeSingle();
      id = (data as any)?.id;
    }
    if (id) {
      await supabase.from("warehouse_locations" as any).delete().eq("warehouse_id", id);
      if (locs.length) await supabase.from("warehouse_locations" as any).insert(locs.map((l) => ({ ...l, warehouse_id: id })));
    }
    toast({ title: "Saved" });
    onSuccess(); onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{wh ? "Edit Warehouse" : "New Warehouse"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Code *</Label><Input value={form.code || ""} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div><Label>Name *</Label><Input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>City</Label><Input value={form.city || ""} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><Label>Country</Label><Input value={form.country || ""} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
            <div><Label>Manager Name</Label><Input value={form.manager_name || ""} onChange={(e) => setForm({ ...form, manager_name: e.target.value })} /></div>
            <div className="flex items-end gap-2"><Switch checked={form.is_active !== false} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label>Active</Label></div>
          </div>
          <div><Label>Address</Label><Textarea value={form.address || ""} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div>
            <div className="flex justify-between items-center mb-2"><Label>Racks / Bins / Shelves</Label>
              <Button size="sm" variant="outline" onClick={() => setLocs([...locs, { zone: "", rack: "", shelf: "", bin: "", capacity: 0 }])}><Plus className="w-3 h-3 mr-1" /> Add Location</Button>
            </div>
            <div className="border rounded overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Zone</TableHead><TableHead>Rack</TableHead><TableHead>Shelf</TableHead><TableHead>Bin</TableHead><TableHead>Cap.</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>{locs.map((l, i) => (
                <TableRow key={i}>
                  {["zone", "rack", "shelf", "bin"].map((k) => (
                    <TableCell key={k}><Input value={l[k] || ""} onChange={(e) => setLocs(locs.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x))} /></TableCell>
                  ))}
                  <TableCell><Input type="number" className="w-16" value={l.capacity || 0} onChange={(e) => setLocs(locs.map((x, j) => j === i ? { ...x, capacity: Number(e.target.value) } : x))} /></TableCell>
                  <TableCell><Button size="icon" variant="ghost" onClick={() => setLocs(locs.filter((_, j) => j !== i))}>×</Button></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table></div>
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
