import { describe, expect, it } from "vitest";
import { getInvoiceLicenseDetails } from "@/lib/invoiceLicenseDetails";

describe("invoice license details", () => {
  it("uses the details already stored on the selected invoice", () => {
    const storedDetails = [
      { product_name: "BigBasket Suite", publisher: "BigBasket", seats_total: 12 },
    ];

    expect(getInvoiceLicenseDetails("invoice-1", storedDetails, null)).toEqual(storedDetails);
  });

  it("does not use fetched details belonging to a previously selected invoice", () => {
    const storedDetails = [{ product_name: "Current invoice product" }];
    const fetched = {
      invoiceId: "invoice-previous",
      items: [{ product_name: "Previous invoice product" }],
    };

    expect(getInvoiceLicenseDetails("invoice-current", storedDetails, fetched)).toEqual(storedDetails);
  });

  it("prefers refreshed details for the currently selected invoice", () => {
    const fetched = {
      invoiceId: "invoice-1",
      items: [{ product_name: "Refreshed product" }],
    };

    expect(getInvoiceLicenseDetails("invoice-1", [], fetched)).toEqual(fetched.items);
  });
});
