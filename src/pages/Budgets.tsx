import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatsCard } from "@/components/StatsCard";
import { BudgetAuditTrail } from "@/components/BudgetAuditTrail";
import { BudgetTransfers } from "@/components/BudgetTransfers";
import { BudgetReportSchedules } from "@/components/BudgetReportSchedules";

import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";
import {
  BudgetRow,
  checkBudgetAvailability,
  computeUsage,
  fmtCurrency,
} from "@/lib/budgetUtils";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  History,
  PiggyBank,
  Plus,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";

type SpendEntry = {
  id: string;
  budget_id: string;
  entry_type: string;
  entity_type?: string | null;
  reference?: string | null;
  description?: string | null;
  amount: number;
  spend_date: string;
};

type Allocation = { period_month: number; allocated_amount: number };

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const emptyBudget = (): Partial<BudgetRow> & { notes?: string } => ({
  budget_name: "",
  fiscal_year: new Date().getFullYear(),
  department: "",
  cost_center: "",
  project_code: "",
  budget_type: "annual",
  expense_class: "opex",
  total_amount: 0,
  period_start: `${new Date().getFullYear()}-01-01`,
  period_end: `${new Date().getFullYear()}-12-31`,
  status: "draft",
  alert_threshold_pct: 80,
  block_overspend: false,
  notes: "",
});

const statusBadge = (status: string) => {
  const map: Record<string, string> = {
    draft: "bg-muted text-muted-foreground",
    pending_approval: "bg-amber-100 text-amber-800",
    approved: "bg-emerald-100 text-emerald-800",
    rejected: "bg-destructive/15 text-destructive",
    closed: "bg-secondary text-secondary-foreground",
  };
  return map[status] || "bg-muted text-muted-foreground";
};

export default function Budgets() {
  const { role } = useUserRole();
  const isMgr = role === "admin" || role === "manager";
  const isAdmin = role === "admin";

  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [entries, setEntries] = useState<SpendEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [fyFilter, setFyFilter] = useState<string>(String(new Date().getFullYear()));
  const [classFilter, setClassFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<(Partial<BudgetRow> & { notes?: string }) | null>(null);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [saving, setSaving] = useState(false);

  const [spendFor, setSpendFor] = useState<BudgetRow | null>(null);
  const [spendForm, setSpendForm] = useState({
    entry_type: "actual",
    amount: "",
    spend_date: new Date().toISOString().slice(0, 10),
    reference: "",
    description: "",
  });

  const [auditOpen, setAuditOpen] = useState(false);
  const [auditBudget, setAuditBudget] = useState<BudgetRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: b, error: bErr }, { data: e }] = await Promise.all([
      supabase.from("budgets" as any).select("*").order("fiscal_year", { ascending: false }).order("budget_name"),
      supabase.from("budget_spend_entries" as any).select("*").order("spend_date", { ascending: false }),
    ]);
    if (bErr) toast({ title: "Failed to load budgets", description: bErr.message, variant: "destructive" });
    setBudgets(((b as any[]) || []) as BudgetRow[]);
    setEntries(((e as any[]) || []) as SpendEntry[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const entriesByBudget = useMemo(() => {
    const m = new Map<string, SpendEntry[]>();
    entries.forEach((en) => {
      const list = m.get(en.budget_id) || [];
      list.push(en);
      m.set(en.budget_id, list);
    });
    return m;
  }, [entries]);

  const years = useMemo(
    () => Array.from(new Set(budgets.map((b) => b.fiscal_year))).sort((a, b) => b - a),
    [budgets],
  );

  const rows = useMemo(() => {
    return budgets
      .filter((b) => (fyFilter === "all" ? true : b.fiscal_year === Number(fyFilter)))
      .filter((b) => (classFilter === "all" ? true : b.expense_class === classFilter))
      .filter((b) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return [b.budget_name, b.department, b.cost_center, b.project_code]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .map((b) => ({ budget: b, usage: computeUsage(b, entriesByBudget.get(b.id) || []) }));
  }, [budgets, fyFilter, classFilter, search, entriesByBudget]);

  const kpis = useMemo(() => {
    const total = rows.reduce((s, r) => s + Number(r.budget.total_amount || 0), 0);
    const committed = rows.reduce((s, r) => s + r.usage.committed, 0);
    const actual = rows.reduce((s, r) => s + r.usage.actual, 0);
    const used = committed + actual;
    const capex = rows.filter((r) => r.budget.expense_class === "capex").reduce((s, r) => s + Number(r.budget.total_amount || 0), 0);
    const opex = total - capex;
    return {
      total, committed, actual, used, capex, opex,
      utilization: total > 0 ? (used / total) * 100 : 0,
      pending: rows.filter((r) => r.budget.status === "pending_approval").length,
      alerts: rows.filter((r) => r.usage.alert !== "ok" && r.budget.status === "approved"),
    };
  }, [rows]);

  const chartData = useMemo(() => {
    const byDept = new Map<string, { department: string; budgeted: number; used: number; forecast: number }>();
    rows.forEach(({ budget, usage }) => {
      const key = budget.department || "Unassigned";
      const cur = byDept.get(key) || { department: key, budgeted: 0, used: 0, forecast: 0 };
      cur.budgeted += Number(budget.total_amount || 0);
      cur.used += usage.used;
      cur.forecast += usage.forecast;
      byDept.set(key, cur);
    });
    return Array.from(byDept.values()).sort((a, b) => b.budgeted - a.budgeted).slice(0, 8);
  }, [rows]);

  const openCreate = () => {
    setEditing(emptyBudget());
    setAllocations(MONTHS.map((_, i) => ({ period_month: i + 1, allocated_amount: 0 })));
    setDialogOpen(true);
  };

  const openEdit = async (b: BudgetRow) => {
    setEditing({ ...b });
    const { data } = await supabase
      .from("budget_allocations" as any)
      .select("period_month, allocated_amount")
      .eq("budget_id", b.id)
      .order("period_month");
    const existing = ((data as any[]) || []) as Allocation[];
    setAllocations(
      MONTHS.map((_, i) => ({
        period_month: i + 1,
        allocated_amount: Number(existing.find((a) => a.period_month === i + 1)?.allocated_amount || 0),
      })),
    );
    setDialogOpen(true);
  };

  const distributeEvenly = () => {
    if (!editing) return;
    const per = Math.round(Number(editing.total_amount || 0) / 12);
    setAllocations(MONTHS.map((_, i) => ({ period_month: i + 1, allocated_amount: per })));
  };

  const allocatedTotal = allocations.reduce((s, a) => s + Number(a.allocated_amount || 0), 0);

  const saveBudget = async () => {
    if (!editing) return;
    if (!editing.budget_name?.trim()) return toast({ title: "Budget name is required", variant: "destructive" });
    if (!Number(editing.fiscal_year)) return toast({ title: "Fiscal year is required", variant: "destructive" });
    if (Number(editing.total_amount || 0) <= 0) return toast({ title: "Total amount must be greater than zero", variant: "destructive" });
    if (editing.budget_type === "monthly" && allocatedTotal > Number(editing.total_amount || 0)) {
      return toast({
        title: "Monthly allocations exceed the total",
        description: `Allocated ${fmtCurrency(allocatedTotal)} vs total ${fmtCurrency(Number(editing.total_amount))}.`,
        variant: "destructive",
      });
    }
    setSaving(true);
    const payload: Record<string, unknown> = {
      budget_name: editing.budget_name.trim(),
      fiscal_year: Number(editing.fiscal_year),
      department: editing.department || null,
      cost_center: editing.cost_center || null,
      project_code: editing.project_code || null,
      budget_type: editing.budget_type,
      expense_class: editing.expense_class,
      total_amount: Number(editing.total_amount || 0),
      period_start: editing.period_start || null,
      period_end: editing.period_end || null,
      alert_threshold_pct: Number(editing.alert_threshold_pct ?? 80),
      block_overspend: !!editing.block_overspend,
      notes: (editing as any).notes || null,
    };

    let budgetId = editing.id;
    if (budgetId) {
      const { error } = await supabase.from("budgets" as any).update(payload).eq("id", budgetId);
      if (error) { setSaving(false); return toast({ title: "Save failed", description: error.message, variant: "destructive" }); }
    } else {
      const { data, error } = await supabase.from("budgets" as any).insert(payload).select("id").single();
      if (error) { setSaving(false); return toast({ title: "Save failed", description: error.message, variant: "destructive" }); }
      budgetId = (data as any).id;
    }

    const rowsToUpsert = allocations
      .filter((a) => Number(a.allocated_amount || 0) !== 0)
      .map((a) => ({ budget_id: budgetId, period_month: a.period_month, allocated_amount: Number(a.allocated_amount || 0) }));
    if (rowsToUpsert.length) {
      await supabase.from("budget_allocations" as any).upsert(rowsToUpsert, { onConflict: "budget_id,period_month" });
    }

    setSaving(false);
    setDialogOpen(false);
    toast({ title: editing.id ? "Budget updated" : "Budget created" });
    load();
  };

  const setStatus = async (b: BudgetRow, status: string, reason?: string) => {
    const patch: Record<string, unknown> = { status };
    if (status === "approved") {
      const { data: { user } } = await supabase.auth.getUser();
      patch.approved_by = user?.id ?? null;
      patch.approved_at = new Date().toISOString();
      patch.rejection_reason = null;
    }
    if (status === "rejected") patch.rejection_reason = reason || "Rejected";
    const { error } = await supabase.from("budgets" as any).update(patch).eq("id", b.id);
    if (error) return toast({ title: "Update failed", description: error.message, variant: "destructive" });
    toast({ title: `Budget ${status.replace("_", " ")}` });
    load();
  };

  const removeBudget = async (b: BudgetRow) => {
    if (!confirm(`Delete budget "${b.budget_name}"? This also removes its allocations and spend entries.`)) return;
    const { error } = await supabase.from("budgets" as any).delete().eq("id", b.id);
    if (error) return toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    toast({ title: "Budget deleted" });
    load();
  };

  const saveSpend = async () => {
    if (!spendFor) return;
    const amount = Number(spendForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return toast({ title: "Enter a valid amount", variant: "destructive" });

    const check = await checkBudgetAvailability(spendFor.id, amount);
    if (!check.allowed) {
      return toast({ title: "Spend blocked", description: check.reason, variant: "destructive" });
    }
    const { error } = await supabase.from("budget_spend_entries" as any).insert({
      budget_id: spendFor.id,
      entry_type: spendForm.entry_type,
      amount,
      spend_date: spendForm.spend_date,
      reference: spendForm.reference || null,
      description: spendForm.description || null,
      entity_type: "manual",
    });
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    setSpendFor(null);
    setSpendForm({ entry_type: "actual", amount: "", spend_date: new Date().toISOString().slice(0, 10), reference: "", description: "" });
    toast({ title: "Spend recorded" });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Budget Management</h1>
          <p className="text-muted-foreground">
            Department, annual and monthly budgets with approval, utilization, forecasting and overspend control.
          </p>
        </div>
        <div className="flex gap-2">
          {isMgr && (
            <Button variant="outline" onClick={() => { setAuditBudget(null); setAuditOpen(true); }}>
              <History className="w-4 h-4 mr-1" /> Audit trail
            </Button>
          )}
          {isMgr && (
            <Button onClick={openCreate}><Plus className="w-4 h-4 mr-1" /> New Budget</Button>
          )}
        </div>
      </div>


      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatsCard title="Total Budgeted" value={fmtCurrency(kpis.total)} icon={PiggyBank} />
        <StatsCard title="Committed + Actual" value={fmtCurrency(kpis.used)} icon={Wallet} />
        <StatsCard
          title="Utilization"
          value={`${kpis.utilization.toFixed(1)}%`}
          icon={TrendingUp}
          trend={{ value: `${fmtCurrency(kpis.total - kpis.used)} remaining`, isPositive: kpis.total - kpis.used >= 0 }}
        />
        <StatsCard
          title="CAPEX / OPEX"
          value={`${fmtCurrency(kpis.capex)} / ${fmtCurrency(kpis.opex)}`}
          icon={Building2}
        />
      </div>

      {kpis.alerts.length > 0 && (
        <Card className="p-4 border-amber-300 bg-amber-50/60">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
            <div className="space-y-1">
              <p className="font-medium text-amber-900">{kpis.alerts.length} budget alert(s)</p>
              <ul className="text-sm text-amber-900/90 space-y-0.5">
                {kpis.alerts.slice(0, 5).map(({ budget, usage }) => (
                  <li key={budget.id}>
                    <strong>{budget.budget_name}</strong> — {usage.utilizationPct.toFixed(0)}% used
                    {usage.alert === "over"
                      ? ` (over by ${fmtCurrency(Math.abs(usage.remaining))})`
                      : ` (threshold ${budget.alert_threshold_pct}%)`}
                    {usage.forecastPct > 100 && ` · forecast ${usage.forecastPct.toFixed(0)}% of budget`}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Label className="text-xs">Search</Label>
            <Input placeholder="Name, department, cost center" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Fiscal year</Label>
            <select className="w-full border rounded h-10 px-2 bg-background" value={fyFilter} onChange={(e) => setFyFilter(e.target.value)}>
              <option value="all">All years</option>
              {(years.length ? years : [new Date().getFullYear()]).map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>
          </div>
          <Tabs value={classFilter} onValueChange={setClassFilter}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="capex">CAPEX</TabsTrigger>
              <TabsTrigger value="opex">OPEX</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </Card>

      {chartData.length > 0 && (
        <Card className="p-4">
          <h3 className="font-semibold mb-3">Budget vs spend vs forecast by department</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} tick={{ fontSize: 12 }} />
                <RTooltip formatter={(v) => fmtCurrency(Number(v))} />
                <Legend />
                <Bar dataKey="budgeted" name="Budgeted" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="used" name="Used" fill="hsl(var(--chart-2, 173 58% 39%))" radius={[4, 4, 0, 0]} />
                <Bar dataKey="forecast" name="Forecast" fill="hsl(var(--chart-4, 43 74% 66%))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <Card className="p-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Budget</TableHead>
              <TableHead>Department / Cost center</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Class</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="min-w-[200px]">Utilization</TableHead>
              <TableHead className="text-right">Forecast</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">Loading…</TableCell></TableRow>
            )}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No budgets found.</TableCell></TableRow>
            )}
            {rows.map(({ budget, usage }) => (
              <TableRow key={budget.id}>
                <TableCell>
                  <div className="font-medium">{budget.budget_name}</div>
                  <div className="text-xs text-muted-foreground">
                    FY {budget.fiscal_year}{budget.project_code ? ` · ${budget.project_code}` : ""}
                  </div>
                </TableCell>
                <TableCell className="text-sm">
                  {budget.department || "—"}
                  <div className="text-xs text-muted-foreground">{budget.cost_center || "No cost center"}</div>
                </TableCell>
                <TableCell className="capitalize text-sm">{budget.budget_type}</TableCell>
                <TableCell><Badge variant="outline" className="uppercase">{budget.expense_class}</Badge></TableCell>
                <TableCell className="text-right">{fmtCurrency(budget.total_amount)}</TableCell>
                <TableCell>
                  <Progress value={Math.min(100, usage.utilizationPct)} className="h-2" />
                  <div className="text-xs mt-1 text-muted-foreground">
                    {usage.utilizationPct.toFixed(0)}% · {fmtCurrency(usage.used)} used ·{" "}
                    <span className={usage.remaining < 0 ? "text-destructive font-medium" : ""}>
                      {fmtCurrency(usage.remaining)} left
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-right text-sm">
                  <div>{fmtCurrency(usage.forecast)}</div>
                  <div className={`text-xs ${usage.forecastPct > 100 ? "text-destructive" : "text-muted-foreground"}`}>
                    {usage.forecastPct.toFixed(0)}% of budget
                  </div>
                </TableCell>
                <TableCell>
                  <span className={`text-xs px-2 py-1 rounded capitalize ${statusBadge(budget.status)}`}>
                    {budget.status.replace("_", " ")}
                  </span>
                  {budget.block_overspend && (
                    <div className="text-[11px] text-muted-foreground mt-1">Overspend blocked</div>
                  )}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap space-x-1">
                  {isMgr && <Button size="sm" variant="ghost" onClick={() => openEdit(budget)}>Edit</Button>}
                  {isMgr && budget.status === "draft" && (
                    <Button size="sm" variant="outline" onClick={() => setStatus(budget, "pending_approval")}>Submit</Button>
                  )}
                  {isMgr && budget.status === "pending_approval" && (
                    <>
                      <Button size="sm" onClick={() => setStatus(budget, "approved")}>
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          const reason = prompt("Rejection reason") || "";
                          if (reason) setStatus(budget, "rejected", reason);
                        }}
                      >
                        <XCircle className="w-4 h-4 mr-1" /> Reject
                      </Button>
                    </>
                  )}
                  {isMgr && budget.status === "approved" && (
                    <Button size="sm" variant="outline" onClick={() => setSpendFor(budget)}>Add spend</Button>
                  )}
                  {isMgr && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => { setAuditBudget(budget); setAuditOpen(true); }}
                    >
                      <History className="w-4 h-4 mr-1" /> History
                    </Button>
                  )}
                  {isAdmin && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeBudget(budget)}>Delete</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <BudgetTransfers budgets={budgets} isMgr={isMgr} onChanged={load} />

      <BudgetReportSchedules budgets={budgets} isMgr={isMgr} />

      <BudgetAuditTrail
        open={auditOpen}
        onOpenChange={setAuditOpen}
        budgetId={auditBudget?.id}
        budgets={budgets}
        title={auditBudget ? `Audit trail — ${auditBudget.budget_name}` : "Budget audit trail (all budgets)"}
      />



      {/* Create / edit budget */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit budget" : "New budget"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <Label>Budget name *</Label>
                  <Input value={editing.budget_name ?? ""} onChange={(e) => setEditing({ ...editing, budget_name: e.target.value })} />
                </div>
                <div>
                  <Label>Fiscal year *</Label>
                  <Input type="number" value={editing.fiscal_year ?? ""} onChange={(e) => setEditing({ ...editing, fiscal_year: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Total amount *</Label>
                  <Input type="number" min={0} value={editing.total_amount ?? 0} onChange={(e) => setEditing({ ...editing, total_amount: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Department</Label>
                  <Input value={editing.department ?? ""} onChange={(e) => setEditing({ ...editing, department: e.target.value })} />
                </div>
                <div>
                  <Label>Cost center</Label>
                  <Input value={editing.cost_center ?? ""} onChange={(e) => setEditing({ ...editing, cost_center: e.target.value })} />
                </div>
                <div>
                  <Label>Project code</Label>
                  <Input value={editing.project_code ?? ""} onChange={(e) => setEditing({ ...editing, project_code: e.target.value })} />
                </div>
                <div>
                  <Label>Budget type</Label>
                  <select className="w-full border rounded h-10 px-2 bg-background" value={editing.budget_type} onChange={(e) => setEditing({ ...editing, budget_type: e.target.value })}>
                    <option value="annual">Annual</option>
                    <option value="monthly">Monthly (phased)</option>
                  </select>
                </div>
                <div>
                  <Label>Expense class</Label>
                  <select className="w-full border rounded h-10 px-2 bg-background" value={editing.expense_class} onChange={(e) => setEditing({ ...editing, expense_class: e.target.value })}>
                    <option value="opex">OPEX</option>
                    <option value="capex">CAPEX</option>
                  </select>
                </div>
                <div>
                  <Label>Alert threshold (%)</Label>
                  <Input type="number" min={1} max={100} value={editing.alert_threshold_pct ?? 80} onChange={(e) => setEditing({ ...editing, alert_threshold_pct: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Period start</Label>
                  <Input type="date" value={editing.period_start ?? ""} onChange={(e) => setEditing({ ...editing, period_start: e.target.value })} />
                </div>
                <div>
                  <Label>Period end</Label>
                  <Input type="date" value={editing.period_end ?? ""} onChange={(e) => setEditing({ ...editing, period_end: e.target.value })} />
                </div>
                <div className="md:col-span-2 flex items-center gap-2">
                  <Switch checked={!!editing.block_overspend} onCheckedChange={(v) => setEditing({ ...editing, block_overspend: v })} />
                  <Label>Block spend once this budget is exhausted (overspend prevention)</Label>
                </div>
                <div className="md:col-span-2">
                  <Label>Notes</Label>
                  <Textarea rows={2} value={(editing as any).notes ?? ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
                </div>
              </div>

              <div className="border rounded p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Monthly allocation</Label>
                  <Button size="sm" variant="outline" onClick={distributeEvenly}>Distribute evenly</Button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {allocations.map((a, i) => (
                    <div key={a.period_month}>
                      <Label className="text-xs">{MONTHS[i]}</Label>
                      <Input
                        type="number"
                        min={0}
                        value={a.allocated_amount}
                        onChange={(e) => {
                          const next = [...allocations];
                          next[i] = { ...a, allocated_amount: Number(e.target.value) };
                          setAllocations(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
                <p className={`text-xs ${allocatedTotal > Number(editing.total_amount || 0) ? "text-destructive" : "text-muted-foreground"}`}>
                  Allocated {fmtCurrency(allocatedTotal)} of {fmtCurrency(Number(editing.total_amount || 0))}
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveBudget} disabled={saving}>{saving ? "Saving…" : "Save budget"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record spend */}
      <Dialog open={!!spendFor} onOpenChange={(o) => !o && setSpendFor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Record spend — {spendFor?.budget_name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Entry type</Label>
              <select className="w-full border rounded h-10 px-2 bg-background" value={spendForm.entry_type} onChange={(e) => setSpendForm({ ...spendForm, entry_type: e.target.value })}>
                <option value="committed">Committed (PR/PO)</option>
                <option value="actual">Actual (invoice/payment)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Amount</Label>
                <Input type="number" min={0} value={spendForm.amount} onChange={(e) => setSpendForm({ ...spendForm, amount: e.target.value })} />
              </div>
              <div>
                <Label>Date</Label>
                <Input type="date" value={spendForm.spend_date} onChange={(e) => setSpendForm({ ...spendForm, spend_date: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Reference</Label>
              <Input placeholder="PO / invoice number" value={spendForm.reference} onChange={(e) => setSpendForm({ ...spendForm, reference: e.target.value })} />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea rows={2} value={spendForm.description} onChange={(e) => setSpendForm({ ...spendForm, description: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSpendFor(null)}>Cancel</Button>
            <Button onClick={saveSpend}>Save entry</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
