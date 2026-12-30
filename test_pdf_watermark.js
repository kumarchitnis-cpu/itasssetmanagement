const { jsPDF } = require("jspdf");
require("jspdf-autotable");

const doc = new jsPDF();
const pageWidth = doc.internal.pageSize.getWidth();
const pageHeight = doc.internal.pageSize.getHeight();

// Add some content to create multiple pages
doc.setFontSize(16); doc.setFont("helvetica", "bold");
doc.text("Test Report", pageWidth / 2, 16, { align: "center" });

const rows = Array.from({ length: 80 }, (_, i) => [String(i + 1), "Item " + (i + 1), "Details"]);
doc.autoTable({
  startY: 24,
  head: [["ID", "Name", "Details"]],
  body: rows,
  theme: "striped",
  styles: { fontSize: 8 },
  headStyles: { fillColor: [30, 64, 175] },
});

// Watermark and page numbers
const totalPages = doc.internal.pages.length - 1;
for (let i = 1; i <= totalPages; i++) {
  doc.setPage(i);
  
  // Watermark
  doc.saveGraphicsState();
  doc.setGState(new doc.GState({ opacity: 0.08 }));
  doc.setFontSize(48);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 64, 175);
  doc.text("CONFIDENTIAL", pageWidth / 2, pageHeight / 2, { align: "center", angle: 45 });
  doc.restoreGraphicsState();
  
  // Page number
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(128, 128, 128);
  doc.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: "center" });
}

doc.save("/tmp/test_watermark.pdf");
console.log("PDF saved to /tmp/test_watermark.pdf");
