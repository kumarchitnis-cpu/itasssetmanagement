import { supabase } from "@/integrations/supabase/client";

/**
 * Split a free-form serial string (commas, semicolons, whitespace, newlines)
 * into a deduped, trimmed array of serial numbers.
 */
export function splitSerials(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

/**
 * Detect whether a raw serial string contains multiple serial numbers.
 * Commas, semicolons, spaces, tabs, and newlines are treated as delimiters.
 */
export function hasMultipleSerials(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const parts = raw
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 1;
}

/**
 * Collect all serial numbers attached to invoices for a given PO.
 */
export async function getSerialsForPO(poId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("invoices")
    .select("serial_number")
    .eq("po_id", poId);
  if (error) throw error;
  const serials = new Set<string>();
  (data || []).forEach((row: { serial_number: string | null }) => {
    splitSerials(row.serial_number).forEach((s) => serials.add(s));
  });
  return Array.from(serials);
}

/**
 * Given a list of serial numbers, return those that already exist in the
 * assets table (case-insensitive match). Returns [] if no duplicates.
 */
export async function findDuplicateAssetSerials(
  serials: string[],
): Promise<string[]> {
  if (!serials.length) return [];
  const { data, error } = await supabase
    .from("assets")
    .select("serial_number")
    .in("serial_number", serials);
  if (error) throw error;
  const existing = new Set(
    (data || [])
      .map((r: { serial_number: string | null }) => r.serial_number?.trim().toLowerCase())
      .filter(Boolean) as string[],
  );
  return serials.filter((s) => existing.has(s.trim().toLowerCase()));
}

/**
 * Validate that none of the serial numbers tied to a PO's invoices are
 * already registered as assets. Returns the list of duplicates (empty = OK).
 */
export async function findDuplicateSerialsForPO(poId: string): Promise<string[]> {
  const serials = await getSerialsForPO(poId);
  return findDuplicateAssetSerials(serials);
}

/**
 * Verify that a given serial number exists in the assets table.
 * Returns true if it exists (case-insensitive trimmed match).
 */
export async function serialExistsInAssets(serial: string): Promise<boolean> {
  const trimmed = serial?.trim();
  if (!trimmed) return false;
  const { data, error } = await supabase
    .from("assets")
    .select("serial_number")
    .ilike("serial_number", `%${trimmed}%`);
  if (error) throw error;
  const target = trimmed.toLowerCase();
  return (data || []).some((row: { serial_number: string | null }) =>
    splitSerials(row.serial_number).some((s) => s.toLowerCase() === target),
  );
}
