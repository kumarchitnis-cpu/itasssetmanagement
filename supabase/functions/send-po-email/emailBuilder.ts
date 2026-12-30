/**
 * Pure builder helpers for the send-po-email edge function.
 *
 * Extracted so the Vitest e2e test can invoke the exact same payload +
 * HTTP request the edge function issues, while mocking the Resend `fetch`.
 * No Deno-only APIs are referenced here so this module works in both
 * Deno (edge function runtime) and Node/Vitest (test runtime).
 */

export interface POLineItem {
  item_description?: string | null;
  hsn?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  amount?: number | string | null;
}

export interface BuildEmailInput {
  to: string;
  subject: string;
  body_text: string;
  po_number: string;
  lineItems: POLineItem[];
}

export interface ResendEmailPayload {
  from: string;
  to: string[];
  subject: string;
  html: string;
}

export const RESEND_FROM = "Procure Management <onboarding@resend.dev>";
export const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function buildResendEmail(input: BuildEmailInput): ResendEmailPayload {
  const itemsHtml = input.lineItems
    .map(
      (li) =>
        `<tr><td style="border:1px solid #ddd;padding:8px">${li.item_description || ""}</td><td style="border:1px solid #ddd;padding:8px">${li.hsn || ""}</td><td style="border:1px solid #ddd;padding:8px;text-align:right">${li.quantity || 0}</td><td style="border:1px solid #ddd;padding:8px;text-align:right">₹${Number(li.unit_price || 0).toLocaleString()}</td><td style="border:1px solid #ddd;padding:8px;text-align:right">₹${Number(li.amount || 0).toLocaleString()}</td></tr>`,
    )
    .join("");

  const grandTotal = input.lineItems.reduce(
    (sum, li) => sum + Number(li.amount || 0),
    0,
  );

  const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:#0f766e;color:white;padding:20px;border-radius:8px 8px 0 0">
          <h1 style="margin:0;font-size:20px">Purchase Order: ${input.po_number}</h1>
        </div>
        <div style="padding:20px;background:#f9fafb;border:1px solid #e5e7eb">
          <p style="white-space:pre-line">${input.body_text}</p>
          ${input.lineItems.length > 0 ? `
          <h3 style="margin-top:20px">Line Items</h3>
          <table style="width:100%;border-collapse:collapse;font-size:13px">
            <thead><tr style="background:#0f766e;color:white">
              <th style="border:1px solid #ddd;padding:8px;text-align:left">Description</th>
              <th style="border:1px solid #ddd;padding:8px">HSN</th>
              <th style="border:1px solid #ddd;padding:8px;text-align:right">Qty</th>
              <th style="border:1px solid #ddd;padding:8px;text-align:right">Unit Price</th>
              <th style="border:1px solid #ddd;padding:8px;text-align:right">Amount</th>
            </tr></thead>
            <tbody>${itemsHtml}</tbody>
            <tfoot><tr style="background:#f0f0f0;font-weight:bold">
              <td colspan="4" style="border:1px solid #ddd;padding:8px;text-align:right">Grand Total</td>
              <td style="border:1px solid #ddd;padding:8px;text-align:right">₹${grandTotal.toLocaleString()}</td>
            </tr></tfoot>
          </table>
          ` : ""}
        </div>
      </div>
    `;

  return {
    from: RESEND_FROM,
    to: [input.to],
    subject: input.subject,
    html,
  };
}

export function buildResendRequestInit(
  apiKey: string,
  payload: ResendEmailPayload,
): RequestInit {
  return {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  };
}

/**
 * Fetches Resend using the injected `fetchImpl` (defaults to global fetch).
 * The `fetchImpl` seam is the mock point for the e2e test.
 */
export async function sendResendEmail(
  apiKey: string,
  payload: ResendEmailPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  return fetchImpl(RESEND_ENDPOINT, buildResendRequestInit(apiKey, payload));
}
