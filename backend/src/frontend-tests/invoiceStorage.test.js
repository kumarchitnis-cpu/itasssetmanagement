import { describe, expect, it } from "vitest";
import { downloadInvoiceAttachment } from "../../../src/lib/invoiceStorage.ts";

describe("frontend invoice storage reference resolution", () => {
  it("downloads the selected invoice from the existing invoices bucket", async () => {
    const requested = [];
    const blob = new Blob(["invoice"], { type: "application/pdf" });
    const storage = {
      from(bucket) {
        return {
          async download(key) {
            requested.push({ bucket, key });
            return { data: blob, error: null };
          },
        };
      },
    };

    const result = await downloadInvoiceAttachment(storage, "invoice-123.pdf");

    expect(requested).toEqual([{ bucket: "invoices", key: "invoice-123.pdf" }]);
    expect(result).toEqual({ blob, storageKey: "invoice-123.pdf" });
  });

  it("resolves signed storage URLs to object keys without forwarding URL tokens", async () => {
    const requested = [];
    const storage = {
      from() {
        return {
          async download(key) {
            requested.push(key);
            return { data: new Blob(["image"], { type: "image/png" }), error: null };
          },
        };
      },
    };

    await downloadInvoiceAttachment(
      storage,
      "https://project.supabase.co/storage/v1/object/sign/invoices/folder%2Finvoice.png?token=secret",
    );

    expect(requested).toEqual(["folder/invoice.png"]);
  });

  it("surfaces inaccessible stored files as an explicit error", async () => {
    const storage = {
      from() {
        return {
          async download() {
            return { data: null, error: { message: "Object not found" } };
          },
        };
      },
    };

    await expect(downloadInvoiceAttachment(storage, "missing.pdf"))
      .rejects.toThrow("Unable to retrieve invoice attachment from private storage: Object not found");
  });
});
