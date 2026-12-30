import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  PieChart, Pie, Cell, ResponsiveContainer,
  AreaChart, Area, Legend,
} from "recharts";
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval } from "date-fns";
import { Package, ShoppingCart, CreditCard, FileWarning, Users, AlertTriangle, Download, CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { generateReportPdf } from "@/lib/reportPdfGenerator";
import { AppleCoverageReport } from "@/components/AppleCoverageReport";

const PIE_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--destructive))",
  "hsl(142, 76%, 36%)",
  "hsl(45, 93%, 47%)",
  "hsl(262, 83%, 58%)",
  "hsl(199, 89%, 48%)",
];

const poChartConfig = {
  count: { label: "Purchase Orders", color: "hsl(var(--primary))" },
};

const paymentChartConfig = {
  amount: { label: "Payment Amount", color: "hsl(142, 76%, 36%)" },
};

export default function Reports() {
  const [dateFrom, setDateFrom] = useState<Date | undefined>(subMonths(new Date(), 5));
  const [dateTo, setDateTo] = useState<Date | undefined>(new Date());

  const fromStr = dateFrom ? format(startOfMonth(dateFrom), "yyyy-MM-dd") : undefined;
  const toStr = dateTo ? format(endOfMonth(dateTo), "yyyy-MM-dd") : undefined;

  const { data: assetsByStatus } = useQuery({
    queryKey: ["report-assets-by-status"],
    queryFn: async () => {
      const { data } = await supabase.from("assets").select("status");
      const counts: Record<string, number> = {};
      data?.forEach((a) => { counts[a.status || "Unknown"] = (counts[a.status || "Unknown"] || 0) + 1; });
      return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },
  });

  const { data: assetsByType } = useQuery({
    queryKey: ["report-assets-by-type"],
    queryFn: async () => {
      const { data } = await supabase.from("assets").select("asset_type_id, asset_types(asset_type)");
      const counts: Record<string, number> = {};
      data?.forEach((a: any) => { const t = a.asset_types?.asset_type || "Unclassified"; counts[t] = (counts[t] || 0) + 1; });
      return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },
  });

  const { data: poTrend } = useQuery({
    queryKey: ["report-po-trend", fromStr, toStr],
    queryFn: async () => {
      let query = supabase.from("purchase_orders").select("purchase_date");
      if (fromStr) query = query.gte("purchase_date", fromStr);
      if (toStr) query = query.lte("purchase_date", toStr);
      const { data } = await query;

      const buckets: Record<string, number> = {};
      const start = dateFrom ? startOfMonth(dateFrom) : subMonths(new Date(), 5);
      const end = dateTo || new Date();
      let cursor = startOfMonth(start);
      while (cursor <= end) {
        buckets[format(cursor, "yyyy-MM")] = 0;
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
      data?.forEach((po) => {
        const key = format(new Date(po.purchase_date), "yyyy-MM");
        if (key in buckets) buckets[key]++;
      });
      return Object.entries(buckets).map(([month, count]) => ({
        month: format(new Date(month + "-01"), "MMM yy"), count,
      }));
    },
  });

  const { data: paymentTrend } = useQuery({
    queryKey: ["report-payment-trend", fromStr, toStr],
    queryFn: async () => {
      let query = supabase.from("vendor_payments").select("payment_date, payment_amount");
      if (fromStr) query = query.gte("payment_date", fromStr);
      if (toStr) query = query.lte("payment_date", toStr);
      const { data } = await query;

      const buckets: Record<string, number> = {};
      const start = dateFrom ? startOfMonth(dateFrom) : subMonths(new Date(), 5);
      const end = dateTo || new Date();
      let cursor = startOfMonth(start);
      while (cursor <= end) {
        buckets[format(cursor, "yyyy-MM")] = 0;
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
      data?.forEach((p) => {
        const key = format(new Date(p.payment_date), "yyyy-MM");
        if (key in buckets) buckets[key] += Number(p.payment_amount);
      });
      return Object.entries(buckets).map(([month, amount]) => ({
        month: format(new Date(month + "-01"), "MMM yy"), amount,
      }));
    },
  });

  const { data: writeOffStats } = useQuery({
    queryKey: ["report-writeoff-stats"],
    queryFn: async () => {
      const { data } = await supabase.from("asset_write_off").select("reason");
      const counts: Record<string, number> = {};
      data?.forEach((w) => { const r = w.reason || "Unknown"; counts[r] = (counts[r] || 0) + 1; });
      return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },
  });

  const { data: employeeAssignments } = useQuery({
    queryKey: ["report-employee-assignments"],
    queryFn: async () => {
      const { count } = await supabase.from("employee_assets").select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: summaryStats } = useQuery({
    queryKey: ["report-summary"],
    queryFn: async () => {
      const [assets, pos, payments, writeOffs] = await Promise.all([
        supabase.from("assets").select("*", { count: "exact", head: true }),
        supabase.from("purchase_orders").select("*", { count: "exact", head: true }),
        supabase.from("vendor_payments").select("payment_amount"),
        supabase.from("asset_write_off").select("*", { count: "exact", head: true }),
      ]);
      return {
        assets: assets.count || 0,
        pos: pos.count || 0,
        payments: payments.data?.reduce((s, p) => s + Number(p.payment_amount), 0) || 0,
        writeOffs: writeOffs.count || 0,
      };
    },
  });

  const handleExportPdf = () => {
    generateReportPdf({
      summaryStats, employeeAssignments, assetsByStatus, assetsByType,
      poTrend, paymentTrend, writeOffStats,
      dateRange: { from: dateFrom, to: dateTo },
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Reports</h1>
          <p className="text-muted-foreground">
            Asset management metrics — {dateFrom && dateTo ? `${format(dateFrom, "MMM yyyy")} to ${format(dateTo, "MMM yyyy")}` : format(new Date(), "MMMM yyyy")}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap print:hidden">
          {/* Date From */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("w-[150px] justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateFrom ? format(dateFrom, "MMM yyyy") : "From"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus className="p-3 pointer-events-auto" />
            </PopoverContent>
          </Popover>
          {/* Date To */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn("w-[150px] justify-start text-left font-normal", !dateTo && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateTo ? format(dateTo, "MMM yyyy") : "To"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus className="p-3 pointer-events-auto" />
            </PopoverContent>
          </Popover>
          <Button onClick={handleExportPdf} variant="outline">
            <Download className="mr-2 h-4 w-4" /> Export PDF
          </Button>
          <Button asChild variant="outline">
            <a href="/reports/warranty">Warranty Reports</a>
          </Button>
          <Button onClick={() => window.print()} variant="outline">
            Print
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: "Total Assets", value: summaryStats?.assets ?? "—", icon: Package, color: "text-primary" },
          { label: "Purchase Orders", value: summaryStats?.pos ?? "—", icon: ShoppingCart, color: "text-primary" },
          { label: "Total Payments", value: summaryStats ? `₹${summaryStats.payments.toLocaleString()}` : "—", icon: CreditCard, color: "text-green-600" },
          { label: "Write-Offs", value: summaryStats?.writeOffs ?? "—", icon: FileWarning, color: "text-destructive" },
          { label: "Assigned Assets", value: employeeAssignments ?? "—", icon: Users, color: "text-primary" },
          { label: "Asset Types", value: assetsByType?.length ?? "—", icon: AlertTriangle, color: "text-amber-500" },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <kpi.icon className={`h-4 w-4 ${kpi.color}`} />
              <span className="text-xs text-muted-foreground font-medium">{kpi.label}</span>
            </div>
            <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
          </Card>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Assets by Status</h3>
          {assetsByStatus && assetsByStatus.length > 0 ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={assetsByStatus} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={4} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                    {assetsByStatus.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No asset data</p>}
        </Card>

        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Assets by Type</h3>
          {assetsByType && assetsByType.length > 0 ? (
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={assetsByType} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={4} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                    {assetsByType.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No type data</p>}
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Purchase Orders Trend</h3>
          {poTrend && poTrend.length > 0 ? (
            <ChartContainer config={poChartConfig} className="h-[250px] w-full">
              <BarChart data={poTrend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={30} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No PO data</p>}
        </Card>

        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Payment Trend</h3>
          {paymentTrend && paymentTrend.length > 0 ? (
            <ChartContainer config={paymentChartConfig} className="h-[250px] w-full">
              <AreaChart data={paymentTrend} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="fillPayment" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={50} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area type="monotone" dataKey="amount" stroke="hsl(142, 76%, 36%)" fill="url(#fillPayment)" strokeWidth={2} />
              </AreaChart>
            </ChartContainer>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No payment data</p>}
        </Card>
      </div>

      {/* Write-Off Reasons */}
      <Card className="p-6">
        <h3 className="text-lg font-semibold mb-4">Write-Off Reasons Breakdown</h3>
        {writeOffStats && writeOffStats.length > 0 ? (
          <ChartContainer config={{ reason: { label: "Reason", color: "hsl(var(--destructive))" } }} className="h-[250px] w-full">
            <BarChart data={writeOffStats} layout="vertical" margin={{ top: 5, right: 20, left: 120, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={110} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="value" fill="hsl(var(--destructive))" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ChartContainer>
        ) : <p className="text-sm text-muted-foreground text-center py-12">No write-off data</p>}
      </Card>

      <AppleCoverageReport />
    </div>
  );
}
