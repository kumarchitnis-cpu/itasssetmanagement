import { supabase } from "@/integrations/supabase/client";

export type BudgetRow = {
  id: string;
  budget_name: string;
  fiscal_year: number;
  department?: string | null;
  cost_center?: string | null;
  project_code?: string | null;
  budget_type: string;
  expense_class: string;
  total_amount: number;
  period_start?: string | null;
  period_end?: string | null;
  status: string;
  alert_threshold_pct: number;
  block_overspend: boolean;
};

export type BudgetUsage = {
  committed: number;
  actual: number;
  used: number;
  remaining: number;
  utilizationPct: number;
  /** Straight-line projected spend for the full budget period. */
  forecast: number;
  forecastPct: number;
  /** 'ok' | 'warning' (past alert threshold) | 'over' (past 100%) */
  alert: "ok" | "warning" | "over";
};

export function computeUsage(
  budget: Pick<BudgetRow, "total_amount" | "alert_threshold_pct" | "period_start" | "period_end" | "fiscal_year">,
  entries: { entry_type: string; amount: number | string }[],
  today = new Date(),
): BudgetUsage {
  const committed = entries
    .filter((e) => e.entry_type === "committed")
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const actual = entries
    .filter((e) => e.entry_type !== "committed")
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const used = committed + actual;
  const total = Number(budget.total_amount || 0);
  const remaining = total - used;
  const utilizationPct = total > 0 ? (used / total) * 100 : 0;

  const start = budget.period_start
    ? new Date(budget.period_start)
    : new Date(Date.UTC(budget.fiscal_year, 0, 1));
  const end = budget.period_end
    ? new Date(budget.period_end)
    : new Date(Date.UTC(budget.fiscal_year, 11, 31));
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  const elapsedDays = Math.min(
    totalDays,
    Math.max(1, Math.round((today.getTime() - start.getTime()) / 86400000) + 1),
  );
  const forecast = used > 0 ? (used / elapsedDays) * totalDays : 0;
  const forecastPct = total > 0 ? (forecast / total) * 100 : 0;

  const threshold = Number(budget.alert_threshold_pct ?? 80);
  const alert: BudgetUsage["alert"] =
    utilizationPct >= 100 ? "over" : utilizationPct >= threshold ? "warning" : "ok";

  return { committed, actual, used, remaining, utilizationPct, forecast, forecastPct, alert };
}

export const fmtCurrency = (n: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(n || 0));

/**
 * Overspend prevention: checks whether `amount` can still be charged to a budget.
 * Returns `{ allowed, reason }`; when the budget has `block_overspend` set,
 * an amount that exceeds the remaining balance is rejected.
 */
export async function checkBudgetAvailability(
  budgetId: string,
  amount: number,
): Promise<{ allowed: boolean; reason?: string; usage?: BudgetUsage }> {
  const [{ data: budget, error: bErr }, { data: entries }] = await Promise.all([
    supabase.from("budgets" as any).select("*").eq("id", budgetId).maybeSingle(),
    supabase.from("budget_spend_entries" as any).select("entry_type, amount").eq("budget_id", budgetId),
  ]);
  if (bErr || !budget) return { allowed: false, reason: "Budget not found." };
  const b = budget as any as BudgetRow;
  if (b.status !== "approved") {
    return { allowed: false, reason: `Budget "${b.budget_name}" is not approved (status: ${b.status}).` };
  }
  const usage = computeUsage(b, (entries as any[]) || []);
  if (b.block_overspend && amount > usage.remaining) {
    return {
      allowed: false,
      usage,
      reason: `Spend of ${fmtCurrency(amount)} exceeds the remaining balance of ${fmtCurrency(
        usage.remaining,
      )} on "${b.budget_name}", which blocks overspend.`,
    };
  }
  return { allowed: true, usage };
}
