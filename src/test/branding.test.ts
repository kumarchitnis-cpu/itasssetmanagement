import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const BRAND = "Procure Management";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

/**
 * Quick regression suite: every exported PDF and every email template
 * must render the "Procure Management" brand in its header/signature.
 *
 * These are source-level assertions so they run fast (no jsPDF/DOM boot),
 * catch accidental renames, and cover both client PDFs and edge-function
 * email HTML in one pass.
 */

interface Target {
  label: string;
  path: string;
  // A regex proving the brand appears in the header/letterhead area — not
  // buried anywhere in the file.
  headerPattern: RegExp;
}

const PDF_TARGETS: Target[] = [
  {
    label: "Purchase Order PDF",
    path: "src/lib/poPdfGenerator.ts",
    // Letterhead: doc.text("Procure Management", 14, 20)
    headerPattern: /doc\.text\(\s*"Procure Management"\s*,\s*14\s*,\s*20\s*\)/,
  },
  {
    label: "GRN PDF",
    path: "src/lib/grnPdfGenerator.ts",
    headerPattern: /doc\.text\(\s*"Procure Management"\s*,\s*14\s*,\s*20\s*\)/,
  },
  {
    label: "PRN PDF",
    path: "src/lib/prnPdfGenerator.ts",
    headerPattern: /doc\.text\(\s*"Procure Management"\s*,\s*14\s*,\s*20\s*\)/,
  },
];

const EMAIL_TARGETS: Target[] = [
  {
    label: "PO email builder (Resend `from`)",
    path: "supabase/functions/send-po-email/emailBuilder.ts",
    headerPattern: /RESEND_FROM\s*=\s*"Procure Management\s*<[^>]+>"/,
  },
  {
    label: "PO auto-send email body",
    path: "src/lib/sendPOEmail.ts",
    // Signature line at the bottom of the plaintext body
    headerPattern: /Best regards,\\n\s*Procure Management/,
  },
  {
    label: "Manual PO email dialog body",
    path: "src/components/EmailPODialog.tsx",
    headerPattern: /Best regards,\\n\s*Procure Management/,
  },
];

describe("Procure Management branding in exported PDFs", () => {
  it.each(PDF_TARGETS)("$label contains the brand", ({ path }) => {
    expect(read(path)).toContain(BRAND);
  });

  it.each(PDF_TARGETS)("$label prints the brand in the letterhead header", ({
    path,
    headerPattern,
  }) => {
    expect(read(path)).toMatch(headerPattern);
  });

  it.each(PDF_TARGETS)("$label footer credits Procure Management", ({ path }) => {
    // Footer line: `Generated on ... | Procure Management`
    expect(read(path)).toMatch(/\|\s*Procure Management/);
  });

  it("no PDF generator still references the old brand", () => {
    for (const { path } of PDF_TARGETS) {
      const src = read(path);
      expect(src).not.toMatch(/IT Asset Manager|IT Asset Management/);
    }
  });
});

describe("Procure Management branding in email templates", () => {
  it.each(EMAIL_TARGETS)("$label contains the brand", ({ path }) => {
    expect(read(path)).toContain(BRAND);
  });

  it.each(EMAIL_TARGETS)("$label renders the brand in its header/signature", ({
    path,
    headerPattern,
  }) => {
    expect(read(path)).toMatch(headerPattern);
  });

  it("no email template still references the old brand", () => {
    for (const { path } of EMAIL_TARGETS) {
      const src = read(path);
      expect(src).not.toMatch(/IT Asset Manager|IT Asset Management/);
    }
  });
});
