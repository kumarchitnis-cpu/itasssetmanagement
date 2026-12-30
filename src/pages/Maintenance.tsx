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
import { Plus, Wrench, History } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function Maintenance() {
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-bold">Maintenance</h1>
        <p className="text-muted-foreground">Scheduled maintenance and service history</p>
      </div>
      <Tabs defaultValue="schedules">
        <TabsList>
          <TabsTrigger value="schedules"><Wrench className="w-4 h-4 mr-1" /> Schedules</TabsTrigger>
          <TabsTrigger value="logs"><History className="w-4 h-4 mr-1" /> Service Log</TabsTrigger>
        </TabsList>
        <TabsContent value="schedules"><SchedulesTab /></TabsContent>
        <TabsContent value="logs"><LogsTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function SchedulesTab() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const { data, refetch } = useQuery({
    queryKey: ["maint-sched"],
    queryFn: async () => (await supabase.from("maintenance_schedules" as any).select("*, assets(serial_number, make, model)").order("next_due_date")).data || [],
  });
  return (
    <Card className="p-6 mt-4">
      <div className="flex justify-between mb-4"><h3 className="font-semibold">Preventive & Scheduled Maintenance</h3>
        <Button size="sm" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-1" /> Schedule</Button>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Asset</TableHead><TableHead>Title</TableHead><TableHead>Type</TableHead><TableHead>Frequency</TableHead><TableHead>Next Due</TableHead><TableHead>Assigned</TableHead><TableHead>Active</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>{(data as any[] || []).map((s: any) => {
          const days = s.next_due_date ? Math.ceil((new Date(s.next_due_date).getTime() - Date.now()) / 86400000) : null;
          return (
            <TableRow key={s.id}>
              <TableCell>{s.assets ? `${s.assets.serial_number} ${s.assets.make}` : "—"}</TableCell>
              <TableCell className="font-medium">{s.title}</TableCell>
              <TableCell><Badge variant="outline">{s.schedule_type}</Badge></TableCell>
              <TableCell>{s.frequency || "—"}</TableCell>
              <TableCell>{s.next_due_date || "—"}{days !== null && days <= 7 && days >= 0 && <Badge variant="destructive" className="ml-2 text-[10px]">{days}d</Badge>}</TableCell>
              <TableCell>{s.assigned_to_name || "—"}</TableCell>
              <TableCell>{s.is_active ? <Badge className="bg-emerald-600">On</Badge> : <Badge variant="secondary">Off</Badge>}</TableCell>
              <TableCell><Button size="sm" variant="ghost" onClick={() => { setEditing(s); setOpen(true); }}>Edit</Button></TableCell>
            </TableRow>
          );
        })}
        {!data?.length && <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No schedules</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <ScheduleDialog open={open} onOpenChange={setOpen} row={editing} onSuccess={refetch} />
    </Card>
  );
}

function ScheduleDialog({ open, onOpenChange, row, onSuccess }: any) {
  const [form, setForm] = useState<any>({ is_active: true, schedule_type: "Preventive", frequency: "Monthly" });
  const { data: assets } = useQuery({ queryKey: ["ms-assets"], enabled: open, queryFn: async () => (await supabase.from("assets").select("id, serial_number, make, model")).data || [] });
  useMemo(() => { if (open) setForm(row || { is_active: true, schedule_type: "Preventive", frequency: "Monthly" }); }, [open, row]);
  const save = async () => {
    if (!form.title) return toast({ title: "Title required", variant: "destructive" });
    if (row?.id) await supabase.from("maintenance_schedules" as any).update(form).eq("id", row.id);
    else await supabase.from("maintenance_schedules" as any).insert(form);
    toast({ title: "Saved" }); onSuccess(); onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{row ? "Edit Schedule" : "New Schedule"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Title *</Label><Input value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><Label>Asset</Label>
            <Select value={form.asset_id || ""} onValueChange={(v) => setForm({ ...form, asset_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>{(assets as any[] || []).map((a: any) => <SelectItem key={a.id} value={a.id}>{a.serial_number} — {a.make} {a.model}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Type</Label>
            <Select value={form.schedule_type || ""} onValueChange={(v) => setForm({ ...form, schedule_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Preventive", "Predictive", "Corrective", "Inspection"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Frequency</Label>
            <Select value={form.frequency || ""} onValueChange={(v) => setForm({ ...form, frequency: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Next Due Date</Label><Input type="date" value={form.next_due_date || ""} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} /></div>
          <div><Label>Assigned To</Label><Input value={form.assigned_to_name || ""} onChange={(e) => setForm({ ...form, assigned_to_name: e.target.value })} /></div>
          <div className="flex items-end gap-2"><Switch checked={form.is_active !== false} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label>Active</Label></div>
          <div className="col-span-2"><Label>Notes</Label><Textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LogsTab() {
  const [open, setOpen] = useState(false);
  const { data, refetch } = useQuery({
    queryKey: ["maint-logs"],
    queryFn: async () => (await supabase.from("maintenance_logs" as any).select("*, assets(serial_number, make)").order("performed_at", { ascending: false })).data || [],
  });
  return (
    <Card className="p-6 mt-4">
      <div className="flex justify-between mb-4"><h3 className="font-semibold">Service History</h3>
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="w-4 h-4 mr-1" /> Log Work</Button>
      </div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Asset</TableHead><TableHead>Type</TableHead><TableHead>Work Done</TableHead><TableHead>By</TableHead><TableHead>Cost</TableHead><TableHead>Downtime</TableHead></TableRow></TableHeader>
        <TableBody>{(data as any[] || []).map((l: any) => (
          <TableRow key={l.id}>
            <TableCell>{new Date(l.performed_at).toLocaleDateString()}</TableCell>
            <TableCell>{l.assets ? `${l.assets.serial_number}` : "—"}</TableCell>
            <TableCell><Badge variant="outline">{l.work_type || "—"}</Badge></TableCell>
            <TableCell className="max-w-xs truncate">{l.work_done}</TableCell>
            <TableCell>{l.performed_by_name || "—"}</TableCell>
            <TableCell>₹{Number(l.cost || 0).toLocaleString()}</TableCell>
            <TableCell>{l.downtime_hours || 0}h</TableCell>
          </TableRow>
        ))}
        {!data?.length && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No logs</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <LogDialog open={open} onOpenChange={setOpen} onSuccess={refetch} />
    </Card>
  );
}
function LogDialog({ open, onOpenChange, onSuccess }: any) {
  const [form, setForm] = useState<any>({ work_type: "Preventive" });
  const { data: assets } = useQuery({ queryKey: ["ml-assets"], enabled: open, queryFn: async () => (await supabase.from("assets").select("id, serial_number, make, model")).data || [] });
  const save = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("maintenance_logs" as any).insert({ ...form, performed_by: user?.id });
    toast({ title: "Logged" }); setForm({ work_type: "Preventive" }); onSuccess(); onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Log Maintenance Work</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Asset</Label>
            <Select value={form.asset_id || ""} onValueChange={(v) => setForm({ ...form, asset_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>{(assets as any[] || []).map((a: any) => <SelectItem key={a.id} value={a.id}>{a.serial_number} — {a.make} {a.model}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Work Type</Label>
            <Select value={form.work_type || ""} onValueChange={(v) => setForm({ ...form, work_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Preventive", "Repair", "Replacement", "Inspection"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Performed By</Label><Input value={form.performed_by_name || ""} onChange={(e) => setForm({ ...form, performed_by_name: e.target.value })} /></div>
          <div><Label>Cost</Label><Input type="number" value={form.cost || 0} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
          <div><Label>Downtime (hours)</Label><Input type="number" value={form.downtime_hours || 0} onChange={(e) => setForm({ ...form, downtime_hours: Number(e.target.value) })} /></div>
          <div><Label>Next Due Date</Label><Input type="date" value={form.next_due_date || ""} onChange={(e) => setForm({ ...form, next_due_date: e.target.value })} /></div>
          <div className="col-span-2"><Label>Work Done</Label><Textarea value={form.work_done || ""} onChange={(e) => setForm({ ...form, work_done: e.target.value })} /></div>
          <div className="col-span-2"><Label>Parts Replaced</Label><Textarea rows={2} value={form.parts_replaced || ""} onChange={(e) => setForm({ ...form, parts_replaced: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
