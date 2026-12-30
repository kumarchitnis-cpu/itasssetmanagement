import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Building2, FileText, CreditCard, Package } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { InvoicePdfPreviewDialog } from "@/components/InvoicePdfPreviewDialog";
import { RelatedRecords } from "@/components/RelatedRecords";
import { findBestVendorMatch } from "@/lib/vendorMatch";

export default function VendorDetail() {
  const { id } = useParams<{ id: string }>();
  const [previewFileUrl, setPreviewFileUrl] = useState("");
  const [previewInvoiceNumber, setPreviewInvoiceNumber] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const { data: vendor, isLoading } = useQuery({
    queryKey: ["vendor-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendors")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: purchaseOrders } = useQuery({
    queryKey: ["vendor-pos", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*")
        .eq("vendor_id", id!)
        .order("purchase_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: vendorList } = useQuery({
    queryKey: ["all-vendors-min"],
    queryFn: async () => (await supabase.from("vendors").select("id, vendor_name")).data || [],
  });

  const { data: invoices } = useQuery({
    queryKey: ["vendor-invoices-fuzzy", id, vendor?.vendor_name, purchaseOrders?.length, vendorList?.length],
    queryFn: async () => {
      const poIds = purchaseOrders?.map((po) => po.id) || [];
      const { data, error } = await supabase
        .from("invoices")
        .select("*, purchase_orders(id, po_number)")
        .order("invoice_date", { ascending: false });
      if (error) throw error;
      return (data || []).filter((inv) => {
        if (inv.po_id && poIds.includes(inv.po_id)) return true;
        if (!inv.vendor_name) return false;
        const match = findBestVendorMatch(inv.vendor_name, vendorList || []);
        return match?.id === id;
      });
    },
    enabled: !!id && !!vendor && !!vendorList,
  });

  const { data: payments } = useQuery({
    queryKey: ["vendor-payments", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_payments")
        .select("*, invoices(invoice_number)")
        .eq("vendor_id", id!)
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const totalInvoiced = (invoices || []).reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const totalPaid = (payments || []).reduce((s, p) => s + Number(p.payment_amount || 0), 0);

  if (isLoading) return <div className="p-8 text-muted-foreground">Loading...</div>;
  if (!vendor) return <div className="p-8 text-muted-foreground">Vendor not found.</div>;

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center gap-4">
        <Link to="/vendors">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        </Link>
        <h1 className="text-3xl font-bold">{vendor.vendor_name}</h1>
      </div>

      {/* Vendor Info */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Building2 className="h-4 w-4" /> Contact Info
          </div>
          <p className="font-semibold">{vendor.contact_person || "N/A"}</p>
          <p className="text-sm text-muted-foreground">{vendor.contact_email || "N/A"}</p>
          <p className="text-sm text-muted-foreground">{vendor.contact_phone || "N/A"}</p>
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Address</h3>
          <p className="text-sm">
            {[vendor.address_line1, vendor.address_line2, vendor.city, vendor.state, vendor.zip_code, vendor.country]
              .filter(Boolean)
              .join(", ") || "N/A"}
          </p>
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Financial Summary</h3>
          <p className="text-sm">
            Total Invoiced: <span className="font-semibold text-primary">₹{totalInvoiced.toLocaleString()}</span>
          </p>
          <p className="text-sm">
            Total Paid: <span className="font-semibold text-green-600">₹{totalPaid.toLocaleString()}</span>
          </p>
          <p className="text-sm">
            Outstanding: <span className="font-semibold text-destructive">₹{(totalInvoiced - totalPaid).toLocaleString()}</span>
          </p>
        </Card>
      </div>

      {/* Purchase Orders */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
          <Package className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">Purchase Orders</h2>
          <Badge variant="outline" className="ml-auto">{purchaseOrders?.length || 0}</Badge>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(purchaseOrders || []).map((po) => (
              <TableRow key={po.id}>
                <TableCell>
                  <Link to={`/purchase-orders/${po.id}`} className="text-primary hover:underline font-medium">
                    {po.po_number}
                  </Link>
                </TableCell>
                <TableCell>{new Date(po.purchase_date).toLocaleDateString()}</TableCell>
                <TableCell><Badge variant="outline">{po.status}</Badge></TableCell>
              </TableRow>
            ))}
            {(!purchaseOrders || purchaseOrders.length === 0) && (
              <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground py-6">No purchase orders</TableCell></TableRow>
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
              <TableHead>PO Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(invoices || []).map((inv: any) => (
              <TableRow key={inv.id}>
                <TableCell className="font-medium">
                  <Link to={`/invoices/${inv.id}`} className="text-primary hover:underline">
                    {inv.invoice_number}
                  </Link>
                </TableCell>
                <TableCell>
                  {inv.po_id && inv.purchase_orders?.po_number ? (
                    <Link to={`/purchase-orders/${inv.po_id}`} className="text-primary hover:underline">
                      {inv.purchase_orders.po_number}
                    </Link>
                  ) : (inv.purchase_orders?.po_number || inv.po_number_text || "—")}
                </TableCell>
                <TableCell>{new Date(inv.invoice_date).toLocaleDateString()}</TableCell>
                <TableCell className="text-right">₹{Number(inv.total_amount || 0).toLocaleString()}</TableCell>
                <TableCell><Badge variant="outline">{inv.status}</Badge></TableCell>
                <TableCell>
                  {inv.invoice_file_url && (
                    <Button variant="ghost" size="sm" onClick={() => {
                      setPreviewFileUrl(inv.invoice_file_url!);
                      setPreviewInvoiceNumber(inv.invoice_number);
                      setPreviewOpen(true);
                    }}>PDF</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {(!invoices || invoices.length === 0) && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">No invoices</TableCell></TableRow>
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
              <TableHead>Invoice</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(payments || []).map((p: any) => (
              <TableRow key={p.id} className={p.invoice_id ? "cursor-pointer hover:bg-muted/40" : ""}>
                <TableCell>{new Date(p.payment_date).toLocaleDateString()}</TableCell>
                <TableCell>
                  {p.invoice_id ? (
                    <Link to={`/invoices/${p.invoice_id}`} className="text-primary hover:underline">
                      {(p.invoices as any)?.invoice_number || "View"}
                    </Link>
                  ) : "-"}
                </TableCell>
                <TableCell>{p.payment_mode || "-"}</TableCell>
                <TableCell>{p.transaction_reference || "-"}</TableCell>
                <TableCell className="text-right font-medium">₹{Number(p.payment_amount).toLocaleString()}</TableCell>
              </TableRow>
            ))}
            {(!payments || payments.length === 0) && (
              <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No payments recorded</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <RelatedRecords entity="vendor" id={vendor.id} vendorName={vendor.vendor_name} />

      <InvoicePdfPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        fileUrl={previewFileUrl}
        invoiceNumber={previewInvoiceNumber}
      />
    </div>
  );
}