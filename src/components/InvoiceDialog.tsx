import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invoiceSchema } from "@/lib/validationSchemas";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

interface InvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice?: any;
  onSuccess: () => void;
}

export function InvoiceDialog({
  open,
  onOpenChange,
  invoice,
  onSuccess,
}: InvoiceDialogProps) {
  const [formData, setFormData] = useState({
    invoice_number: "",
    po_id: "",
    invoice_date: "",
  });

  const { data: purchaseOrders } = useQuery({
    queryKey: ["purchase-orders-list"],
    queryFn: async () => {
      const { data, error } = await supabase.from("purchase_orders").select("*");
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (invoice) {
      setFormData({
        invoice_number: invoice.invoice_number || "",
        po_id: invoice.po_id || "",
        invoice_date: invoice.invoice_date || "",
      });
    } else {
      setFormData({
        invoice_number: "",
        po_id: "",
        invoice_date: "",
      });
    }
  }, [invoice, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      invoiceSchema.parse(formData);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.issues[0].message, variant: "destructive" });
        return;
      }
    }

    if (invoice) {
      const { error } = await supabase
        .from("invoices")
        .update(formData)
        .eq("id", invoice.id);

      if (error) {
        toast({ title: "Error updating invoice", variant: "destructive" });
      } else {
        toast({ title: "Invoice updated successfully" });
        onSuccess();
        onOpenChange(false);
      }
    } else {
      const { error } = await supabase.from("invoices").insert([formData]);

      if (error) {
        toast({ title: "Error creating invoice", variant: "destructive" });
      } else {
        toast({ title: "Invoice created successfully" });
        onSuccess();
        onOpenChange(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {invoice ? "Edit Invoice" : "New Invoice"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="invoice_number">Invoice Number</Label>
            <Input
              id="invoice_number"
              value={formData.invoice_number}
              onChange={(e) => setFormData({ ...formData, invoice_number: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="po_id">Purchase Order</Label>
            <Select
              value={formData.po_id}
              onValueChange={(value) => setFormData({ ...formData, po_id: value })}
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="Select PO" />
              </SelectTrigger>
              <SelectContent>
                {purchaseOrders?.map((po) => (
                  <SelectItem key={po.id} value={po.id}>
                    {po.po_number}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="invoice_date">Invoice Date</Label>
            <Input
              id="invoice_date"
              type="date"
              value={formData.invoice_date}
              onChange={(e) => setFormData({ ...formData, invoice_date: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {invoice ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
