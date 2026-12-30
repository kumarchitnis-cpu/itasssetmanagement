import JsBarcode from "jsbarcode";
import QRCode from "qrcode";

export type LabelTemplate = {
  id?: string;
  name: string;
  code_type: "barcode" | "qr" | "both" | string;
  width_mm: number;
  height_mm: number;
  font_size_pt: number;
  columns_per_row: number;
  fields: string[];
  tag_prefix?: string | null;
  warehouse_id?: string | null;
  asset_type?: string | null;
  is_default?: boolean;
};

export const LABEL_FIELDS = [
  { key: "asset_tag", label: "Asset Tag" },
  { key: "name", label: "Item Name" },
  { key: "sku", label: "SKU" },
  { key: "category", label: "Category" },
  { key: "uom", label: "Unit of Measure" },
  { key: "warehouse", label: "Warehouse" },
  { key: "serial_number", label: "Serial Number" },
  { key: "unit_cost", label: "Unit Cost" },
  { key: "printed_on", label: "Printed Date" },
] as const;

export const DEFAULT_TEMPLATE: LabelTemplate = {
  name: "Standard 62 × 32 mm",
  code_type: "both",
  width_mm: 62,
  height_mm: 32,
  font_size_pt: 8,
  columns_per_row: 3,
  fields: ["asset_tag", "name", "sku"],
  tag_prefix: null,
};

export type LabelRecord = Record<string, any> & {
  asset_tag?: string;
  name?: string;
  sku?: string;
  barcode_value?: string;
  qr_value?: string;
};

const escapeHtml = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Print labels for the given records using a configurable template. */
export async function printTemplatedLabels(records: LabelRecord[], template: LabelTemplate) {
  const t = { ...DEFAULT_TEMPLATE, ...template };
  const fields = (Array.isArray(t.fields) && t.fields.length ? t.fields : DEFAULT_TEMPLATE.fields) as string[];
  const today = new Date().toISOString().slice(0, 10);

  const cells = await Promise.all(
    records.map(async (r) => {
      const tag = [t.tag_prefix, r.asset_tag || r.sku || r.serial_number].filter(Boolean).join("-") || "N/A";
      const codeValue = r.barcode_value || r.sku || tag;
      const qrValue = r.qr_value || JSON.stringify({ tag, sku: r.sku ?? null });

      let barcodeSvg = "";
      if (t.code_type === "barcode" || t.code_type === "both") {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        try {
          JsBarcode(svg, String(codeValue), {
            format: "CODE128",
            height: Math.max(18, t.height_mm * 0.9),
            width: 1.2,
            fontSize: Number(t.font_size_pt) + 2,
            margin: 2,
          });
        } catch { /* value not encodable */ }
        barcodeSvg = new XMLSerializer().serializeToString(svg);
      }
      let qrImg = "";
      if (t.code_type === "qr" || t.code_type === "both") {
        const url = await QRCode.toDataURL(String(qrValue), { width: 160, margin: 1 });
        const px = Math.round(t.height_mm * 2.4);
        qrImg = `<img src="${url}" width="${px}" height="${px}" alt="QR code for ${escapeHtml(tag)}" />`;
      }

      const values: Record<string, any> = { ...r, asset_tag: tag, printed_on: today };
      const meta = fields
        .map((f) => {
          const label = LABEL_FIELDS.find((x) => x.key === f)?.label || f;
          const v = values[f];
          if (v === undefined || v === null || v === "") return "";
          const strong = f === "asset_tag" || f === "name";
          return `<div class="meta">${strong ? "<b>" : ""}${escapeHtml(f === "asset_tag" || f === "name" ? v : `${label}: ${v}`)}${strong ? "</b>" : ""}</div>`;
        })
        .join("");

      return `<div class="lbl">
        ${qrImg}
        <div class="body">
          ${meta}
          ${barcodeSvg}
        </div>
      </div>`;
    }),
  );

  const html = `<!doctype html><html><head><title>${escapeHtml(t.name)} — Labels</title><style>
    @page { margin: 6mm; }
    body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:4mm;font-size:${t.font_size_pt}pt}
    h1{font-size:11pt;margin:0 0 4mm}
    .grid{display:grid;grid-template-columns:repeat(${Math.max(1, Number(t.columns_per_row) || 1)},${t.width_mm}mm);gap:3mm}
    .lbl{width:${t.width_mm}mm;min-height:${t.height_mm}mm;box-sizing:border-box;border:1px solid #999;border-radius:2mm;padding:2mm;display:flex;gap:2mm;align-items:center;overflow:hidden;break-inside:avoid}
    .body{flex:1;min-width:0}
    .meta{line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    svg{max-width:100%}
    @media print { h1{display:none} .lbl{page-break-inside:avoid} }
  </style></head><body>
    <h1>${escapeHtml(t.name)} — ${records.length} label(s)</h1>
    <div class="grid">${cells.join("")}</div>
    <script>window.onload=()=>setTimeout(()=>window.print(),350)</script>
  </body></html>`;

  const w = window.open("", "_blank");
  if (w) { w.document.write(html); w.document.close(); }
}
