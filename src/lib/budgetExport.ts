import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";
import { downloadCsv } from "@/lib/csvUtils";
import { fmtCurrency } from "@/lib/budgetUtils";
import { applyPdfBranding, getExportBranding } from "@/lib/exportBranding";

const stamp = () => format(new Date(), "yyyy-MM-dd-HHmm");

/** Filters shared by the audit trail and transfer exports. */
export type BudgetExportFilters = {
  from?: string;
  to?: string;
  department?: string;
  status?: string;
  user?: string;
};

export function describeFilters(f: BudgetExportFilters): string {
  const parts: string[] = [];
  if (f.from || f.to) parts.push(`Dates: ${f.from || "any"} → ${f.to || "any"}`);
  if (f.department) parts.push(`Department: ${f.department}`);
  if (f.status) parts.push(`Status: ${f.status}`);
  if (f.user) parts.push(`User: ${f.user}`);
  return parts.length ? parts.join(" · ") : "No filters applied";
}

function pdfHeader(doc: jsPDF, title: string, subtitle?: string, filterLine?: string) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(title, w / 2, 18, { align: "center" });
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  let y = 24;
  if (subtitle) {
    doc.text(subtitle, w / 2, y, { align: "center" });
    y += 5;
  }
  doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, HH:mm")}`, w / 2, y, { align: "center" });
  y += 5;
  if (filterLine) {
    doc.setFontSize(8);
    doc.text(filterLine, w / 2, y, { align: "center", maxWidth: w - 30 });
    y += 5;
  }
  return y;
}

export type AuditExportRow = {
  created_at: string;
  action: string;
  actor: string;
  amount: number | null;
  details: string;
  notes: string | null;
};

const AUDIT_COLUMNS = ["date_time", "action", "user", "amount", "details", "notes"];

const auditRecords = (rows: AuditExportRow[]) =>
  rows.map((r) => ({
    date_time: format(new Date(r.created_at), "yyyy-MM-dd HH:mm"),
    action: r.action,
    user: r.actor,
    amount: r.amount != null ? Number(r.amount) : "",
    details: r.details,
    notes: r.notes || "",
  }));

export function exportAuditCsv(rows: AuditExportRow[], scope = "all-budgets") {
  downloadCsv(`budget-audit-trail-${scope}-${stamp()}.csv`, auditRecords(rows), AUDIT_COLUMNS);
}

export async function exportAuditPdf(
  rows: AuditExportRow[],
  subtitle?: string,
  filters: BudgetExportFilters = {},
) {
  const branding = await getExportBranding(true);
  const doc = new jsPDF({ orientation: "landscape" });
  const y = pdfHeader(doc, "Budget Audit Trail", subtitle, describeFilters(filters));
  autoTable(doc, {
    startY: y,
    head: [["Date / time", "Action", "User", "Amount", "Details", "Notes"]],
    body: rows.map((r) => [
      format(new Date(r.created_at), "dd MMM yyyy HH:mm"),
      r.action,
      r.actor,
      r.amount != null ? fmtCurrency(Number(r.amount)) : "—",
      r.details || "—",
      r.notes || "—",
    ]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak" },
    headStyles: { fillColor: [59, 130, 246] },
    columnStyles: { 4: { cellWidth: 90 }, 5: { cellWidth: 50 } },
    margin: { left: 12, right: 12, bottom: 20 },
  });
  applyPdfBranding(doc, branding);
  doc.save(`budget-audit-trail-${stamp()}.pdf`);
}

export type TransferExportRow = {
  from: string;
  to: string;
  amount: number;
  reason: string | null;
  status: string;
  from_balance_before: number | null;
  from_balance_after: number | null;
  to_balance_before: number | null;
  to_balance_after: number | null;
  decision_notes: string | null;
  date: string;
};

const TRANSFER_COLUMNS = [
  "date",
  "from_budget",
  "to_budget",
  "amount",
  "status",
  "reason",
  "from_balance_before",
  "from_balance_after",
  "to_balance_before",
  "to_balance_after",
  "decision_notes",
];

export function exportTransfersCsv(rows: TransferExportRow[]) {
  downloadCsv(
    `budget-transfers-${stamp()}.csv`,
    rows.map((r) => ({
      date: format(new Date(r.date), "yyyy-MM-dd HH:mm"),
      from_budget: r.from,
      to_budget: r.to,
      amount: Number(r.amount),
      status: r.status,
      reason: r.reason || "",
      from_balance_before: r.from_balance_before ?? "",
      from_balance_after: r.from_balance_after ?? "",
      to_balance_before: r.to_balance_before ?? "",
      to_balance_after: r.to_balance_after ?? "",
      decision_notes: r.decision_notes || "",
    })),
    TRANSFER_COLUMNS,
  );
}

export async function exportTransfersPdf(
  rows: TransferExportRow[],
  filters: BudgetExportFilters = {},
) {
  const branding = await getExportBranding(true);
  const doc = new jsPDF({ orientation: "landscape" });
  const y = pdfHeader(
    doc,
    "Budget Transfer Requests",
    `${rows.length} request(s)`,
    describeFilters(filters),
  );
  autoTable(doc, {
    startY: y,
    head: [["Date", "From", "To", "Amount", "Status", "Reason", "Balances (before → after)"]],
    body: rows.map((r) => [
      format(new Date(r.date), "dd MMM yyyy"),
      r.from,
      r.to,
      fmtCurrency(Number(r.amount)),
      r.status,
      [r.reason || "—", r.decision_notes ? `Decision: ${r.decision_notes}` : ""].filter(Boolean).join("\n"),
      r.from_balance_before != null
        ? `Source: ${fmtCurrency(Number(r.from_balance_before))} → ${fmtCurrency(Number(r.from_balance_after || 0))}\nDest: ${fmtCurrency(Number(r.to_balance_before || 0))} → ${fmtCurrency(Number(r.to_balance_after || 0))}`
        : "—",
    ]),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2, overflow: "linebreak" },
    headStyles: { fillColor: [59, 130, 246] },
    columnStyles: { 5: { cellWidth: 60 }, 6: { cellWidth: 65 } },
    margin: { left: 12, right: 12, bottom: 20 },
  });
  applyPdfBranding(doc, branding);
  doc.save(`budget-transfers-${stamp()}.pdf`);
}
