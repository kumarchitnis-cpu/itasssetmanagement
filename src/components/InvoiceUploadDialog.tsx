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
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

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

interface InvoiceApiUploadResponse {
  invoiceData: InvoiceUploadResult["invoiceData"];
  parsedData: Record<string, unknown>;
  assetData?: unknown;
  warnings?: string[];
}

type UploadStage = "idle" | "uploading" | "extracting";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInvoiceUploadRecord(value: Record<string, unknown>): value is InvoiceUploadResult["invoiceData"] {
  return typeof value.id === "string"
    && (value.invoice_number === undefined || value.invoice_number === null || typeof value.invoice_number === "string")
    && (value.invoice_date === undefined || value.invoice_date === null || typeof value.invoice_date === "string")
    && (value.vendor_name === undefined || value.vendor_name === null || typeof value.vendor_name === "string")
    && (value.po_id === undefined || value.po_id === null || typeof value.po_id === "string")
    && (value.po_number_text === undefined || value.po_number_text === null || typeof value.po_number_text === "string");
}

function uploadInvoiceToApi(
  file: File,
  accessToken: string,
  idempotencyKey: string,
  onProgress: (progress: number) => void,
  onProcessing: () => void,
): Promise<InvoiceApiUploadResponse> {
  const apiBaseUrl = getApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
  const expectedMimeTypeByExtension: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const expectedMimeType = expectedMimeTypeByExtension[extension];
  if (!expectedMimeType) {
    return Promise.reject(new Error("Choose a PDF, JPG, PNG, or WebP invoice."));
  }
  if (file.type && file.type !== expectedMimeType && file.type !== "application/octet-stream") {
    return Promise.reject(new Error("The file extension does not match its MIME type."));
  }

  const uploadFile = file.type === expectedMimeType
    ? file
    : new File([file], file.name, { type: expectedMimeType, lastModified: file.lastModified });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${apiBaseUrl}/api/invoices/upload`);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Idempotency-Key", idempotencyKey);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.upload.addEventListener("load", onProcessing);
    xhr.addEventListener("error", () => {
      reject(new Error("The invoice API connection failed. Check the invoice list before retrying."));
    });
    xhr.addEventListener("abort", () => {
      reject(new Error("The invoice request was interrupted. Check the invoice list before retrying."));
    });
    xhr.addEventListener("load", () => {
      let body: unknown;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error(`The invoice API returned an invalid response (HTTP ${xhr.status}).`));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const errorBody = isRecord(body) && isRecord(body.error) ? body.error : {};
        const message = typeof errorBody.message === "string"
          ? errorBody.message
          : "Invoice upload and extraction failed.";
        reject(new Error(message));
        return;
      }

      const data = isRecord(body) && isRecord(body.data) ? body.data : null;
      if (!data || !isRecord(data.invoiceData) || !isInvoiceUploadRecord(data.invoiceData) || !isRecord(data.parsedData)) {
        reject(new Error("The invoice API response did not include the saved invoice details."));
        return;
      }

      resolve({
        invoiceData: data.invoiceData,
        parsedData: data.parsedData,
        assetData: data.assetData,
        warnings: Array.isArray(data.warnings)
          ? data.warnings.filter((warning): warning is string => typeof warning === "string")
          : [],
      });
    });

    const formData = new FormData();
    formData.append("file", uploadFile);
    xhr.send(formData);
  });
}

export function InvoiceUploadDialog({
  open,
  onOpenChange,
  onSuccess,
  onInvoiceUploaded,
}: InvoiceUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [uploadStage, setUploadStage] = useState<UploadStage>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const uploading = uploadStage !== "idle";
  const queryClient = useQueryClient();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setIdempotencyKey(crypto.randomUUID());
      setUploadProgress(0);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast({ title: "Please select a file", variant: "destructive" });
      return;
    }

    const maxSize = 15 * 1024 * 1024;
    if (file.size > maxSize) {
      toast({ 
        title: "File too large", 
        description: "Maximum file size is 15MB",
        variant: "destructive" 
      });
      return;
    }

    if (!idempotencyKey) {
      toast({ title: "Unable to start upload", description: "Reselect the invoice and retry.", variant: "destructive" });
      return;
    }

    setUploadStage("uploading");
    setUploadProgress(0);

    try {
      const sessionResponse = await supabase.auth.getSession();
      const accessToken = sessionResponse.data.session?.access_token;

      if (!accessToken) {
        throw new Error('Unable to authenticate user. Please sign in again.');
      }

      const responseData = await uploadInvoiceToApi(
        file,
        accessToken,
        idempotencyKey,
        setUploadProgress,
        () => setUploadStage("extracting"),
      );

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
        title: responseData.warnings?.length ? "Invoice uploaded with warnings" : "Invoice uploaded successfully",
        description: `${invoiceNumber}${assetCreated} ${serialFound} ${licensesFound ? `${licensesFound} software license item(s) extracted.` : 'No software license items detected.'}${responseData.warnings?.length ? ` ${responseData.warnings.join(" ")}` : ""}`
      });
      // Refresh invoices list so other components (AssetDialog) see the new invoice
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      onSuccess();
      onOpenChange(false);
      setFile(null);
      setIdempotencyKey(null);
    } catch (error) {
      console.error('Invoice upload failed:', error);
      toast({
        title: "Upload failed",
        description: error instanceof Error ? error.message : "The invoice could not be uploaded.",
        variant: "destructive",
      });
    } finally {
      setUploadStage("idle");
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
            <Label htmlFor="invoice-file">Select Invoice File</Label>
            <Input
              id="invoice-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              disabled={uploading}
              onChange={handleFileChange}
            />
          </div>
          {file && (
            <p className="text-sm text-muted-foreground">
              Selected: {file.name}
            </p>
          )}
          {uploading && (
            <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
              {uploadStage === "uploading"
                ? `Uploading invoice... ${uploadProgress}%`
                : "Upload complete. Extracting and saving invoice..."}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={uploading} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpload} disabled={uploading || !file}>
              <Upload className="mr-2 h-4 w-4" />
              {uploadStage === "uploading"
                ? `Uploading ${uploadProgress}%`
                : uploadStage === "extracting"
                  ? "Extracting & Saving..."
                  : "Upload & Scan"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
