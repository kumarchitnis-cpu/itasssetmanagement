import { useMemo, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PieChart, Pie, Cell, Legend, ResponsiveContainer, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import { format } from "date-fns";
import { Apple, CalendarIcon, ShieldCheck, ShieldOff, ShieldQuestion, Download, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const STATUS_COLORS: Record<string, string> = {
  Active: "hsl(142, 76%, 36%)",
  Expired: "hsl(var(--destructive))",
  "Not Found": "hsl(45, 93%, 47%)",
  Unverified: "hsl(215, 16%, 47%)",
};

type StatusKey = "Active" | "Expired" | "Not Found" | "Unverified";

type AssetRow = {
  id: string;
  serial_number: string | null;
  make: string | null;
  model: string | null;
  warranty_status: string | null;
  warranty_start: string | null;
  warranty_end: string | null;
  support_level: string | null;
  apple_coverage_verified: boolean | null;
  apple_coverage_verified_at: string | null;
  apple_coverage_notes: string | null;
  created_at: string;
  invoices: {
    invoice_date: string | null;
    vendor_name: string | null;
    purchase_orders: {
      vendors: { id: string; vendor_name: string | null } | null;
    } | null;
  } | null;
};

function normalizeStatus(s: string | null | undefined): StatusKey {
  if (!s) return "Unverified";
  const v = s.toLowerCase();
  if (v.includes("active")) return "Active";
  if (v.includes("expire")) return "Expired";
  if (v.includes("not")) return "Not Found";
  return "Unverified";
}

function hasAppleCarePlus(support: string | null) {
  return !!support && /applecare\s*\+/i.test(support);
}

function vendorOf(a: AssetRow) {
  return (
    a.invoices?.purchase_orders?.vendors?.vendor_name ||
    a.invoices?.vendor_name ||
    "Unknown"
  );
}

function effectiveStatus(a: AssetRow): StatusKey {
  return a.apple_coverage_verified ? normalizeStatus(a.warranty_status) : "Unverified";
}

type DrillFilter =
  | { kind: "status"; value: StatusKey }
  | { kind: "applecare"; value: "AppleCare+" | "Standard / None" }
  | { kind: "vendor"; value: string };

function drillLabel(f: DrillFilter) {
  if (f.kind === "status") return `Coverage status: ${f.value}`;
  if (f.kind === "applecare") return `Coverage type: ${f.value}`;
  return `Vendor: ${f.value}`;
}

function matchesDrill(a: AssetRow, f: DrillFilter) {
  if (f.kind === "status") return effectiveStatus(a) === f.value;
  if (f.kind === "applecare")
    return f.value === "AppleCare+" ? hasAppleCarePlus(a.support_level) : !hasAppleCarePlus(a.support_level);
  return vendorOf(a) === f.value;
}

function toCsv(rows: AssetRow[]) {
  const header = [
    "Serial", "Make", "Model", "Vendor",
    "Invoice Date", "Warranty Start", "Warranty End",
    "Coverage Status", "AppleCare+", "Support Level",
    "Verified On Apple", "Verified At", "Notes",
  ];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = rows.map((a) => [
    a.serial_number || "",
    a.make || "",
    a.model || "",
    vendorOf(a),
    a.invoices?.invoice_date || "",
    a.warranty_start || "",
    a.warranty_end || "",
    effectiveStatus(a),
    hasAppleCarePlus(a.support_level) ? "Yes" : "No",
    a.support_level || "",
    a.apple_coverage_verified ? "Yes" : "No",
    a.apple_coverage_verified_at ? format(new Date(a.apple_coverage_verified_at), "yyyy-MM-dd HH:mm") : "",
    a.apple_coverage_notes || "",
  ].map(esc).join(","));
  return [header.join(","), ...body].join("\n");
}

function download(filename: string, mime: string, content: string | Blob) {
  const blob = typeof content === "string" ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AppleCoverageReport() {
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [vendor, setVendor] = useState<string>("all");
  const [drill, setDrill] = useState<DrillFilter | null>(null);
  const [includeWatermark, setIncludeWatermark] = useState(true);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);

  const { data: assets, isLoading } = useQuery({
    queryKey: ["apple-coverage-report"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("assets")
        .select(`
          id, serial_number, make, model,
          warranty_status, warranty_start, warranty_end, support_level,
          apple_coverage_verified, apple_coverage_verified_at, apple_coverage_notes, created_at,
          invoices (
            invoice_date, vendor_name,
            purchase_orders ( vendors ( id, vendor_name ) )
          )
        `)
        .ilike("make", "%apple%");
      if (error) throw error;
      return (data || []) as unknown as AssetRow[];
    },
  });

  const filtered = useMemo(() => {
    if (!assets) return [];
    return assets.filter((a) => {
      const ref = a.invoices?.invoice_date
        ? new Date(a.invoices.invoice_date)
        : new Date(a.created_at);
      if (dateFrom && ref < dateFrom) return false;
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        if (ref > end) return false;
      }
      if (vendor !== "all" && vendorOf(a) !== vendor) return false;
      return true;
    });
  }, [assets, dateFrom, dateTo, vendor]);

  const drillRows = useMemo(
    () => (drill ? filtered.filter((a) => matchesDrill(a, drill)) : []),
    [filtered, drill],
  );

  const vendorOptions = useMemo(() => {
    const set = new Set<string>();
    assets?.forEach((a) => set.add(vendorOf(a)));
    return Array.from(set).sort();
  }, [assets]);

  const statusData = useMemo(() => {
    const counts: Record<StatusKey, number> = { Active: 0, Expired: 0, "Not Found": 0, Unverified: 0 };
    filtered.forEach((a) => { counts[effectiveStatus(a)]++; });
    return (Object.entries(counts) as [StatusKey, number][])
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const acData = useMemo(() => {
    let withAC = 0, withoutAC = 0;
    filtered.forEach((a) => { if (hasAppleCarePlus(a.support_level)) withAC++; else withoutAC++; });
    return [
      { name: "AppleCare+" as const, value: withAC },
      { name: "Standard / None" as const, value: withoutAC },
    ].filter((d) => d.value > 0);
  }, [filtered]);

  const vendorBreakdown = useMemo(() => {
    const map: Record<string, { vendor: string; Active: number; Expired: number; "Not Found": number; Unverified: number; AppleCarePlus: number; total: number }> = {};
    filtered.forEach((a) => {
      const v = vendorOf(a);
      if (!map[v]) map[v] = { vendor: v, Active: 0, Expired: 0, "Not Found": 0, Unverified: 0, AppleCarePlus: 0, total: 0 };
      map[v][effectiveStatus(a)]++;
      map[v].total++;
      if (hasAppleCarePlus(a.support_level)) map[v].AppleCarePlus++;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filtered]);

  const totals = {
    all: filtered.length,
    active: filtered.filter((a) => effectiveStatus(a) === "Active").length,
    expired: filtered.filter((a) => effectiveStatus(a) === "Expired").length,
    notFound: filtered.filter((a) => effectiveStatus(a) === "Not Found").length,
    unverified: filtered.filter((a) => effectiveStatus(a) === "Unverified").length,
    ac: filtered.filter((a) => hasAppleCarePlus(a.support_level)).length,
  };

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(`From: ${dateFrom ? format(dateFrom, "dd MMM yyyy") : "All time"}`);
    parts.push(`To: ${dateTo ? format(dateTo, "dd MMM yyyy") : "Present"}`);
    parts.push(`Vendor: ${vendor === "all" ? "All" : vendor}`);
    return parts.join("  |  ");
  }, [dateFrom, dateTo, vendor]);

  const fileStamp = format(new Date(), "yyyyMMdd-HHmm");

  const addWatermarkAndPageNumbers = useCallback((doc: jsPDF) => {
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const totalPages = doc.internal.pages.length - 1;

    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);

      if (includeWatermark) {
        doc.saveGraphicsState();
        doc.setGState(new (doc as any).GState({ opacity: 0.08 }));
        doc.setFontSize(48);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(30, 64, 175);
        const text = "CONFIDENTIAL";
        const textWidth = doc.getTextWidth(text);
        const centerX = pageWidth / 2;
        const centerY = pageHeight / 2;
        doc.text(text, centerX, centerY, {
          align: "center",
          angle: 45,
        });
        doc.restoreGraphicsState();
      }

      if (includePageNumbers) {
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(128, 128, 128);
        doc.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: "center" });
      }
    }
  }, [includeWatermark, includePageNumbers]);

  const exportCsv = () => {
    download(`apple-coverage-${fileStamp}.csv`, "text/csv;charset=utf-8", toCsv(filtered));
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 16;
    doc.setFontSize(16); doc.setFont("helvetica", "bold");
    doc.text("Apple Coverage Report", pageWidth / 2, y, { align: "center" });
    y += 6;
    doc.setFontSize(9); doc.setFont("helvetica", "normal");
    doc.text(filterSummary, pageWidth / 2, y, { align: "center" });
    y += 4;
    doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}`, pageWidth / 2, y, { align: "center" });
    y += 6;

    autoTable(doc, {
      startY: y,
      head: [["Metric", "Value"]],
      body: [
        ["Apple Assets", String(totals.all)],
        ["Active", String(totals.active)],
        ["Expired", String(totals.expired)],
        ["Not Found", String(totals.notFound)],
        ["Unverified", String(totals.unverified)],
        ["With AppleCare+", String(totals.ac)],
      ],
      theme: "grid", styles: { fontSize: 9 }, headStyles: { fillColor: [30, 64, 175] },
    });

    if (vendorBreakdown.length > 0) {
      autoTable(doc, {
        head: [["Vendor", "Total", "Active", "Expired", "Not Found", "Unverified", "AppleCare+"]],
        body: vendorBreakdown.map((r) => [r.vendor, r.total, r.Active, r.Expired, r["Not Found"], r.Unverified, r.AppleCarePlus]),
        theme: "striped", styles: { fontSize: 9 }, headStyles: { fillColor: [30, 64, 175] },
      });
    }

    autoTable(doc, {
      head: [["Serial", "Model", "Vendor", "Status", "AC+", "Warranty End"]],
      body: filtered.map((a) => [
        a.serial_number || "",
        a.model || "",
        vendorOf(a),
        effectiveStatus(a),
        hasAppleCarePlus(a.support_level) ? "Yes" : "No",
        a.warranty_end || "",
      ]),
      theme: "striped", styles: { fontSize: 8 }, headStyles: { fillColor: [30, 64, 175] },
    });

    doc.save(`apple-coverage-${fileStamp}.pdf`);
  };

  return (
    <Card className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Apple className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold">Apple Coverage Report</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className={cn("justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateFrom ? format(dateFrom, "PP") : "From date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus className={cn("p-3 pointer-events-auto")} />
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className={cn("justify-start text-left font-normal", !dateTo && "text-muted-foreground")}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateTo ? format(dateTo, "PP") : "To date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus className={cn("p-3 pointer-events-auto")} />
            </PopoverContent>
          </Popover>
          <Select value={vendor} onValueChange={setVendor}>
            <SelectTrigger className="w-[220px] h-9">
              <SelectValue placeholder="All vendors" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All vendors</SelectItem>
              {vendorOptions.map((v) => (
                <SelectItem key={v} value={v}>{v}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(dateFrom || dateTo || vendor !== "all") && (
            <Button variant="ghost" size="sm" onClick={() => { setDateFrom(undefined); setDateTo(undefined); setVendor("all"); }}>
              Reset
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" disabled={filtered.length === 0}>
                <Download className="h-4 w-4 mr-1" /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportCsv}>Export as CSV</DropdownMenuItem>
              <DropdownMenuItem onClick={exportPdf}>Export as PDF</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Tip: click a chart slice, bar, or vendor row to drill into the underlying assets.
      </p>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Apple Assets", value: totals.all, icon: Apple, color: "text-primary", drill: null as DrillFilter | null },
          { label: "Active", value: totals.active, icon: ShieldCheck, color: "text-green-600", drill: { kind: "status", value: "Active" } as DrillFilter },
          { label: "Expired", value: totals.expired, icon: ShieldOff, color: "text-destructive", drill: { kind: "status", value: "Expired" } as DrillFilter },
          { label: "Not Found", value: totals.notFound, icon: ShieldQuestion, color: "text-amber-500", drill: { kind: "status", value: "Not Found" } as DrillFilter },
          { label: "Unverified", value: totals.unverified, icon: ShieldQuestion, color: "text-muted-foreground", drill: { kind: "status", value: "Unverified" } as DrillFilter },
          { label: "AppleCare+", value: totals.ac, icon: ShieldCheck, color: "text-primary", drill: { kind: "applecare", value: "AppleCare+" } as DrillFilter },
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => k.drill && k.value > 0 && setDrill(k.drill)}
            disabled={!k.drill || k.value === 0}
            className="text-left rounded-md border p-3 transition hover:bg-accent hover:border-primary/40 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:border-border"
          >
            <div className="flex items-center gap-2 mb-1">
              <k.icon className={`h-4 w-4 ${k.color}`} />
              <span className="text-xs text-muted-foreground font-medium">{k.label}</span>
            </div>
            <p className={`text-xl font-bold ${k.color}`}>{k.value}</p>
          </button>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h4 className="text-sm font-semibold mb-2">Coverage status</h4>
          {statusData.length > 0 ? (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData} cx="50%" cy="50%" innerRadius={55} outerRadius={95}
                    paddingAngle={4} dataKey="value" cursor="pointer"
                    onClick={(d: any) => d?.name && setDrill({ kind: "status", value: d.name as StatusKey })}
                    label={({ name, value }) => `${name}: ${value}`}
                  >
                    {statusData.map((d, i) => <Cell key={i} fill={STATUS_COLORS[d.name] || "hsl(var(--muted))"} />)}
                  </Pie>
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No Apple assets in range</p>}
        </div>
        <div>
          <h4 className="text-sm font-semibold mb-2">AppleCare+ presence</h4>
          {acData.length > 0 ? (
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={acData} cx="50%" cy="50%" innerRadius={55} outerRadius={95}
                    paddingAngle={4} dataKey="value" cursor="pointer"
                    onClick={(d: any) => d?.name && setDrill({ kind: "applecare", value: d.name })}
                    label={({ name, value }) => `${name}: ${value}`}
                  >
                    <Cell fill="hsl(var(--primary))" />
                    <Cell fill="hsl(215, 16%, 47%)" />
                  </Pie>
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted-foreground text-center py-12">No coverage data</p>}
        </div>
      </div>

      {/* By vendor */}
      {vendorBreakdown.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold mb-2">By vendor</h4>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={vendorBreakdown} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
                onClick={(e: any) => {
                  const v = e?.activePayload?.[0]?.payload?.vendor;
                  if (v) setDrill({ kind: "vendor", value: v });
                }}
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="vendor" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={30} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Active" stackId="s" fill={STATUS_COLORS.Active} cursor="pointer" />
                <Bar dataKey="Expired" stackId="s" fill={STATUS_COLORS.Expired} cursor="pointer" />
                <Bar dataKey="Not Found" stackId="s" fill={STATUS_COLORS["Not Found"]} cursor="pointer" />
                <Bar dataKey="Unverified" stackId="s" fill={STATUS_COLORS.Unverified} cursor="pointer" />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 border rounded-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Active</TableHead>
                  <TableHead className="text-right">Expired</TableHead>
                  <TableHead className="text-right">Not Found</TableHead>
                  <TableHead className="text-right">Unverified</TableHead>
                  <TableHead className="text-right">AppleCare+</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vendorBreakdown.map((row) => (
                  <TableRow
                    key={row.vendor}
                    className="cursor-pointer hover:bg-accent"
                    onClick={() => setDrill({ kind: "vendor", value: row.vendor })}
                  >
                    <TableCell className="font-medium">{row.vendor}</TableCell>
                    <TableCell className="text-right">{row.total}</TableCell>
                    <TableCell className="text-right">
                      {row.Active > 0 ? <Badge variant="outline" className="border-green-600 text-green-700">{row.Active}</Badge> : 0}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.Expired > 0 ? <Badge variant="destructive">{row.Expired}</Badge> : 0}
                    </TableCell>
                    <TableCell className="text-right">
                      {row["Not Found"] > 0 ? <Badge variant="outline" className="border-amber-500 text-amber-600">{row["Not Found"]}</Badge> : 0}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{row.Unverified}</TableCell>
                    <TableCell className="text-right">
                      {row.AppleCarePlus > 0 ? <Badge>{row.AppleCarePlus}</Badge> : 0}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {isLoading && <p className="text-sm text-muted-foreground">Loading Apple assets…</p>}

      {/* Drill-down dialog */}
      <Dialog open={!!drill} onOpenChange={(o) => !o && setDrill(null)}>
        <DialogContent className="max-w-5xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Apple className="h-5 w-5" />
              {drill ? drillLabel(drill) : ""}
            </DialogTitle>
            <DialogDescription>
              {drillRows.length} asset{drillRows.length === 1 ? "" : "s"} · {filterSummary}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              size="sm" variant="outline"
              onClick={() =>
                download(
                  `apple-coverage-drilldown-${fileStamp}.csv`,
                  "text/csv;charset=utf-8",
                  toCsv(drillRows),
                )
              }
              disabled={drillRows.length === 0}
            >
              <Download className="h-3 w-3 mr-1" /> Export CSV
            </Button>
            <Button
              size="sm" variant="outline"
              onClick={() => {
                if (!drill) return;
                const doc = new jsPDF();
                const pageWidth = doc.internal.pageSize.getWidth();
                let y = 16;
                doc.setFontSize(16); doc.setFont("helvetica", "bold");
                doc.text("Apple Coverage — Drill-down", pageWidth / 2, y, { align: "center" });
                y += 6;
                doc.setFontSize(9); doc.setFont("helvetica", "normal");
                doc.text(drillLabel(drill), pageWidth / 2, y, { align: "center" });
                y += 4;
                doc.text(filterSummary, pageWidth / 2, y, { align: "center" });
                y += 4;
                doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}  ·  ${drillRows.length} asset${drillRows.length === 1 ? "" : "s"}`, pageWidth / 2, y, { align: "center" });
                y += 6;
                autoTable(doc, {
                  startY: y,
                  head: [["Serial", "Model", "Vendor", "Status", "AC+", "Warranty End", "Verified"]],
                  body: drillRows.map((a) => [
                    a.serial_number || "",
                    a.model || "",
                    vendorOf(a),
                    effectiveStatus(a),
                    hasAppleCarePlus(a.support_level) ? "Yes" : "No",
                    a.warranty_end || "",
                    a.apple_coverage_verified_at ? format(new Date(a.apple_coverage_verified_at), "yyyy-MM-dd") : "",
                  ]),
                  theme: "striped", styles: { fontSize: 8 }, headStyles: { fillColor: [30, 64, 175] },
                });
                addWatermarkAndPageNumbers(doc);
                const slug = drill.kind === "vendor"
                  ? drill.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
                  : drill.kind === "status"
                    ? `status-${drill.value.toLowerCase().replace(/\s+/g, "-")}`
                    : `applecare-${drill.value === "AppleCare+" ? "plus" : "standard"}`;
                doc.save(`apple-coverage-${slug}-${fileStamp}.pdf`);
              }}
              disabled={drillRows.length === 0}
            >
              <Download className="h-3 w-3 mr-1" /> Export PDF
            </Button>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground -mt-1">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWatermark}
                onChange={(e) => setIncludeWatermark(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-muted-foreground/30 text-primary focus:ring-primary"
              />
              Watermark
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includePageNumbers}
                onChange={(e) => setIncludePageNumbers(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-muted-foreground/30 text-primary focus:ring-primary"
              />
              Page numbers
            </label>
          </div>
          <div className="border rounded-md overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-background">
                <TableRow>
                  <TableHead>Serial</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>AppleCare+</TableHead>
                  <TableHead>Warranty End</TableHead>
                  <TableHead>Verified</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {drillRows.map((a) => {
                  const s = effectiveStatus(a);
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-xs">{a.serial_number || "—"}</TableCell>
                      <TableCell>{a.model || "—"}</TableCell>
                      <TableCell>{vendorOf(a)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={s === "Expired" ? "destructive" : "outline"}
                          className={cn(
                            s === "Active" && "border-green-600 text-green-700",
                            s === "Not Found" && "border-amber-500 text-amber-600",
                            s === "Unverified" && "text-muted-foreground",
                          )}
                        >
                          {s}
                        </Badge>
                      </TableCell>
                      <TableCell>{hasAppleCarePlus(a.support_level) ? <Badge>Yes</Badge> : <span className="text-muted-foreground">No</span>}</TableCell>
                      <TableCell>{a.warranty_end ? format(new Date(a.warranty_end), "dd MMM yyyy") : "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {a.apple_coverage_verified_at ? format(new Date(a.apple_coverage_verified_at), "dd MMM yyyy") : "—"}
                      </TableCell>
                      <TableCell>
                        <Link to={`/assets/${a.id}`} className="text-primary hover:underline" onClick={() => setDrill(null)}>
                          <ExternalLink className="h-4 w-4" />
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {drillRows.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground py-8">No matching assets</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
