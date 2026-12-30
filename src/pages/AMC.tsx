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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, ShieldCheck } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function AMC() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const { data: contracts, refetch } = useQuery({
    queryKey: ["amc-contracts"],
    queryFn: async () => (await supabase.from("amc_contracts" as any).select("*, vendors(vendor_name), assets(serial_number, make, model)").order("end_date")).data || [],
  });
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div><h1 className="text-3xl font-bold">AMC Contracts</h1>
          <p className="text-muted-foreground">Annual Maintenance Contracts and renewals</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-2" /> New Contract</Button>
      </div>
      <Card className="p-6">
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow>
            <TableHead>Contract #</TableHead><TableHead>Title</TableHead><TableHead>Vendor</TableHead>
            <TableHead>Asset</TableHead><TableHead>Coverage</TableHead><TableHead>Start</TableHead>
            <TableHead>End</TableHead><TableHead>Cost</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
          </TableRow></TableHeader>
          <TableBody>{(contracts as any[] || []).map((c: any) => {
            const days = c.end_date ? Math.ceil((new Date(c.end_date).getTime() - Date.now()) / 86400000) : null;
            return (
              <TableRow key={c.id}>
                <TableCell className="font-mono text-xs">{c.contract_number}</TableCell>
                <TableCell className="font-medium flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary" />{c.title}</TableCell>
                <TableCell>{c.vendors?.vendor_name || "—"}</TableCell>
                <TableCell>{c.assets ? `${c.assets.serial_number} ${c.assets.make}` : "—"}</TableCell>
                <TableCell><Badge variant="outline">{c.coverage_level || "—"}</Badge></TableCell>
                <TableCell>{c.start_date || "—"}</TableCell>
                <TableCell>{c.end_date || "—"}{days !== null && days <= 60 && days >= 0 && <Badge variant="destructive" className="ml-2 text-[10px]">{days}d</Badge>}</TableCell>
                <TableCell>₹{Number(c.cost || 0).toLocaleString()}</TableCell>
                <TableCell><Badge className={c.status === "Active" ? "bg-emerald-600" : ""}>{c.status}</Badge></TableCell>
                <TableCell><Button size="sm" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}>Edit</Button></TableCell>
              </TableRow>
            );
          })}
          {!contracts?.length && <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">No contracts</TableCell></TableRow>}
          </TableBody>
        </Table></div>
      </Card>
      <AMCDialog open={open} onOpenChange={setOpen} row={editing} onSuccess={refetch} />
    </div>
  );
}

function AMCDialog({ open, onOpenChange, row, onSuccess }: any) {
  const [form, setForm] = useState<any>({ status: "Active", renewal_reminder_days: 30 });
  const { data: vendors } = useQuery({ queryKey: ["amc-v"], enabled: open, queryFn: async () => (await supabase.from("vendors").select("id, vendor_name")).data || [] });
  const { data: assets } = useQuery({ queryKey: ["amc-a"], enabled: open, queryFn: async () => (await supabase.from("assets").select("id, serial_number, make, model")).data || [] });

  useMemo(() => { if (open) setForm(row || { status: "Active", renewal_reminder_days: 30, auto_renew: false }); }, [open, row]);

  const save = async () => {
    if (!form.title) return toast({ title: "Title required", variant: "destructive" });
    if (row?.id) await supabase.from("amc_contracts" as any).update(form).eq("id", row.id);
    else {
      const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "AMC", seq: "amc_number_seq" });
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("amc_contracts" as any).insert({ ...form, contract_number: (n as unknown as string) || `AMC-${Date.now()}`, created_by: user?.id });
    }
    toast({ title: "Saved" }); onSuccess(); onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row ? "Edit Contract" : "New AMC Contract"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><Label>Title *</Label><Input value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><Label>Vendor</Label>
            <Select value={form.vendor_id || ""} onValueChange={(v) => setForm({ ...form, vendor_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>{(vendors as any[] || []).map((v: any) => <SelectItem key={v.id} value={v.id}>{v.vendor_name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Asset</Label>
            <Select value={form.asset_id || ""} onValueChange={(v) => setForm({ ...form, asset_id: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>{(assets as any[] || []).map((a: any) => <SelectItem key={a.id} value={a.id}>{a.serial_number} — {a.make} {a.model}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Contract Type</Label>
            <Select value={form.contract_type || ""} onValueChange={(v) => setForm({ ...form, contract_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Comprehensive", "Non-comprehensive", "Warranty Extension"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Coverage Level</Label>
            <Select value={form.coverage_level || ""} onValueChange={(v) => setForm({ ...form, coverage_level: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["24x7", "8x5xNBD", "Business Hours"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Start Date</Label><Input type="date" value={form.start_date || ""} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
          <div><Label>End Date</Label><Input type="date" value={form.end_date || ""} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
          <div><Label>Cost</Label><Input type="number" value={form.cost || 0} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
          <div><Label>Reminder Days</Label><Input type="number" value={form.renewal_reminder_days || 30} onChange={(e) => setForm({ ...form, renewal_reminder_days: Number(e.target.value) })} /></div>
          <div className="flex items-end gap-2"><Switch checked={!!form.auto_renew} onCheckedChange={(v) => setForm({ ...form, auto_renew: v })} /><Label>Auto Renew</Label></div>
          <div><Label>Status</Label>
            <Select value={form.status || "Active"} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Active", "Expiring", "Expired", "Cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-2"><Label>Terms</Label><Textarea value={form.terms || ""} onChange={(e) => setForm({ ...form, terms: e.target.value })} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
