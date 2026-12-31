import { describe, expect, it } from "vitest";
import { getApiBaseUrl } from "../../../src/lib/apiBaseUrl.ts";

describe("frontend Render API URL configuration", () => {
  it("normalizes an absolute Render service origin", () => {
    expect(getApiBaseUrl("  https://invoice-api.onrender.com/  "))
      .toBe("https://invoice-api.onrender.com");
  });

  it("accepts the configured Render service origin", () => {
    expect(getApiBaseUrl("https://itasssetmanagement.onrender.com"))
      .toBe("https://itasssetmanagement.onrender.com");
  });

  it("reports a missing build-time URL clearly", () => {
    expect(() => getApiBaseUrl(""))
      .toThrow("Set VITE_API_BASE_URL to the Render service URL");
  });

  it.each([
    "/api",
    "invoice-api.onrender.com",
    "https://invoice-api.onrender.com/api",
    "https://user:password@invoice-api.onrender.com",
    "https://YOUR-RENDER-BACKEND-URL",
  ])("rejects a non-origin API configuration: %s", (value) => {
    expect(() => getApiBaseUrl(value)).toThrow("VITE_API_BASE_URL");
  });
});
