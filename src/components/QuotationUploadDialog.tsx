import { useState } from "react";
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

interface QuotationUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function QuotationUploadDialog({
  open,
  onOpenChange,
  onSuccess,
}: QuotationUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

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

    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Maximum file size is 10MB", variant: "destructive" });
      return;
    }

    if (file.type !== "application/pdf") {
      toast({ title: "Invalid file type", description: "Only PDF files are allowed", variant: "destructive" });
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      toast({ title: "Processing quotation...", description: "Extracting data with AI" });

      const { data, error } = await supabase.functions.invoke("upload-quotation", {
        body: formData,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({
        title: "Quotation uploaded and scanned successfully",
        description: `Extracted: ${data.parsedData?.quotation_number || "Quotation number not found"}`,
      });
      onSuccess();
      onOpenChange(false);
      setFile(null);
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload Quotation</DialogTitle>
          <p className="text-sm text-muted-foreground">AI will scan and extract quotation details</p>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-4 bg-muted/50 rounded-lg">
            <p className="text-sm text-muted-foreground mb-2">📄 AI will automatically extract:</p>
            <ul className="text-sm space-y-1 ml-4 list-disc text-muted-foreground">
              <li>Quotation Number, Date, Vendor Name</li>
              <li>Items, HSN, Qty, Unit Price, Total Amount</li>
              <li>Billing & Shipping Address</li>
            </ul>
          </div>
          <div>
            <Label htmlFor="quotation-file">Select Quotation File (PDF)</Label>
            <Input id="quotation-file" type="file" accept=".pdf" onChange={handleFileChange} />
          </div>
          {file && <p className="text-sm text-muted-foreground">Selected: {file.name}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={handleUpload} disabled={uploading || !file}>
              <Upload className="mr-2 h-4 w-4" />
              {uploading ? "Scanning..." : "Upload & Scan"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
