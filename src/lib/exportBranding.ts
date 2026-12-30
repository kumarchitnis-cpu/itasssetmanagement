import jsPDF from "jspdf";
import { supabase } from "@/integrations/supabase/client";

export type ExportBranding = {
  watermark_enabled: boolean;
  watermark_text: string;
  watermark_opacity: number;
  note_enabled: boolean;
  confidentiality_note: string;
};

export const DEFAULT_EXPORT_BRANDING: ExportBranding = {
  watermark_enabled: true,
  watermark_text: "CONFIDENTIAL",
  watermark_opacity: 0.08,
  note_enabled: true,
  confidentiality_note:
    "Confidential — internal finance use only. Do not distribute outside the organisation.",
};

export const EXPORT_BRANDING_KEY = "export_branding";

let cache: ExportBranding | null = null;

export function normalizeBranding(v: any): ExportBranding {
  return {
    watermark_enabled: v?.watermark_enabled !== false,
    watermark_text: v?.watermark_text || DEFAULT_EXPORT_BRANDING.watermark_text,
    watermark_opacity:
      Number.isFinite(Number(v?.watermark_opacity)) && Number(v?.watermark_opacity) > 0
        ? Math.min(Number(v.watermark_opacity), 0.5)
        : DEFAULT_EXPORT_BRANDING.watermark_opacity,
    note_enabled: v?.note_enabled !== false,
    confidentiality_note:
      typeof v?.confidentiality_note === "string" && v.confidentiality_note.trim()
        ? v.confidentiality_note
        : DEFAULT_EXPORT_BRANDING.confidentiality_note,
  };
}

export async function getExportBranding(force = false): Promise<ExportBranding> {
  if (cache && !force) return cache;
  const { data } = await supabase
    .from("app_settings" as any)
    .select("value")
    .eq("key", EXPORT_BRANDING_KEY)
    .maybeSingle();
  cache = normalizeBranding((data as any)?.value);
  return cache;
}

export async function saveExportBranding(value: ExportBranding) {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from("app_settings" as any).upsert({
    key: EXPORT_BRANDING_KEY,
    value,
    updated_by: user?.id ?? null,
    updated_at: new Date().toISOString(),
  });
  if (!error) cache = normalizeBranding(value);
  return error;
}

/**
 * Stamps a diagonal watermark, confidentiality footer and page numbers onto
 * every page of a generated PDF. Call after all content is drawn.
 */
export function applyPdfBranding(doc: jsPDF, branding: ExportBranding) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const total = (doc as any).internal.pages.length - 1;

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);

    if (branding.watermark_enabled && branding.watermark_text.trim()) {
      doc.saveGraphicsState();
      (doc as any).setGState(new (doc as any).GState({ opacity: branding.watermark_opacity }));
      doc.setFontSize(Math.max(30, Math.min(64, 460 / branding.watermark_text.length)));
      doc.setFont("helvetica", "bold");
      doc.setTextColor(59, 130, 246);
      doc.text(branding.watermark_text, w / 2, h / 2, { align: "center", angle: 35 });
      doc.restoreGraphicsState();
    }

    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(120, 120, 120);
    if (branding.note_enabled && branding.confidentiality_note.trim()) {
      doc.text(branding.confidentiality_note, w / 2, h - 10, { align: "center", maxWidth: w - 24 });
    }
    doc.text(`Page ${i} of ${total}`, w - 14, h - 5, { align: "right" });
    doc.setTextColor(0, 0, 0);
  }
}
