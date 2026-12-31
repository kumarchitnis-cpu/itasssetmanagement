export interface InvoiceApprovalChecks {
  isDuplicate: boolean;
  purchaseOrderId: string | null;
  matchStatus: string | null | undefined;
  matchLoading: boolean;
}

export function getInvoiceApprovalBlockReason(checks: InvoiceApprovalChecks): string | null {
  if (checks.isDuplicate) return "This invoice is marked as a duplicate and cannot be approved.";
  if (!checks.purchaseOrderId) return null;
  if (checks.matchLoading) return "Waiting for the purchase order match check.";
  if (checks.matchStatus !== "Matched") {
    return `Approval is blocked until the three-way match is resolved (${checks.matchStatus || "status unavailable"}).`;
  }
  return null;
}
