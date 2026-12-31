import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createClient } from "@supabase/supabase-js";
import { createApp } from "./app.js";
import type { Environment } from "./config/environment.js";

const testUser = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.com",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const environment = {
  PORT: 5000,
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-only-key",
  FRONTEND_URL: ["http://localhost:8080"],
  MAX_FILE_SIZE_MB: 15,
  LOVABLE_API_KEY: "",
} satisfies Environment;

function createTestApp(
  role = "manager",
  apiKey = environment.LOVABLE_API_KEY,
  observeAdminRequest?: (url: string, init?: RequestInit) => void,
) {
  const supabase = createClient(
    environment.SUPABASE_URL,
    environment.SUPABASE_SERVICE_ROLE_KEY,
    {
      global: {
        fetch: async (input, init) => {
          const url = String(input);
          observeAdminRequest?.(url, init);
          const body = url.includes("/auth/v1/user")
            ? testUser
            : url.includes("/rest/v1/user_roles")
              ? { role }
              : {};
          return new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      },
    },
  );
  return createApp({ ...environment, LOVABLE_API_KEY: apiKey }, supabase);
}

function gatewayResponse(invoiceDetails: Record<string, unknown>) {
  return new Response(JSON.stringify({
    choices: [{
      message: {
        tool_calls: [{
          function: {
            name: "extract_invoice_data",
            arguments: JSON.stringify({
              invoice_details: invoiceDetails,
              software_licenses: [{ product_name: "BigBasket Suite", seats_total: 3 }],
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

function mockInvoicePipeline(
  invoiceDetails: Record<string, unknown> = {
    vendor_name: "BigBasket",
    invoice_number: "INV-10",
    invoice_date: "2026-01-15",
    po_number: "PO-10",
    total_amount: 300,
    vendor_gstin: "29ABCDE1234F1Z5",
    total_gst: 54,
    due_date: "2026-02-14",
    currency: "INR",
    line_items: [{
      description: "Annual software license",
      quantity: 3,
      unit_price: 100,
      hsn_sac_code: "998314",
    }],
  },
  insertResponse = new Response(null, { status: 201 }),
  duplicateInvoice: Record<string, unknown> | null = null,
) {
  let insertedRecord: Record<string, unknown> | undefined;
  let insertedAsset: Record<string, unknown> | undefined;
  const auditRecords: Record<string, unknown>[] = [];
  const warrantyRequests: Record<string, unknown>[] = [];
  let invoiceAuthorization = "";
  let invoiceApiKey = "";
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "ai.gateway.lovable.dev") {
      return gatewayResponse(invoiceDetails);
    }
    if (url.pathname.startsWith("/storage/v1/object/invoices/uploads/")) {
      return new Response(JSON.stringify({ Key: url.pathname }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.pathname === "/rest/v1/purchase_orders") {
      return new Response(JSON.stringify([{ id: "00000000-0000-4000-8000-000000000010" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.pathname === "/rest/v1/invoices" && init?.method !== "POST") {
      return new Response(JSON.stringify(duplicateInvoice ? [duplicateInvoice] : []), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.pathname === "/rest/v1/invoices" && init?.method === "POST") {
      insertedRecord = JSON.parse(String(init.body)) as Record<string, unknown>;
      const requestHeaders = new Headers(init.headers);
      invoiceAuthorization = requestHeaders.get("authorization") ?? "";
      invoiceApiKey = requestHeaders.get("apikey") ?? "";
      return insertResponse;
    }
    if (url.pathname === "/rest/v1/assets" && init?.method === "POST") {
      insertedAsset = JSON.parse(String(init.body)) as Record<string, unknown>;
      return new Response(null, { status: 201 });
    }
    if (url.pathname === "/rest/v1/audit_logs" && init?.method === "POST") {
      auditRecords.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response(null, { status: 201 });
    }
    if (url.pathname === "/functions/v1/warranty-lookup") {
      warrantyRequests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected test request: ${url.pathname}`);
  });
  return () => ({
    insertedRecord,
    insertedAsset,
    auditRecords,
    warrantyRequests,
    invoiceAuthorization,
    invoiceApiKey,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("health endpoint", () => {
  it("reports application availability without accessing Supabase", async () => {
    const response = await request(createTestApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["x-request-id"]).toBeTruthy();
  });

  it("allows the configured frontend origin and rejects unapproved origins", async () => {
    const allowed = await request(createTestApp())
      .get("/health")
      .set("Origin", "http://localhost:8080");
    const rejected = await request(createTestApp())
      .get("/health")
      .set("Origin", "https://unapproved.example");

    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:8080");
    expect(rejected.status).toBe(403);
    expect(rejected.body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  });

  it("handles browser preflight for the authenticated extraction request", async () => {
    const response = await request(createTestApp())
      .options("/api/invoices/extract")
      .set("Origin", "http://localhost:8080")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type,idempotency-key");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:8080");
    expect(response.headers["access-control-allow-headers"]).toContain("authorization");
    expect(response.headers["access-control-allow-headers"]).toContain("idempotency-key");
  });
});

describe("invoice routes", () => {
  it("rejects requests without a Supabase access token", async () => {
    const response = await request(createTestApp()).get("/api/invoices");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("returns a page of invoices through the caller-scoped Supabase client", async () => {
    let authorizationHeader = "";
    let publishableKeyHeader = "";
    vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      expect(String(input)).toContain("/rest/v1/invoices");
      const requestHeaders = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      authorizationHeader = requestHeaders.get("authorization") ?? "";
      publishableKeyHeader = requestHeaders.get("apikey") ?? "";
      return new Response(JSON.stringify([
        { id: "00000000-0000-4000-8000-000000000002", invoice_number: "INV-1" },
      ]), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Range": "0-0/1",
        },
      });
    });

    const response = await request(createTestApp())
      .get("/api/invoices?page=1&limit=10")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(200);
    expect(response.body.data.invoices).toEqual([
      { id: "00000000-0000-4000-8000-000000000002", invoice_number: "INV-1" },
    ]);
    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
    expect(authorizationHeader).toBe("Bearer test-access-token");
    expect(publishableKeyHeader).toBe("test-publishable-key");
  });

  it("rejects invalid invoice pagination", async () => {
    const response = await request(createTestApp())
      .get("/api/invoices?page=0&limit=101")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_PAGINATION");
  });

  it("returns an invoice detail through the caller-scoped Supabase client", async () => {
    const invoiceId = "00000000-0000-4000-8000-000000000002";
    let requestedUrl = "";
    vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0]) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({ id: invoiceId, invoice_number: "INV-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const response = await request(createTestApp())
      .get(`/api/invoices/${invoiceId}`)
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ id: invoiceId, invoice_number: "INV-1" });
    expect(new URL(requestedUrl).searchParams.get("id")).toBe(`eq.${invoiceId}`);
  });

  it("rejects malformed invoice IDs", async () => {
    const response = await request(createTestApp())
      .get("/api/invoices/not-a-uuid")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_INVOICE_ID");
  });

  it("extracts and inserts a validated invoice using only approved columns", async () => {
    const requests = mockInvoicePipeline();

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-upload-1")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      storageKey: expect.stringMatching(/^uploads\/00000000-0000-4000-8000-000000000001\/[a-f0-9]{64}\.pdf$/),
      fileName: "invoice.pdf",
      mimeType: "application/pdf",
      fileSize: 9,
      invoiceData: {
        invoice_number: "INV-10",
        invoice_date: "2026-01-15",
        po_id: "00000000-0000-4000-8000-000000000010",
        vendor_name: "BigBasket",
        total_amount: 300,
        status: "processed",
        software_license_details: [{ product_name: "BigBasket Suite", seats_total: 3 }],
      },
      parsedData: {
        vendor_gstin: "29ABCDE1234F1Z5",
        software_licenses: [{ product_name: "BigBasket Suite", seats_total: 3 }],
      },
    });
    expect(response.body.data.uploadId).toBeTruthy();

    const { insertedRecord, invoiceAuthorization, invoiceApiKey } = requests();
    expect(Object.keys(insertedRecord ?? {}).sort()).toEqual([
      "bank_account_number",
      "bank_branch",
      "bank_ifsc",
      "bank_name",
      "hsn",
      "id",
      "invoice_date",
      "invoice_file_url",
      "invoice_number",
      "item_description",
      "make",
      "model",
      "po_id",
      "po_number_text",
      "quantity",
      "serial_number",
      "status",
      "total_amount",
      "unit_price",
      "vendor_name",
    ]);
    expect(insertedRecord).toMatchObject({
      invoice_number: "INV-10",
      invoice_date: "2026-01-15",
      vendor_name: "BigBasket",
      hsn: "998314",
      quantity: 3,
      unit_price: 100,
      total_amount: 300,
      status: "processed",
    });
    expect(invoiceAuthorization).toBe("Bearer test-access-token");
    expect(invoiceApiKey).toBe("test-publishable-key");
  });

  it("rejects duplicate invoice numbers and removes the newly uploaded object", async () => {
    const adminRequests: Array<{ url: string; method?: string; body?: string }> = [];
    mockInvoicePipeline(undefined, new Response(JSON.stringify({
      code: "23505",
      message: "duplicate key value violates unique constraint",
      details: "Key (invoice_number) already exists.",
      hint: null,
    }), {
      status: 409,
      headers: { "Content-Type": "application/json" },
    }));

    const response = await request(createTestApp(
      "manager",
      "test-api-key",
      (url, init) => adminRequests.push({
        url,
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
      }),
    ))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-upload-duplicate")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DUPLICATE_INVOICE");
    expect(adminRequests.some(({ url, method }) => (
      url.includes("/storage/v1/object/invoices") && method === "DELETE"
    ))).toBe(true);
  });

  it("checks duplicate invoice numbers in vendor context before inserting", async () => {
    const requests = mockInvoicePipeline(undefined, undefined, {
      id: "00000000-0000-4000-8000-000000000020",
      invoice_number: "INV-10",
      vendor_name: "BigBasket",
    });

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-vendor-duplicate")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DUPLICATE_INVOICE");
    expect(requests().insertedRecord).toBeUndefined();
  });

  it("rejects a number used by a different vendor when the schema requires global uniqueness", async () => {
    const requests = mockInvoicePipeline(undefined, undefined, {
      id: "00000000-0000-4000-8000-000000000022",
      invoice_number: "INV-10",
      vendor_name: "Another Vendor",
    });

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-global-conflict")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INVOICE_NUMBER_CONFLICT");
    expect(requests().insertedRecord).toBeUndefined();
  });

  it("preserves invoice asset, audit, and warranty side effects without logging invoice contents", async () => {
    const requests = mockInvoicePipeline({
      vendor_name: "BigBasket",
      invoice_number: "INV-ASSET",
      invoice_date: "2026-01-15",
      make: "Lenovo",
      model: "ThinkPad",
      serial_number: "SERIAL-123",
    });

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-asset-effects")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    const sideEffects = requests();
    expect(response.status).toBe(201);
    expect(sideEffects.insertedAsset).toMatchObject({
      invoice_id: response.body.data.invoiceData.id,
      make: "Lenovo",
      model: "ThinkPad",
      serial_number: "SERIAL-123",
      status: "Active",
      warranty_lookup_status: "pending",
    });
    expect(sideEffects.auditRecords).toHaveLength(2);
    expect(JSON.stringify(sideEffects.auditRecords)).not.toContain("SERIAL-123");
    expect(sideEffects.warrantyRequests).toContainEqual({
      asset_id: sideEffects.insertedAsset?.id,
      make: "Lenovo",
      serial_number: "SERIAL-123",
    });
  });

  it("reuses a stored identical file and returns its saved invoice on retry", async () => {
    const invoiceId = "00000000-0000-4000-8000-000000000021";
    const pdf = Buffer.from("%PDF-1.7\n");
    let storedKey = "";
    let insertCalled = false;
    vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname === "ai.gateway.lovable.dev") {
        return gatewayResponse({
          invoice_number: "INV-10",
          invoice_date: "2026-01-15",
          vendor_name: "BigBasket",
          total_amount: 300,
        });
      }
      if (url.pathname.startsWith("/storage/v1/object/invoices/uploads/") && init?.method === "POST") {
        storedKey = decodeURIComponent(url.pathname.slice("/storage/v1/object/invoices/".length));
        return new Response(JSON.stringify({ message: "Already exists" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === `/storage/v1/object/invoices/${storedKey}`) {
        return new Response(pdf, {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        });
      }
      if (url.pathname === "/rest/v1/invoices" && init?.method !== "POST") {
        return new Response(JSON.stringify({
          id: invoiceId,
          invoice_number: "INV-10",
          invoice_date: "2026-01-15",
          invoice_file_url: storedKey,
          vendor_name: "BigBasket",
        }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === "/rest/v1/invoices" && init?.method === "POST") {
        insertCalled = true;
        return new Response(null, { status: 201 });
      }
      throw new Error(`Unexpected test request: ${url.pathname}`);
    });

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-retry-key")
      .attach("file", pdf, {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(200);
    expect(response.body.data.invoiceData.id).toBe(invoiceId);
    expect(insertCalled).toBe(false);
  });

  it("rejects extracted invoices without required database fields and cleans up storage", async () => {
    const adminRequests: Array<{ url: string; method?: string }> = [];
    mockInvoicePipeline({ invoice_number: "INV-NO-DATE" });

    const response = await request(createTestApp(
      "manager",
      "test-api-key",
      (url, init) => adminRequests.push({ url, method: init?.method }),
    ))
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-upload-no-date")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("INCOMPLETE_INVOICE_EXTRACTION");
    expect(adminRequests.some(({ url, method }) => (
      url.includes("/storage/v1/object/invoices") && method === "DELETE"
    ))).toBe(true);
  });

  it("requires an idempotency key for invoice uploads", async () => {
    const response = await request(createTestApp())
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("rejects duplicate invoice uploads without overwriting the stored file", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      statusCode: "409",
      error: "Duplicate",
      message: "The resource already exists",
    }), {
      status: 409,
      headers: { "Content-Type": "application/json" },
    }));

    const response = await request(createTestApp())
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-upload-1")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("DUPLICATE_SUBMISSION_UNVERIFIED");
  });

  it("reports private storage upload failures", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      statusCode: "500",
      error: "InternalError",
      message: "Storage is unavailable",
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    }));

    const response = await request(createTestApp())
      .post("/api/invoices/upload")
      .set("Authorization", "Bearer test-access-token")
      .set("Idempotency-Key", "invoice-upload-1")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("STORAGE_TEMPORARILY_UNAVAILABLE");
  });

  it("rejects authenticated users without an invoice-manager role", async () => {
    const response = await request(createTestApp("user"))
      .get("/api/invoices")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("INVOICE_PERMISSION_REQUIRED");
  });

  it("requires a file on the extraction endpoint", async () => {
    const response = await request(createTestApp())
      .post("/api/invoices/extract")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("FILE_REQUIRED");
  });

  it("returns extracted license details for an authorized uploaded PDF", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{
        message: {
          tool_calls: [{
            function: {
              name: "extract_invoice_data",
              arguments: JSON.stringify({
                invoice_details: {
                  vendor_name: "BigBasket",
                  vendor_gstin: "29ABCDE1234F1Z5",
                  invoice_number: "INV-10",
                  due_date: "2026-01-31",
                  total_gst: 18,
                  total_amount: 118,
                  line_items: [{
                    description: "Annual software license",
                    quantity: 1,
                    unit_price: 100,
                    hsn_sac_code: "998314",
                  }],
                },
                software_licenses: [{ product_name: "BigBasket Suite", seats_total: 3 }],
              }),
            },
          }],
        },
      }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));

    const response = await request(createTestApp("manager", "test-api-key"))
      .post("/api/invoices/extract")
      .set("Authorization", "Bearer test-access-token")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(200);
    expect(response.body.invoice_details).toMatchObject({
      vendor_name: "BigBasket",
      vendor_gstin: "29ABCDE1234F1Z5",
      invoice_number: "INV-10",
      due_date: "2026-01-31",
      total_gst: 18,
      total_amount: 118,
      line_items: [{
        description: "Annual software license",
        quantity: 1,
        unit_price: 100,
        hsn_sac_code: "998314",
      }],
    });
    expect(response.body.software_license_details).toEqual([
      { product_name: "BigBasket Suite", seats_total: 3 },
    ]);
  });

  it("accepts stored invoice images with valid PNG and JPG signatures", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      choices: [{
        message: {
          tool_calls: [{
            function: {
              name: "extract_invoice_data",
              arguments: JSON.stringify({
                invoice_details: { invoice_number: "INV-IMAGE" },
                software_licenses: [],
              }),
            },
          }],
        },
      }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));

    const attachments = [
      {
        filename: "invoice.png",
        contentType: "image/png",
        content: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      },
      {
        filename: "invoice.jpg",
        contentType: "image/jpeg",
        content: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      },
    ];

    for (const attachment of attachments) {
      const response = await request(createTestApp("manager", "test-api-key"))
        .post("/api/invoices/extract")
        .set("Authorization", "Bearer test-access-token")
        .attach("file", attachment.content, {
          filename: attachment.filename,
          contentType: attachment.contentType,
        });

      expect(response.status).toBe(200);
      expect(response.body.invoice_details.invoice_number).toBe("INV-IMAGE");
    }
  });
});
