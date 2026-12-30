import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Check, X, FileText } from "lucide-react";

interface QuotationListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGeneratePO: (quotation: any) => void;
}

export function QuotationListDialog({
  open,
  onOpenChange,
  onGeneratePO,
}: QuotationListDialogProps) {
  const { data: quotations, refetch } = useQuery({
    queryKey: ["quotations"],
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

  const handleApprove = async (quotation: any) => {
    const { error } = await supabase
      .from("quotations")
      .update({ status: "approved" })
      .eq("id", quotation.id);

    if (error) {
      toast({ title: "Error approving quotation", variant: "destructive" });
    } else {
      toast({ title: "Quotation approved" });
      refetch();
    }
  };

  const handleReject = async (id: string) => {
    const { error } = await supabase
      .from("quotations")
      .update({ status: "rejected" })
      .eq("id", id);

    if (error) {
      toast({ title: "Error rejecting quotation", variant: "destructive" });
    } else {
      toast({ title: "Quotation rejected" });
      refetch();
    }
  };

  const handleViewFile = async (fileUrl: string) => {
    const { data, error } = await supabase.storage
      .from("quotations")
      .download(fileUrl);
    if (error || !data) {
      toast({ title: "Error downloading file", variant: "destructive" });
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileUrl;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const statusColor = (status: string) => {
    switch (status) {
      case "approved": return "default";
      case "rejected": return "destructive";
      default: return "secondary";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Quotations</DialogTitle>
        </DialogHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Quotation #</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Items</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quotations?.map((q) => (
              <TableRow key={q.id}>
                <TableCell className="font-medium">{q.quotation_number}</TableCell>
                <TableCell>{q.vendor_name || "-"}</TableCell>
                <TableCell>{q.quotation_date ? new Date(q.quotation_date).toLocaleDateString() : "-"}</TableCell>
                <TableCell className="max-w-[200px] truncate">{q.item_description || "-"}</TableCell>
                <TableCell>{q.total_amount != null ? `₹${Number(q.total_amount).toLocaleString()}` : "-"}</TableCell>
                <TableCell>
                  <Badge variant={statusColor(q.status) as any}>{q.status}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {q.quotation_file_url && (
                      <Button variant="ghost" size="sm" onClick={() => handleViewFile(q.quotation_file_url)}>
                        <FileText className="h-4 w-4" />
                      </Button>
                    )}
                    {q.status === "pending" && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => handleApprove(q)} title="Approve">
                          <Check className="h-4 w-4 text-green-600" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleReject(q.id)} title="Reject">
                          <X className="h-4 w-4 text-red-600" />
                        </Button>
                      </>
                    )}
                    {q.status === "approved" && (
                      <Button variant="outline" size="sm" onClick={() => onGeneratePO(q)}>
                        Generate PO
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {(!quotations || quotations.length === 0) && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  No quotations found
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}
