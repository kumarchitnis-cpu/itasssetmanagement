import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Upload } from "lucide-react";

interface InvoiceUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  onInvoiceUploaded?: (result: InvoiceUploadResult) => void;
}

export interface InvoiceUploadResult {
  invoiceData: {
    id: string;
    invoice_number?: string | null;
    invoice_date?: string | null;
    vendor_name?: string | null;
    vendor_id?: string | null;
    po_id?: string | null;
    po_number_text?: string | null;
    software_license_details?: unknown;
  };
  parsedData: Record<string, unknown>;
}

export function InvoiceUploadDialog({
  open,
  onOpenChange,
  onSuccess,
  onInvoiceUploaded,
}: InvoiceUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast({ title: "Please select a file", variant: "destructive" });
      return;
    }

    // Client-side validation
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      toast({ 
        title: "File too large", 
        description: "Maximum file size is 10MB",
        variant: "destructive" 
      });
      return;
    }

    if (file.type !== 'application/pdf') {
      toast({ 
        title: "Invalid file type", 
        description: "Only PDF files are allowed",
        variant: "destructive" 
      });
      return;
    }

    setUploading(true);

    try {
      const sessionResponse = await supabase.auth.getSession();
      const accessToken = sessionResponse.data.session?.access_token;

      if (!accessToken) {
        throw new Error('Unable to authenticate user. Please sign in again.');
      }

      const formData = new FormData();
      formData.append('file', file);

      toast({ 
        title: "Processing invoice...", 
        description: "Extracting invoice data with AI" 
      });

      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/upload-invoice`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      });

      const responseText = await response.text();
      let responseData: any;
      try {
        responseData = JSON.parse(responseText);
      } catch {
        responseData = { error: responseText };
      }

      if (!response.ok) {
        const errorMessage = responseData?.error || responseData?.message || `Upload failed with status ${response.status}`;
        throw new Error(errorMessage);
      }

      if (responseData?.error) {
        throw new Error(responseData.error);
      }

      const invoiceNumber = responseData.parsedData?.invoice_number || 'Invoice number not found';
      const assetCreated = responseData.assetData ? ` • Asset auto-created (${responseData.parsedData?.make || ''} ${responseData.parsedData?.model || ''})` : '';
      const serialFound = responseData.parsedData?.serial_number ? 'Serial number detected and saved.' : 'No serial number detected in invoice.';
      const licensesFound = Array.isArray(responseData.parsedData?.software_licenses) ? responseData.parsedData.software_licenses.length : 0;

      if (onInvoiceUploaded && typeof responseData.invoiceData?.id === "string") {
        const parsedData = responseData.parsedData
          && typeof responseData.parsedData === "object"
          && !Array.isArray(responseData.parsedData)
          ? responseData.parsedData as Record<string, unknown>
          : {};
        onInvoiceUploaded({
          invoiceData: responseData.invoiceData,
          parsedData,
        });
      }

      toast({ 
        title: "Invoice uploaded successfully",
        description: `${invoiceNumber}${assetCreated} ${serialFound} ${licensesFound ? `${licensesFound} software license item(s) extracted.` : 'No software license items detected.'}`
      });
      // Refresh invoices list so other components (AssetDialog) see the new invoice
      try { queryClient.invalidateQueries({ queryKey: ["invoices"] }); } catch (e) { /* ignore */ }
      onSuccess();
      onOpenChange(false);
      setFile(null);
    } catch (error: any) {
      console.error('Invoice upload failed:', error);
      toast({
        title: "Upload failed",
        description: error.message || 'Edge function returned a non-2xx status code',
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Invoice</DialogTitle>
          <p className="text-sm text-muted-foreground">AI will automatically scan and extract invoice details</p>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-4 bg-muted/50 rounded-lg">
            <p className="text-sm text-muted-foreground mb-2">
              📄 AI will automatically scan and extract:
            </p>
            <ul className="text-sm space-y-1 ml-4 list-disc text-muted-foreground">
              <li>Invoice Number, PO Number, Date</li>
              <li>Vendor Name, Items, HSN, Qty, Price, Total</li>
              <li>Bank Details (Name, Account, IFSC, Branch)</li>
              <li>Asset details including Make, Model, Serial Number</li>
              <li>Software product, publisher, key, license type, seats, dates, term, and cost</li>
            </ul>
          </div>
          <div>
            <Label htmlFor="invoice-file">Select Invoice File (PDF)</Label>
            <Input
              id="invoice-file"
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
            />
          </div>
          {file && (
            <p className="text-sm text-muted-foreground">
              Selected: {file.name}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpload} disabled={uploading || !file}>
              <Upload className="mr-2 h-4 w-4" />
              {uploading ? "Scanning & Uploading..." : "Upload & Scan"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
