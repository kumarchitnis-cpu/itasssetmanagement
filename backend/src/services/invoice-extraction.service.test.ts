import { describe, expect, it } from "vitest";
import { extractInvoiceData } from "./invoice-extraction.service.js";

function gatewayResponse(
  licenses: unknown[],
  invoiceDetails: Record<string, unknown> = { invoice_number: "INV-100" },
) {
  return new Response(JSON.stringify({
    choices: [{
      message: {
        tool_calls: [{
          function: {
            name: "extract_invoice_data",
            arguments: JSON.stringify({
              invoice_details: invoiceDetails,
              software_licenses: licenses,
            }),
          },
        }],
      },
    }],
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("invoice extraction", () => {
  it("returns invoice metadata and validated license details from the existing provider", async () => {
    let requestBody = "";
    const fetchImpl: typeof fetch = async (_input, init) => {
      requestBody = String(init?.body);
      return gatewayResponse([{
        product_name: "BigBasket Suite",
        publisher: "BigBasket",
        seats_total: 3,
      }], {
        vendor_name: "BigBasket",
        vendor_gstin: "29ABCDE1234F1Z5",
        invoice_number: "INV-100",
        invoice_date: "2026-01-15",
        due_date: "2026-02-14",
        po_number: "PO-10",
        invoice_subtotal: 100,
        total_gst: 18,
        total_amount: 118,
        currency: "INR",
        line_items: [{
          description: "Annual software license",
          quantity: 1,
          unit_price: 100,
          taxable_amount: 100,
          total_amount: 118,
          hsn_sac_code: "998314",
        }],
      });
    };

    const details = await extractInvoiceData(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl },
    );

    expect(details.invoice_details).toMatchObject({
      vendor_name: "BigBasket",
      vendor_gstin: "29ABCDE1234F1Z5",
      invoice_number: "INV-100",
      invoice_date: "2026-01-15",
      due_date: "2026-02-14",
      po_number: "PO-10",
      invoice_subtotal: 100,
      total_gst: 18,
      total_amount: 118,
      currency: "INR",
      line_items: [{
        description: "Annual software license",
        quantity: 1,
        unit_price: 100,
        taxable_amount: 100,
        total_amount: 118,
        hsn_sac_code: "998314",
      }],
    });
    expect(details.software_license_details).toEqual([{
      product_name: "BigBasket Suite",
      publisher: "BigBasket",
      seats_total: 3,
    }]);
    expect(JSON.parse(requestBody).model).toBe("google/gemini-2.5-flash");
  });

  it("retries transient provider failures", async () => {
    let attempts = 0;
    const fetchImpl: typeof fetch = async () => {
      attempts += 1;
      return attempts === 1 ? new Response(null, { status: 503 }) : gatewayResponse([]);
    };

    const details = await extractInvoiceData(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl, retryDelayMs: 0 },
    );

    expect(attempts).toBe(2);
    expect(details.software_license_details).toEqual([]);
  });

  it("reports a timeout after bounded retries", async () => {
    const fetchImpl: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });

    await expect(extractInvoiceData(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl, timeoutMs: 1, retryDelayMs: 0 },
    )).rejects.toMatchObject({ code: "EXTRACTION_TIMEOUT" });
  });

  it("rejects incomplete provider output without accepting partial invoice data", async () => {
    const fetchImpl: typeof fetch = async () => gatewayResponse([{ publisher: "Missing product name" }]);

    await expect(extractInvoiceData(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl },
    )).rejects.toMatchObject({ code: "INVALID_EXTRACTION_RESPONSE" });
  });
});
