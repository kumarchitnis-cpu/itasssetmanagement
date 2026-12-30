import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  generateWarrantyReportPdf,
  exportWarrantyExcel,
  exportWarrantyCsv,
  type WarrantyReportAsset,
} from "@/lib/warrantyReportPdf";
import { Download, FileSpreadsheet, FileText, ShieldCheck } from "lucide-react";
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

export default function WarrantyReports() {
  const [manufacturer, setManufacturer] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: assets = [] } = useQuery({
    queryKey: ["warranty-report-assets"],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select(
          "id, make, model, serial_number, warranty_start, warranty_end, warranty_status, warranty_lookup_status, support_level, status",
        );
      return (data || []) as any[];
    },
  });

  const manufacturers = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => a.make && set.add(a.make.trim()));
    return Array.from(set).sort();
  }, [assets]);

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      if (manufacturer !== "all" && (a.make || "").trim() !== manufacturer) return false;
      if (statusFilter !== "all" && a.warranty_status !== statusFilter) return false;
      return true;
    });
  }, [assets, manufacturer, statusFilter]);

  const today = new Date();
  const buckets = useMemo(() => {
    let active = 0,
      expiring30 = 0,
      expiring90 = 0,
      expired = 0,
      unknown = 0;
    for (const a of filtered) {
      if (!a.warranty_end) {
        unknown++;
        continue;
      }
      const days = differenceInDays(parseISO(a.warranty_end), today);
      if (days < 0) expired++;
      else if (days <= 30) expiring30++;
      else if (days <= 90) expiring90++;
      else active++;
    }
    return { active, expiring30, expiring90, expired, unknown };
  }, [filtered]);

  const byMake = useMemo(() => {
    const m: Record<string, number> = {};
    filtered.forEach((a) => {
      const k = (a.make || "Unknown").trim() || "Unknown";
      m[k] = (m[k] || 0) + 1;
    });
    return Object.entries(m)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  const forecast = useMemo(() => {
    const months: Record<string, number> = {};
    for (let i = 0; i < 12; i++) {
      const k = format(addMonths(startOfMonth(today), i), "yyyy-MM");
      months[k] = 0;
    }
    filtered.forEach((a) => {
      if (!a.warranty_end) return;
      const k = format(startOfMonth(parseISO(a.warranty_end)), "yyyy-MM");
      if (k in months) months[k]++;
    });
    return Object.entries(months).map(([k, count]) => ({
      month: format(parseISO(k + "-01"), "MMM yy"),
      count,
    }));
  }, [filtered]);

  const lifecycle = useMemo(() => {
    const m: Record<string, number> = { "<1yr": 0, "1-3yr": 0, "3-5yr": 0, "5yr+": 0, Unknown: 0 };
    filtered.forEach((a) => {
      if (!a.warranty_start) {
        m.Unknown++;
        return;
      }
      const years = differenceInDays(today, parseISO(a.warranty_start)) / 365;
      if (years < 1) m["<1yr"]++;
      else if (years < 3) m["1-3yr"]++;
      else if (years < 5) m["3-5yr"]++;
      else m["5yr+"]++;
    });
    return Object.entries(m).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const reportPayload = (title: string): WarrantyReportAsset[] =>
    filtered.map((a) => ({
      make: a.make || "",
      model: a.model || "",
      serial_number: a.serial_number || "",
      warranty_start: a.warranty_start,
      warranty_end: a.warranty_end,
      warranty_status: a.warranty_status,
      warranty_lookup_status: a.warranty_lookup_status,
      support_level: a.support_level,
      status: a.status,
    }));

  const exportPdf = (title: string, kpis: { label: string; value: string | number }[]) =>
    generateWarrantyReportPdf({
      title,
      subtitle: `Filters: Manufacturer=${manufacturer}, Status=${statusFilter}`,
      kpis,
      rows: reportPayload(title),
      filters: { Manufacturer: manufacturer, Status: statusFilter },
    });

  const complianceKpis = [
    { label: "Total", value: filtered.length },
    { label: "Active", value: buckets.active },
    { label: "Expiring ≤30d", value: buckets.expiring30 },
    { label: "Expired", value: buckets.expired },
    { label: "Unknown", value: buckets.unknown },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-primary" />
            Warranty Reports
          </h1>
          <p className="text-muted-foreground">Compliance, forecast, coverage and lifecycle</p>
        </div>
      </div>

      <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs">Manufacturer</Label>
          <Select value={manufacturer} onValueChange={setManufacturer}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              {manufacturers.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Warranty Status</Label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Expired">Expired</SelectItem>
              <SelectItem value="Not Found">Not Found</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end">
          <Badge variant="outline" className="text-sm">
            {filtered.length} asset{filtered.length === 1 ? "" : "s"} in scope
          </Badge>
        </div>
      </Card>

      <Tabs defaultValue="compliance" className="w-full">
        <TabsList className="grid w-full grid-cols-4 max-w-3xl">
          <TabsTrigger value="compliance">Compliance</TabsTrigger>
          <TabsTrigger value="forecast">Expiration Forecast</TabsTrigger>
          <TabsTrigger value="coverage">Coverage by Manufacturer</TabsTrigger>
          <TabsTrigger value="lifecycle">Lifecycle</TabsTrigger>
        </TabsList>

        <TabsContent value="compliance" className="space-y-4 mt-4">
          <KpiGrid kpis={complianceKpis} />
          <ExportRow
            title="Warranty Compliance"
            onPdf={() => exportPdf("Warranty Compliance Report", complianceKpis)}
            rows={reportPayload("Warranty Compliance")}
            filename="warranty_compliance"
          />
          <AssetTable rows={filtered} />
        </TabsContent>

        <TabsContent value="forecast" className="space-y-4 mt-4">
          <Card className="p-5">
            <h3 className="text-sm font-semibold mb-3">Expirations — next 12 months</h3>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={forecast} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <ExportRow
            title="Expiration Forecast"
            onPdf={() =>
              exportPdf(
                "Warranty Expiration Forecast",
                forecast.map((f) => ({ label: f.month, value: f.count })),
              )
            }
            rows={reportPayload("Forecast")}
            filename="warranty_forecast"
          />
        </TabsContent>

        <TabsContent value="coverage" className="space-y-4 mt-4">
          <Card className="p-5">
            <h3 className="text-sm font-semibold mb-3">Assets by Manufacturer</h3>
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byMake} cx="50%" cy="50%" innerRadius={70} outerRadius={120} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                    {byMake.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <ExportRow
            title="Coverage by Manufacturer"
            onPdf={() =>
              exportPdf(
                "Coverage by Manufacturer",
                byMake.slice(0, 5).map((m) => ({ label: m.name, value: m.value })),
              )
            }
            rows={reportPayload("Coverage")}
            filename="warranty_coverage"
          />
        </TabsContent>

        <TabsContent value="lifecycle" className="space-y-4 mt-4">
          <Card className="p-5">
            <h3 className="text-sm font-semibold mb-3">Asset Lifecycle Distribution (by warranty start)</h3>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lifecycle} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="hsl(199, 89%, 48%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <ExportRow
            title="Asset Lifecycle"
            onPdf={() =>
              exportPdf(
                "Asset Lifecycle Report",
                lifecycle.map((l) => ({ label: l.name, value: l.value })),
              )
            }
            rows={reportPayload("Lifecycle")}
            filename="warranty_lifecycle"
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function KpiGrid({ kpis }: { kpis: { label: string; value: string | number }[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
      {kpis.map((k) => (
        <Card key={k.label} className="p-4">
          <p className="text-xs text-muted-foreground font-medium">{k.label}</p>
          <p className="text-2xl font-bold text-primary">{k.value}</p>
        </Card>
      ))}
    </div>
  );
}

function ExportRow({
  title,
  onPdf,
  rows,
  filename,
}: {
  title: string;
  onPdf: () => void;
  rows: WarrantyReportAsset[];
  filename: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 border border-border rounded-lg px-4 py-2.5">
      <p className="text-sm font-medium">{title}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={onPdf}>
          <FileText className="h-4 w-4 mr-1.5" /> PDF
        </Button>
        <Button size="sm" variant="outline" onClick={() => exportWarrantyExcel(filename, rows)}>
          <FileSpreadsheet className="h-4 w-4 mr-1.5" /> Excel
        </Button>
        <Button size="sm" variant="outline" onClick={() => exportWarrantyCsv(filename, rows)}>
          <Download className="h-4 w-4 mr-1.5" /> CSV
        </Button>
      </div>
    </div>
  );
}

function AssetTable({ rows }: { rows: any[] }) {
  return (
    <Card>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Make</TableHead>
              <TableHead>Model</TableHead>
              <TableHead>Serial</TableHead>
              <TableHead>End</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Coverage</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, 200).map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.make || "—"}</TableCell>
                <TableCell>{r.model || "—"}</TableCell>
                <TableCell className="font-mono text-xs">{r.serial_number || "—"}</TableCell>
                <TableCell>{r.warranty_end || "—"}</TableCell>
                <TableCell>
                  {r.warranty_status ? (
                    <Badge variant={r.warranty_status === "Active" ? "default" : "destructive"}>
                      {r.warranty_status}
                    </Badge>
                  ) : (
                    <Badge variant="outline">{r.warranty_lookup_status || "Pending"}</Badge>
                  )}
                </TableCell>
                <TableCell className="text-xs">{r.support_level || "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length > 200 && (
          <p className="text-xs text-muted-foreground text-center py-2">
            Showing first 200 rows — export full report for all {rows.length}
          </p>
        )}
      </div>
    </Card>
  );
}
