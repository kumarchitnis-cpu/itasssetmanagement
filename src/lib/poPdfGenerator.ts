import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";
import { appUrl } from "@/lib/appUrl";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";

interface POData {
  id: string;
  po_number: string;
  purchase_date: string;
  billing_address?: string | null;
  shipping_address?: string | null;
  status: string;
  po_type?: string | null;
  revision_no?: number | null;
  signature_name?: string | null;
  signed_at?: string | null;
  vendors?: { vendor_name: string } | null;
}

export async function generatePOPdf(po: POData): Promise<jsPDF> {
  const { data: lineItems } = await supabase
    .from("po_line_items")
    .select("*")
    .eq("po_id", po.id)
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
  const typeLabel = po.po_type && po.po_type !== "standard" ? ` (${po.po_type})` : "";
  doc.text(`Purchase Order${typeLabel}`, 14, 30);

  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  const revSuffix = po.revision_no && po.revision_no > 0 ? ` R${po.revision_no}` : "";
  doc.text(`${po.po_number}${revSuffix}`, pageWidth - 30, 20, { align: "right" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  const statusLabel = po.status?.charAt(0).toUpperCase() + po.status?.slice(1);
  doc.text(`Status: ${statusLabel}`, pageWidth - 30, 30, { align: "right" });

  // QR code (top-right corner, on header)
  try {
  const verifyUrl = appUrl(`/purchase-orders/${po.id}`);
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 96, margin: 0 });
    doc.addImage(qrDataUrl, "PNG", pageWidth - 26, 5, 22, 22);
  } catch (e) { console.warn("QR failed", e); }

  doc.setTextColor(30, 30, 30);

  let y = 55;
  doc.setFontSize(10);

  const addField = (label: string, value: string, x: number) => {
    doc.setFont("helvetica", "bold");
    doc.text(label, x, y);
    doc.setFont("helvetica", "normal");
    doc.text(value, x, y + 5);
  };

  addField("Vendor", po.vendors?.vendor_name || "N/A", 14);
  addField("Purchase Date", new Date(po.purchase_date).toLocaleDateString(), 110);

  y += 18;
  if (po.billing_address) addField("Billing Address", po.billing_address, 14);
  if (po.shipping_address) addField("Shipping Address", po.shipping_address, 110);

  y += 18;
  doc.setDrawColor(200, 200, 200);
  doc.line(14, y, pageWidth - 14, y);
  y += 8;

  const tableData = (lineItems || []).map((li) => [
    li.item_description || "",
    li.hsn || "",
    String(li.quantity || 0),
    `₹${Number(li.unit_price || 0).toLocaleString()}`,
    `₹${Number(li.amount || 0).toLocaleString()}`,
  ]);

  const grandTotal = (lineItems || []).reduce(
    (sum, li) => sum + Number(li.amount || 0),
    0
  );

  autoTable(doc, {
    startY: y,
    head: [["Description", "HSN", "Qty", "Unit Price", "Amount"]],
    body: tableData,
    foot: [["", "", "", "Grand Total", `₹${grandTotal.toLocaleString()}`]],
    theme: "grid",
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [240, 240, 240], textColor: [30, 30, 30], fontStyle: "bold" },
    styles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 65 }, 3: { halign: "right" }, 4: { halign: "right" } },
    margin: { left: 14, right: 14 },
  });

  // Signature block (if signed)
  const finalY = (doc as any).lastAutoTable?.finalY || y + 40;
  if (po.signature_name) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("Digitally signed by:", 14, finalY + 12);
    doc.setFont("helvetica", "normal");
    doc.text(`${po.signature_name}`, 14, finalY + 18);
    if (po.signed_at) doc.text(new Date(po.signed_at).toLocaleString(), 14, finalY + 24);
  }

  // Barcode of PO number in footer
  try {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(svg, po.po_number, { format: "CODE128", height: 24, width: 1.2, fontSize: 8, margin: 2, displayValue: true });
    const xml = new XMLSerializer().serializeToString(svg);
    const dataUrl = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(xml)));
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 200; canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (ctx && img.complete) { ctx.fillStyle = "#fff"; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.drawImage(img, 0, 0, 200, 40); }
    const pngUrl = canvas.toDataURL("image/png");
    doc.addImage(pngUrl, "PNG", pageWidth - 70, doc.internal.pageSize.getHeight() - 32, 56, 14);
  } catch (e) { console.warn("Barcode failed", e); }

  const footerY = doc.internal.pageSize.getHeight() - 10;
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(
    `Generated ${new Date().toLocaleDateString()} | Procure Management | Scan QR to verify`,
    14,
    footerY
  );

  return doc;
}

export async function downloadPOPdf(po: POData) {
  const doc = await generatePOPdf(po);
  doc.save(`${po.po_number}.pdf`);
}

export async function getPOPdfBlob(po: POData): Promise<Blob> {
  const doc = await generatePOPdf(po);
  return doc.output("blob");
}
