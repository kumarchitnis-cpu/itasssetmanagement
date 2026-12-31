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
  SUPABASE_SERVICE_ROLE_KEY: "test-only-key",
  FRONTEND_URL: ["http://localhost:8080"],
  MAX_FILE_SIZE_MB: 15,
  LOVABLE_API_KEY: "",
} satisfies Environment;

function createTestApp(role = "manager", apiKey = environment.LOVABLE_API_KEY) {
  const supabase = createClient(
    environment.SUPABASE_URL,
    environment.SUPABASE_SERVICE_ROLE_KEY,
    {
      global: {
        fetch: async (input) => {
          const url = String(input);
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
});

describe("invoice routes", () => {
  it("rejects requests without a Supabase access token", async () => {
    const response = await request(createTestApp()).get("/api/invoices");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("blocks authenticated invoice operations until schema verification", async () => {
    const response = await request(createTestApp())
      .get("/api/invoices")
      .set("Authorization", "Bearer test-access-token");

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("DATABASE_SCHEMA_UNVERIFIED");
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
                  invoice_number: "INV-10",
                  total_gst: 18,
                  total_amount: 118,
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
      invoice_number: "INV-10",
      total_gst: 18,
      total_amount: 118,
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
