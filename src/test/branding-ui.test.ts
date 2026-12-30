import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const BRAND = "Procure Management";
const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

/**
 * UI-layer regression: guarantees the "Procure Management" brand shows up in
 * every user-visible surface tied to PO / GRN / PRN — page chrome, dashboard
 * header, sidebar, HTML <title>, notification emails, and PDF download
 * artifacts (letterhead + footer + filename convention).
 *
 * Source-level checks (regex/substring) so the suite stays fast and does not
 * require a DOM. Dynamic branding surfaces (Sidebar/Dashboard) are asserted
 * by proving they consume the useBranding hook whose default is the brand.
 */

describe("Procure Management brand in in-app UI headers", () => {
  it("useBranding default appName is 'Procure Management'", () => {
    const src = read("src/hooks/useBranding.tsx");
    expect(src).toMatch(/appName:\s*"Procure Management"/);
  });

  it("Sidebar header renders brand.appName from useBranding", () => {
    const src = read("src/components/Sidebar.tsx");
    expect(src).toMatch(/from ["']@\/hooks\/useBranding["']/);
    expect(src).toMatch(/useBranding\(\)/);
    expect(src).toMatch(/\{brand\.appName\}/);
  });

  it("Dashboard header renders appName from useBranding", () => {
    const src = read("src/pages/Dashboard.tsx");
    expect(src).toMatch(/from ["']@\/hooks\/useBranding["']/);
    expect(src).toMatch(/\{appName\}\s*Dashboard/);
    expect(src).toMatch(/\{appName\}\s*Overview/);
  });

  it("index.html <title> and social meta advertise Procure Management", () => {
    const html = read("index.html");
    expect(html).toMatch(/<title>[^<]*Procure Management[^<]*<\/title>/);
    expect(html).toMatch(/property="og:title"[^>]*Procure Management/);
    expect(html).toMatch(/name="twitter:title"[^>]*Procure Management/);
  });
});

describe("Procure Management brand in PO/GRN/PRN download artifacts", () => {
  const PDF_TARGETS = [
    { label: "PO", path: "src/lib/poPdfGenerator.ts", filenameToken: "po.po_number" },
    { label: "GRN", path: "src/lib/grnPdfGenerator.ts", filenameToken: "grnNumber" },
    { label: "PRN", path: "src/lib/prnPdfGenerator.ts", filenameToken: "prnNumber" },
  ];

  it.each(PDF_TARGETS)("$label PDF letterhead prints the brand", ({ path }) => {
    expect(read(path)).toMatch(/doc\.text\(\s*"Procure Management"/);
  });

  it.each(PDF_TARGETS)("$label PDF footer credits the brand", ({ path }) => {
    expect(read(path)).toMatch(/\|\s*Procure Management/);
  });

  it.each(PDF_TARGETS)(
    "$label PDF download filename is derived from its document number",
    ({ path, filenameToken }) => {
      const src = read(path);
      const escaped = filenameToken.replace(/\./g, "\\.");
      const re = new RegExp(`doc\\.save\\(\\s*\`\\$\\{${escaped}\\}\\.pdf\``);
      expect(src).toMatch(re);
    },
  );

  it("no PDF generator retains the legacy IT Asset Manager brand", () => {
    for (const { path } of PDF_TARGETS) {
      expect(read(path)).not.toMatch(/IT Asset Manager|IT Asset Management/);
    }
  });
});

describe("Procure Management brand in PO notification emails", () => {
  it("send-po-email builder sets Resend `from` to Procure Management", () => {
    const src = read("supabase/functions/send-po-email/emailBuilder.ts");
    expect(src).toMatch(/RESEND_FROM\s*=\s*"Procure Management\s*<[^>]+>"/);
  });

  it("PO auto-send email body signs off as Procure Management", () => {
    expect(read("src/lib/sendPOEmail.ts")).toMatch(
      /Best regards,\\n\s*Procure Management/,
    );
  });

  it("manual PO email dialog signs off as Procure Management", () => {
    expect(read("src/components/EmailPODialog.tsx")).toMatch(
      /Best regards,\\n\s*Procure Management/,
    );
  });

  it("no PO email surface retains the legacy brand", () => {
    const paths = [
      "supabase/functions/send-po-email/index.ts",
      "src/lib/sendPOEmail.ts",
      "src/components/EmailPODialog.tsx",
    ];
    for (const p of paths) {
      expect(read(p)).not.toMatch(/IT Asset Manager|IT Asset Management/);
    }
  });

  it("brand string appears in every PO/GRN/PRN email + PDF source", () => {
    const paths = [
      "src/lib/poPdfGenerator.ts",
      "src/lib/grnPdfGenerator.ts",
      "src/lib/prnPdfGenerator.ts",
      "supabase/functions/send-po-email/emailBuilder.ts",
      "src/lib/sendPOEmail.ts",
      "src/components/EmailPODialog.tsx",
    ];
    for (const p of paths) expect(read(p)).toContain(BRAND);
  });
});
