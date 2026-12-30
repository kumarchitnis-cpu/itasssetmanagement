import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface QuotationCompareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuotationCompareDialog({ open, onOpenChange }: QuotationCompareDialogProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  const { data: quotations } = useQuery({
    queryKey: ["quotations-for-compare"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotations")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const selectedQuotations = quotations?.filter((q) => selectedIds.includes(q.id)) || [];

  const comparisonFields: { label: string; key: string; format?: (v: any) => string }[] = [
    { label: "Quotation #", key: "quotation_number" },
    { label: "Vendor", key: "vendor_name" },
    { label: "Date", key: "quotation_date", format: (v: any) => v ? new Date(v).toLocaleDateString() : "-" },
    { label: "Items", key: "item_description" },
    { label: "HSN", key: "hsn" },
    { label: "Quantity", key: "quantity" },
    { label: "Unit Price", key: "unit_price", format: (v: any) => v != null ? `₹${Number(v).toLocaleString()}` : "-" },
    { label: "Total Amount", key: "total_amount", format: (v: any) => v != null ? `₹${Number(v).toLocaleString()}` : "-" },
    { label: "Status", key: "status" },
  ];

  // Find lowest total for highlighting
  const totals = selectedQuotations.map((q) => Number(q.total_amount) || Infinity);
  const lowestTotal = totals.length > 0 ? Math.min(...totals) : Infinity;

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) { setComparing(false); setSelectedIds([]); } }}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{comparing ? "Quotation Comparison" : "Select Quotations to Compare"}</DialogTitle>
        </DialogHeader>

        {!comparing ? (
          <>
            <p className="text-sm text-muted-foreground mb-2">Select 2–4 quotations to compare side by side.</p>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"></TableHead>
                    <TableHead>Quotation #</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {quotations?.map((q) => (
                    <TableRow key={q.id} className="cursor-pointer" onClick={() => toggleSelect(q.id)}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.includes(q.id)}
                          onCheckedChange={() => toggleSelect(q.id)}
                        />
                      </TableCell>
                      <TableCell className="font-medium">{q.quotation_number || "-"}</TableCell>
                      <TableCell>{q.vendor_name || "-"}</TableCell>
                      <TableCell>{q.total_amount != null ? `₹${Number(q.total_amount).toLocaleString()}` : "-"}</TableCell>
                      <TableCell>
                        <Badge variant={q.status === "approved" ? "default" : q.status === "rejected" ? "destructive" : "secondary"}>
                          {q.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button disabled={selectedIds.length < 2} onClick={() => setComparing(true)}>
                Compare ({selectedIds.length})
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="border rounded-lg overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[140px] bg-muted/50 font-semibold">Field</TableHead>
                    {selectedQuotations.map((q) => (
                      <TableHead key={q.id} className="min-w-[180px] text-center">
                        {q.vendor_name || q.quotation_number || "—"}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comparisonFields.map((field) => (
                    <TableRow key={field.key}>
                      <TableCell className="font-medium bg-muted/30">{field.label}</TableCell>
                      {selectedQuotations.map((q) => {
                        const raw = (q as any)[field.key];
                        const formatted = field.format ? field.format(raw) : (raw ?? "-");
                        const isLowest = field.key === "total_amount" && Number(raw) === lowestTotal && lowestTotal !== Infinity;
                        return (
                          <TableCell key={q.id} className={`text-center ${isLowest ? "bg-green-50 dark:bg-green-950 font-semibold text-green-700 dark:text-green-300" : ""}`}>
                            {field.key === "status" ? (
                              <Badge variant={raw === "approved" ? "default" : raw === "rejected" ? "destructive" : "secondary"}>
                                {raw}
                              </Badge>
                            ) : (
                              formatted
                            )}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Button variant="outline" onClick={() => setComparing(false)}>Back</Button>
              <Button variant="outline" onClick={() => { onOpenChange(false); setComparing(false); setSelectedIds([]); }}>Close</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
