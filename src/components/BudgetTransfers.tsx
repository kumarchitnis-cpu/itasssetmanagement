import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { BudgetRow, fmtCurrency } from "@/lib/budgetUtils";
import {
  exportTransfersCsv,
  exportTransfersPdf,
  TransferExportRow,
  BudgetExportFilters,
} from "@/lib/budgetExport";
import { ArrowLeftRight, CheckCircle2, FileDown, FileSpreadsheet, FilterX, Plus, XCircle } from "lucide-react";



type Transfer = {
  id: string;
  from_budget_id: string;
  to_budget_id: string;
  amount: number;
  reason: string | null;
  status: string;
  from_balance_before: number | null;
  from_balance_after: number | null;
  to_balance_before: number | null;
  to_balance_after: number | null;
  decision_notes: string | null;
  created_by: string | null;
  requested_at: string | null;
  decided_at: string | null;
  created_at: string;
};

const statusTone: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-destructive/15 text-destructive",
};

interface Props {
  budgets: BudgetRow[];
  isMgr: boolean;
  onChanged: () => void;
}

export function BudgetTransfers({ budgets, isMgr, onChanged }: Props) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState({ from: "", to: "", department: "", status: "", user: "" });
  const [form, setForm] = useState({
    from_budget_id: "",
    to_budget_id: "",
    amount: "",
    reason: "",
  });

  const budgetById = useMemo(() => {
    const m = new Map<string, BudgetRow>();
    budgets.forEach((b) => m.set(b.id, b));
    return m;
  }, [budgets]);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("budget_transfers" as any)
      .select("*")
      .order("created_at", { ascending: false });
    if (error) toast({ title: "Failed to load transfers", description: error.message, variant: "destructive" });
    const list = ((data as any[]) || []) as Transfer[];
    setTransfers(list);

    const ids = Array.from(new Set(list.map((t) => t.created_by).filter(Boolean))) as string[];
    if (ids.length) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids);
      const map: Record<string, string> = {};
      (profiles || []).forEach((p: any) => {
        map[p.id] = p.full_name || p.email || p.id.slice(0, 8);
      });
      setNames(map);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const label = (id: string) => {
    const b = budgetById.get(id);
    if (!b) return "Unknown budget";
    return `${b.budget_name} · ${b.department || "No dept"}${b.cost_center ? ` / ${b.cost_center}` : ""}`;
  };

  const departments = useMemo(
    () => Array.from(new Set(budgets.map((b) => b.department || "Unassigned"))).sort(),
    [budgets],
  );

  const users = useMemo(() => {
    const ids = Array.from(new Set(transfers.map((t) => t.created_by).filter(Boolean))) as string[];
    return ids.map((id) => ({ id, name: names[id] || "User" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [transfers, names]);

  const dateOf = (t: Transfer) => t.decided_at || t.requested_at || t.created_at;

  const filteredTransfers = useMemo(() => {
    return transfers.filter((t) => {
      const ts = new Date(dateOf(t)).getTime();
      if (filters.from && ts < new Date(`${filters.from}T00:00:00`).getTime()) return false;
      if (filters.to && ts > new Date(`${filters.to}T23:59:59`).getTime()) return false;
      if (filters.status && t.status !== filters.status) return false;
      if (filters.user && t.created_by !== filters.user) return false;
      if (filters.department) {
        const fromDept = budgetById.get(t.from_budget_id)?.department || "Unassigned";
        const toDept = budgetById.get(t.to_budget_id)?.department || "Unassigned";
        if (fromDept !== filters.department && toDept !== filters.department) return false;
      }
      return true;
    });
  }, [transfers, filters, budgetById]);

  const activeFilters: BudgetExportFilters = {
    from: filters.from || undefined,
    to: filters.to || undefined,
    department: filters.department || undefined,
    status: filters.status || undefined,
    user: filters.user ? names[filters.user] || "User" : undefined,
  };


  const submitRequest = async () => {
    const amount = Number(form.amount);
    if (!form.from_budget_id || !form.to_budget_id) {
      return toast({ title: "Pick both a source and destination budget", variant: "destructive" });
    }
    if (form.from_budget_id === form.to_budget_id) {
      return toast({ title: "Source and destination must differ", variant: "destructive" });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return toast({ title: "Enter a valid transfer amount", variant: "destructive" });
    }
    const from = budgetById.get(form.from_budget_id);
    if (from && amount > Number(from.total_amount || 0)) {
      return toast({
        title: "Amount exceeds source budget",
        description: `${fmtCurrency(amount)} is more than the ${fmtCurrency(Number(from.total_amount))} on "${from.budget_name}".`,
        variant: "destructive",
      });
    }
    if (!form.reason.trim()) {
      return toast({ title: "A reason is required for budget transfers", variant: "destructive" });
    }

    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const to = budgetById.get(form.to_budget_id);
    const { error } = await supabase.from("budget_transfers" as any).insert({
      from_budget_id: form.from_budget_id,
      to_budget_id: form.to_budget_id,
      amount,
      reason: form.reason.trim(),
      status: "pending",
      requested_by: user?.id ?? null,
      requested_at: new Date().toISOString(),
      created_by: user?.id ?? null,
      from_balance_before: from ? Number(from.total_amount) : null,
      from_balance_after: from ? Number(from.total_amount) - amount : null,
      to_balance_before: to ? Number(to.total_amount) : null,
      to_balance_after: to ? Number(to.total_amount) + amount : null,
    });
    setSaving(false);
    if (error) return toast({ title: "Request failed", description: error.message, variant: "destructive" });
    setOpen(false);
    setForm({ from_budget_id: "", to_budget_id: "", amount: "", reason: "" });
    toast({ title: "Transfer request submitted" });
    load();
    onChanged();
  };

  const decide = async (t: Transfer, status: "approved" | "rejected") => {
    const notes = status === "rejected" ? prompt("Rejection reason") || "" : prompt("Approval note (optional)") || "";
    if (status === "rejected" && !notes) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("budget_transfers" as any)
      .update({
        status,
        decision_notes: notes || null,
        decided_by: user?.id ?? null,
        decided_at: new Date().toISOString(),
      })
      .eq("id", t.id)
      .eq("status", "pending");
    if (error) return toast({ title: "Decision failed", description: error.message, variant: "destructive" });
    toast({ title: `Transfer ${status}` });
    load();
    onChanged();
  };

  const eligible = budgets.filter((b) => b.status === "approved");

  const exportRows = (): TransferExportRow[] =>
    filteredTransfers.map((t) => ({
      from: label(t.from_budget_id),
      to: label(t.to_budget_id),
      amount: Number(t.amount),
      reason: t.reason,
      status: t.status,
      from_balance_before: t.from_balance_before,
      from_balance_after: t.from_balance_after,
      to_balance_before: t.to_balance_before,
      to_balance_after: t.to_balance_after,
      decision_notes: t.decision_notes,
      date: dateOf(t),
    }));

  const selectCls = "w-full border rounded h-9 px-2 bg-background text-sm";

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" /> Budget transfers
          </h3>
          <p className="text-sm text-muted-foreground">
            Move funds between departments or cost centers with a reason, before/after balances and approval workflow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportTransfersCsv(exportRows())}
            disabled={loading || filteredTransfers.length === 0}
          >
            <FileSpreadsheet className="w-4 h-4 mr-1" /> CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportTransfersPdf(exportRows(), activeFilters)}
            disabled={loading || filteredTransfers.length === 0}
          >
            <FileDown className="w-4 h-4 mr-1" /> PDF
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4 mr-1" /> Request transfer
          </Button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-5 border rounded-md p-3 bg-muted/30">
        <div>
          <Label className="text-xs">From date</Label>
          <Input
            type="date"
            className="h-9"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs">To date</Label>
          <Input
            type="date"
            className="h-9"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs">Department</Label>
          <select
            className={selectCls}
            value={filters.department}
            onChange={(e) => setFilters({ ...filters, department: e.target.value })}
          >
            <option value="">All</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <Label className="text-xs">Status</Label>
          <select
            className={selectCls}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">All</option>
            {["draft", "pending", "approved", "rejected"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-xs">Requested by</Label>
          <select
            className={selectCls}
            value={filters.user}
            onChange={(e) => setFilters({ ...filters, user: e.target.value })}
          >
            <option value="">All</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {filteredTransfers.length} of {transfers.length} requests match your filters
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setFilters({ from: "", to: "", department: "", status: "", user: "" })}
        >
          <FilterX className="w-4 h-4 mr-1" /> Clear filters
        </Button>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>From</TableHead>
              <TableHead>To</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Balances (before → after)</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Loading…</TableCell></TableRow>
            )}
            {!loading && filteredTransfers.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">No transfer requests match these filters.</TableCell></TableRow>
            )}
            {filteredTransfers.map((t) => (
              <TableRow key={t.id}>

                <TableCell className="text-sm">{label(t.from_budget_id)}</TableCell>
                <TableCell className="text-sm">{label(t.to_budget_id)}</TableCell>
                <TableCell className="text-right font-medium">{fmtCurrency(Number(t.amount))}</TableCell>
                <TableCell className="text-sm max-w-[220px]">
                  {t.reason || "—"}
                  {t.decision_notes && (
                    <div className="text-xs italic text-muted-foreground">“{t.decision_notes}”</div>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {t.from_balance_before != null ? (
                    <>
                      <div>
                        Source: {fmtCurrency(Number(t.from_balance_before))} → {fmtCurrency(Number(t.from_balance_after || 0))}
                      </div>
                      <div>
                        Dest: {fmtCurrency(Number(t.to_balance_before || 0))} → {fmtCurrency(Number(t.to_balance_after || 0))}
                      </div>
                    </>
                  ) : "—"}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary" className={`capitalize ${statusTone[t.status] || ""}`}>{t.status}</Badge>
                  <div className="text-[11px] text-muted-foreground mt-1">
                    {t.decided_at
                      ? new Date(t.decided_at).toLocaleDateString()
                      : t.requested_at
                        ? new Date(t.requested_at).toLocaleDateString()
                        : new Date(t.created_at).toLocaleDateString()}
                  </div>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap space-x-1">
                  {isMgr && t.status === "pending" && (
                    <>
                      <Button size="sm" onClick={() => decide(t, "approved")}>
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => decide(t, "rejected")}>
                        <XCircle className="w-4 h-4 mr-1" /> Reject
                      </Button>
                    </>
                  )}
                  {t.status !== "pending" && <span className="text-xs text-muted-foreground">—</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request budget transfer</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>From budget (source) *</Label>
              <select
                className="w-full border rounded h-10 px-2 bg-background"
                value={form.from_budget_id}
                onChange={(e) => setForm({ ...form, from_budget_id: e.target.value })}
              >
                <option value="">Select source budget</option>
                {eligible.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.budget_name} · {b.department || "No dept"} · {fmtCurrency(Number(b.total_amount))}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>To budget (destination) *</Label>
              <select
                className="w-full border rounded h-10 px-2 bg-background"
                value={form.to_budget_id}
                onChange={(e) => setForm({ ...form, to_budget_id: e.target.value })}
              >
                <option value="">Select destination budget</option>
                {eligible.filter((b) => b.id !== form.from_budget_id).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.budget_name} · {b.department || "No dept"} · {fmtCurrency(Number(b.total_amount))}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Amount *</Label>
              <Input type="number" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div>
              <Label>Reason *</Label>
              <Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
            {form.from_budget_id && form.to_budget_id && Number(form.amount) > 0 && (
              <div className="text-xs text-muted-foreground border rounded p-2 space-y-1">
                <div>
                  Source: {fmtCurrency(Number(budgetById.get(form.from_budget_id)?.total_amount || 0))} →{" "}
                  {fmtCurrency(Number(budgetById.get(form.from_budget_id)?.total_amount || 0) - Number(form.amount))}
                </div>
                <div>
                  Destination: {fmtCurrency(Number(budgetById.get(form.to_budget_id)?.total_amount || 0))} →{" "}
                  {fmtCurrency(Number(budgetById.get(form.to_budget_id)?.total_amount || 0) + Number(form.amount))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submitRequest} disabled={saving}>{saving ? "Submitting…" : "Submit request"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
