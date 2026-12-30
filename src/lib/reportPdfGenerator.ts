import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";

interface ReportData {
  summaryStats: { assets: number; pos: number; payments: number; writeOffs: number } | undefined;
  employeeAssignments: number | undefined;
  assetsByStatus: { name: string; value: number }[] | undefined;
  assetsByType: { name: string; value: number }[] | undefined;
  poTrend: { month: string; count: number }[] | undefined;
  paymentTrend: { month: string; amount: number }[] | undefined;
  writeOffStats: { name: string; value: number }[] | undefined;
  dateRange: { from: Date | undefined; to: Date | undefined };
}

export function generateReportPdf(data: ReportData) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 20;

  // Title
  doc.setFontSize(20);
  doc.setFont("helvetica", "bold");
  doc.text("Asset Management Report", pageWidth / 2, y, { align: "center" });
  y += 10;

  // Date range
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  const fromStr = data.dateRange.from ? format(data.dateRange.from, "dd MMM yyyy") : "All time";
  const toStr = data.dateRange.to ? format(data.dateRange.to, "dd MMM yyyy") : "Present";
  doc.text(`Period: ${fromStr} — ${toStr}`, pageWidth / 2, y, { align: "center" });
  y += 5;
  doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}`, pageWidth / 2, y, { align: "center" });
  y += 12;

  // Summary KPIs
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("Summary", 14, y);
  y += 2;

  const stats = data.summaryStats;
  autoTable(doc, {
    startY: y,
    head: [["Metric", "Value"]],
    body: [
      ["Total Assets", String(stats?.assets ?? 0)],
      ["Purchase Orders", String(stats?.pos ?? 0)],
      ["Total Payments", `₹${(stats?.payments ?? 0).toLocaleString()}`],
      ["Write-Offs", String(stats?.writeOffs ?? 0)],
      ["Assigned Assets", String(data.employeeAssignments ?? 0)],
      ["Asset Types", String(data.assetsByType?.length ?? 0)],
    ],
    theme: "grid",
    headStyles: { fillColor: [59, 130, 246] },
    margin: { left: 14, right: 14 },
  });

  y = (doc as any).lastAutoTable.finalY + 12;

  // Assets by Status
  if (data.assetsByStatus && data.assetsByStatus.length > 0) {
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Assets by Status", 14, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [["Status", "Count"]],
      body: data.assetsByStatus.map((r) => [r.name, String(r.value)]),
      theme: "striped",
      headStyles: { fillColor: [34, 197, 94] },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  // Assets by Type
  if (data.assetsByType && data.assetsByType.length > 0) {
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Assets by Type", 14, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [["Type", "Count"]],
      body: data.assetsByType.map((r) => [r.name, String(r.value)]),
      theme: "striped",
      headStyles: { fillColor: [168, 85, 247] },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  // Check if we need a new page
  if (y > 230) {
    doc.addPage();
    y = 20;
  }

  // PO Trend
  if (data.poTrend && data.poTrend.length > 0) {
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Purchase Orders Trend", 14, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [["Month", "Count"]],
      body: data.poTrend.map((r) => [r.month, String(r.count)]),
      theme: "striped",
      headStyles: { fillColor: [59, 130, 246] },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  // Payment Trend
  if (data.paymentTrend && data.paymentTrend.length > 0) {
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Payment Trend", 14, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [["Month", "Amount (₹)"]],
      body: data.paymentTrend.map((r) => [r.month, `₹${r.amount.toLocaleString()}`]),
      theme: "striped",
      headStyles: { fillColor: [34, 197, 94] },
      margin: { left: 14, right: 14 },
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  // Write-Off Reasons
  if (data.writeOffStats && data.writeOffStats.length > 0) {
    if (y > 230) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("Write-Off Reasons", 14, y);
    y += 2;
    autoTable(doc, {
      startY: y,
      head: [["Reason", "Count"]],
      body: data.writeOffStats.map((r) => [r.name, String(r.value)]),
      theme: "striped",
      headStyles: { fillColor: [239, 68, 68] },
      margin: { left: 14, right: 14 },
    });
  }

  doc.save(`asset-report-${format(new Date(), "yyyy-MM-dd")}.pdf`);
}
