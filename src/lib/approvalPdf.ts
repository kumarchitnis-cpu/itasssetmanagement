import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export type ApprovalRow = {
  step_order: number;
  approver_name?: string | null;
  approver_role?: string | null;
  status: string;
  decided_at?: string | null;
  decision_notes?: string | null;
  signature_hash?: string | null;
  signature_name?: string | null;
  signature_ip?: string | null;
  sla_due_at?: string | null;
  escalated_at?: string | null;
};

/** Generates a branded audit-trail PDF for one entity's approvals. */
export function generateApprovalAuditPdf(opts: {
  appName: string;
  entityType: string;
  entityReference: string;
  requester?: string | null;
  approvals: ApprovalRow[];
}) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.text(`${opts.appName} — Approval Audit Trail`, 14, 20);
  doc.setFontSize(11);
  doc.text(`Entity: ${opts.entityType} — ${opts.entityReference}`, 14, 30);
  if (opts.requester) doc.text(`Requester: ${opts.requester}`, 14, 37);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 44);

  autoTable(doc, {
    startY: 52,
    head: [["#", "Approver", "Role", "Status", "Decided", "SLA due", "Escalated"]],
    body: opts.approvals.map((a) => [
      a.step_order,
      a.approver_name ?? "—",
      a.approver_role ?? "—",
      a.status,
      a.decided_at ? new Date(a.decided_at).toLocaleString() : "—",
      a.sla_due_at ? new Date(a.sla_due_at).toLocaleString() : "—",
      a.escalated_at ? "Yes" : "No",
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [23, 74, 148] },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  doc.setFontSize(12);
  doc.text("Digital Signatures", 14, y); y += 6;
  doc.setFontSize(9);
  opts.approvals.filter((a) => a.signature_hash).forEach((a) => {
    doc.text(`Step ${a.step_order} — ${a.status.toUpperCase()} by ${a.signature_name ?? a.approver_name ?? "—"}`, 14, y); y += 5;
    doc.text(`   IP: ${a.signature_ip ?? "—"}   Signed: ${a.decided_at ? new Date(a.decided_at).toLocaleString() : "—"}`, 14, y); y += 5;
    doc.text(`   Hash: ${a.signature_hash}`, 14, y); y += 7;
    if (a.decision_notes) { doc.text(`   Notes: ${a.decision_notes}`, 14, y); y += 6; }
    if (y > 270) { doc.addPage(); y = 20; }
  });

  doc.save(`approval-audit-${opts.entityReference}.pdf`);
}
