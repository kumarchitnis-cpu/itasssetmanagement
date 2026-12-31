import { describe, expect, it } from "vitest";
import { extractInvoiceSoftwareLicenses } from "./invoice-extraction.service.js";

function gatewayResponse(licenses: unknown[]) {
  return new Response(JSON.stringify({
    choices: [{
      message: {
        tool_calls: [{
          function: {
            name: "extract_invoice_data",
            arguments: JSON.stringify({ software_licenses: licenses }),
          },
        }],
      },
    }],
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("invoice software-license extraction", () => {
  it("returns validated license details from the existing provider response", async () => {
    let requestBody = "";
    const fetchImpl: typeof fetch = async (_input, init) => {
      requestBody = String(init?.body);
      return gatewayResponse([{
        product_name: "BigBasket Suite",
        publisher: "BigBasket",
        seats_total: 3,
      }]);
    };

    const details = await extractInvoiceSoftwareLicenses(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl },
    );

    expect(details).toEqual([{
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

    const details = await extractInvoiceSoftwareLicenses(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl, retryDelayMs: 0 },
    );

    expect(attempts).toBe(2);
    expect(details).toEqual([]);
  });

  it("reports a timeout after bounded retries", async () => {
    const fetchImpl: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });

    await expect(extractInvoiceSoftwareLicenses(
      Buffer.from("%PDF-1.7"),
      "application/pdf",
      "test-api-key",
      { fetchImpl, timeoutMs: 1, retryDelayMs: 0 },
    )).rejects.toMatchObject({ code: "EXTRACTION_TIMEOUT" });
  });
});
