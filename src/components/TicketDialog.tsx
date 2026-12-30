import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { serialExistsInAssets, splitSerials, hasMultipleSerials } from "@/lib/serialValidation";

const TICKET_TYPES = [
  "Asset Allocation",
  "Software Licensing",
  "Asset Replacement",
  "Asset Handover",
  "Asset Write Off",
] as const;

const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;

export function TicketDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    ticket_type: "" as string,
    employee_id: "",
    employee_name: "",
    designation: "",
    department: "",
    asset_id: "",
    asset_make: "",
    asset_model: "",
    serial_number: "",
    purchase_date: "",
    warranty_period: "",
    description: "",
    priority: "Medium" as string,
  });

  // Fetch employees for auto-fill
  const { data: employees } = useQuery({
    queryKey: ["employee-list-for-ticket"],
    queryFn: async () => {
      const { data } = await supabase
        .from("employee_assets")
        .select("emp_id, emp_name, designation, department, asset_id");
      return data || [];
    },
    enabled: open,
  });

  // Fetch assets for auto-fill
  const { data: assets } = useQuery({
    queryKey: ["assets-list-for-ticket"],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("id, make, model, serial_number, warranty_start, warranty_end, invoices(invoice_date)");
      return data || [];
    },
    enabled: open,
  });

  const HARDCODED_SERIALS = [
    "F64033CF5P",
    "FF2JXQ1366",
    "G0G4Q7DG7D",
    "G0QTKP2C7X",
    "GVGGMK4V5F",
  ];

  const serialOptions = useMemo(() => {
    const assetSerials = (assets || [])
      .flatMap((a: any) => splitSerials(a.serial_number));
    return Array.from(new Set([...HARDCODED_SERIALS, ...assetSerials]));
  }, [assets]);

  const handleEmployeeSelect = (empId: string) => {
    const emp = employees?.find((e) => e.emp_id === empId);
    if (emp) {
      setForm((prev) => ({
        ...prev,
        employee_id: emp.emp_id,
        employee_name: emp.emp_name,
        designation: emp.designation || "",
        department: emp.department || "",
        asset_id: emp.asset_id || "",
      }));
      // Auto-fill asset if linked
      if (emp.asset_id) {
        handleAssetSelect(emp.asset_id);
      }
    }
  };

  const handleAssetSelect = (assetId: string) => {
    const asset = assets?.find((a) => a.id === assetId);
    if (asset) {
      const invoiceDate = (asset as any).invoices?.invoice_date || "";
      let warrantyPeriod = "";
      if (asset.warranty_start && asset.warranty_end) {
        const start = new Date(asset.warranty_start);
        const end = new Date(asset.warranty_end);
        const months = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 30));
        warrantyPeriod = `${months} months`;
      }
      setForm((prev) => ({
        ...prev,
        asset_id: asset.id,
        asset_make: asset.make || "",
        asset_model: asset.model || "",
        serial_number: splitSerials(asset.serial_number)[0] || "",
        purchase_date: invoiceDate,
        warranty_period: warrantyPeriod,
      }));
    }
  };

  const createTicket = useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // Reject multiple serials
      if (hasMultipleSerials(form.serial_number)) {
        throw new Error(
          "Multiple serials detected (separated by comma, space, or newline). Please select exactly one serial number.",
        );
      }

      // Server-side validation: serial must exist in Assets table
      if (form.serial_number) {
        const exists = await serialExistsInAssets(form.serial_number);
        if (!exists) {
          throw new Error(
            `Serial "${form.serial_number}" does not exist in the Assets table.`,
          );
        }
      }

      // Generate ticket number
      const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;

      // Upload attachment if present
      let attachmentUrl: string | null = null;
      if (attachmentFile) {
        const fileExt = attachmentFile.name.split('.').pop();
        const filePath = `${user.id}/${ticketNumber}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from("ticket-attachments")
          .upload(filePath, attachmentFile);
        if (uploadError) throw uploadError;
        // Store the file path instead of a public URL — bucket is now private
        attachmentUrl = filePath;
      }

      const { error } = await supabase.from("tickets").insert({
        ticket_number: ticketNumber,
        ticket_type: form.ticket_type,
        employee_name: form.employee_name,
        employee_id: form.employee_id,
        designation: form.designation || null,
        department: form.department || null,
        asset_id: form.asset_id || null,
        asset_make: form.asset_make || null,
        asset_model: form.asset_model || null,
        serial_number: form.serial_number || null,
        purchase_date: form.purchase_date || null,
        warranty_period: form.warranty_period || null,
        description: form.description || null,
        priority: form.priority,
        status: "Open",
        created_by: user.id,
        attachment_url: attachmentUrl,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      queryClient.invalidateQueries({ queryKey: ["ticket-stats"] });
      toast({ title: "Ticket created successfully" });
      onOpenChange(false);
      resetForm();
    },
    onError: (err: any) => {
      toast({ title: "Error creating ticket", description: err.message, variant: "destructive" });
    },
  });

  const resetForm = () => {
    setAttachmentFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setForm({
      ticket_type: "",
      employee_id: "",
      employee_name: "",
      designation: "",
      department: "",
      asset_id: "",
      asset_make: "",
      asset_model: "",
      serial_number: "",
      purchase_date: "",
      warranty_period: "",
      description: "",
      priority: "Medium",
    });
  };

  const isValid = form.ticket_type && form.employee_name && form.employee_id;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New Ticket</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Ticket Info */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Ticket Info</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Ticket Type *</Label>
                <Select value={form.ticket_type} onValueChange={(v) => setForm((p) => ({ ...p, ticket_type: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {TICKET_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Priority</Label>
                <Select value={form.priority} onValueChange={(v) => setForm((p) => ({ ...p, priority: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Employee Details */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Employee Details</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Employee ID *</Label>
                <Select
                  value={form.employee_id}
                  onValueChange={handleEmployeeSelect}
                >
                  <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
                  <SelectContent>
                    {employees?.map((e) => (
                      <SelectItem key={e.emp_id} value={e.emp_id}>
                        {e.emp_id} — {e.emp_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Employee Name *</Label>
                <Input value={form.employee_name} onChange={(e) => setForm((p) => ({ ...p, employee_name: e.target.value }))} />
              </div>
              <div>
                <Label>Designation</Label>
                <Input value={form.designation} onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))} />
              </div>
              <div>
                <Label>Department</Label>
                <Input value={form.department} onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))} />
              </div>
            </div>
          </div>

          {/* Asset Details */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Asset Details</h3>
            <div>
              <Label>Select Asset</Label>
              <Select value={form.asset_id} onValueChange={handleAssetSelect}>
                <SelectTrigger><SelectValue placeholder="Select asset (optional)" /></SelectTrigger>
                <SelectContent>
                  {assets?.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.make} {a.model} — {a.serial_number || "No S/N"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Make</Label>
                <Input value={form.asset_make} onChange={(e) => setForm((p) => ({ ...p, asset_make: e.target.value }))} />
              </div>
              <div>
                <Label>Model</Label>
                <Input value={form.asset_model} onChange={(e) => setForm((p) => ({ ...p, asset_model: e.target.value }))} />
              </div>
              <div>
                <Label>Serial Number</Label>
                <Select
                  value={form.serial_number}
                  onValueChange={(v) => setForm((p) => ({ ...p, serial_number: v }))}
                >
                  <SelectTrigger><SelectValue placeholder="Select serial number" /></SelectTrigger>
                  <SelectContent>
                    {serialOptions.map((sn) => (
                      <SelectItem key={sn} value={sn}>{sn}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Purchase Date</Label>
                <Input type="date" value={form.purchase_date} onChange={(e) => setForm((p) => ({ ...p, purchase_date: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <Label>Warranty Period</Label>
                <Input value={form.warranty_period} onChange={(e) => setForm((p) => ({ ...p, warranty_period: e.target.value }))} placeholder="e.g. 36 months" />
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <Label>Description</Label>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Describe the issue or request..."
            />
          </div>

          {/* Attachment */}
          <div>
            <Label>Attachment</Label>
            <Input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xlsx,.csv"
              onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
              className="cursor-pointer"
            />
            {attachmentFile && (
              <p className="text-xs text-muted-foreground mt-1">
                Selected: {attachmentFile.name} ({(attachmentFile.size / 1024).toFixed(1)} KB)
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={() => createTicket.mutate()} disabled={!isValid || createTicket.isPending}>
              {createTicket.isPending ? "Creating..." : "Submit Ticket"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
