// Fuzzy vendor-name matching utilities.
// Strategy: aggressive normalization + Jaro-Winkler similarity score.

const SUFFIXES = [
  "pvt ltd", "private limited", "pvt. ltd.", "pvt. ltd", "pvt ltd.",
  "ltd", "ltd.", "limited", "llp", "inc", "inc.", "incorporated",
  "llc", "co", "co.", "company", "corp", "corp.", "corporation",
  "gmbh", "sa", "ag", "bv",
];

export function normalizeVendorName(raw?: string | null): string {
  if (!raw) return "";
  let s = raw.toLowerCase().trim();
  // strip punctuation -> spaces
  s = s.replace(/[.,&/\\\-_'"`()]/g, " ");
  // collapse whitespace
  s = s.replace(/\s+/g, " ").trim();
  // strip trailing legal suffixes (loop in case of multiple)
  let changed = true;
  while (changed) {
    changed = false;
    for (const suf of SUFFIXES) {
      if (s.endsWith(" " + suf)) {
        s = s.slice(0, -(suf.length + 1)).trim();
        changed = true;
      } else if (s === suf) {
        s = "";
        changed = true;
      }
    }
  }
  return s.replace(/\s+/g, " ").trim();
}

// Jaro similarity
function jaro(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const matchDist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatches = new Array(a.length).fill(false);
  const bMatches = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchDist);
    const end = Math.min(i + matchDist + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatches[j]) continue;
      if (a[i] !== b[j]) continue;
      aMatches[i] = true;
      bMatches[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  t /= 2;
  return (matches / a.length + matches / b.length + (matches - t) / matches) / 3;
}

export function jaroWinkler(a: string, b: string): number {
  const j = jaro(a, b);
  let l = 0;
  while (l < 4 && l < a.length && l < b.length && a[l] === b[l]) l++;
  return j + l * 0.1 * (1 - j);
}

export interface VendorLike { id: string; vendor_name: string | null }

/**
 * Find best matching vendor for a (possibly OCR'd) name.
 * Returns null if no candidate scores >= threshold.
 */
export function findBestVendorMatch(
  rawName: string | null | undefined,
  vendors: VendorLike[] | null | undefined,
  threshold = 0.88,
): VendorLike | null {
  const target = normalizeVendorName(rawName);
  if (!target || !vendors?.length) return null;
  // exact normalized
  const exact = vendors.find(v => normalizeVendorName(v.vendor_name) === target);
  if (exact) return exact;
  // substring containment (either direction, on normalized)
  const contains = vendors.find(v => {
    const n = normalizeVendorName(v.vendor_name);
    return n && (n.includes(target) || target.includes(n));
  });
  if (contains) return contains;
  // similarity
  let best: VendorLike | null = null;
  let bestScore = 0;
  for (const v of vendors) {
    const n = normalizeVendorName(v.vendor_name);
    if (!n) continue;
    const s = jaroWinkler(target, n);
    if (s > bestScore) { bestScore = s; best = v; }
  }
  return bestScore >= threshold ? best : null;
}

/**
 * Build PostgREST `or` filter for vendor_name variants (normalized + raw).
 * Useful for case/whitespace-insensitive lookups.
 */
export function vendorNameIlikeFilters(vendorName: string): string[] {
  const variants = new Set<string>();
  const trimmed = vendorName.trim();
  if (trimmed) variants.add(trimmed);
  const norm = normalizeVendorName(vendorName);
  if (norm) variants.add(norm);
  // also add a wildcard variant
  if (norm) variants.add(`%${norm}%`);
  return Array.from(variants).map(v => `vendor_name.ilike.${v}`);
}
