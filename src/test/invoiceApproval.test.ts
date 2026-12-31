import { describe, expect, it } from "vitest";
import { getInvoiceApprovalBlockReason } from "@/lib/invoiceApproval";

describe("invoice approval matching gate", () => {
  it("blocks duplicates and unresolved PO matches", () => {
    expect(getInvoiceApprovalBlockReason({
      isDuplicate: true,
      purchaseOrderId: "po-1",
      matchStatus: "Matched",
      matchLoading: false,
    })).toContain("duplicate");
    expect(getInvoiceApprovalBlockReason({
      isDuplicate: false,
      purchaseOrderId: "po-1",
      matchStatus: "Mismatch",
      matchLoading: false,
    })).toContain("Mismatch");
  });

  it("waits for a PO match and allows invoices without POs or matched invoices", () => {
    expect(getInvoiceApprovalBlockReason({
      isDuplicate: false,
      purchaseOrderId: "po-1",
      matchStatus: undefined,
      matchLoading: true,
    })).toContain("Waiting");
    expect(getInvoiceApprovalBlockReason({
      isDuplicate: false,
      purchaseOrderId: null,
      matchStatus: null,
      matchLoading: false,
    })).toBeNull();
    expect(getInvoiceApprovalBlockReason({
      isDuplicate: false,
      purchaseOrderId: "po-1",
      matchStatus: "Matched",
      matchLoading: false,
    })).toBeNull();
  });
});
