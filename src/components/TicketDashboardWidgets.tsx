import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Ticket, CheckCircle, AlertCircle, Building2 } from "lucide-react";
import { StatsCard } from "@/components/StatsCard";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, PieChart, Pie, Cell, AreaChart, Area } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format, subDays, eachDayOfInterval } from "date-fns";

const PIE_COLORS = ["hsl(var(--primary))", "hsl(var(--destructive))", "hsl(48, 96%, 53%)", "hsl(142, 71%, 45%)", "hsl(262, 83%, 58%)"];

const deptChartConfig = {
  count: { label: "Tickets", color: "hsl(var(--primary))" },
};

const typeChartConfig = {
  count: { label: "Requests", color: "hsl(var(--primary))" },
};

const PRIORITY_COLORS: Record<string, string> = {
  Low: "hsl(var(--muted-foreground))",
  Medium: "hsl(48, 96%, 53%)",
  High: "hsl(25, 95%, 53%)",
  Critical: "hsl(var(--destructive))",
};

const priorityChartConfig = {
  count: { label: "Tickets", color: "hsl(var(--primary))" },
};

const trendChartConfig = {
  open: { label: "Opened", color: "hsl(var(--destructive))" },
  closed: { label: "Closed", color: "hsl(142, 71%, 45%)" },
};

export function TicketDashboardWidgets() {
  const [trendDays, setTrendDays] = useState<number>(30);

  const { data: stats } = useQuery({
    queryKey: ["ticket-stats"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tickets").select("status, ticket_type, department, priority");
      if (error) throw error;
      const items = data || [];
      const open = items.filter((t: any) => t.status === "Open").length;
      const inProgress = items.filter((t: any) => t.status === "In Progress").length;
      const closed = items.filter((t: any) => t.status === "Closed").length;
      const allocationReqs = items.filter((t: any) => t.ticket_type === "Asset Allocation").length;

      // By department
      const deptMap: Record<string, number> = {};
      items.forEach((t: any) => {
        const dept = t.department || "Unassigned";
        deptMap[dept] = (deptMap[dept] || 0) + 1;
      });
      const byDepartment = Object.entries(deptMap)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

      // By type
      const typeMap: Record<string, number> = {};
      items.forEach((t: any) => {
        typeMap[t.ticket_type] = (typeMap[t.ticket_type] || 0) + 1;
      });
      const byType = Object.entries(typeMap).map(([name, count]) => ({ name, count }));

      // By priority (fixed order)
      const priorityOrder = ["Low", "Medium", "High", "Critical"];
      const priorityMap: Record<string, number> = {};
      priorityOrder.forEach((p) => (priorityMap[p] = 0));
      items.forEach((t: any) => {
        if (t.priority && priorityMap[t.priority] !== undefined) priorityMap[t.priority]++;
      });
      const byPriority = priorityOrder.map((name) => ({ name, count: priorityMap[name] }));

      return { open, inProgress, closed, allocationReqs, byDepartment, byType, byPriority };
    },
  });

  const { data: trendData } = useQuery({
    queryKey: ["ticket-trend", trendDays],
    queryFn: async () => {
      const since = subDays(new Date(), trendDays).toISOString();
      const { data, error } = await supabase
        .from("tickets")
        .select("status, created_at, updated_at")
        .gte("created_at", since);
      if (error) throw error;

      const days = eachDayOfInterval({ start: subDays(new Date(), trendDays - 1), end: new Date() });
      const buckets = days.map((day) => {
        const key = format(day, "yyyy-MM-dd");
        return { date: key, label: format(day, "MMM d"), open: 0, closed: 0 };
      });

      const bucketMap = new Map(buckets.map((b) => [b.date, b]));

      (data || []).forEach((t: any) => {
        const createdKey = format(new Date(t.created_at), "yyyy-MM-dd");
        const bucket = bucketMap.get(createdKey);
        if (bucket) bucket.open++;

        if (t.status === "Closed" && t.updated_at) {
          const closedKey = format(new Date(t.updated_at), "yyyy-MM-dd");
          const closedBucket = bucketMap.get(closedKey);
          if (closedBucket) closedBucket.closed++;
        }
      });

      return buckets;
    },
  });

  if (!stats) return null;

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Ticket Overview</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard title="Open Tickets" value={stats.open} icon={AlertCircle} />
        <StatsCard title="In Progress" value={stats.inProgress} icon={Ticket} />
        <StatsCard title="Closed Tickets" value={stats.closed} icon={CheckCircle} />
        <StatsCard title="Asset Allocation Requests" value={stats.allocationReqs} icon={Building2} />
      </div>

      {/* Ticket Trend Chart */}
      {trendData && trendData.length > 0 && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-semibold">Ticket Trend</h3>
              <p className="text-sm text-muted-foreground">Opened vs closed tickets over the last {trendDays} days</p>
            </div>
            <Select value={String(trendDays)} onValueChange={(v) => setTrendDays(Number(v))}>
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
          <ChartContainer config={trendChartConfig} className="h-[250px] w-full">
            <AreaChart data={trendData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fillOpened" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--destructive))" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(var(--destructive))" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="fillClosed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(142, 71%, 45%)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(142, 71%, 45%)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={30} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area type="monotone" dataKey="open" stroke="hsl(var(--destructive))" fill="url(#fillOpened)" strokeWidth={2} />
              <Area type="monotone" dataKey="closed" stroke="hsl(142, 71%, 45%)" fill="url(#fillClosed)" strokeWidth={2} />
            </AreaChart>
          </ChartContainer>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Tickets by Priority */}
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-4">Tickets by Priority</h3>
          <ChartContainer config={priorityChartConfig} className="h-[250px] w-full">
            <BarChart data={stats.byPriority} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={30} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {stats.byPriority.map((entry: any, i: number) => (
                  <Cell key={i} fill={PRIORITY_COLORS[entry.name] || "hsl(var(--primary))"} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        </Card>

        {/* Tickets by Department */}
        {stats.byDepartment.length > 0 && (
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">Tickets by Department</h3>
            <ChartContainer config={deptChartConfig} className="h-[250px] w-full">
              <BarChart data={stats.byDepartment} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={30} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </Card>
        )}

        {/* Tickets by Type */}
        {stats.byType.length > 0 && (
          <Card className="p-6">
            <h3 className="text-lg font-semibold mb-4">Tickets by Type</h3>
            <ChartContainer config={typeChartConfig} className="h-[250px] w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent />} />
                <Pie
                  data={stats.byType}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  label={({ name, count }) => `${name}: ${count}`}
                >
                  {stats.byType.map((_: any, i: number) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
          </Card>
        )}
      </div>
    </div>
  );
}
