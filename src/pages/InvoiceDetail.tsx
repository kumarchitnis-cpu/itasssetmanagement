import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, FileText, Package, CreditCard, Eye, CheckCircle2, XCircle, KeyRound } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useState } from "react";
import { InvoicePdfPreviewDialog } from "@/components/InvoicePdfPreviewDialog";
import { findBestVendorMatch } from "@/lib/vendorMatch";
import { useUserRole } from "@/hooks/useUserRole";
import { toast } from "@/hooks/use-toast";
import { getInvoiceApprovalBlockReason } from "@/lib/invoiceApproval";
import { isSoftwareOnlyInvoiceAsset } from "@/lib/assetClassification";

export default function InvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { role } = useUserRole();
  const canApprove = role === "admin" || role === "manager";

  const { data: invoice, isLoading, refetch } = useQuery({
    queryKey: ["invoice-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, purchase_orders(id, po_number, vendor_id, vendors(id, vendor_name))")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: vendorList } = useQuery({
    queryKey: ["vendors-name-id"],
    queryFn: async () => (await supabase.from("vendors").select("id, vendor_name")).data || [],
  });

  const { data: assets } = useQuery({
    queryKey: ["invoice-assets", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("*, invoices(invoice_number, software_license_details)")
        .eq("invoice_id", id!);
      return (data || []).filter((asset: any) => !isSoftwareOnlyInvoiceAsset(asset));
    },
    enabled: !!id,
  });

  const { data: payments } = useQuery({
    queryKey: ["invoice-payments", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("vendor_payments")
        .select("*, vendors(id, vendor_name)")
        .eq("invoice_id", id!)
        .order("payment_date", { ascending: false });
      return data || [];
    },
    enabled: !!id,
  });

  const { data: match, isLoading: isMatchLoading } = useQuery({
    queryKey: ["three-way-match-invoice", invoice?.po_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("three_way_match" as any)
        .select("*")
        .eq("po_id", invoice!.po_id)
        .maybeSingle();
      if (error) throw error;
      return data as any;
    },
    enabled: !!invoice?.po_id,
  });

  if (isLoading) return <div className="p-8 text-muted-foreground">Loading...</div>;
  if (!invoice) return <div className="p-8 text-muted-foreground">Invoice not found.</div>;

  const linkedVendor = invoice.purchase_orders?.vendors;
  const fuzzyVendor = !linkedVendor ? findBestVendorMatch(invoice.vendor_name, vendorList || []) : null;
  const vendorId = linkedVendor?.id || fuzzyVendor?.id;
  const vendorName = linkedVendor?.vendor_name || invoice.vendor_name || fuzzyVendor?.vendor_name;

  const totalPaid = (payments || []).reduce((s, p) => s + Number(p.payment_amount || 0), 0);
  const total = Number(invoice.total_amount || 0);
  const approvalStatus = (invoice as any).approval_status || "pending";
  const approvalBlockReason = getInvoiceApprovalBlockReason({
    isDuplicate: !!invoice.duplicate_of_invoice_id,
    purchaseOrderId: invoice.po_id,
    matchStatus: match?.match_status,
    matchLoading: isMatchLoading,
  });

  const submitApproval = async (decision: "approved" | "rejected") => {
    if (decision === "approved" && approvalBlockReason) {
      toast({ title: "Approval blocked", description: approvalBlockReason, variant: "destructive" });
      return;
    }
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("invoices")
      .update({
        approval_status: decision,
        approved_by: user?.id,
        approved_at: new Date().toISOString(),
        approval_notes: approvalNotes || null,
      })
      .eq("id", invoice.id);
    setSubmitting(false);
    if (error) {
      toast({ title: "Failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `Invoice ${decision}` });
    setApprovalNotes("");
    refetch();
  };

  const approvalTone: Record<string, string> = {
    pending: "bg-amber-100 text-amber-800",
    approved: "bg-green-100 text-green-800",
    rejected: "bg-red-100 text-red-800",
  };

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center gap-4 flex-wrap">
        <Link to="/invoices">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        </Link>
        <h1 className="text-3xl font-bold">{invoice.invoice_number}</h1>
        <Badge variant="outline">{invoice.status}</Badge>
        <Badge className={approvalTone[approvalStatus] || "bg-gray-100"}>Approval: {approvalStatus}</Badge>
        {invoice.invoice_file_url && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4 mr-1" /> View PDF
          </Button>
        )}
      </div>

      {canApprove && approvalStatus === "pending" && (
        <Card className="p-4 border-amber-200 bg-amber-50/50 space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">Invoice Approval</h3>
            <span className="text-sm text-muted-foreground">Review and approve or reject this invoice.</span>
          </div>
          {approvalBlockReason && <p className="text-sm text-destructive">{approvalBlockReason}</p>}
          <Textarea
            placeholder="Approval / rejection notes (optional)"
            value={approvalNotes}
            onChange={(e) => setApprovalNotes(e.target.value)}
            rows={2}
          />
          <div className="flex gap-2">
            <Button onClick={() => submitApproval("approved")} disabled={submitting || !!approvalBlockReason} className="bg-green-600 hover:bg-green-700">
              <CheckCircle2 className="h-4 w-4 mr-1" /> Approve
            </Button>
            <Button onClick={() => submitApproval("rejected")} disabled={submitting} variant="destructive">
              <XCircle className="h-4 w-4 mr-1" /> Reject
            </Button>
          </div>
        </Card>
      )}

      {approvalStatus !== "pending" && (invoice as any).approval_notes && (
        <Card className="p-3 text-sm">
          <span className="font-medium">Approval notes:</span> {(invoice as any).approval_notes}
          {(invoice as any).approved_at && (
            <span className="text-muted-foreground ml-2">
              — {new Date((invoice as any).approved_at).toLocaleString()}
            </span>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Vendor</h3>
          {vendorId ? (
            <Link to={`/vendors/${vendorId}`} className="font-semibold text-primary hover:underline">{vendorName}</Link>
          ) : <p className="font-semibold">{vendorName || "—"}</p>}
          <h3 className="text-sm font-medium text-muted-foreground pt-2">Purchase Order</h3>
          {invoice.po_id && invoice.purchase_orders?.po_number ? (
            <Link to={`/purchase-orders/${invoice.po_id}`} className="text-primary hover:underline">
              {invoice.purchase_orders.po_number}
            </Link>
          ) : <p className="text-sm">{invoice.po_number_text || "—"}</p>}
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Invoice Date</h3>
          <p className="font-semibold">{new Date(invoice.invoice_date).toLocaleDateString()}</p>
          <h3 className="text-sm font-medium text-muted-foreground pt-2">Bank Details</h3>
          {invoice.bank_name ? (
            <div className="text-sm space-y-0.5">
              <div>{invoice.bank_name}</div>
              <div className="text-muted-foreground">A/C: {invoice.bank_account_number || "—"}</div>
              <div className="text-muted-foreground">IFSC: {invoice.bank_ifsc || "—"}</div>
            </div>
          ) : <p className="text-sm text-muted-foreground">—</p>}
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Total Amount</h3>
          <p className="text-2xl font-bold text-primary">₹{total.toLocaleString()}</p>
          <h3 className="text-sm font-medium text-muted-foreground pt-2">Paid</h3>
          <p className="text-sm">
            <span className="font-semibold text-green-600">₹{totalPaid.toLocaleString()}</span>
            {total > 0 && <span className="text-muted-foreground ml-2">({Math.round((totalPaid / total) * 100)}%)</span>}
          </p>
        </Card>
      </div>

      {invoice.po_id && (
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Three-way match</h2>
            {(invoice as any).payment_hold && <Badge variant="destructive">Payment hold</Badge>}
            <Badge variant={match?.match_status === "Matched" ? "default" : "outline"}>
              {match?.match_status || "Loading"}
            </Badge>
          </div>
          {match?.invoice_vendor_mismatch && <p className="text-sm text-destructive">The invoice vendor does not match the purchase-order vendor.</p>}
          <p className="text-sm text-muted-foreground">Purchase order, accepted receipts, invoice quantities, taxable values, and GST totals.</p>
          {(invoice as any).match_exception_reason && <p className="text-sm text-amber-700 dark:text-amber-300">{(invoice as any).match_exception_reason}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div><span className="text-muted-foreground">PO total</span><div className="font-medium">₹{Number(match?.po_total || 0).toLocaleString()}</div></div>
            <div><span className="text-muted-foreground">Accepted GRN value</span><div className="font-medium">₹{Number(match?.grn_accepted_value || 0).toLocaleString()}</div></div>
            <div><span className="text-muted-foreground">Invoice taxable subtotal</span><div className="font-medium">₹{Number(match?.invoice_match_value || 0).toLocaleString()}</div></div>
            <div><span className="text-muted-foreground">Invoice total</span><div className="font-medium">₹{Number(match?.invoice_total || 0).toLocaleString()}</div></div>
            <div><span className="text-muted-foreground">GST / freight</span><div className="font-medium">₹{Number(match?.invoice_tax_total || 0).toLocaleString()} / ₹{Number(match?.invoice_freight_total || 0).toLocaleString()}</div></div>
            <div><span className="text-muted-foreground">Invoice tax variance</span><div className="font-medium">₹{Number(match?.invoice_tax_variance || 0).toFixed(2)}</div></div>
          </div>
        </Card>
      )}

      {/* Line Item(s) — invoices store a single line in current schema */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <FileText className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Line Items</h2>
        </div>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Description</TableHead><TableHead>HSN</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Unit Price</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {invoice.item_description || invoice.quantity || invoice.total_amount ? (
              <TableRow>
                <TableCell>{invoice.item_description || "-"}</TableCell>
                <TableCell>{invoice.hsn || "-"}</TableCell>
                <TableCell className="text-right">{invoice.quantity ?? "-"}</TableCell>
                <TableCell className="text-right">{invoice.unit_price != null ? `₹${Number(invoice.unit_price).toLocaleString()}` : "-"}</TableCell>
                <TableCell className="text-right font-medium">₹{total.toLocaleString()}</TableCell>
              </TableRow>
            ) : (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No line items</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Software license details extracted from the invoice */}
      {Array.isArray((invoice as any).software_license_details) && (invoice as any).software_license_details.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
            <KeyRound className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-semibold">Software License Details</h2>
            <Badge variant="outline" className="ml-auto">Extracted from invoice</Badge>
          </div>
          <div className="divide-y">
            {(invoice as any).software_license_details.map((license: any, index: number) => (
              <div key={`${license.product_name || "license"}-${index}`} className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                <div><span className="text-muted-foreground">Product</span><div className="font-medium">{license.product_name || "—"}</div></div>
                <div><span className="text-muted-foreground">Publisher</span><div>{license.publisher || "—"}</div></div>
                <div><span className="text-muted-foreground">License type</span><div>{license.license_type || "—"}</div></div>
                <div><span className="text-muted-foreground">Seats / users</span><div>{license.seats_total ?? "—"}</div></div>
                <div><span className="text-muted-foreground">Start date</span><div>{license.start_date || "—"}</div></div>
                <div><span className="text-muted-foreground">Expiry / renewal</span><div>{license.expiry_date || "—"}</div></div>
                <div><span className="text-muted-foreground">Support / subscription term</span><div>{license.support_term || "—"}</div></div>
                <div><span className="text-muted-foreground">Line item cost</span><div>{license.cost != null ? `₹${Number(license.cost).toLocaleString()}` : "—"}</div></div>
                <div className="sm:col-span-2 lg:col-span-3"><span className="text-muted-foreground">License key</span><div className="font-mono break-all">{license.license_key || "Not printed on invoice"}</div></div>
              </div>
            ))}
          </div>
          <p className="px-4 pb-4 text-xs text-muted-foreground">Extracted values should be checked against the invoice before adding the license to the managed license register.</p>
        </Card>
      )}

      {/* Linked Assets */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <Package className="h-5 w-5 text-amber-500" />
          <h2 className="text-lg font-semibold">Linked Assets</h2>
          <Badge variant="outline" className="ml-auto">{assets?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Make</TableHead><TableHead>Model</TableHead>
            <TableHead>Serial</TableHead><TableHead>Status</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(assets || []).length === 0 ? (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-6">No assets linked</TableCell></TableRow>
            ) : assets!.map(a => (
              <TableRow key={a.id}>
                <TableCell>{a.make || "-"}</TableCell>
                <TableCell>{a.model || "-"}</TableCell>
                <TableCell className="font-mono text-xs">{a.serial_number || "-"}</TableCell>
                <TableCell><Badge variant="outline">{a.status}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {/* Payments */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <CreditCard className="h-5 w-5 text-emerald-500" />
          <h2 className="text-lg font-semibold">Payments</h2>
          <Badge variant="outline" className="ml-auto">{payments?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader><TableRow>
            <TableHead>Date</TableHead><TableHead>Vendor</TableHead>
            <TableHead>Mode</TableHead><TableHead>Reference</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(payments || []).length === 0 ? (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No payments</TableCell></TableRow>
            ) : payments!.map(p => (
              <TableRow key={p.id}>
                <TableCell>{new Date(p.payment_date).toLocaleDateString()}</TableCell>
                <TableCell>{p.vendor_id ? <Link to={`/vendors/${p.vendor_id}`} className="text-primary hover:underline">{(p.vendors as any)?.vendor_name || "View"}</Link> : "-"}</TableCell>
                <TableCell>{p.payment_mode || "-"}</TableCell>
                <TableCell>{p.transaction_reference || "-"}</TableCell>
                <TableCell className="text-right font-medium">₹{Number(p.payment_amount).toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <InvoicePdfPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        fileUrl={invoice.invoice_file_url || ""}
        invoiceNumber={invoice.invoice_number}
      />
    </div>
  );
}
