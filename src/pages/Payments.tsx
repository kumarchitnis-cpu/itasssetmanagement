import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PaymentDialog } from "@/components/PaymentDialog";
import { toast } from "@/hooks/use-toast";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";

export default function Payments() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: payments, refetch } = useQuery({
    queryKey: ["payments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_payments")
        .select("*, vendors(vendor_name), invoices(invoice_number), budgets(budget_name)")
        .order("payment_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const handleEdit = (payment: any) => {
    setEditingPayment(payment);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const item = payments?.find((p: any) => p.id === id);
    if (item) await archiveBeforeDelete("vendor_payments", id, item);
    const { error } = await supabase.from("vendor_payments").delete().eq("id", id);
    if (error) {
      toast({ title: "Error deleting payment", variant: "destructive" });
    } else {
      toast({ title: "Payment deleted successfully" });
      refetch();
    }
  };

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Vendor Payments</h1>
        <Button onClick={() => { setEditingPayment(null); setDialogOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> New Payment
        </Button>
      </div>

      <div className="bg-card rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Vendor</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Payment Date</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Budget / Cost Center</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Actions</TableHead>

            </TableRow>
          </TableHeader>
          <TableBody>
            {payments?.map((payment) => (
              <TableRow key={payment.id}>
                <TableCell>
                  {payment.vendor_id ? (
                    <Link to={`/vendors/${payment.vendor_id}`} className="text-primary hover:underline">
                      {payment.vendors?.vendor_name}
                    </Link>
                  ) : (payment.vendors?.vendor_name || "-")}
                </TableCell>
                <TableCell>
                  {payment.invoice_id ? (
                    <Link to={`/invoices/${payment.invoice_id}`} className="text-primary hover:underline">
                      {payment.invoices?.invoice_number || "View invoice"}
                    </Link>
                  ) : "-"}
                </TableCell>
                <TableCell>{new Date(payment.payment_date).toLocaleDateString()}</TableCell>
                <TableCell className="font-medium">₹{payment.payment_amount}</TableCell>
                <TableCell>{payment.payment_mode || "-"}</TableCell>
                <TableCell>{payment.transaction_reference || "-"}</TableCell>
                <TableCell className="text-sm">
                  {(payment as any).budgets?.budget_name || "Unallocated"}
                  <div className="text-xs text-muted-foreground">
                    {(payment as any).cost_center || "No cost center"}
                  </div>
                </TableCell>
                <TableCell className="text-xs uppercase">{(payment as any).expense_class || "-"}</TableCell>

                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => handleEdit(payment)}>
                      Edit
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => setDeletingId(payment.id)}>
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <PaymentDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        payment={editingPayment}
        onSuccess={refetch}
      />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />
    </div>
  );
}
