import { describe, expect, it } from "vitest";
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

function createTestApp() {
  const supabase = createClient(
    environment.SUPABASE_URL,
    environment.SUPABASE_SERVICE_ROLE_KEY,
    {
      global: {
        fetch: async () => new Response(JSON.stringify(testUser), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      },
    },
  );
  return createApp(environment, supabase);
}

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
});
