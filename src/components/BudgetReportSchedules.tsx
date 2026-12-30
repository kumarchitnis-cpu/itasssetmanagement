import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { BudgetRow } from "@/lib/budgetUtils";
import {
  ExportBranding, getExportBranding, saveExportBranding, DEFAULT_EXPORT_BRANDING,
} from "@/lib/exportBranding";
import { CalendarClock, Droplet, Play, Plus, Trash2 } from "lucide-react";

type Schedule = {
  id: string;
  name: string;
  report_type: string;
  frequency: string;
  export_format: string;
  recipients: string[];
  filters: any;
  is_active: boolean;
  last_run_at: string | null;
  last_status: string | null;
};

const selectCls = "w-full border rounded h-9 px-2 bg-background text-sm";

const EMPTY = {
  name: "",
  report_type: "audit",
  frequency: "weekly",
  export_format: "both",
  recipients: "",
  from: "",
  to: "",
  department: "",
  status: "",
  is_active: true,
};

interface Props {
  budgets: BudgetRow[];
  isMgr: boolean;
}

export function BudgetReportSchedules({ budgets, isMgr }: Props) {
  const [rows, setRows] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...EMPTY });
  const [branding, setBranding] = useState<ExportBranding>(DEFAULT_EXPORT_BRANDING);
  const [brandingSaving, setBrandingSaving] = useState(false);

  const departments = Array.from(new Set(budgets.map((b) => b.department || "Unassigned"))).sort();

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("budget_report_schedules" as any)
      .select("*")
      .order("created_at", { ascending: false });
    setRows(((data as any[]) || []) as Schedule[]);
    setBranding(await getExportBranding(true));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const recipients = form.recipients.split(/[,\s;]+/).map((r) => r.trim()).filter(Boolean);
    if (!form.name.trim()) return toast({ title: "Give the schedule a name", variant: "destructive" });
    if (!recipients.length) return toast({ title: "Add at least one recipient email", variant: "destructive" });
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("budget_report_schedules" as any).insert({
      name: form.name.trim(),
      report_type: form.report_type,
      frequency: form.frequency,
      export_format: form.export_format,
      recipients,
      filters: {
        from: form.from || null,
        to: form.to || null,
        department: form.department || null,
        status: form.status || null,
      },
      is_active: form.is_active,
      created_by: user?.id ?? null,
    });
    setSaving(false);
    if (error) return toast({ title: "Couldn't save schedule", description: error.message, variant: "destructive" });
    toast({ title: "Schedule created" });
    setOpen(false);
    setForm({ ...EMPTY });
    load();
  };

  const toggle = async (s: Schedule) => {
    const { error } = await supabase
      .from("budget_report_schedules" as any)
      .update({ is_active: !s.is_active })
      .eq("id", s.id);
    if (error) return toast({ title: "Update failed", description: error.message, variant: "destructive" });
    load();
  };

  const remove = async (s: Schedule) => {
    const { error } = await supabase.from("budget_report_schedules" as any).delete().eq("id", s.id);
    if (error) return toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    toast({ title: "Schedule removed" });
    load();
  };

  const runNow = async (s: Schedule) => {
    toast({ title: `Sending "${s.name}"…` });
    const { data, error } = await supabase.functions.invoke("budget-report-exports", {
      body: { schedule_id: s.id },
    });
    if (error || (data as any)?.error) {
      toast({
        title: "Run failed",
        description: error?.message || (data as any)?.error,
        variant: "destructive",
      });
    } else {
      const r = (data as any)?.results?.[0];
      toast({
        title: r?.error ? "Run finished with issues" : "Report emailed",
        description: r?.error || `${r?.rows ?? 0} rows sent to ${r?.emailed ?? 0} recipient(s).`,
        variant: r?.error ? "destructive" : undefined,
      });
    }
    load();
  };

  const persistBranding = async () => {
    setBrandingSaving(true);
    const error = await saveExportBranding(branding);
    setBrandingSaving(false);
    if (error) return toast({ title: "Couldn't save", description: (error as any).message, variant: "destructive" });
    toast({ title: "Export branding saved" });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              <Droplet className="w-4 h-4" /> PDF watermark &amp; confidentiality note
            </h3>
            <p className="text-sm text-muted-foreground">
              Applied to every page of budget audit trail and transfer PDF exports.
            </p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Watermark</Label>
              <Switch
                checked={branding.watermark_enabled}
                disabled={!isMgr}
                onCheckedChange={(v) => setBranding({ ...branding, watermark_enabled: v })}
              />
            </div>
            <Input
              value={branding.watermark_text}
              disabled={!isMgr || !branding.watermark_enabled}
              onChange={(e) => setBranding({ ...branding, watermark_text: e.target.value })}
              placeholder="CONFIDENTIAL"
            />
            <Label className="text-xs">Opacity ({branding.watermark_opacity.toFixed(2)})</Label>
            <Input
              type="range" min="0.02" max="0.5" step="0.01"
              value={branding.watermark_opacity}
              disabled={!isMgr || !branding.watermark_enabled}
              onChange={(e) => setBranding({ ...branding, watermark_opacity: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Confidentiality note</Label>
              <Switch
                checked={branding.note_enabled}
                disabled={!isMgr}
                onCheckedChange={(v) => setBranding({ ...branding, note_enabled: v })}
              />
            </div>
            <Textarea
              rows={4}
              value={branding.confidentiality_note}
              disabled={!isMgr || !branding.note_enabled}
              onChange={(e) => setBranding({ ...branding, confidentiality_note: e.target.value })}
            />
          </div>
        </div>
        {isMgr && (
          <div className="flex justify-end">
            <Button size="sm" onClick={persistBranding} disabled={brandingSaving}>
              {brandingSaving ? "Saving…" : "Save branding"}
            </Button>
          </div>
        )}
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              <CalendarClock className="w-4 h-4" /> Scheduled report exports
            </h3>
            <p className="text-sm text-muted-foreground">
              Email filtered CSV/PDF audit trail and transfer reports to approvers daily, weekly or monthly.
            </p>
          </div>
          {isMgr && (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4 mr-1" /> New schedule
            </Button>
          )}
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Report</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Format</TableHead>
                <TableHead>Recipients</TableHead>
                <TableHead>Last run</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && (
                <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Loading…</TableCell></TableRow>
              )}
              {!loading && rows.length === 0 && (
                <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">No scheduled exports yet.</TableCell></TableRow>
              )}
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">
                    {s.name}
                    <Badge variant="secondary" className="ml-2">{s.is_active ? "active" : "paused"}</Badge>
                  </TableCell>
                  <TableCell>{s.report_type === "transfers" ? "Transfers" : "Audit trail"}</TableCell>
                  <TableCell className="capitalize">{s.frequency}</TableCell>
                  <TableCell className="uppercase">{s.export_format}</TableCell>
                  <TableCell className="max-w-[220px] truncate">{(s.recipients || []).join(", ")}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : "Never"}
                    {s.last_status && <div>{s.last_status}</div>}
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    {isMgr && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => runNow(s)}>
                          <Play className="w-3.5 h-3.5 mr-1" /> Run now
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => toggle(s)}>
                          {s.is_active ? "Pause" : "Resume"}
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(s)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>New scheduled export</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Schedule name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Weekly finance audit pack"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">Report</Label>
                <select className={selectCls} value={form.report_type}
                  onChange={(e) => setForm({ ...form, report_type: e.target.value })}>
                  <option value="audit">Audit trail</option>
                  <option value="transfers">Transfers</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Frequency</Label>
                <select className={selectCls} value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Format</Label>
                <select className={selectCls} value={form.export_format}
                  onChange={(e) => setForm({ ...form, export_format: e.target.value })}>
                  <option value="both">CSV + PDF</option>
                  <option value="csv">CSV</option>
                  <option value="pdf">PDF</option>
                </select>
              </div>
            </div>
            <div>
              <Label>Recipients (comma separated)</Label>
              <Input
                value={form.recipients}
                onChange={(e) => setForm({ ...form, recipients: e.target.value })}
                placeholder="finance@company.com, cfo@company.com"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">From date (optional)</Label>
                <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs">To date (optional)</Label>
                <Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs">Department</Label>
                <select className={selectCls} value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}>
                  <option value="">All</option>
                  {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs">Status</Label>
                <select className={selectCls} value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="">All</option>
                  {["approved", "rejected", "pending"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Create schedule"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
