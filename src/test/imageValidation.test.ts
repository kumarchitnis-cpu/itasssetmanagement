import { describe, it, expect } from "vitest";
import {
  FAVICON_CONSTRAINTS,
  LOGO_CONSTRAINTS,
  validateImageBasics,
} from "@/lib/imageValidation";

function fakeFile(name: string, type: string, size: number): File {
  // Node's Vitest ships a `File` polyfill; the size is what matters here.
  const bytes = new Uint8Array(size);
  return new File([bytes], name, { type });
}

describe("validateImageBasics (client-side upload guard)", () => {
  describe("logo", () => {
    it("accepts a valid PNG under the size limit", () => {
      const f = fakeFile("logo.png", "image/png", 100 * 1024);
      expect(validateImageBasics(f, LOGO_CONSTRAINTS)).toEqual({ ok: true });
    });

    it("rejects a non-image file", () => {
      const f = fakeFile("logo.pdf", "application/pdf", 1024);
      const r = validateImageBasics(f, LOGO_CONSTRAINTS);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/image/i);
    });

    it("rejects a disallowed image MIME (GIF)", () => {
      const f = fakeFile("logo.gif", "image/gif", 1024);
      const r = validateImageBasics(f, LOGO_CONSTRAINTS);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/PNG.*JPEG.*WEBP.*SVG/);
    });

    it("rejects files over 2 MB", () => {
      const f = fakeFile("big.png", "image/png", 3 * 1024 * 1024);
      const r = validateImageBasics(f, LOGO_CONSTRAINTS);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/under 2\.00 MB/);
    });

    it("rejects an empty file", () => {
      const f = fakeFile("empty.png", "image/png", 0);
      const r = validateImageBasics(f, LOGO_CONSTRAINTS);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/empty/i);
    });
  });

  describe("favicon", () => {
    it("accepts a small ICO", () => {
      const f = fakeFile("favicon.ico", "image/x-icon", 4096);
      expect(validateImageBasics(f, FAVICON_CONSTRAINTS)).toEqual({ ok: true });
    });

    it("rejects WEBP (not allowed for favicons)", () => {
      const f = fakeFile("f.webp", "image/webp", 4096);
      const r = validateImageBasics(f, FAVICON_CONSTRAINTS);
      expect(r.ok).toBe(false);
    });

    it("rejects favicons above the 512 KB cap", () => {
      const f = fakeFile("f.png", "image/png", 600 * 1024);
      const r = validateImageBasics(f, FAVICON_CONSTRAINTS);
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/under 0\.50 MB/);
    });
  });
});
