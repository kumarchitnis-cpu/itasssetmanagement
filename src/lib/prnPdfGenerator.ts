import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";

export async function generatePRNPdf(prnId: string): Promise<jsPDF> {
  const { data: prn } = await supabase
    .from("prn")
    .select("*, purchase_orders(po_number, vendors(vendor_name)), grn(grn_number)")
    .eq("id", prnId)
    .maybeSingle();

  const { data: items } = await supabase
    .from("prn_line_items")
    .select("*")
    .eq("prn_id", prnId)
    .order("created_at");

  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(180, 40, 40);
  doc.rect(0, 0, pageWidth, 40, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22); doc.setFont("helvetica", "bold");
  doc.text("Procure Management", 14, 20);
  doc.setFontSize(10); doc.setFont("helvetica", "normal");
  doc.text("Purchase Return Note", 14, 30);
  doc.setFontSize(14); doc.setFont("helvetica", "bold");
  doc.text(prn?.prn_number || "", pageWidth - 14, 20, { align: "right" });
  doc.setFontSize(10); doc.setFont("helvetica", "normal");
  doc.text(`Status: ${prn?.status || "-"}`, pageWidth - 14, 30, { align: "right" });

  doc.setTextColor(30, 30, 30);
  let y = 55;
  const field = (l: string, v: string, x: number) => {
    doc.setFont("helvetica", "bold"); doc.text(l, x, y);
    doc.setFont("helvetica", "normal"); doc.text(v, x, y + 5);
  };
  field("PO Number", prn?.purchase_orders?.po_number || "-", 14);
  field("GRN Number", prn?.grn?.grn_number || "-", 80);
  field("Return Date", prn?.return_date ? new Date(prn.return_date).toLocaleDateString() : "-", 150);
  y += 18;
  field("Vendor", prn?.purchase_orders?.vendors?.vendor_name || "-", 14);
  field("Reason", prn?.reason || "-", 80);
  field("Courier / Tracking", `${prn?.courier || "-"} ${prn?.tracking_number || ""}`, 150);
  y += 18;

  doc.setDrawColor(200, 200, 200);
  doc.line(14, y, pageWidth - 14, y);
  y += 6;

  const rows = (items || []).map((li: any) => [
    li.description || "",
    String(li.returned_qty || 0),
    li.serial_number || "-",
    li.condition || "-",
    `₹${Number(li.unit_price || 0).toLocaleString()}`,
    `₹${(Number(li.returned_qty || 0) * Number(li.unit_price || 0)).toLocaleString()}`,
  ]);

  autoTable(doc, {
    startY: y,
    head: [["Description", "Qty", "Serial", "Condition", "Unit ₹", "Amount"]],
    body: rows,
    foot: [["", "", "", "", "Grand Total", `₹${Number(prn?.grand_total || 0).toLocaleString()}`]],
    theme: "grid",
    headStyles: { fillColor: [180, 40, 40], textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [240, 240, 240], fontStyle: "bold" },
    styles: { fontSize: 8 },
    columnStyles: { 4: { halign: "right" }, 5: { halign: "right" } },
    margin: { left: 14, right: 14 },
  });

  let endY = (doc as any).lastAutoTable?.finalY || y;
  endY += 8;
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.text("Actions Requested", 14, endY);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  const acts = [
    prn?.replacement_required && "Replacement",
    prn?.refund_required && "Refund",
    prn?.credit_note_required && "Credit Note",
  ].filter(Boolean).join(" · ") || "-";
  doc.text(acts, 14, endY + 5);
  if (prn?.remarks) {
    doc.setFont("helvetica", "bold"); doc.text("Remarks", 14, endY + 14);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(prn.remarks, pageWidth - 28), 14, endY + 19);
  }

  const fy = doc.internal.pageSize.getHeight() - 20;
  doc.setFontSize(8); doc.setTextColor(150, 150, 150);
  doc.text(`Generated on ${new Date().toLocaleDateString()} | Procure Management`, pageWidth / 2, fy, { align: "center" });
  return doc;
}

export async function downloadPRNPdf(prnId: string, prnNumber: string) {
  const doc = await generatePRNPdf(prnId);
  doc.save(`${prnNumber}.pdf`);
}
