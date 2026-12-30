import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";

export async function generateGRNPdf(grnId: string): Promise<jsPDF> {
  const { data: grn } = await supabase
    .from("grn")
    .select("*, purchase_orders(po_number, vendors(vendor_name))")
    .eq("id", grnId)
    .maybeSingle();

  const { data: items } = await supabase
    .from("grn_line_items")
    .select("*")
    .eq("grn_id", grnId)
    .order("created_at");

  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 40, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont("helvetica", "bold");
  doc.text("Procure Management", 14, 20);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Goods Receipt Note", 14, 30);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(grn?.grn_number || "", pageWidth - 14, 20, { align: "right" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Status: ${grn?.status || "-"}`, pageWidth - 14, 30, { align: "right" });

  doc.setTextColor(30, 30, 30);
  let y = 55;
  const field = (l: string, v: string, x: number) => {
    doc.setFont("helvetica", "bold"); doc.text(l, x, y);
    doc.setFont("helvetica", "normal"); doc.text(v, x, y + 5);
  };
  field("PO Number", grn?.purchase_orders?.po_number || "-", 14);
  field("Vendor", grn?.purchase_orders?.vendors?.vendor_name || "-", 80);
  field("Received Date", grn?.received_date ? new Date(grn.received_date).toLocaleDateString() : "-", 150);
  y += 18;
  field("Warehouse", grn?.warehouse || "-", 14);
  field("Inspector", grn?.inspector_name || "-", 80);
  field("Inspection", grn?.inspection_result || "-", 150);
  y += 18;

  doc.setDrawColor(200, 200, 200);
  doc.line(14, y, pageWidth - 14, y);
  y += 6;

  const rows = (items || []).map((li: any) => [
    li.description || "",
    String(li.ordered_qty || 0),
    String(li.received_qty || 0),
    String(li.accepted_qty || 0),
    String(li.rejected_qty || 0),
    li.serial_number || "-",
    `₹${Number(li.unit_price || 0).toLocaleString()}`,
    `₹${(Number(li.accepted_qty || 0) * Number(li.unit_price || 0)).toLocaleString()}`,
  ]);

  autoTable(doc, {
    startY: y,
    head: [["Description", "Ord", "Recv", "Acc", "Rej", "Serial", "Unit ₹", "Amount"]],
    body: rows,
    foot: [["", "", "", "", "", "", "Grand Total", `₹${Number(grn?.grand_total || 0).toLocaleString()}`]],
    theme: "grid",
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [240, 240, 240], fontStyle: "bold" },
    styles: { fontSize: 8 },
    columnStyles: { 6: { halign: "right" }, 7: { halign: "right" } },
    margin: { left: 14, right: 14 },
  });

  let endY = (doc as any).lastAutoTable?.finalY || y;
  if (grn?.inspection_remarks || grn?.remarks) {
    endY += 8;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.text("Remarks", 14, endY);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.text(doc.splitTextToSize(`${grn?.remarks || ""}${grn?.inspection_remarks ? "\nInspection: " + grn.inspection_remarks : ""}`, pageWidth - 28), 14, endY + 5);
  }

  const fy = doc.internal.pageSize.getHeight() - 20;
  doc.setFontSize(8); doc.setTextColor(150, 150, 150);
  doc.text(`Generated on ${new Date().toLocaleDateString()} | Procure Management`, pageWidth / 2, fy, { align: "center" });
  return doc;
}

export async function downloadGRNPdf(grnId: string, grnNumber: string) {
  const doc = await generateGRNPdf(grnId);
  doc.save(`${grnNumber}.pdf`);
}
