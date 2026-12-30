import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Trash2, Plus, Edit, Save } from "lucide-react";
import { toast } from "sonner";


type Policy = {
  id: string; name: string; description: string | null;
  entity_type: string; min_amount: number | null; max_amount: number | null;
  department: string | null; category: string | null; priority: string | null;
  is_emergency: boolean | null; mode: "sequential" | "parallel"; auto_approve: boolean;
  is_active: boolean; priority_order: number;
};

type Step = {
  id?: string; policy_id?: string; step_order: number; name?: string | null;
  approver_role: string | null; approver_user_id?: string | null;
  sla_hours: number; escalate_to_role: string | null;
};

const EMPTY_POLICY: Omit<Policy, "id"> = {
  name: "", description: "", entity_type: "purchase_requisition",
  min_amount: null, max_amount: null, department: null, category: null, priority: null,
  is_emergency: null, mode: "sequential", auto_approve: false, is_active: true, priority_order: 100,
};

export default function ApprovalPolicies() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [editing, setEditing] = useState<Policy | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [open, setOpen] = useState(false);

  async function load() {
    const { data } = await supabase.from("approval_policies").select("*").order("priority_order");
    setPolicies((data as Policy[]) ?? []);
  }
  useEffect(() => { load(); }, []);

  async function loadSteps(pid: string) {
    const { data } = await supabase.from("approval_policy_steps").select("*").eq("policy_id", pid).order("step_order");
    setSteps((data as Step[]) ?? []);
  }

  function openNew() {
    setEditing({ id: "", ...EMPTY_POLICY });
    setSteps([{ step_order: 1, approver_role: "manager", sla_hours: 24, escalate_to_role: "admin" }]);
    setOpen(true);
  }
  async function openEdit(p: Policy) {
    setEditing(p);
    await loadSteps(p.id);
    setOpen(true);
  }

  async function save() {
    if (!editing) return;
    if (!editing.name.trim()) return toast.error("Name required");
    if (steps.length === 0 && !editing.auto_approve) return toast.error("Add at least one step (or enable auto-approve)");
    const payload = { ...editing } as Partial<Policy>;
    let pid = editing.id;
    if (!pid) {
      delete (payload as { id?: string }).id;
      const { data: user } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("approval_policies")
        .insert({ ...payload, created_by: user.user?.id } as never).select("id").single();
      if (error) return toast.error(error.message);
      pid = data.id;
    } else {
      const { error } = await supabase.from("approval_policies").update(payload as never).eq("id", pid);
      if (error) return toast.error(error.message);
      await supabase.from("approval_policy_steps").delete().eq("policy_id", pid);
    }
    if (steps.length) {
      const rows = steps.map((s, i) => ({
        policy_id: pid, step_order: i + 1, name: s.name ?? null,
        approver_role: s.approver_role, approver_user_id: s.approver_user_id ?? null,
        sla_hours: Number(s.sla_hours) || 24, escalate_to_role: s.escalate_to_role,
      }));
      const { error } = await supabase.from("approval_policy_steps").insert(rows as never);
      if (error) return toast.error(error.message);
    }
    toast.success("Policy saved");
    setOpen(false);
    await load();
  }

  async function del(id: string) {
    if (!confirm("Delete this policy?")) return;
    const { error } = await supabase.from("approval_policies").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    await load();
  }

  return (
    <div className="p-6 space-y-6">
      
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Approval Policies</h1>
          <p className="text-muted-foreground">Rule engine for multi-stage, conditional, parallel and auto approvals.</p>
        </div>
        <Button onClick={openNew}><Plus className="w-4 h-4 mr-2" />New Policy</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Rules</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead><TableHead>Entity</TableHead><TableHead>Amount</TableHead>
                <TableHead>Dept</TableHead><TableHead>Mode</TableHead><TableHead>Auto</TableHead>
                <TableHead>Active</TableHead><TableHead>Priority</TableHead><TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {policies.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>{p.entity_type}</TableCell>
                  <TableCell>{p.min_amount ?? "—"} – {p.max_amount ?? "∞"}</TableCell>
                  <TableCell>{p.department ?? "Any"}</TableCell>
                  <TableCell><Badge variant="outline">{p.mode}</Badge></TableCell>
                  <TableCell>{p.auto_approve ? <Badge>Yes</Badge> : "—"}</TableCell>
                  <TableCell>{p.is_active ? <Badge variant="secondary">Active</Badge> : "Off"}</TableCell>
                  <TableCell>{p.priority_order}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(p)}><Edit className="w-4 h-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => del(p.id)}><Trash2 className="w-4 h-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
              {policies.length === 0 && (
                <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-8">No policies yet.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit Policy" : "New Policy"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Name</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
                <div><Label>Entity Type</Label>
                  <Select value={editing.entity_type} onValueChange={(v) => setEditing({ ...editing, entity_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="purchase_requisition">Purchase Requisition</SelectItem>
                      <SelectItem value="purchase_order">Purchase Order</SelectItem>
                      <SelectItem value="rfq">RFQ</SelectItem>
                      <SelectItem value="invoice">Invoice</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Description</Label><Textarea rows={2} value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
              <div className="grid grid-cols-4 gap-3">
                <div><Label>Min Amount</Label><Input type="number" value={editing.min_amount ?? ""} onChange={(e) => setEditing({ ...editing, min_amount: e.target.value === "" ? null : Number(e.target.value) })} /></div>
                <div><Label>Max Amount</Label><Input type="number" value={editing.max_amount ?? ""} onChange={(e) => setEditing({ ...editing, max_amount: e.target.value === "" ? null : Number(e.target.value) })} /></div>
                <div><Label>Department</Label><Input value={editing.department ?? ""} onChange={(e) => setEditing({ ...editing, department: e.target.value || null })} /></div>
                <div><Label>Category</Label><Input value={editing.category ?? ""} onChange={(e) => setEditing({ ...editing, category: e.target.value || null })} /></div>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <div><Label>Priority match</Label>
                  <Select value={editing.priority ?? "any"} onValueChange={(v) => setEditing({ ...editing, priority: v === "any" ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any</SelectItem><SelectItem value="Low">Low</SelectItem>
                      <SelectItem value="Medium">Medium</SelectItem><SelectItem value="High">High</SelectItem>
                      <SelectItem value="Critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Mode</Label>
                  <Select value={editing.mode} onValueChange={(v) => setEditing({ ...editing, mode: v as "sequential" | "parallel" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="sequential">Sequential</SelectItem><SelectItem value="parallel">Parallel</SelectItem></SelectContent>
                  </Select>
                </div>
                <div><Label>Priority order</Label><Input type="number" value={editing.priority_order} onChange={(e) => setEditing({ ...editing, priority_order: Number(e.target.value) || 100 })} /></div>
                <div className="flex flex-col gap-2 pt-6">
                  <div className="flex items-center gap-2"><Switch checked={editing.auto_approve} onCheckedChange={(v) => setEditing({ ...editing, auto_approve: v })} /><Label>Auto-approve</Label></div>
                  <div className="flex items-center gap-2"><Switch checked={editing.is_active} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} /><Label>Active</Label></div>
                </div>
              </div>

              {!editing.auto_approve && (
                <div className="border rounded-md p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <h3 className="font-semibold">Steps ({editing.mode})</h3>
                    <Button size="sm" variant="outline" onClick={() => setSteps([...steps, { step_order: steps.length + 1, approver_role: "manager", sla_hours: 24, escalate_to_role: null }])}>
                      <Plus className="w-4 h-4 mr-1" />Add Step
                    </Button>
                  </div>
                  {steps.map((s, i) => (
                    <div key={i} className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-1"><Label>#</Label><Input value={i + 1} disabled /></div>
                      <div className="col-span-3"><Label>Approver role</Label>
                        <Select value={s.approver_role ?? ""} onValueChange={(v) => { const c = [...steps]; c[i] = { ...c[i], approver_role: v }; setSteps(c); }}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="manager">Manager</SelectItem><SelectItem value="admin">Admin</SelectItem></SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-3"><Label>Name (optional)</Label><Input value={s.name ?? ""} onChange={(e) => { const c = [...steps]; c[i] = { ...c[i], name: e.target.value }; setSteps(c); }} /></div>
                      <div className="col-span-2"><Label>SLA (hrs)</Label><Input type="number" value={s.sla_hours} onChange={(e) => { const c = [...steps]; c[i] = { ...c[i], sla_hours: Number(e.target.value) || 24 }; setSteps(c); }} /></div>
                      <div className="col-span-2"><Label>Escalate to</Label>
                        <Select value={s.escalate_to_role ?? "none"} onValueChange={(v) => { const c = [...steps]; c[i] = { ...c[i], escalate_to_role: v === "none" ? null : v }; setSteps(c); }}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="none">None</SelectItem><SelectItem value="manager">Manager</SelectItem><SelectItem value="admin">Admin</SelectItem></SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-1"><Button size="sm" variant="ghost" onClick={() => setSteps(steps.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></Button></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save}><Save className="w-4 h-4 mr-2" />Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
