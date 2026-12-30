import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, FileStack } from "lucide-react";
import { toast } from "@/hooks/use-toast";

const PRIORITY = ["Low", "Medium", "High", "Critical"];

export default function PRTemplates() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);

  const { data: templates, refetch } = useQuery({
    queryKey: ["pr_templates"],
    queryFn: async () => {
      const { data } = await supabase.from("pr_templates" as any).select("*").order("created_at", { ascending: false });
      return (data as any[]) || [];
    },
  });

  const remove = async (id: string) => {
    if (!confirm("Delete this template?")) return;
    await supabase.from("pr_templates" as any).delete().eq("id", id);
    refetch();
  };

  const toggleActive = async (t: any) => {
    await supabase.from("pr_templates" as any).update({ is_active: !t.is_active }).eq("id", t.id);
    refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><FileStack className="w-7 h-7" /> PR Templates</h1>
          <p className="text-muted-foreground">Reusable requisition templates with default line items.</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" /> New Template
        </Button>
      </div>

      <Card className="p-6">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Cost Center</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(templates || []).map((t: any) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell>{t.department || "—"}</TableCell>
                  <TableCell>{t.cost_center || "—"}</TableCell>
                  <TableCell><Badge variant="outline">{t.priority || "Medium"}</Badge></TableCell>
                  <TableCell>{(t.default_line_items || []).length}</TableCell>
                  <TableCell>
                    <Badge className={t.is_active ? "bg-emerald-500" : ""} variant={t.is_active ? "default" : "secondary"}>
                      {t.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => toggleActive(t)}>
                      {t.is_active ? "Deactivate" : "Activate"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setEditing(t); setOpen(true); }}>Edit</Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(t.id)}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!templates?.length && (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No templates yet</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <TemplateDialog open={open} onOpenChange={setOpen} template={editing} onSuccess={refetch} />
    </div>
  );
}

function TemplateDialog({ open, onOpenChange, template, onSuccess }: any) {
  const [form, setForm] = useState<any>({ priority: "Medium", is_active: true });
  const [items, setItems] = useState<any[]>([{ item_description: "", quantity: 1, estimated_unit_price: 0 }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      name: template?.name || "",
      description: template?.description || "",
      department: template?.department || "",
      cost_center: template?.cost_center || "",
      priority: template?.priority || "Medium",
      is_active: template?.is_active ?? true,
    });
    setItems(
      Array.isArray(template?.default_line_items) && template.default_line_items.length
        ? template.default_line_items
        : [{ item_description: "", quantity: 1, estimated_unit_price: 0 }]
    );
  }, [open, template]);

  const save = async () => {
    if (!form.name?.trim()) { toast({ title: "Name required", variant: "destructive" }); return; }
    setSaving(true);
    const payload = { ...form, default_line_items: items };
    const { error } = template?.id
      ? await supabase.from("pr_templates" as any).update(payload).eq("id", template.id)
      : await supabase.from("pr_templates" as any).insert(payload);
    setSaving(false);
    if (error) { toast({ title: "Save failed", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Template saved" });
    onSuccess();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{template ? "Edit Template" : "New Template"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Name *</Label>
            <Input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Department</Label>
              <Input value={form.department || ""} onChange={(e) => setForm({ ...form, department: e.target.value })} />
            </div>
            <div>
              <Label>Cost Center</Label>
              <Input value={form.cost_center || ""} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} />
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority || "Medium"} onValueChange={(v) => setForm({ ...form, priority: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITY.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <Label>Default Line Items</Label>
              <Button size="sm" variant="outline" onClick={() => setItems([...items, { item_description: "", quantity: 1, estimated_unit_price: 0 }])}>
                <Plus className="w-3 h-3 mr-1" /> Add
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Unit ₹</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Input value={l.item_description || ""} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, item_description: e.target.value } : x))} />
                    </TableCell>
                    <TableCell>
                      <Input type="number" className="w-20" value={l.quantity || 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, quantity: Number(e.target.value) } : x))} />
                    </TableCell>
                    <TableCell>
                      <Input type="number" className="w-28" value={l.estimated_unit_price || 0} onChange={(e) => setItems(items.map((x, j) => j === i ? { ...x, estimated_unit_price: Number(e.target.value) } : x))} />
                    </TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save Template"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
