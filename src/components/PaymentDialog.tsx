import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { paymentSchema } from "@/lib/validationSchemas";
import { checkBudgetAvailability, fmtCurrency } from "@/lib/budgetUtils";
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

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payment?: any;
  onSuccess: () => void;
}

export function PaymentDialog({
  open,
  onOpenChange,
  payment,
  onSuccess,
}: PaymentDialogProps) {
  const [formData, setFormData] = useState({
    vendor_id: "",
    invoice_id: "",
    payment_date: "",
    payment_amount: "",
    payment_mode: "",
    transaction_reference: "",
    budget_id: "",
    cost_center: "",
    expense_class: "",
    department: "",
    project_code: "",
  });

  const { data: vendors } = useQuery({
    queryKey: ["vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("*");
      if (error) throw error;
      return data;
    },
  });

  const { data: invoices } = useQuery({
    queryKey: ["invoices-list"],
    queryFn: async () => {
      const { data, error } = await supabase.from("invoices").select("*");
      if (error) throw error;
      return data;
    },
  });

  const { data: budgets } = useQuery({
    queryKey: ["budgets-approved"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budgets" as any)
        .select("id, budget_name, department, cost_center, project_code, expense_class, fiscal_year, total_amount, status")
        .eq("status", "approved")
        .order("budget_name");
      if (error) throw error;
      return (data as any[]) || [];
    },
  });

  useEffect(() => {
    if (payment) {
      setFormData({
        vendor_id: payment.vendor_id || "",
        invoice_id: payment.invoice_id || "",
        payment_date: payment.payment_date || "",
        payment_amount: payment.payment_amount?.toString() || "",
        payment_mode: payment.payment_mode || "",
        transaction_reference: payment.transaction_reference || "",
        budget_id: payment.budget_id || "",
        cost_center: payment.cost_center || "",
        expense_class: payment.expense_class || "",
        department: payment.department || "",
        project_code: payment.project_code || "",
      });
    } else {
      setFormData({
        vendor_id: "",
        invoice_id: "",
        payment_date: "",
        payment_amount: "",
        payment_mode: "",
        transaction_reference: "",
        budget_id: "",
        cost_center: "",
        expense_class: "",
        department: "",
        project_code: "",
      });
    }
  }, [payment, open]);

  /** Selecting a budget auto-allocates cost center, department, project and CAPEX/OPEX class. */
  const selectBudget = (budgetId: string) => {
    const b = (budgets || []).find((x: any) => x.id === budgetId);
    setFormData((prev) => ({
      ...prev,
      budget_id: budgetId,
      cost_center: b?.cost_center || "",
      department: b?.department || "",
      project_code: b?.project_code || "",
      expense_class: b?.expense_class || prev.expense_class,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const submitData = {
      vendor_id: formData.vendor_id,
      invoice_id: formData.invoice_id || "",
      payment_date: formData.payment_date,
      payment_amount: parseFloat(formData.payment_amount),
      payment_mode: formData.payment_mode,
      transaction_reference: formData.transaction_reference,
    };

    try {
      paymentSchema.parse(submitData);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.issues[0].message, variant: "destructive" });
        return;
      }
    }

    // Overspend prevention when the payment is allocated to a budget
    if (formData.budget_id) {
      const previous = payment?.budget_id === formData.budget_id ? Number(payment.payment_amount || 0) : 0;
      const delta = submitData.payment_amount - previous;
      if (delta > 0) {
        const check = await checkBudgetAvailability(formData.budget_id, delta);
        if (!check.allowed) {
          toast({ title: "Budget allocation blocked", description: check.reason, variant: "destructive" });
          return;
        }
      }
    }

    const finalData = {
      ...submitData,
      invoice_id: submitData.invoice_id || null,
      budget_id: formData.budget_id || null,
      cost_center: formData.cost_center || null,
      expense_class: formData.expense_class || null,
      department: formData.department || null,
      project_code: formData.project_code || null,
    };

    if (payment) {
      const { error } = await supabase
        .from("vendor_payments")
        .update(finalData as any)
        .eq("id", payment.id);

      if (error) {
        toast({ title: "Error updating payment", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Payment updated successfully" });
        onSuccess();
        onOpenChange(false);
      }
    } else {
      const { error } = await supabase.from("vendor_payments").insert([finalData as any]);

      if (error) {
        toast({ title: "Error creating payment", description: error.message, variant: "destructive" });
      } else {
        toast({ title: "Payment created successfully" });
        onSuccess();
        onOpenChange(false);
      }
    }
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {payment ? "Edit Payment" : "New Payment"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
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
              <Label htmlFor="invoice_id">Invoice (Optional)</Label>
              <Select
                value={formData.invoice_id}
                onValueChange={(value) => setFormData({ ...formData, invoice_id: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select invoice" />
                </SelectTrigger>
                <SelectContent>
                  {invoices?.map((invoice) => (
                    <SelectItem key={invoice.id} value={invoice.id}>
                      {invoice.invoice_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="payment_date">Payment Date</Label>
              <Input
                id="payment_date"
                type="date"
                value={formData.payment_date}
                onChange={(e) => setFormData({ ...formData, payment_date: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="payment_amount">Amount</Label>
              <Input
                id="payment_amount"
                type="number"
                step="0.01"
                value={formData.payment_amount}
                onChange={(e) => setFormData({ ...formData, payment_amount: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="payment_mode">Payment Mode</Label>
              <Input
                id="payment_mode"
                value={formData.payment_mode}
                onChange={(e) => setFormData({ ...formData, payment_mode: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="transaction_reference">Transaction Reference</Label>
              <Input
                id="transaction_reference"
                value={formData.transaction_reference}
                onChange={(e) => setFormData({ ...formData, transaction_reference: e.target.value })}
              />
            </div>
            <div className="col-span-2">
              <Label htmlFor="budget_id">Budget allocation (optional)</Label>
              <select
                id="budget_id"
                className="w-full border rounded h-10 px-2 bg-background"
                value={formData.budget_id}
                onChange={(e) => selectBudget(e.target.value)}
              >
                <option value="">No budget allocation</option>
                {(budgets || []).map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.budget_name} · FY {b.fiscal_year} · {b.department || "No dept"}
                    {b.cost_center ? ` / ${b.cost_center}` : ""} · {String(b.expense_class).toUpperCase()} ·{" "}
                    {fmtCurrency(Number(b.total_amount))}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-1">
                Allocating a budget records this payment as actual spend against the selected cost center and
                CAPEX/OPEX category.
              </p>
            </div>
            <div>
              <Label htmlFor="cost_center">Cost Center</Label>
              <Input
                id="cost_center"
                value={formData.cost_center}
                onChange={(e) => setFormData({ ...formData, cost_center: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="expense_class">Expense Class</Label>
              <select
                id="expense_class"
                className="w-full border rounded h-10 px-2 bg-background"
                value={formData.expense_class}
                onChange={(e) => setFormData({ ...formData, expense_class: e.target.value })}
              >
                <option value="">Not classified</option>
                <option value="opex">OPEX</option>
                <option value="capex">CAPEX</option>
              </select>
            </div>
            <div>
              <Label htmlFor="department">Department</Label>
              <Input
                id="department"
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="project_code">Project Code</Label>
              <Input
                id="project_code"
                value={formData.project_code}
                onChange={(e) => setFormData({ ...formData, project_code: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {payment ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
