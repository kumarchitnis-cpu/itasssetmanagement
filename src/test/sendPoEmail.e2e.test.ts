import { describe, it, expect, vi } from "vitest";
import {
  buildResendEmail,
  buildResendRequestInit,
  sendResendEmail,
  RESEND_ENDPOINT,
  RESEND_FROM,
} from "../../supabase/functions/send-po-email/emailBuilder";

/**
 * End-to-end regression for the send-po-email edge function.
 *
 * We exercise the *exact* payload + `fetch` request the edge function
 * issues (both are extracted into `emailBuilder.ts` and reused here), and
 * stub Resend by injecting a mock `fetch`. Assertions cover:
 *
 *  - HTTP method, endpoint, and required headers.
 *  - Resend `from` = "Procure Management <onboarding@resend.dev>".
 *  - Subject and recipient echo the caller's input verbatim.
 *  - HTML body renders the PO number, prose body, line-items table,
 *    grand total, and the Procure Management branded header block.
 *  - Non-2xx Resend responses surface through unchanged.
 */

const API_KEY = "re_test_key_do_not_use";

const FIXTURE = {
  to: "vendor@example.com",
  subject: "Purchase Order PO-2026-000123",
  body_text: "Dear Vendor,\nPlease acknowledge receipt of the attached PO.",
  po_number: "PO-2026-000123",
  lineItems: [
    {
      item_description: "Dell Latitude 7440",
      hsn: "8471",
      quantity: 2,
      unit_price: 95000,
      amount: 190000,
    },
    {
      item_description: "Extended warranty (3y)",
      hsn: "9987",
      quantity: 2,
      unit_price: 8500,
      amount: 17000,
    },
  ],
};

describe("send-po-email e2e (Resend mocked)", () => {
  it("builds a Resend payload with correct from/to/subject", () => {
    const payload = buildResendEmail(FIXTURE);
    expect(payload.from).toBe(RESEND_FROM);
    expect(payload.from).toContain("Procure Management");
    expect(payload.to).toEqual([FIXTURE.to]);
    expect(payload.subject).toBe(FIXTURE.subject);
  });

  it("renders PO number, body text, line items and grand total in the HTML", () => {
    const { html } = buildResendEmail(FIXTURE);
    expect(html).toContain(`Purchase Order: ${FIXTURE.po_number}`);
    expect(html).toContain("Dear Vendor,");
    expect(html).toContain("Please acknowledge receipt of the attached PO.");
    expect(html).toContain("Dell Latitude 7440");
    expect(html).toContain("Extended warranty (3y)");
    // Grand total = 190000 + 17000 = 207000 — rendered with locale separators.
    expect(html).toMatch(/Grand Total/);
    expect(html).toMatch(/207,000/);
  });

  it("omits the line-items table when there are no line items", () => {
    const { html } = buildResendEmail({ ...FIXTURE, lineItems: [] });
    expect(html).not.toContain("<table");
    expect(html).toContain(`Purchase Order: ${FIXTURE.po_number}`);
  });

  it("builds correct HTTP request headers for Resend", () => {
    const init = buildResendRequestInit(API_KEY, buildResendEmail(FIXTURE));
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(headers["Content-Type"]).toBe("application/json");
    const parsed = JSON.parse(init.body as string);
    expect(parsed.from).toBe(RESEND_FROM);
    expect(parsed.subject).toBe(FIXTURE.subject);
    expect(parsed.to).toEqual([FIXTURE.to]);
    expect(typeof parsed.html).toBe("string");
  });

  it("sendResendEmail invokes fetch with the exact endpoint, headers, and body", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "email_mock_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const payload = buildResendEmail(FIXTURE);
    const res = await sendResendEmail(API_KEY, payload, mockFetch as unknown as typeof fetch);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(headers["Content-Type"]).toBe("application/json");

    const sent = JSON.parse(init.body as string);
    expect(sent.from).toBe(RESEND_FROM);
    expect(sent.from).toContain("Procure Management");
    expect(sent.to).toEqual([FIXTURE.to]);
    expect(sent.subject).toBe(FIXTURE.subject);
    expect(sent.html).toContain(`Purchase Order: ${FIXTURE.po_number}`);
    expect(sent.html).toContain("Dell Latitude 7440");

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.id).toBe("email_mock_123");
  });

  it("propagates Resend error status when the mock returns non-2xx", async () => {
    const mockFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: "invalid api key" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const res = await sendResendEmail(
      "bad-key",
      buildResendEmail(FIXTURE),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.message).toBe("invalid api key");
  });
});
