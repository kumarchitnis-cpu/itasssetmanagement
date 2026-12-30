import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { purchaseOrderSchema } from "@/lib/validationSchemas";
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
import { sendPOEmailToVendor } from "@/lib/sendPOEmail";
import { Plus, Trash2 } from "lucide-react";

interface LineItem {
  id?: string;
  item_description: string;
  hsn: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

const emptyLineItem = (): LineItem => ({
  item_description: "",
  hsn: "",
  quantity: 0,
  unit_price: 0,
  amount: 0,
});

interface PurchaseOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purchaseOrder?: any;
  onSuccess: () => void;
  prefillData?: any;
}

export function PurchaseOrderDialog({
  open,
  onOpenChange,
  purchaseOrder,
  onSuccess,
  prefillData,
}: PurchaseOrderDialogProps) {
  const [formData, setFormData] = useState({
    po_number: "",
    vendor_id: "",
    purchase_date: "",
    billing_address: "",
    shipping_address: "",
    status: "draft",
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([emptyLineItem()]);

  const { data: vendors } = useQuery({
    queryKey: ["vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("*");
      if (error) throw error;
      return data;
    },
  });

  // Fetch existing line items when editing
  const { data: existingLineItems } = useQuery({
    queryKey: ["po-line-items", purchaseOrder?.id],
    queryFn: async () => {
      if (!purchaseOrder?.id) return [];
      const { data, error } = await supabase
        .from("po_line_items")
        .select("*")
        .eq("po_id", purchaseOrder.id)
        .order("created_at");
      if (error) throw error;
      return data;
    },
    enabled: !!purchaseOrder?.id && open,
  });

  useEffect(() => {
    if (purchaseOrder) {
      setFormData({
        po_number: purchaseOrder.po_number || "",
        vendor_id: purchaseOrder.vendor_id || "",
        purchase_date: purchaseOrder.purchase_date || "",
        billing_address: purchaseOrder.billing_address || "",
        shipping_address: purchaseOrder.shipping_address || "",
        status: purchaseOrder.status || "draft",
      });
      if (existingLineItems && existingLineItems.length > 0) {
        setLineItems(existingLineItems.map((li) => ({
          id: li.id,
          item_description: li.item_description || "",
          hsn: li.hsn || "",
          quantity: Number(li.quantity) || 0,
          unit_price: Number(li.unit_price) || 0,
          amount: Number(li.amount) || 0,
        })));
      } else if (existingLineItems) {
        setLineItems([emptyLineItem()]);
      }
    } else if (prefillData) {
      let vendorId = "";
      if (prefillData.vendor_name_hint && vendors) {
        const match = vendors.find(
          (v) => v.vendor_name.toLowerCase() === prefillData.vendor_name_hint.toLowerCase()
        );
        if (match) vendorId = match.id;
      }
      setFormData({
        po_number: prefillData.po_number || "",
        vendor_id: vendorId,
        purchase_date: prefillData.purchase_date || "",
        billing_address: prefillData.billing_address || "",
        shipping_address: prefillData.shipping_address || "",
        status: "draft",
      });
      // Pre-fill line items from quotation
      if (prefillData.item_description || prefillData.hsn || prefillData.quantity || prefillData.unit_price || prefillData.total_amount) {
        setLineItems([{
          item_description: prefillData.item_description || "",
          hsn: prefillData.hsn || "",
          quantity: Number(prefillData.quantity) || 0,
          unit_price: Number(prefillData.unit_price) || 0,
          amount: Number(prefillData.total_amount) || 0,
        }]);
      } else {
        setLineItems([emptyLineItem()]);
      }
    } else {
      setFormData({ po_number: "", vendor_id: "", purchase_date: "", billing_address: "", shipping_address: "", status: "draft" });
      setLineItems([emptyLineItem()]);
    }
  }, [purchaseOrder, prefillData, open, vendors, existingLineItems]);

  const updateLineItem = (index: number, field: keyof LineItem, value: string | number) => {
    setLineItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      if (field === "quantity" || field === "unit_price") {
        updated[index].amount = Number(updated[index].quantity) * Number(updated[index].unit_price);
      }
      return updated;
    });
  };

  const addLineItem = () => setLineItems((prev) => [...prev, emptyLineItem()]);
  const removeLineItem = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const grandTotal = lineItems.reduce((sum, li) => sum + (Number(li.amount) || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      purchaseOrderSchema.parse(formData);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.issues[0].message, variant: "destructive" });
        return;
      }
    }

    if (purchaseOrder) {
      const wasApproved = purchaseOrder.status === "approved";
      const { error } = await supabase
        .from("purchase_orders")
        .update(formData)
        .eq("id", purchaseOrder.id);
      if (error) {
        toast({ title: "Error updating purchase order", variant: "destructive" });
        return;
      }
      // Update line items: delete old, insert new
      await supabase.from("po_line_items").delete().eq("po_id", purchaseOrder.id);
      const itemsToInsert = lineItems
        .filter((li) => li.item_description || li.hsn || li.quantity || li.unit_price)
        .map((li) => ({
          po_id: purchaseOrder.id,
          item_description: li.item_description,
          hsn: li.hsn,
          quantity: li.quantity,
          unit_price: li.unit_price,
          amount: li.amount,
        }));
      if (itemsToInsert.length > 0) {
        await supabase.from("po_line_items").insert(itemsToInsert);
      }
      toast({ title: "Purchase order updated successfully" });
      // Auto-email PO copy to vendor when status transitions to approved
      if (!wasApproved && formData.status === "approved") {
        sendPOEmailToVendor(purchaseOrder.id);
      }
      onSuccess();
      onOpenChange(false);
    } else {
      const { data: newPO, error } = await supabase
        .from("purchase_orders")
        .insert([formData])
        .select()
        .single();
      if (error) {
        toast({ title: "Error creating purchase order", variant: "destructive" });
        return;
      }
      const itemsToInsert = lineItems
        .filter((li) => li.item_description || li.hsn || li.quantity || li.unit_price)
        .map((li) => ({
          po_id: newPO.id,
          item_description: li.item_description,
          hsn: li.hsn,
          quantity: li.quantity,
          unit_price: li.unit_price,
          amount: li.amount,
        }));
      if (itemsToInsert.length > 0) {
        await supabase.from("po_line_items").insert(itemsToInsert);
      }
      toast({ title: "Purchase order created successfully" });
      onSuccess();
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {purchaseOrder ? "Edit Purchase Order" : "New Purchase Order"}
          </DialogTitle>
        </DialogHeader>
        {prefillData?.vendor_name_hint && !formData.vendor_id && (
          <div className="bg-muted/50 p-3 rounded-lg text-sm text-muted-foreground">
            ⚠️ Vendor "<strong>{prefillData.vendor_name_hint}</strong>" from quotation not found in vendors list. Please select or add the vendor.
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="po_number">PO Number</Label>
              <Input
                id="po_number"
                value={formData.po_number}
                onChange={(e) => setFormData({ ...formData, po_number: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="vendor_id">Vendor</Label>
              <Select
                value={formData.vendor_id}
                onValueChange={(value) => setFormData({ ...formData, vendor_id: value })}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select vendor" />
                </SelectTrigger>
                <SelectContent>
                  {vendors?.map((vendor) => (
                    <SelectItem key={vendor.id} value={vendor.id}>
                      {vendor.vendor_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="purchase_date">Purchase Date</Label>
              <Input
                id="purchase_date"
                type="date"
                value={formData.purchase_date}
                onChange={(e) => setFormData({ ...formData, purchase_date: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="status">Status</Label>
              <Select
                value={formData.status}
                onValueChange={(value) => setFormData({ ...formData, status: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="billing_address">Billing Address</Label>
            <Input
              id="billing_address"
              value={formData.billing_address}
              onChange={(e) => setFormData({ ...formData, billing_address: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="shipping_address">Shipping Address</Label>
            <Input
              id="shipping_address"
              value={formData.shipping_address}
              onChange={(e) => setFormData({ ...formData, shipping_address: e.target.value })}
            />
          </div>

          {/* Line Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-base font-semibold">Line Items</Label>
              <Button type="button" variant="outline" size="sm" onClick={addLineItem}>
                <Plus className="h-4 w-4 mr-1" /> Add Item
              </Button>
            </div>
            <div className="border rounded-lg overflow-hidden">
              <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 p-2 bg-muted/50 text-xs font-medium text-muted-foreground">
                <span>Description</span>
                <span>HSN</span>
                <span>Qty</span>
                <span>Unit Price</span>
                <span>Amount</span>
                <span></span>
              </div>
              {lineItems.map((item, index) => (
                <div key={index} className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 p-2 border-t">
                  <Input
                    placeholder="Item description"
                    value={item.item_description}
                    onChange={(e) => updateLineItem(index, "item_description", e.target.value)}
                  />
                  <Input
                    placeholder="HSN"
                    value={item.hsn}
                    onChange={(e) => updateLineItem(index, "hsn", e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="0"
                    value={item.quantity || ""}
                    onChange={(e) => updateLineItem(index, "quantity", Number(e.target.value))}
                  />
                  <Input
                    type="number"
                    placeholder="0"
                    value={item.unit_price || ""}
                    onChange={(e) => updateLineItem(index, "unit_price", Number(e.target.value))}
                  />
                  <Input
                    type="number"
                    value={item.amount || ""}
                    readOnly
                    className="bg-muted/30"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLineItem(index)}
                    disabled={lineItems.length <= 1}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
              <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 p-2 border-t bg-muted/30">
                <span className="col-span-4 text-right font-semibold text-sm">Grand Total:</span>
                <span className="font-semibold text-sm">₹{grandTotal.toLocaleString()}</span>
                <span></span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {purchaseOrder ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
