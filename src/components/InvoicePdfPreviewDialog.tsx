import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface InvoicePdfPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileUrl: string;
  invoiceNumber: string;
}

export function InvoicePdfPreviewDialog({
  open,
  onOpenChange,
  fileUrl,
  invoiceNumber,
}: InvoicePdfPreviewDialogProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && fileUrl) {
      setLoading(true);
      supabase.storage
        .from("invoices")
        .download(fileUrl)
        .then(({ data, error }) => {
          if (error) {
            toast({
              title: "Error loading invoice",
              description: error.message,
              variant: "destructive",
            });
            return;
          }
          if (data) {
            const url = URL.createObjectURL(data);
            setBlobUrl(url);
          }
        })
        .finally(() => setLoading(false));
    }

    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        setBlobUrl(null);
      }
    };
  }, [open, fileUrl]);

  const handleDownload = () => {
    if (!blobUrl) return;
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileUrl;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl h-[85vh] flex flex-col">
        <DialogHeader className="flex flex-row items-center justify-between">
          <DialogTitle>Invoice: {invoiceNumber}</DialogTitle>
          {blobUrl && (
            <Button variant="outline" size="sm" onClick={handleDownload}>
              <Download className="h-4 w-4 mr-1" /> Download
            </Button>
          )}
        </DialogHeader>
        <div className="flex-1 min-h-0">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : blobUrl ? (
            <iframe
              src={blobUrl}
              className="w-full h-full rounded-md border"
              title={`Invoice ${invoiceNumber}`}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              Failed to load invoice
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
