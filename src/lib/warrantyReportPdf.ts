import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";

export interface WarrantyReportAsset {
  make: string;
  model: string;
  serial_number: string;
  warranty_start: string | null;
  warranty_end: string | null;
  warranty_status: string | null;
  warranty_lookup_status: string | null;
  support_level: string | null;
  status: string | null;
}

export interface WarrantyReportPayload {
  title: string;
  subtitle?: string;
  kpis: { label: string; value: string | number }[];
  rows: WarrantyReportAsset[];
  filters?: Record<string, string>;
}

export function generateWarrantyReportPdf(p: WarrantyReportPayload) {
  const doc = new jsPDF();
  const w = doc.internal.pageSize.getWidth();
  let y = 18;

  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(p.title, w / 2, y, { align: "center" });
  y += 7;

  if (p.subtitle) {
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(p.subtitle, w / 2, y, { align: "center" });
    y += 5;
  }
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}`, w / 2, y, { align: "center" });
  doc.setTextColor(0);
  y += 8;

  if (p.filters && Object.keys(p.filters).length > 0) {
    autoTable(doc, {
      startY: y,
      head: [["Filter", "Value"]],
      body: Object.entries(p.filters).map(([k, v]) => [k, v]),
      theme: "plain",
      styles: { fontSize: 9 },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // KPIs
  autoTable(doc, {
    startY: y,
    head: [p.kpis.map((k) => k.label)],
    body: [p.kpis.map((k) => String(k.value))],
    theme: "grid",
    headStyles: { fillColor: [59, 130, 246], fontSize: 9 },
    bodyStyles: { fontSize: 11, fontStyle: "bold", halign: "center" },
    margin: { left: 14, right: 14 },
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  // Detail table
  autoTable(doc, {
    startY: y,
    head: [["Make", "Model", "Serial", "Start", "End", "Status", "Coverage"]],
    body: p.rows.map((r) => [
      r.make || "—",
      r.model || "—",
      r.serial_number || "—",
      r.warranty_start || "—",
      r.warranty_end || "—",
      r.warranty_status || (r.warranty_lookup_status ?? "—"),
      r.support_level || "—",
    ]),
    theme: "striped",
    headStyles: { fillColor: [13, 148, 136] },
    styles: { fontSize: 8 },
    margin: { left: 14, right: 14 },
  });

  // Footer page numbers
  const pages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(`Page ${i} of ${pages}`, w - 14, doc.internal.pageSize.getHeight() - 8, { align: "right" });
  }

  doc.save(`${p.title.replace(/\s+/g, "_")}_${format(new Date(), "yyyyMMdd")}.pdf`);
}

export function exportWarrantyExcel(filename: string, rows: WarrantyReportAsset[]) {
  // Lazy import to keep initial bundle slim
  import("xlsx").then((XLSX) => {
    const ws = XLSX.utils.json_to_sheet(
      rows.map((r) => ({
        Make: r.make,
        Model: r.model,
        "Serial Number": r.serial_number,
        "Warranty Start": r.warranty_start,
        "Warranty End": r.warranty_end,
        "Warranty Status": r.warranty_status,
        "Lookup Status": r.warranty_lookup_status,
        Coverage: r.support_level,
        "Asset Status": r.status,
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Warranty");
    XLSX.writeFile(wb, `${filename}_${format(new Date(), "yyyyMMdd")}.xlsx`);
  });
}

export function exportWarrantyCsv(filename: string, rows: WarrantyReportAsset[]) {
  const headers = [
    "Make",
    "Model",
    "Serial Number",
    "Warranty Start",
    "Warranty End",
    "Warranty Status",
    "Lookup Status",
    "Coverage",
    "Asset Status",
  ];
  const esc = (v: any) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.make,
        r.model,
        r.serial_number,
        r.warranty_start,
        r.warranty_end,
        r.warranty_status,
        r.warranty_lookup_status,
        r.support_level,
        r.status,
      ]
        .map(esc)
        .join(","),
    );
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}_${format(new Date(), "yyyyMMdd")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
