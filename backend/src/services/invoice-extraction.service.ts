import { z } from "zod";
import { ApiError } from "../utils/response.js";

const nullableText = z.string().nullable().optional();
const nullableNumber = z.number().nullable().optional();

const invoiceDetailsSchema = z.object({
  vendor_name: nullableText,
  invoice_number: nullableText,
  invoice_date: nullableText,
  po_number: nullableText,
  invoice_subtotal: nullableNumber,
  taxable_amount: nullableNumber,
  unit_price: nullableNumber,
  cgst_amount: nullableNumber,
  sgst_amount: nullableNumber,
  igst_amount: nullableNumber,
  total_gst: nullableNumber,
  total_amount: nullableNumber,
  currency: nullableText,
}).strict();

const licenseDetailSchema = z.object({
  product_name: z.string().min(1),
  description: nullableText,
  publisher: nullableText,
  license_key: nullableText,
  license_type: nullableText,
  seats_total: nullableNumber,
  quantity: nullableNumber,
  unit_price: nullableNumber,
  cost: nullableNumber,
  start_date: nullableText,
  expiry_date: nullableText,
  support_term: nullableText,
  hsn: nullableText,
}).strict();

const extractionArgumentsSchema = z.object({
  invoice_details: invoiceDetailsSchema,
  software_licenses: z.array(licenseDetailSchema),
}).strict();

const gatewayResponseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({
      tool_calls: z.array(z.object({
        function: z.object({
          name: z.string(),
          arguments: z.string(),
        }),
      })),
    }),
  })),
});

const MAX_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_RETRY_DELAY_MS = 250;

export type InvoiceDetails = z.infer<typeof invoiceDetailsSchema>;
export type InvoiceLicenseDetail = z.infer<typeof licenseDetailSchema>;

export interface InvoiceExtraction {
  invoice_details: InvoiceDetails;
  software_license_details: InvoiceLicenseDetail[];
}

export interface ExtractionOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function parseInvoiceExtraction(payload: unknown): InvoiceExtraction {
  const response = gatewayResponseSchema.safeParse(payload);
  const toolCall = response.success
    ? response.data.choices[0]?.message.tool_calls.find(
      (call) => call.function.name === "extract_invoice_data",
    )
    : undefined;
  if (!toolCall) {
    throw new ApiError(502, "INVALID_EXTRACTION_RESPONSE", "The extraction provider returned an invalid response.");
  }

  let argumentsValue: unknown;
  try {
    argumentsValue = JSON.parse(toolCall.function.arguments);
  } catch {
    throw new ApiError(502, "INVALID_EXTRACTION_RESPONSE", "The extraction provider returned invalid invoice data.");
  }

  const parsed = extractionArgumentsSchema.safeParse(argumentsValue);
  if (!parsed.success) {
    throw new ApiError(502, "INVALID_EXTRACTION_RESPONSE", "The extraction provider returned incomplete invoice data.");
  }

  return {
    invoice_details: parsed.data.invoice_details,
    software_license_details: parsed.data.software_licenses,
  };
}

export async function extractInvoiceData(
  file: Buffer,
  mimeType: string,
  apiKey: string,
  options: ExtractionOptions = {},
): Promise<InvoiceExtraction> {
  if (!apiKey) {
    throw new ApiError(503, "EXTRACTION_NOT_CONFIGURED", "Invoice extraction is not configured.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const prompt = [
    "Analyze this invoice and extract the vendor name, invoice number, invoice date, purchase order reference,",
    "subtotal/taxable amount, unit price, CGST, SGST, IGST, total GST, grand total, and currency when printed.",
    "Also extract each explicitly listed software/license item: product name, description, publisher,",
    "license type, quantity/seats, unit price, line cost, license key, start date, expiry date, support term,",
    "and HSN code when present. Do not infer missing values. Return an empty software_licenses array when none exist.",
  ].join(" ");
  const fileDataUrl = `data:${mimeType};base64,${file.toString("base64")}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response | undefined;
    let payload: unknown;

    try {
      response = await fetchImpl("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [{
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: fileDataUrl } },
            ],
          }],
          tools: [{
            type: "function",
            function: {
              name: "extract_invoice_data",
              description: "Extract invoice details and software license line items.",
              parameters: {
                type: "object",
                properties: {
                  invoice_details: {
                    type: "object",
                    properties: {
                      vendor_name: { type: "string" },
                      invoice_number: { type: "string" },
                      invoice_date: { type: "string" },
                      po_number: { type: "string" },
                      invoice_subtotal: { type: "number" },
                      taxable_amount: { type: "number" },
                      unit_price: { type: "number" },
                      cgst_amount: { type: "number" },
                      sgst_amount: { type: "number" },
                      igst_amount: { type: "number" },
                      total_gst: { type: "number" },
                      total_amount: { type: "number" },
                      currency: { type: "string" },
                    },
                    additionalProperties: false,
                  },
                  software_licenses: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        product_name: { type: "string" },
                        description: { type: "string" },
                        publisher: { type: "string" },
                        license_key: { type: "string" },
                        license_type: { type: "string" },
                        seats_total: { type: "integer" },
                        quantity: { type: "number" },
                        unit_price: { type: "number" },
                        cost: { type: "number" },
                        start_date: { type: "string" },
                        expiry_date: { type: "string" },
                        support_term: { type: "string" },
                        hsn: { type: "string" },
                      },
                      required: ["product_name"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["invoice_details", "software_licenses"],
                additionalProperties: false,
              },
            },
          }],
          tool_choice: { type: "function", function: { name: "extract_invoice_data" } },
        }),
      });

      if (response.ok) {
        payload = await response.json();
      }
    } catch {
      if (controller.signal.aborted) {
        if (attempt === MAX_ATTEMPTS) {
          clearTimeout(timeout);
          throw new ApiError(504, "EXTRACTION_TIMEOUT", "Invoice extraction timed out.");
        }
      } else if (response) {
        clearTimeout(timeout);
        throw new ApiError(502, "INVALID_EXTRACTION_RESPONSE", "The extraction provider returned invalid JSON.");
      } else if (attempt === MAX_ATTEMPTS) {
        clearTimeout(timeout);
        throw new ApiError(502, "EXTRACTION_PROVIDER_UNAVAILABLE", "The extraction provider could not be reached.");
      }

      if (controller.signal.aborted || !response) {
        await delay(retryDelayMs * attempt);
        continue;
      }
    } finally {
      clearTimeout(timeout);
    }

    if (!response) {
      throw new ApiError(502, "EXTRACTION_PROVIDER_UNAVAILABLE", "The extraction provider could not be reached.");
    }

    if (!response.ok) {
      if (response.status === 402) {
        throw new ApiError(503, "EXTRACTION_CREDITS_UNAVAILABLE", "Invoice extraction is temporarily unavailable.");
      }
      if (response.status === 429 || response.status >= 500) {
        if (attempt < MAX_ATTEMPTS) {
          await delay(retryDelayMs * attempt);
          continue;
        }
        throw new ApiError(503, "EXTRACTION_PROVIDER_BUSY", "Invoice extraction is temporarily unavailable.");
      }
      throw new ApiError(502, "EXTRACTION_PROVIDER_FAILED", "The extraction provider rejected the request.");
    }

    return parseInvoiceExtraction(payload);
  }

  throw new ApiError(502, "EXTRACTION_PROVIDER_FAILED", "Invoice extraction failed.");
}
