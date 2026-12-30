import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";

export function Barcode({ value, height = 40 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current && value) {
      try {
        JsBarcode(ref.current, value, { format: "CODE128", height, width: 1.6, fontSize: 12, margin: 4 });
      } catch (e) { console.error(e); }
    }
  }, [value, height]);
  return <svg ref={ref} />;
}

export function QRImage({ value, size = 96 }: { value: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current && value) QRCode.toCanvas(ref.current, value, { width: size, margin: 1 });
  }, [value, size]);
  return <canvas ref={ref} />;
}

/** Print a sheet of asset labels (barcode + QR) in a new window. */
export async function printLabels(assets: { asset_tag?: string; barcode_value?: string; qr_value?: string; make?: string; model?: string; serial_number?: string }[]) {
  const rows = await Promise.all(assets.map(async (a) => {
    const tag = a.barcode_value || a.asset_tag || a.serial_number || "N/A";
    const qrData = a.qr_value || JSON.stringify({ tag: a.asset_tag, sn: a.serial_number });
    const qrDataUrl = await QRCode.toDataURL(qrData, { width: 128, margin: 1 });
    // Build barcode SVG via JsBarcode into an offscreen SVG
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    try { JsBarcode(svg, tag, { format: "CODE128", height: 40, width: 1.4, fontSize: 11, margin: 2 }); } catch {}
    const barcodeSvg = new XMLSerializer().serializeToString(svg);
    return { tag, qrDataUrl, barcodeSvg, make: a.make || "", model: a.model || "", sn: a.serial_number || "" };
  }));

  const html = `<!doctype html><html><head><title>Asset Labels</title><style>
    body{font-family:Arial,sans-serif;margin:8mm}
    .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:4mm}
    .lbl{border:1px solid #999;padding:3mm;border-radius:3mm;display:flex;gap:3mm;align-items:center;break-inside:avoid}
    .meta{font-size:10px;line-height:1.3}
    @media print { .lbl{page-break-inside:avoid} }
  </style></head><body>
    <div class="grid">
    ${rows.map((r) => `<div class="lbl">
      <img src="${r.qrDataUrl}" width="70" height="70" alt="QR Code"/>
      <div style="flex:1">
        <div class="meta"><b>${r.make} ${r.model}</b></div>
        <div class="meta">SN: ${r.sn}</div>
        <div class="meta">Tag: ${r.tag}</div>
        ${r.barcodeSvg}
      </div>
    </div>`).join("")}
    </div>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
  </body></html>`;
  const w = window.open("", "_blank");
  if (w) { w.document.write(html); w.document.close(); }
}
