import { ApiError } from "../utils/response.js";
import { z } from "zod";

const licenseDetailSchema = z.object({
  product_name: z.string().min(1),
  publisher: z.string().optional(),
  license_key: z.string().optional(),
  license_type: z.string().optional(),
  seats_total: z.number().int().optional(),
  start_date: z.string().optional(),
  expiry_date: z.string().optional(),
  support_term: z.string().optional(),
  cost: z.number().optional(),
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

export type InvoiceLicenseDetail = z.infer<typeof licenseDetailSchema>;

export interface ExtractionOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function parseLicenseDetails(payload: unknown): InvoiceLicenseDetail[] {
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

  const parsed = z.object({
    software_licenses: z.array(licenseDetailSchema),
  }).strict().safeParse(argumentsValue);
  if (!parsed.success) {
    throw new ApiError(502, "INVALID_EXTRACTION_RESPONSE", "The extraction provider returned incomplete license data.");
  }

  return parsed.data.software_licenses;
}

export async function extractInvoiceSoftwareLicenses(
  file: Buffer,
  mimeType: string,
  apiKey: string,
  options: ExtractionOptions = {},
): Promise<InvoiceLicenseDetail[]> {
  if (!apiKey) {
    throw new ApiError(503, "EXTRACTION_NOT_CONFIGURED", "Invoice extraction is not configured.");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const prompt = [
    "Analyze this invoice and extract every software or license line item explicitly printed on it.",
    "For each item, return product name, publisher, license key, license type, number of seats,",
    "start date, expiry date, support or subscription term, and line-item cost when present.",
    "Do not infer missing values. Return an empty array if the invoice contains no software license.",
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
              description: "Extract software license line items from the invoice.",
              parameters: {
                type: "object",
                properties: {
                  software_licenses: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        product_name: { type: "string" },
                        publisher: { type: "string" },
                        license_key: { type: "string" },
                        license_type: { type: "string" },
                        seats_total: { type: "integer" },
                        start_date: { type: "string" },
                        expiry_date: { type: "string" },
                        support_term: { type: "string" },
                        cost: { type: "number" },
                      },
                      required: ["product_name"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["software_licenses"],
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

    return parseLicenseDetails(payload);
  }

  throw new ApiError(502, "EXTRACTION_PROVIDER_FAILED", "Invoice extraction failed.");
}
