import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { StatsCard } from "@/components/StatsCard";
import { Package, ShoppingCart, CreditCard, AlertTriangle, FileEdit, CheckCircle, CheckCheck, Trash2, RotateCcw, Trash, Upload, Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { format, subDays, startOfDay } from "date-fns";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid } from "recharts";
import { TicketDashboardWidgets } from "@/components/TicketDashboardWidgets";
import { useBranding } from "@/hooks/useBranding";

const activityChartConfig = {
  delete: { label: "Delete", color: "hsl(var(--destructive))" },
  restore: { label: "Restore", color: "hsl(var(--primary))" },
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { appName } = useBranding();
  const [chartDays, setChartDays] = useState<number>(30);

  const { data: assets } = useQuery({
    queryKey: ["assets-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("assets")
        .select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: activeAssets } = useQuery({
    queryKey: ["active-assets-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("assets")
        .select("*", { count: "exact", head: true })
        .eq("status", "Active");
      return count || 0;
    },
  });

  const { data: purchaseOrders } = useQuery({
    queryKey: ["po-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("purchase_orders")
        .select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: payments } = useQuery({
    queryKey: ["payments-sum"],
    queryFn: async () => {
      const { data } = await supabase
        .from("vendor_payments")
        .select("payment_amount");
      const total = data?.reduce((sum, payment) => sum + Number(payment.payment_amount), 0) || 0;
      return total;
    },
  });

  const { data: recentAssets } = useQuery({
    queryKey: ["recent-assets"],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("*, invoices(invoice_number)")
        .order("created_at", { ascending: false })
        .limit(5);
      return data || [];
    },
  });

  const { data: deletedCount } = useQuery({
    queryKey: ["deleted-items-count"],
    queryFn: async () => {
      const { count } = await supabase
        .from("deleted_items")
        .select("*", { count: "exact", head: true });
      return count || 0;
    },
  });

  const { data: posByStatus } = useQuery({
    queryKey: ["pos-by-status"],
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_orders")
        .select("status");
      const counts = { draft: 0, approved: 0, completed: 0 };
      data?.forEach((po) => {
        if (po.status in counts) counts[po.status as keyof typeof counts]++;
      });
      return counts;
    },
  });

  const { data: recentActivity } = useQuery({
    queryKey: ["recent-activity"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch last 30 days of audit logs for the chart
  const { data: activityChartData } = useQuery({
    queryKey: ["activity-chart", chartDays],
    queryFn: async () => {
      const since = subDays(new Date(), chartDays).toISOString();
      const { data, error } = await supabase
        .from("audit_logs")
        .select("action, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: true });
      if (error) throw error;

      // Bucket by day
      const buckets: Record<string, { delete: number; restore: number }> = {};
      for (let i = chartDays - 1; i >= 0; i--) {
        const key = format(subDays(new Date(), i), "yyyy-MM-dd");
        buckets[key] = { delete: 0, restore: 0 };
      }
      (data || []).forEach((log: any) => {
        const key = format(new Date(log.created_at), "yyyy-MM-dd");
        if (!buckets[key]) return;
        if (log.action === "DELETE" || log.action === "PERMANENT_DELETE") {
          buckets[key].delete++;
        } else if (log.action === "RESTORE") {
          buckets[key].restore++;
        }
      });
      return Object.entries(buckets).map(([date, counts]) => ({
        date,
        label: format(new Date(date), "MMM d"),
        ...counts,
      }));
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-foreground">{appName} Dashboard</h1>
        <p className="text-muted-foreground">{appName} Overview</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <StatsCard title="Total Assets" value={assets || 0} icon={Package} />
        <StatsCard title="Active Assets" value={activeAssets || 0} icon={AlertTriangle} />
        <StatsCard title="Purchase Orders" value={purchaseOrders || 0} icon={ShoppingCart} />
        <StatsCard title="Total Payments" value={`₹${(payments || 0).toLocaleString()}`} icon={CreditCard} />
        <div className="cursor-pointer" onClick={() => navigate("/deleted")}>
          <StatsCard title="Deleted Items" value={deletedCount || 0} icon={Trash2} />
        </div>
      </div>

      {/* PO Status Breakdown */}
      <div>
        <h2 className="text-xl font-semibold mb-4">Purchase Orders by Status</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { status: "draft", label: "Draft", icon: FileEdit, color: "text-muted-foreground", bg: "bg-muted/50" },
            { status: "approved", label: "Approved", icon: CheckCircle, color: "text-primary", bg: "bg-primary/10" },
            { status: "completed", label: "Completed", icon: CheckCheck, color: "text-green-600", bg: "bg-green-50 dark:bg-green-950/30" },
          ].map(({ status, label, icon: Icon, color, bg }) => (
            <Card
              key={status}
              className={`p-5 cursor-pointer hover:shadow-md transition-shadow ${bg}`}
              onClick={() => navigate(`/purchase-orders?status=${status}`)}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{label}</p>
                  <p className={`text-3xl font-bold mt-1 ${color}`}>
                    {posByStatus?.[status as keyof typeof posByStatus] ?? 0}
                  </p>
                </div>
                <Icon className={`h-8 w-8 ${color} opacity-70`} />
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Ticket Widgets */}
      <TicketDashboardWidgets />

      {/* Activity Trend Chart */}
      {activityChartData && activityChartData.length > 0 && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold">Activity Trend</h2>
              <p className="text-sm text-muted-foreground">Delete & restore activity over the last {chartDays} days</p>
            </div>
            <Select value={String(chartDays)} onValueChange={(v) => setChartDays(Number(v))}>
              <SelectTrigger className="w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="14">Last 14 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <ChartContainer config={activityChartConfig} className="h-[250px] w-full">
            <AreaChart data={activityChartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fillDelete" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--destructive))" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(var(--destructive))" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="fillRestore" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={30} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area type="monotone" dataKey="delete" stroke="hsl(var(--destructive))" fill="url(#fillDelete)" strokeWidth={2} />
              <Area type="monotone" dataKey="restore" stroke="hsl(var(--primary))" fill="url(#fillRestore)" strokeWidth={2} />
            </AreaChart>
          </ChartContainer>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">Recent Assets</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-border">
              <tr className="text-left">
                <th className="pb-3 text-sm font-medium text-muted-foreground">Make</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Model</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Serial Number</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recentAssets?.map((asset) => (
                <tr key={asset.id} className="hover:bg-muted/50">
                  <td className="py-3 text-sm">{asset.make || "N/A"}</td>
                  <td className="py-3 text-sm">{asset.model || "N/A"}</td>
                  <td className="py-3 text-sm font-mono">{asset.serial_number || "N/A"}</td>
                  <td className="py-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      asset.status === "Active" ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"
                    }`}>
                      {asset.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Recent Activity Feed */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold">Recent Activity</h2>
          </div>
          <button
            onClick={() => navigate("/audit-logs")}
            className="text-sm text-primary hover:underline"
          >
            View all
          </button>
        </div>
        {recentActivity && recentActivity.length > 0 ? (
          <div className="space-y-3">
            {recentActivity.map((log: any) => {
              const ActionIcon = log.action === "DELETE" ? Trash : log.action === "RESTORE" ? RotateCcw : log.action === "PERMANENT_DELETE" ? Trash2 : Upload;
              const actionColor = log.action === "DELETE" || log.action === "PERMANENT_DELETE" ? "text-destructive" : log.action === "RESTORE" ? "text-primary" : "text-muted-foreground";
              const TABLE_LABELS: Record<string, string> = {
                purchase_orders: "Purchase Order", vendors: "Vendor", invoices: "Invoice",
                assets: "Asset", grn: "GRN", prn: "PRN", vendor_payments: "Payment",
                asset_write_off: "Write-Off", employee_assets: "Employee Asset",
              };
              return (
                <div key={log.id} className="flex items-center gap-3 py-2 border-b border-border last:border-0">
                  <div className={`p-1.5 rounded-full bg-muted ${actionColor}`}>
                    <ActionIcon className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {log.action.replace(/_/g, " ")}
                      {log.table_name && (
                        <span className="text-muted-foreground font-normal"> — {TABLE_LABELS[log.table_name] || log.table_name}</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono truncate">{log.record_id || "—"}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {log.created_at ? format(new Date(log.created_at), "MMM d, h:mm a") : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4">No recent activity</p>
        )}
      </Card>
    </div>
  );
}
