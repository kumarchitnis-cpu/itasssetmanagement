import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Trash2, Plus } from "lucide-react";
import { toast } from "sonner";


type Delegation = {
  id: string; user_id: string; delegate_id: string;
  reason: string | null; starts_at: string; ends_at: string; is_active: boolean;
};

type Profile = { id: string; full_name: string | null; email: string | null };

export default function ApprovalDelegations() {
  const [rows, setRows] = useState<Delegation[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [me, setMe] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ delegate_id: "", reason: "", starts_at: "", ends_at: "" });

  async function load() {
    const { data: userRes } = await supabase.auth.getUser();
    setMe(userRes.user?.id ?? null);
    const { data } = await supabase.from("approval_delegations").select("*").order("starts_at", { ascending: false });
    setRows((data as Delegation[]) ?? []);
    const { data: p } = await supabase.from("profiles").select("id, full_name, email");
    const map: Record<string, Profile> = {};
    (p as Profile[])?.forEach((x) => { map[x.id] = x; });
    setProfiles(map);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!me) return;
    if (!form.delegate_id || !form.starts_at || !form.ends_at) return toast.error("Fill all required fields");
    if (form.delegate_id === me) return toast.error("Cannot delegate to yourself");
    const { error } = await supabase.from("approval_delegations").insert({
      user_id: me, delegate_id: form.delegate_id,
      reason: form.reason || null, starts_at: form.starts_at, ends_at: form.ends_at, is_active: true,
    } as never);
    if (error) return toast.error(error.message);
    toast.success("Delegation saved");
    setOpen(false); setForm({ delegate_id: "", reason: "", starts_at: "", ends_at: "" });
    await load();
  }
  async function toggle(id: string, is_active: boolean) {
    const { error } = await supabase.from("approval_delegations").update({ is_active } as never).eq("id", id);
    if (error) return toast.error(error.message);
    load();
  }
  async function del(id: string) {
    if (!confirm("Delete?")) return;
    await supabase.from("approval_delegations").delete().eq("id", id);
    load();
  }

  const options = Object.values(profiles).filter((p) => p.id !== me);

  return (
    <div className="p-6 space-y-6">
      
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Approval Delegations</h1>
          <p className="text-muted-foreground">Delegate your approvals to another user while you're away.</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="w-4 h-4 mr-2" />New Delegation</Button>
      </div>

      <Card>
        <CardHeader><CardTitle>My Delegations</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>From</TableHead><TableHead>To</TableHead><TableHead>Starts</TableHead>
                <TableHead>Ends</TableHead><TableHead>Reason</TableHead><TableHead>Status</TableHead><TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{profiles[r.user_id]?.full_name ?? profiles[r.user_id]?.email ?? r.user_id.slice(0, 8)}</TableCell>
                  <TableCell>{profiles[r.delegate_id]?.full_name ?? profiles[r.delegate_id]?.email ?? r.delegate_id.slice(0, 8)}</TableCell>
                  <TableCell>{new Date(r.starts_at).toLocaleString()}</TableCell>
                  <TableCell>{new Date(r.ends_at).toLocaleString()}</TableCell>
                  <TableCell className="max-w-xs truncate">{r.reason ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={r.is_active ? "default" : "secondary"} className="cursor-pointer" onClick={() => toggle(r.id, !r.is_active)}>
                      {r.is_active ? "Active" : "Off"}
                    </Badge>
                  </TableCell>
                  <TableCell><Button size="sm" variant="ghost" onClick={() => del(r.id)}><Trash2 className="w-4 h-4" /></Button></TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No delegations.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New Delegation</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Delegate to</Label>
              <Select value={form.delegate_id} onValueChange={(v) => setForm({ ...form, delegate_id: v })}>
                <SelectTrigger><SelectValue placeholder="Choose user" /></SelectTrigger>
                <SelectContent>
                  {options.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name ?? p.email ?? p.id.slice(0, 8)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Starts</Label><Input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></div>
              <div><Label>Ends</Label><Input type="datetime-local" value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></div>
            </div>
            <div><Label>Reason</Label><Textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
