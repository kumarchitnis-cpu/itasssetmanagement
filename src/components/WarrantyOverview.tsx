import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { ShieldCheck, ShieldAlert, ShieldQuestion, Clock, Package, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { addMonths, differenceInDays, format, parseISO, startOfMonth } from "date-fns";

const COLORS = [
  "hsl(var(--primary))",
  "hsl(199, 89%, 48%)",
  "hsl(142, 76%, 36%)",
  "hsl(45, 93%, 47%)",
  "hsl(262, 83%, 58%)",
  "hsl(var(--destructive))",
  "hsl(220, 9%, 46%)",
];

type Asset = {
  id: string;
  make: string | null;
  model: string | null;
  serial_number: string | null;
  warranty_end: string | null;
  warranty_status: string | null;
  warranty_lookup_status: string | null;
};

export function WarrantyOverview({ assets }: { assets: Asset[] }) {
  const stats = useMemo(() => {
    const today = new Date();
    let active = 0,
      expiring = 0,
      expired = 0,
      unknown = 0;
    const byMake: Record<string, number> = {};
    const byMonth: Record<string, number> = {};
    const expiringSoon: { asset: Asset; days: number }[] = [];

    for (let m = 0; m < 12; m++) {
      const key = format(addMonths(startOfMonth(today), m), "yyyy-MM");
      byMonth[key] = 0;
    }

    for (const a of assets) {
      const make = (a.make || "Unknown").trim() || "Unknown";
      byMake[make] = (byMake[make] || 0) + 1;

      if (!a.warranty_end || !a.warranty_lookup_status || a.warranty_lookup_status === "fetching") {
        unknown++;
        continue;
      }
      const end = parseISO(a.warranty_end);
      const days = differenceInDays(end, today);
      if (days < 0) {
        expired++;
      } else if (days <= 90) {
        expiring++;
        expiringSoon.push({ asset: a, days });
        const k = format(startOfMonth(end), "yyyy-MM");
        if (k in byMonth) byMonth[k]++;
      } else {
        active++;
        const k = format(startOfMonth(end), "yyyy-MM");
        if (k in byMonth) byMonth[k]++;
      }
    }

    expiringSoon.sort((a, b) => a.days - b.days);

    return {
      total: assets.length,
      active,
      expiring,
      expired,
      unknown,
      makeData: Object.entries(byMake)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 7),
      monthData: Object.entries(byMonth).map(([k, count]) => ({
        month: format(parseISO(k + "-01"), "MMM yy"),
        count,
      })),
      expiringSoon: expiringSoon.slice(0, 10),
      criticalCount: expiringSoon.filter((x) => x.days <= 30).length,
    };
  }, [assets]);

  const kpis = [
    { label: "Total Assets", value: stats.total, icon: Package, tone: "text-primary" },
    { label: "Active Warranty", value: stats.active, icon: ShieldCheck, tone: "text-emerald-600" },
    { label: "Expiring ≤90d", value: stats.expiring, icon: Clock, tone: "text-amber-600" },
    { label: "Expired", value: stats.expired, icon: ShieldAlert, tone: "text-destructive" },
    { label: "Unknown", value: stats.unknown, icon: ShieldQuestion, tone: "text-muted-foreground" },
  ];

  return (
    <div className="space-y-4">
      {stats.criticalCount > 0 && (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <AlertTitle>Warranties expiring soon</AlertTitle>
          <AlertDescription>
            {stats.criticalCount} asset{stats.criticalCount > 1 ? "s" : ""} expire within 30 days. Plan renewals or replacement now.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <k.icon className={`h-4 w-4 ${k.tone}`} />
              <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
            </div>
            <p className={`text-2xl font-bold ${k.tone}`}>{k.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-1">
          <h3 className="text-sm font-semibold mb-3">Coverage by Manufacturer</h3>
          {stats.makeData.length > 0 ? (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={stats.makeData} cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={3} dataKey="value">
                    {stats.makeData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-12">No data</p>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold mb-3">Expirations — next 12 months</h3>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.monthData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={28} />
                <Tooltip />
                <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {stats.expiringSoon.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Expiring Soon</h3>
          <div className="divide-y divide-border">
            {stats.expiringSoon.map(({ asset, days }) => (
              <Link
                to={`/assets/${asset.id}`}
                key={asset.id}
                className="flex items-center justify-between py-2 hover:bg-muted/40 px-2 -mx-2 rounded"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {asset.make || "—"} {asset.model || ""}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono truncate">{asset.serial_number}</p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    days <= 30
                      ? "border-destructive/40 text-destructive"
                      : days <= 60
                        ? "border-amber-500/40 text-amber-600"
                        : "border-border"
                  }
                >
                  {days}d • {asset.warranty_end}
                </Badge>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
