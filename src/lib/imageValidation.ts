/**
 * Shared client-side validation for branding image uploads (logo + favicon).
 *
 * `validateImageBasics` is sync and DOM-free (type + size), so it unit-tests
 * cleanly under Vitest's node environment. `validateImageDimensions` uses
 * `HTMLImageElement` and is only invoked in the browser.
 */

export type ImageConstraints = {
  /** Allowed MIME types. */
  allowedTypes: string[];
  /** Max byte size for the raw file. */
  maxBytes: number;
  /** Minimum accepted width/height (px). */
  minDim: number;
  /** Maximum accepted width/height (px). */
  maxDim: number;
  /** Human-readable label used in error messages. */
  label: string;
};

export const LOGO_CONSTRAINTS: ImageConstraints = {
  label: "Logo",
  allowedTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
  maxBytes: 2 * 1024 * 1024, // 2 MB
  minDim: 64,
  maxDim: 2048,
};

export const FAVICON_CONSTRAINTS: ImageConstraints = {
  label: "Favicon",
  allowedTypes: [
    "image/png",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
  ],
  maxBytes: 512 * 1024, // 512 KB
  minDim: 16,
  maxDim: 512,
};

export type ValidationResult = { ok: boolean; error?: string };

/** Sync checks that don't touch the DOM. */
export function validateImageBasics(
  file: File,
  c: ImageConstraints,
): ValidationResult {
  if (!file.type || !file.type.startsWith("image/")) {
    return { ok: false, error: `${c.label} must be an image file.` };
  }
  if (!c.allowedTypes.includes(file.type)) {
    return {
      ok: false,
      error: `${c.label} must be one of: ${c.allowedTypes
        .map((t) => t.replace("image/", "").toUpperCase())
        .join(", ")}.`,
    };
  }
  if (file.size > c.maxBytes) {
    const mb = (c.maxBytes / (1024 * 1024)).toFixed(2);
    return { ok: false, error: `${c.label} must be under ${mb} MB.` };
  }
  if (file.size === 0) {
    return { ok: false, error: `${c.label} file is empty.` };
  }
  return { ok: true };
}

/** DOM-only pixel-dimension check. Skips SVG (vector, no intrinsic size). */
export async function validateImageDimensions(
  file: File,
  c: ImageConstraints,
): Promise<ValidationResult> {
  if (file.type === "image/svg+xml") return { ok: true };
  // ICO files skip: browsers vary on decoding via <img>.
  if (
    file.type === "image/x-icon" ||
    file.type === "image/vnd.microsoft.icon"
  ) {
    return { ok: true };
  }

  const url = URL.createObjectURL(file);
  try {
    const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => reject(new Error(`${c.label} could not be decoded.`));
      img.src = url;
    });
    if (dims.w < c.minDim || dims.h < c.minDim) {
      return {
        ok: false,
        error: `${c.label} must be at least ${c.minDim}×${c.minDim} px (got ${dims.w}×${dims.h}).`,
      };
    }
    if (dims.w > c.maxDim || dims.h > c.maxDim) {
      return {
        ok: false,
        error: `${c.label} must be at most ${c.maxDim}×${c.maxDim} px (got ${dims.w}×${dims.h}).`,
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function validateImageFile(
  file: File,
  c: ImageConstraints,
): Promise<ValidationResult> {
  const basics = validateImageBasics(file, c);
  if (!basics.ok) return basics;
  return validateImageDimensions(file, c);
}
