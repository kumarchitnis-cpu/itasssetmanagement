import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Package, FileText, CreditCard, FileCheck, FileX, ShieldCheck, Ban } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { RelatedRecords } from "@/components/RelatedRecords";
import { PORevisionHistory } from "@/components/PORevisionHistory";
import { Progress } from "@/components/ui/progress";

const statusBadgeVariant = (status: string) => {
  switch (status) {
    case "approved": return "default" as const;
    case "completed": return "secondary" as const;
    default: return "outline" as const;
  }
};

export default function PurchaseOrderDetail() {
  const { id } = useParams<{ id: string }>();

  const { data: po, isLoading } = useQuery({
    queryKey: ["po-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, vendors(vendor_name, contact_email, contact_person, contact_phone)")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: lineItems } = useQuery({
    queryKey: ["po-line-items", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("po_line_items")
        .select("*")
        .eq("po_id", id!)
        .order("created_at");
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: grns } = useQuery({
    queryKey: ["po-grns", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grn")
        .select("*")
        .eq("po_id", id!)
        .order("received_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: prns } = useQuery({
    queryKey: ["po-prns", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prn")
        .select("*")
        .eq("po_id", id!)
        .order("return_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: invoices } = useQuery({
    queryKey: ["po-invoices", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*")
        .eq("po_id", id!)
        .order("invoice_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: payments } = useQuery({
    queryKey: ["po-payments", id],
    queryFn: async () => {
      if (!po?.vendor_id) return [];
      const invoiceIds = invoices?.map((inv) => inv.id) || [];
      if (invoiceIds.length === 0) return [];
      const { data, error } = await supabase
        .from("vendor_payments")
        .select("*")
        .in("invoice_id", invoiceIds)
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!invoices && invoices.length > 0,
  });

  const grandTotal = (lineItems || []).reduce((sum, li) => sum + Number(li.amount || 0), 0);
  const totalPaid = (payments || []).reduce((sum, p) => sum + Number(p.payment_amount || 0), 0);

  if (isLoading) {
    return <div className="p-8 text-muted-foreground">Loading...</div>;
  }

  if (!po) {
    return <div className="p-8 text-muted-foreground">Purchase order not found.</div>;
  }

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center gap-4 flex-wrap">
        <Link to="/purchase-orders">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        </Link>
        <h1 className="text-3xl font-bold">{po.po_number}</h1>
        <Badge variant={statusBadgeVariant(po.status)}>
          {po.status?.charAt(0).toUpperCase() + po.status?.slice(1)}
        </Badge>
        {(po as any).po_type && (po as any).po_type !== "standard" && (
          <Badge variant="outline" className="capitalize">{(po as any).po_type}</Badge>
        )}
        {(po as any).revision_no > 0 && (
          <Badge variant="secondary">Revision {(po as any).revision_no}</Badge>
        )}
        {(po as any).signature_name && (
          <Badge className="bg-emerald-600 gap-1"><ShieldCheck className="w-3 h-3" /> Signed by {(po as any).signature_name}</Badge>
        )}
        {po.status === "cancelled" && (
          <Badge className="bg-orange-600 gap-1"><Ban className="w-3 h-3" /> Cancelled</Badge>
        )}
      </div>

      {(po as any).cancelled_reason && (
        <Card className="p-4 border-orange-300 bg-orange-50 dark:bg-orange-950/30">
          <div className="text-sm">
            <div className="font-semibold text-orange-900 dark:text-orange-200">Cancellation reason</div>
            <div className="text-orange-900/80 dark:text-orange-100/80 mt-1">{(po as any).cancelled_reason}</div>
            {(po as any).cancelled_at && <div className="text-xs mt-1 text-orange-900/60 dark:text-orange-100/60">on {new Date((po as any).cancelled_at).toLocaleString()}</div>}
          </div>
        </Card>
      )}

      {["blanket", "contract"].includes((po as any).po_type) && (po as any).contract_value && (
        <Card className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-muted-foreground">{(po as any).po_type === "blanket" ? "Blanket" : "Contract"} usage</h3>
            <span className="text-sm font-semibold">
              ₹{Number((po as any).consumed_value || 0).toLocaleString()} / ₹{Number((po as any).contract_value).toLocaleString()}
            </span>
          </div>
          <Progress value={Math.min(100, ((Number((po as any).consumed_value || 0)) / Number((po as any).contract_value)) * 100)} />
          {(po as any).valid_from && (po as any).valid_to && (
            <div className="text-xs text-muted-foreground">
              Valid {new Date((po as any).valid_from).toLocaleDateString()} → {new Date((po as any).valid_to).toLocaleDateString()}
            </div>
          )}
        </Card>
      )}

      {/* PO Header Info */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Vendor</h3>
          <p className="font-semibold">{po.vendors?.vendor_name}</p>
          {po.vendors?.contact_person && <p className="text-sm text-muted-foreground">{po.vendors.contact_person}</p>}
          {po.vendors?.contact_email && <p className="text-sm text-muted-foreground">{po.vendors.contact_email}</p>}
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Purchase Date</h3>
          <p className="font-semibold">{new Date(po.purchase_date).toLocaleDateString()}</p>
          {po.billing_address && (
            <>
              <h3 className="text-sm font-medium text-muted-foreground mt-2">Billing Address</h3>
              <p className="text-sm">{po.billing_address}</p>
            </>
          )}
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Grand Total</h3>
          <p className="text-2xl font-bold text-primary">₹{grandTotal.toLocaleString()}</p>
          <h3 className="text-sm font-medium text-muted-foreground mt-2">Payment Status</h3>
          <p className="text-sm">
            Paid: <span className="font-semibold text-green-600">₹{totalPaid.toLocaleString()}</span>
            {grandTotal > 0 && (
              <span className="text-muted-foreground ml-2">
                ({Math.round((totalPaid / grandTotal) * 100)}%)
              </span>
            )}
          </p>
        </Card>
      </div>

      {/* Line Items */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <Package className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Line Items</h2>
          <Badge variant="outline" className="ml-auto">{lineItems?.length || 0} items</Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Description</TableHead>
              <TableHead>HSN</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Unit Price</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(lineItems || []).map((li) => (
              <TableRow key={li.id}>
                <TableCell>{li.item_description || "-"}</TableCell>
                <TableCell>{li.hsn || "-"}</TableCell>
                <TableCell className="text-right">{li.quantity}</TableCell>
                <TableCell className="text-right">₹{Number(li.unit_price || 0).toLocaleString()}</TableCell>
                <TableCell className="text-right font-medium">₹{Number(li.amount || 0).toLocaleString()}</TableCell>
              </TableRow>
            ))}
            {(!lineItems || lineItems.length === 0) && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No line items</TableCell></TableRow>
            )}
            {lineItems && lineItems.length > 0 && (
              <TableRow className="bg-muted/30 font-bold">
                <TableCell colSpan={4} className="text-right">Grand Total</TableCell>
                <TableCell className="text-right">₹{grandTotal.toLocaleString()}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* GRNs */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <FileCheck className="h-5 w-5 text-green-600" />
          <h2 className="text-lg font-semibold">Goods Received Notes (GRN)</h2>
          <Badge variant="outline" className="ml-auto">{grns?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>GRN Number</TableHead>
              <TableHead>Received Date</TableHead>
              <TableHead>Remarks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(grns || []).map((g) => (
              <TableRow key={g.id}>
                <TableCell className="font-medium">{g.grn_number}</TableCell>
                <TableCell>{new Date(g.received_date).toLocaleDateString()}</TableCell>
                <TableCell>{g.remarks || "-"}</TableCell>
              </TableRow>
            ))}
            {(!grns || grns.length === 0) && (
              <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">No GRNs linked</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* PRNs */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <FileX className="h-5 w-5 text-orange-500" />
          <h2 className="text-lg font-semibold">Purchase Return Notes (PRN)</h2>
          <Badge variant="outline" className="ml-auto">{prns?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PRN Number</TableHead>
              <TableHead>Return Date</TableHead>
              <TableHead>Remarks</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(prns || []).map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.prn_number}</TableCell>
                <TableCell>{new Date(p.return_date).toLocaleDateString()}</TableCell>
                <TableCell>{p.remarks || "-"}</TableCell>
              </TableRow>
            ))}
            {(!prns || prns.length === 0) && (
              <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">No PRNs linked</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Invoices */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <FileText className="h-5 w-5 text-blue-500" />
          <h2 className="text-lg font-semibold">Invoices</h2>
          <Badge variant="outline" className="ml-auto">{invoices?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead className="text-right">Total Amount</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(invoices || []).map((inv) => (
              <TableRow key={inv.id}>
                <TableCell className="font-medium">
                  <Link to={`/invoices/${inv.id}`} className="text-primary hover:underline">
                    {inv.invoice_number}
                  </Link>
                </TableCell>
                <TableCell>{new Date(inv.invoice_date).toLocaleDateString()}</TableCell>
                <TableCell>{inv.vendor_name || "-"}</TableCell>
                <TableCell className="text-right">₹{Number(inv.total_amount || 0).toLocaleString()}</TableCell>
                <TableCell><Badge variant="outline">{inv.status}</Badge></TableCell>
              </TableRow>
            ))}
            {(!invoices || invoices.length === 0) && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No invoices linked</TableCell></TableRow>
            )}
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
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(payments || []).map((p) => (
              <TableRow key={p.id}>
                <TableCell>{new Date(p.payment_date).toLocaleDateString()}</TableCell>
                <TableCell>{p.payment_mode || "-"}</TableCell>
                <TableCell>{p.transaction_reference || "-"}</TableCell>
                <TableCell className="text-right font-medium">₹{Number(p.payment_amount).toLocaleString()}</TableCell>
              </TableRow>
            ))}
            {(!payments || payments.length === 0) && (
              <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-6">No payments recorded</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <PORevisionHistory poId={po.id} />
      <RelatedRecords entity="po" id={po.id} />
    </div>
  );
}
