import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileClock,
  PackageCheck,
  ShoppingCart,
  Timer,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";


// ---------- helpers ----------
const inr = (n: number) =>
  n >= 1_00_00_000
    ? `₹${(n / 1_00_00_000).toFixed(2)} Cr`
    : n >= 1_00_000
      ? `₹${(n / 1_00_000).toFixed(2)} L`
      : `₹${Math.round(n).toLocaleString("en-IN")}`;

const STATUS_COLORS: Record<string, string> = {
  Draft: "hsl(215, 20%, 65%)",
  "Pending Manager Approval": "hsl(45, 93%, 47%)",
  "Pending Admin Approval": "hsl(38, 92%, 50%)",
  Approved: "hsl(142, 71%, 45%)",
  Rejected: "hsl(0, 84%, 60%)",
  Cancelled: "hsl(215, 16%, 47%)",
};

const CHART_PALETTE = [
  "hsl(200, 89%, 47%)",
  "hsl(170, 76%, 40%)",
  "hsl(42, 96%, 50%)",
  "hsl(15, 90%, 55%)",
  "hsl(280, 65%, 60%)",
  "hsl(340, 82%, 52%)",
  "hsl(120, 60%, 45%)",
  "hsl(220, 70%, 55%)",
];

// ---------- data hook ----------
function useProcurementData() {
  return useQuery({
    queryKey: ["procurement-dashboard"],
    staleTime: 60_000,
    queryFn: async () => {
      const now = new Date();
      const todayIso = now.toISOString().slice(0, 10);
      const monthAgo = new Date(now.getTime() - 30 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const yearAgo = new Date(now.getTime() - 365 * 86_400_000).toISOString();
      const in90 = new Date(now.getTime() + 90 * 86_400_000).toISOString().slice(0, 10);
      const in14 = new Date(now.getTime() + 14 * 86_400_000).toISOString().slice(0, 10);

      const [
        prs,
        prLines,
        pos,
        poLines,
        vendors,
        amc,
        licenses,
      ] = await Promise.all([
        supabase
          .from("purchase_requisitions")
          .select("id, status, department, requester_name, estimated_total, created_at, required_by, approved_at, linked_po_id")
          .gte("created_at", yearAgo),
        supabase
          .from("pr_line_items")
          .select("pr_id, item_description, quantity, estimated_unit_price"),
        supabase
          .from("purchase_orders")
          .select("id, po_number, vendor_id, purchase_date, status, created_at"),
        supabase
          .from("po_line_items")
          .select("po_id, item_description, quantity, unit_price, amount"),
        supabase.from("vendors").select("id, vendor_name"),
        supabase
          .from("amc_contracts")
          .select("id, title, end_date, status")
          .lte("end_date", in90)
          .gte("end_date", todayIso),
        supabase
          .from("software_licenses")
          .select("id, product_name, expiry_date, status")
          .lte("expiry_date", in90)
          .gte("expiry_date", todayIso),
      ]);

      const err =
        prs.error || prLines.error || pos.error || poLines.error || vendors.error || amc.error || licenses.error;
      if (err) throw err;

      const vendorName = new Map((vendors.data ?? []).map((v) => [v.id, v.vendor_name]));

      return {
        prs: prs.data ?? [],
        prLines: prLines.data ?? [],
        pos: pos.data ?? [],
        poLines: poLines.data ?? [],
        vendorName,
        amc: amc.data ?? [],
        licenses: licenses.data ?? [],
        monthAgo,
        todayIso,
        in14,
      };
    },
  });
}

// ---------- computations ----------
function useKpis(d: ReturnType<typeof useProcurementData>["data"]) {
  return useMemo(() => {
    if (!d) return null;

    // PR status breakdown (last 365d)
    const byStatus: Record<string, number> = {};
    for (const pr of d.prs) {
      const s = pr.status || "Draft";
      byStatus[s] = (byStatus[s] || 0) + 1;
    }
    const statusData = Object.entries(byStatus).map(([status, count]) => ({ status, count }));

    // Pending approvals total
    const pendingApprovals = d.prs.filter((p) =>
      ["Pending Manager Approval", "Pending Admin Approval", "Pending Approval"].includes(p.status),
    ).length;

    // POs created today / week / month
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekStart = new Date(todayStart.getTime() - 6 * 86_400_000);
    const monthStart = new Date(todayStart.getTime() - 29 * 86_400_000);
    const posToday = d.pos.filter((p) => new Date(p.created_at) >= todayStart).length;
    const posWeek = d.pos.filter((p) => new Date(p.created_at) >= weekStart).length;
    const posMonth = d.pos.filter((p) => new Date(p.created_at) >= monthStart).length;

    // Spend by vendor (PO line items grouped by po.vendor_id)
    const poToVendor = new Map(d.pos.map((p) => [p.id, p.vendor_id]));
    const vendorSpend: Record<string, number> = {};
    for (const li of d.poLines) {
      const vid = poToVendor.get(li.po_id);
      if (!vid) continue;
      vendorSpend[vid] = (vendorSpend[vid] || 0) + Number(li.amount || 0);
    }
    const vendorSpendData = Object.entries(vendorSpend)
      .map(([vid, amount]) => ({ vendor: d.vendorName.get(vid) || "Unknown", amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    // Spend by department (from PR estimated_total on approved PRs)
    const deptSpend: Record<string, number> = {};
    for (const pr of d.prs) {
      if (pr.status !== "Approved") continue;
      const dept = pr.department || "Unassigned";
      deptSpend[dept] = (deptSpend[dept] || 0) + Number(pr.estimated_total || 0);
    }
    const deptSpendData = Object.entries(deptSpend)
      .map(([department, amount]) => ({ department, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    // Monthly spend trend (last 12 months from PO line items)
    const trend = new Map<string, number>();
    for (let i = 11; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(1);
      dt.setMonth(dt.getMonth() - i);
      trend.set(dt.toISOString().slice(0, 7), 0);
    }
    const poCreatedAt = new Map(d.pos.map((p) => [p.id, p.purchase_date || p.created_at]));
    for (const li of d.poLines) {
      const dt = poCreatedAt.get(li.po_id);
      if (!dt) continue;
      const key = String(dt).slice(0, 7);
      if (trend.has(key)) trend.set(key, (trend.get(key) || 0) + Number(li.amount || 0));
    }
    const trendData = Array.from(trend.entries()).map(([month, amount]) => ({
      month: month.slice(5) + "/" + month.slice(2, 4),
      amount,
    }));

    // Purchase cycle time (PR created_at → PO created_at where linked_po_id set)
    const poCreatedById = new Map(d.pos.map((p) => [p.id, p.created_at]));
    const cycleDays: number[] = [];
    for (const pr of d.prs) {
      if (!pr.linked_po_id) continue;
      const poAt = poCreatedById.get(pr.linked_po_id);
      if (!poAt) continue;
      const days =
        (new Date(poAt).getTime() - new Date(pr.created_at).getTime()) / 86_400_000;
      if (days >= 0 && days < 365) cycleDays.push(days);
    }
    const avgCycle = cycleDays.length
      ? Math.round((cycleDays.reduce((s, x) => s + x, 0) / cycleDays.length) * 10) / 10
      : null;

    // Top purchased items
    const items: Record<string, { qty: number; amount: number }> = {};
    for (const li of d.poLines) {
      const key = (li.item_description || "—").trim().slice(0, 60);
      if (!items[key]) items[key] = { qty: 0, amount: 0 };
      items[key].qty += Number(li.quantity || 0);
      items[key].amount += Number(li.amount || 0);
    }
    const topItems = Object.entries(items)
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    // Upcoming deliveries (POs with purchase_date within next 14d & not closed)
    const upcoming = d.pos
      .filter((p) => {
        if (!p.purchase_date) return false;
        return p.purchase_date >= d.todayIso && p.purchase_date <= d.in14;
      })
      .slice(0, 8);

    // Delayed: POs whose purchase_date is past but status not Closed
    const delayed = d.pos
      .filter(
        (p) =>
          p.purchase_date &&
          p.purchase_date < d.todayIso &&
          p.status !== "Closed" &&
          p.status !== "Completed",
      )
      .slice(0, 8);

    // Contract renewals (AMC + Licenses within 90d)
    const renewals = [
      ...d.amc.map((a) => ({ kind: "AMC" as const, title: a.title, date: a.end_date })),
      ...d.licenses.map((l) => ({ kind: "License" as const, title: l.product_name, date: l.expiry_date })),
    ]
      .filter((r) => r.date)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    // Total 90d spend for "top card"
    const spend90 = trendData.slice(-3).reduce((s, x) => s + x.amount, 0);

    return {
      statusData,
      pendingApprovals,
      posToday,
      posWeek,
      posMonth,
      vendorSpendData,
      deptSpendData,
      trendData,
      avgCycle,
      topItems,
      upcoming,
      delayed,
      renewals,
      spend90,
      totalPrs: d.prs.length,
    };
  }, [d]);
}

// ---------- UI ----------
function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = "default",
}: {
  icon: typeof ShoppingCart;
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "warning" | "success" | "danger";
}) {
  const toneClass =
    tone === "warning"
      ? "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
      : tone === "success"
        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        : tone === "danger"
          ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
          : "bg-primary/10 text-primary";
  return (
    <Card>
      <CardContent className="p-4 flex items-start gap-3">
        <div className={`w-10 h-10 rounded-lg grid place-items-center ${toneClass}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground uppercase tracking-wide">{label}</div>
          <div className="text-2xl font-semibold leading-tight truncate">{value}</div>
          {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function ProcurementDashboard() {
  const { data, isLoading } = useProcurementData();
  const kpis = useKpis(data);

  if (isLoading || !kpis) {
    return (
      <div className="space-y-4">
        
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-72 rounded-lg" />
          <Skeleton className="h-72 rounded-lg" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      

      <div>
        <h1 className="text-2xl font-semibold">Procurement Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Real-time KPIs across requisitions, purchase orders and contracts.
        </p>
      </div>

      {/* Row 1 — headline KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          icon={FileClock}
          label="Pending approvals"
          value={kpis.pendingApprovals}
          hint="Requisitions awaiting a decision"
          tone={kpis.pendingApprovals > 0 ? "warning" : "success"}
        />
        <StatCard
          icon={ShoppingCart}
          label="POs today"
          value={kpis.posToday}
          hint={`${kpis.posWeek} this week · ${kpis.posMonth} this month`}
        />
        <StatCard
          icon={Wallet}
          label="Spend (last 90 days)"
          value={inr(kpis.spend90)}
          hint="Sum of PO line-item amounts"
          tone="success"
        />
        <StatCard
          icon={Timer}
          label="Avg cycle time"
          value={kpis.avgCycle === null ? "—" : `${kpis.avgCycle} d`}
          hint="PR created → PO created"
        />
      </div>

      {/* Row 2 — status + trend */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">Requisitions by status</CardTitle>
          </CardHeader>
          <CardContent>
            {kpis.statusData.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-10">
                No requisitions yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={kpis.statusData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={50}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {kpis.statusData.map((s) => (
                      <Cell
                        key={s.status}
                        fill={STATUS_COLORS[s.status] || "hsl(215, 20%, 65%)"}
                      />
                    ))}
                  </Pie>
                  <RTooltip />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4" /> Monthly procurement spend (12 mo)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={kpis.trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v) => inr(Number(v))} width={80} />
                <RTooltip formatter={(v) => inr(Number(v))} />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="hsl(200, 89%, 47%)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Row 3 — dept + vendor spend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Spend by department</CardTitle>
          </CardHeader>
          <CardContent>
            {kpis.deptSpendData.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-10">
                No approved requisitions with amounts yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={kpis.deptSpendData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" fontSize={12} tickFormatter={(v) => inr(Number(v))} />
                  <YAxis type="category" dataKey="department" width={110} fontSize={12} />
                  <RTooltip formatter={(v) => inr(Number(v))} />
                  <Bar dataKey="amount" fill="hsl(170, 76%, 40%)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top vendors by spend</CardTitle>
          </CardHeader>
          <CardContent>
            {kpis.vendorSpendData.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-10">
                No PO line items yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie
                    data={kpis.vendorSpendData}
                    dataKey="amount"
                    nameKey="vendor"
                    outerRadius={100}
                    label={(p) => p.vendor}
                  >
                    {kpis.vendorSpendData.map((_, i) => (
                      <Cell key={i} fill={CHART_PALETTE[i % CHART_PALETTE.length]} />
                    ))}
                  </Pie>
                  <RTooltip formatter={(v) => inr(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 4 — deliveries + renewals */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-emerald-600" /> Upcoming deliveries (14d)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {kpis.upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
            ) : (
              kpis.upcoming.map((po) => (
                <Link
                  key={po.id}
                  to={`/purchase-orders/${po.id}`}
                  className="flex items-center justify-between text-sm py-1.5 border-b last:border-0 hover:text-primary"
                >
                  <span className="truncate">{po.po_number}</span>
                  <Badge variant="outline" className="ml-2">
                    {po.purchase_date}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" /> Delayed shipments
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {kpis.delayed.length === 0 ? (
              <p className="text-sm text-muted-foreground">No delays. 🎉</p>
            ) : (
              kpis.delayed.map((po) => (
                <Link
                  key={po.id}
                  to={`/purchase-orders/${po.id}`}
                  className="flex items-center justify-between text-sm py-1.5 border-b last:border-0 hover:text-primary"
                >
                  <span className="truncate">{po.po_number}</span>
                  <Badge variant="destructive" className="ml-2">
                    Due {po.purchase_date}
                  </Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-amber-600" /> Renewals in 90 days
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {kpis.renewals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No renewals due.</p>
            ) : (
              kpis.renewals.slice(0, 8).map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-sm py-1.5 border-b last:border-0"
                >
                  <span className="truncate">
                    <Badge variant="secondary" className="mr-2">
                      {r.kind}
                    </Badge>
                    {r.title}
                  </span>
                  <span className="text-xs text-muted-foreground">{r.date}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 5 — top items */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top 10 purchased items (by spend)</CardTitle>
        </CardHeader>
        <CardContent>
          {kpis.topItems.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-10">
              No PO line items yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-muted-foreground border-b">
                    <th className="py-2 pr-4">Item</th>
                    <th className="py-2 pr-4 text-right">Qty</th>
                    <th className="py-2 text-right">Spend</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.topItems.map((it) => (
                    <tr key={it.name} className="border-b last:border-0">
                      <td className="py-2 pr-4">{it.name}</td>
                      <td className="py-2 pr-4 text-right">{it.qty.toLocaleString()}</td>
                      <td className="py-2 text-right font-medium">{inr(it.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Row 6 — status funnel note */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Procurement funnel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-center">
            {[
              { label: "Requisitions", value: kpis.totalPrs, to: "/purchase-requisitions" },
              {
                label: "Approved PRs",
                value: kpis.statusData.find((s) => s.status === "Approved")?.count ?? 0,
                to: "/purchase-requisitions",
              },
              { label: "POs (30d)", value: kpis.posMonth, to: "/purchase-orders" },
              { label: "Upcoming deliveries", value: kpis.upcoming.length, to: "/purchase-orders" },
              { label: "Delayed", value: kpis.delayed.length, to: "/purchase-orders" },
            ].map((s) => (
              <Link
                key={s.label}
                to={s.to}
                className="p-3 rounded-lg border hover:border-primary hover:bg-accent transition-colors"
              >
                <div className="text-2xl font-semibold">{s.value}</div>
                <div className="text-xs text-muted-foreground mt-1 flex items-center justify-center gap-1">
                  <Clock className="h-3 w-3" /> {s.label}
                </div>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
