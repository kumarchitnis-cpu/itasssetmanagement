import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { writeOffSchema } from "@/lib/validationSchemas";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

interface WriteOffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  writeOff?: any;
  onSuccess: () => void;
}

type WriteOffReason = "Employee Absconding" | "Laptop Theft" | "Misplaced" | "Unable to track or Missing";

export function WriteOffDialog({
  open,
  onOpenChange,
  writeOff,
  onSuccess,
}: WriteOffDialogProps) {
  const [formData, setFormData] = useState<{
    asset_id: string;
    write_off_date: string;
    reason: WriteOffReason;
    approved_by: string;
  }>({
    asset_id: "",
    write_off_date: "",
    reason: "Employee Absconding",
    approved_by: "",
  });
  const [selectedAsset, setSelectedAsset] = useState<any>(null);
  const [showReasonDialog, setShowReasonDialog] = useState(false);

  const { data: assets } = useQuery({
    queryKey: ["assets-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("assets")
        .select("*")
        .eq("status", "Active");
      if (error) throw error;
      return data;
    },
  });

  const handleAssetSelection = (assetId: string) => {
    const asset = assets?.find(a => a.id === assetId);
    setSelectedAsset(asset);
    setFormData({ ...formData, asset_id: assetId });
    
    // Check if asset is under warranty
    if (asset?.warranty_end) {
      const warrantyEnd = new Date(asset.warranty_end);
      const today = new Date();
      if (warrantyEnd >= today) {
        // Asset is still under warranty, show reason dialog
        setShowReasonDialog(true);
      }
    }
  };

  useEffect(() => {
    if (writeOff) {
      setFormData({
        asset_id: writeOff.asset_id || "",
        write_off_date: writeOff.write_off_date || "",
        reason: writeOff.reason || "",
        approved_by: writeOff.approved_by || "",
      });
    } else {
      setFormData({
        asset_id: "",
        write_off_date: "",
        reason: "Employee Absconding",
        approved_by: "",
      });
    }
  }, [writeOff, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      writeOffSchema.parse(formData);
    } catch (error) {
      if (error instanceof z.ZodError) {
        toast({ title: "Validation Error", description: error.issues[0].message, variant: "destructive" });
        return;
      }
    }

    if (writeOff) {
      const { error } = await supabase
        .from("asset_write_off")
        .update(formData)
        .eq("id", writeOff.id);

      if (error) {
        toast({ title: "Error updating write-off", variant: "destructive" });
      } else {
        toast({ title: "Write-off updated successfully" });
        onSuccess();
        onOpenChange(false);
      }
    } else {
      const { error } = await supabase.from("asset_write_off").insert([formData]);

      if (error) {
        toast({ title: "Error creating write-off", variant: "destructive" });
      } else {
        // Update asset status to WrittenOff
        await supabase
          .from("assets")
          .update({ status: "WrittenOff" })
          .eq("id", formData.asset_id);
        
        toast({ title: "Write-off created successfully" });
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
            {writeOff ? "Edit Write-Off" : "New Write-Off"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="asset_id">Asset</Label>
            <Select
              value={formData.asset_id}
              onValueChange={handleAssetSelection}
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="Select asset" />
              </SelectTrigger>
              <SelectContent>
                {assets?.map((asset) => (
                  <SelectItem key={asset.id} value={asset.id}>
                    {asset.make} {asset.model} {asset.serial_number && `(${asset.serial_number})`}
                    {asset.warranty_end && new Date(asset.warranty_end) >= new Date() && " (Under Warranty)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="write_off_date">Write-Off Date</Label>
            <Input
              id="write_off_date"
              type="date"
              value={formData.write_off_date}
              onChange={(e) => setFormData({ ...formData, write_off_date: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="reason">Reason *</Label>
            <Select
              value={formData.reason}
              onValueChange={(value: WriteOffReason) => setFormData({ ...formData, reason: value })}
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="Select reason" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Employee Absconding">Employee Absconding</SelectItem>
                <SelectItem value="Laptop Theft">Laptop Theft</SelectItem>
                <SelectItem value="Misplaced">Misplaced</SelectItem>
                <SelectItem value="Unable to track or Missing">Unable to track or Missing</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="approved_by">Approved By</Label>
            <Input
              id="approved_by"
              value={formData.approved_by}
              onChange={(e) => setFormData({ ...formData, approved_by: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {writeOff ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
