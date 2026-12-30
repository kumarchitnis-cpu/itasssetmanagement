import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtCurrency, BudgetRow } from "@/lib/budgetUtils";
import {
  exportAuditCsv,
  exportAuditPdf,
  AuditExportRow,
  BudgetExportFilters,
} from "@/lib/budgetExport";
import { FileDown, FileSpreadsheet, History, FilterX } from "lucide-react";


export type AuditEntry = {
  id: string;
  budget_id: string | null;
  transfer_id: string | null;
  action: string;
  actor_id: string | null;
  amount: number | null;
  notes: string | null;
  old_data: any;
  new_data: any;
  created_at: string;
};

const ACTION_LABEL: Record<string, string> = {
  budget_created: "Budget created (draft)",
  budget_updated: "Budget edited",
  budget_draft: "Moved back to draft",
  budget_pending_approval: "Submitted for approval",
  budget_approved: "Budget approved",
  budget_rejected: "Budget rejected",
  budget_closed: "Budget closed",
  budget_deleted: "Budget deleted",
  spend_added: "Spend entry added",
  spend_updated: "Spend entry adjusted",
  spend_removed: "Spend entry removed",
  transfer_draft: "Transfer drafted",
  transfer_pending: "Transfer requested",
  transfer_approved: "Transfer approved",
  transfer_rejected: "Transfer rejected",
};

/** Status buckets used by the export filter. */
const STATUS_MATCH: Record<string, (action: string) => boolean> = {
  draft: (a) => a.includes("draft") || a === "budget_created",
  pending: (a) => a.includes("pending"),
  approved: (a) => a.includes("approved"),
  rejected: (a) => a.includes("rejected"),
  closed: (a) => a.includes("closed"),
  spend: (a) => a.startsWith("spend"),
  transfer: (a) => a.startsWith("transfer"),
};

const tone = (action: string) => {
  if (action.includes("approved")) return "bg-emerald-100 text-emerald-800";
  if (action.includes("rejected") || action.includes("deleted") || action.includes("removed"))
    return "bg-destructive/15 text-destructive";
  if (action.includes("pending")) return "bg-amber-100 text-amber-800";
  return "bg-muted text-muted-foreground";
};

/** Renders the human-readable change summary for an audit entry. */
function changeSummary(e: AuditEntry) {
  const parts: string[] = [];
  if (e.action === "budget_updated" && e.old_data && e.new_data) {
    const watched = [
      "budget_name", "total_amount", "department", "cost_center", "project_code",
      "expense_class", "budget_type", "alert_threshold_pct", "block_overspend",
      "period_start", "period_end",
    ];
    watched.forEach((k) => {
      const before = e.old_data?.[k];
      const after = e.new_data?.[k];
      if (String(before ?? "") !== String(after ?? "")) {
        parts.push(`${k.replace(/_/g, " ")}: ${before ?? "—"} → ${after ?? "—"}`);
      }
    });
  }
  if (e.action.startsWith("spend")) {
    const d = e.new_data || e.old_data;
    if (d) {
      parts.push(`${d.entry_type} · ${fmtCurrency(Number(d.amount || 0))}`);
      if (d.reference) parts.push(`ref ${d.reference}`);
      if (d.entity_type) parts.push(`source: ${d.entity_type}`);
    }
  }
  if (e.action.startsWith("transfer")) {
    const d = e.new_data || e.old_data;
    if (d) {
      parts.push(`amount ${fmtCurrency(Number(d.amount || 0))}`);
      if (d.from_balance_before != null && d.from_balance_after != null) {
        parts.push(`source ${fmtCurrency(d.from_balance_before)} → ${fmtCurrency(d.from_balance_after)}`);
      }
      if (d.to_balance_before != null && d.to_balance_after != null) {
        parts.push(`destination ${fmtCurrency(d.to_balance_before)} → ${fmtCurrency(d.to_balance_after)}`);
      }
    }
  }
  return parts;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When omitted, shows the trail across all budgets. */
  budgetId?: string;
  title?: string;
  /** Used to resolve the department of each audited budget for filtering. */
  budgets?: BudgetRow[];
}

const EMPTY_FILTERS = { from: "", to: "", department: "", status: "", user: "" };

export function BudgetAuditTrail({ open, onOpenChange, budgetId, title, budgets = [] }: Props) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from("budget_audit_log" as any)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    if (budgetId) q = q.eq("budget_id", budgetId);
    const { data } = await q;
    const list = ((data as any[]) || []) as AuditEntry[];
    setEntries(list);

    const ids = Array.from(new Set(list.map((e) => e.actor_id).filter(Boolean))) as string[];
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
  }, [budgetId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const deptByBudget = useMemo(() => {
    const m = new Map<string, string>();
    budgets.forEach((b) => m.set(b.id, b.department || "Unassigned"));
    return m;
  }, [budgets]);

  const departments = useMemo(
    () => Array.from(new Set(budgets.map((b) => b.department || "Unassigned"))).sort(),
    [budgets],
  );

  const users = useMemo(() => {
    const ids = Array.from(new Set(entries.map((e) => e.actor_id).filter(Boolean))) as string[];
    return ids.map((id) => ({ id, name: names[id] || "User" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [entries, names]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      const ts = new Date(e.created_at).getTime();
      if (filters.from && ts < new Date(`${filters.from}T00:00:00`).getTime()) return false;
      if (filters.to && ts > new Date(`${filters.to}T23:59:59`).getTime()) return false;
      if (filters.department) {
        const dept = e.budget_id ? deptByBudget.get(e.budget_id) : undefined;
        if ((dept || "Unassigned") !== filters.department) return false;
      }
      if (filters.status) {
        const match = STATUS_MATCH[filters.status];
        if (match && !match(e.action)) return false;
      }
      if (filters.user && e.actor_id !== filters.user) return false;
      return true;
    });
  }, [entries, filters, deptByBudget]);

  const activeFilters: BudgetExportFilters = {
    from: filters.from || undefined,
    to: filters.to || undefined,
    department: filters.department || undefined,
    status: filters.status || undefined,
    user: filters.user ? names[filters.user] || "User" : undefined,
  };

  const exportRows = (): AuditExportRow[] =>
    filtered.map((e) => ({
      created_at: e.created_at,
      action: ACTION_LABEL[e.action] || e.action.replace(/_/g, " "),
      actor: e.actor_id ? names[e.actor_id] || "User" : "System",
      amount: e.amount != null ? Number(e.amount) : null,
      details: changeSummary(e).join("; "),
      notes: e.notes,
    }));

  const selectCls = "w-full border rounded h-9 px-2 bg-background text-sm";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="w-4 h-4" /> {title || "Budget audit trail"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-5 border rounded-md p-3 bg-muted/30">
          <div>
            <Label className="text-xs">From</Label>
            <Input
              type="date"
              className="h-9"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">To</Label>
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
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Status / type</Label>
            <select
              className={selectCls}
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            >
              <option value="">All</option>
              {Object.keys(STATUS_MATCH).map((s) => (
                <option key={s} value={s} className="capitalize">{s}</option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">User</Label>
            <select
              className={selectCls}
              value={filters.user}
              onChange={(e) => setFilters({ ...filters, user: e.target.value })}
            >
              <option value="">All</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {filtered.length} of {entries.length} entries match your filters
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setFilters({ ...EMPTY_FILTERS })}>
              <FilterX className="w-4 h-4 mr-1" /> Clear
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => exportAuditCsv(exportRows(), budgetId ? budgetId.slice(0, 8) : "all-budgets")}
              disabled={loading || filtered.length === 0}
            >
              <FileSpreadsheet className="w-4 h-4 mr-1" /> CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportAuditPdf(
                  exportRows(),
                  title || (budgetId ? "Single budget" : "All budgets"),
                  activeFilters,
                )
              }
              disabled={loading || filtered.length === 0}
            >
              <FileDown className="w-4 h-4 mr-1" /> PDF
            </Button>
            <Button size="sm" variant="outline" onClick={load} disabled={loading}>
              {loading ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </div>


        {!loading && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">No audit activity matches these filters.</p>
        )}

        <ol className="relative border-l pl-4 space-y-4">
          {filtered.map((e) => (
            <li key={e.id} className="space-y-1">
              <span className="absolute -left-[5px] mt-1.5 w-2 h-2 rounded-full bg-primary" />
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={tone(e.action)} variant="secondary">
                  {ACTION_LABEL[e.action] || e.action.replace(/_/g, " ")}
                </Badge>
                {e.amount != null && (
                  <span className="text-sm font-medium">{fmtCurrency(Number(e.amount))}</span>
                )}
                <span className="text-xs text-muted-foreground">
                  {new Date(e.created_at).toLocaleString()} ·{" "}
                  {e.actor_id ? names[e.actor_id] || "User" : "System"}
                </span>
              </div>
              {changeSummary(e).length > 0 && (
                <ul className="text-xs text-muted-foreground list-disc pl-4">
                  {changeSummary(e).map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
              {e.notes && <p className="text-xs italic text-muted-foreground">“{e.notes}”</p>}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
