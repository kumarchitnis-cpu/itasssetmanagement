import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { toast } from "@/hooks/use-toast";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { serialExistsInAssets, hasMultipleSerials } from "@/lib/serialValidation";

interface EmployeeAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset?: any;
  defaultSerial?: string;
  onSuccess: () => void;
}

export function EmployeeAssetDialog({
  open,
  onOpenChange,
  asset,
  defaultSerial,
  onSuccess,
}: EmployeeAssetDialogProps) {

  const [comboOpen, setComboOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [assetTypeId, setAssetTypeId] = useState<string>("");
  const [formData, setFormData] = useState({
    emp_name: "",
    emp_id: "",
    designation: "",
    department: "",
    asset_id: "",
    serial_number: "",
    ticket_no: "",
    doj: "",
    remarks: "",
  });

  const { data: assetTypes } = useQuery({
    queryKey: ["asset-types-for-emp-assign"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_types")
        .select("id, asset_type")
        .order("asset_type");
      if (error) throw error;
      return data as { id: string; asset_type: string }[];
    },
  });

  const { data: availableAssets } = useQuery({
    queryKey: ["available-assets", assetTypeId],
    queryFn: async () => {
      let q = supabase
        .from("assets")
        .select("id, model, serial_number, status, asset_type_id")
        .eq("status", "Active")
        .order("model");
      if (assetTypeId) q = q.eq("asset_type_id", assetTypeId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  const { data: writtenOffAssetIds } = useQuery({
    queryKey: ["written-off-asset-ids"],
    queryFn: async () => {
      const { data, error } = await supabase.from("asset_write_off").select("asset_id");
      if (error) throw error;
      return new Set((data ?? []).map((r: any) => r.asset_id));
    },
  });

  // Flatten grouped serials into individual dropdown options, excluding written-off assets.
  const dbSerialOptions = (availableAssets ?? [])
    .filter((a: any) => !writtenOffAssetIds?.has(a.id))
    .flatMap((a: any) => {
      const serials = String(a.serial_number || "")
        .split(/[,;|\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return serials.map((sn) => ({
        optionValue: `${a.id}:${sn}`,
        asset_id: a.id,
        model: a.model,
        serial_number: sn,
      }));
    });

  // Hardcoded serials only shown when no specific asset type is selected.
  const hardcodedSerials = assetTypeId
    ? []
    : ["F64033CF5P", "FF2JXQ1366", "G0G4Q7DG7D", "G0QTKP2C7X", "GVGGMK4V5F"];
  const hardcodedSerialOptions = hardcodedSerials.map((sn, idx) => ({
    optionValue: `__hardcoded__:${idx}:${sn}`,
    asset_id: "",
    model: "",
    serial_number: sn,
  }));


  const combinedSerialOptions = [
    ...dbSerialOptions,
    ...hardcodedSerialOptions.filter(
      (h) => !dbSerialOptions.some((d) => d.serial_number === h.serial_number)
    ),
  ];

  const { data: assignedSerials } = useQuery({
    queryKey: ["assigned-serials", open],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_assets")
        .select("serial_number, emp_name")
        .not("serial_number", "is", null);
      if (error) throw error;
      return data as { serial_number: string; emp_name: string }[];
    },
    enabled: open,
  });

  // Exclude serials already assigned to another employee_asset (keep current one on edit).
  const assignedSet = new Set(
    (assignedSerials ?? [])
      .filter((a) => !asset || a.serial_number !== asset.serial_number)
      .map((a) => a.serial_number),
  );
  const serialOptions = combinedSerialOptions.filter(
    (opt) => !assignedSet.has(opt.serial_number),
  );

  const selectedSerialOptionValue =
    serialOptions.find(
      (opt) => opt.serial_number === formData.serial_number && (!formData.asset_id || opt.asset_id === formData.asset_id),
    )?.optionValue || "";

  const serialError = (() => {
    const sn = formData.serial_number?.trim() ?? "";
    if (!sn) {
      return "Serial number is required — pick one from the dropdown below.";
    }
    if (!asset && hasMultipleSerials(sn)) {
      return "Only one serial number is allowed. Please select a single serial from the list.";
    }
    const isAvailable = serialOptions.some((opt) => opt.serial_number === sn);
    if (!isAvailable) {
      const typeLabel = assetTypeId
        ? assetTypes?.find((t) => t.id === assetTypeId)?.asset_type ?? "the selected asset type"
        : null;
      if (typeLabel) {
        return `"${sn}" isn't available for ${typeLabel}. Change the asset type or pick a serial from the dropdown.`;
      }
      return `"${sn}" is not available (it may be written-off or already assigned). Pick another serial from the dropdown.`;
    }
    return "";
  })();



  useEffect(() => {
    if (asset) {
      setFormData({
        emp_name: asset.emp_name || "",
        emp_id: asset.emp_id || "",
        designation: asset.designation || "",
        department: asset.department || "",
        asset_id: asset.asset_id || "",
        serial_number: asset.serial_number || "",
        ticket_no: asset.ticket_no || "",
        doj: asset.doj || "",
        remarks: asset.remarks || "",
      });
    } else {
      setFormData({
        emp_name: "",
        emp_id: "",
        designation: "",
        department: "",
        asset_id: "",
        serial_number: defaultSerial || "",
        ticket_no: "",
        doj: "",
        remarks: "",
      });
    }
    // Preselect asset type from the edited asset when available; otherwise reset.
    setAssetTypeId("");
  }, [asset, open, defaultSerial]);



  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.emp_name || !formData.emp_id) {
      toast({ title: "Validation Error", description: "Employee name and ID are required", variant: "destructive" });
      return;
    }

    if (!formData.serial_number || !formData.serial_number.trim()) {
      toast({
        title: "Serial number required",
        description: "Please select a serial number before saving.",
        variant: "destructive",
      });
      return;
    }

    // Ensure the chosen serial is present in the available options for the current context
    const isAvailableOption = serialOptions.some(
      (opt) => opt.serial_number === formData.serial_number,
    );
    if (!isAvailableOption) {
      toast({
        title: "Serial number not available",
        description:
          "The selected serial number isn't available for this asset context. Pick one from the dropdown list.",
        variant: "destructive",
      });
      return;
    }

    // Enforce exactly one serial number for new assignments
    if (!asset && hasMultipleSerials(formData.serial_number)) {
      toast({
        title: "Only one serial number allowed",
        description:
          "Multiple serials detected (separated by comma, space, or newline). Please select exactly one serial number for each new assignment.",
        variant: "destructive",
      });
      return;
    }

    if (formData.serial_number) {
      // Server-side check: serial must exist in assets table
      try {
        const exists = await serialExistsInAssets(formData.serial_number);
        if (!exists) {
          toast({
            title: "Serial number not found",
            description: `"${formData.serial_number}" does not exist in the Assets table. Please select a registered serial.`,
            variant: "destructive",
          });
          return;
        }
      } catch (err: any) {
        toast({ title: "Error validating serial", description: err.message, variant: "destructive" });
        return;
      }

      const takenByOther = assignedSerials?.some(
        (a) =>
          a.serial_number === formData.serial_number &&
          (!asset || asset.serial_number !== formData.serial_number),
      );
      if (takenByOther) {
        toast({
          title: "Serial number already assigned",
          description: "Pick a different serial number — this one is in use.",
          variant: "destructive",
        });
        return;
      }
    }

    if (asset) {
      const { error } = await supabase
        .from("employee_assets")
        .update(formData)
        .eq("id", asset.id);

      if (error) {
        toast({ title: "Error updating employee asset", variant: "destructive" });
      } else {
        await supabase.rpc("log_audit_entry", {
          _action: "UPDATE",
          _table_name: "employee_assets",
          _record_id: asset.id,
          _old_data: asset,
          _new_data: formData as any,
          _user_agent: navigator.userAgent,
        });
        toast({ title: "Employee asset updated successfully" });
        onSuccess();
        onOpenChange(false);
      }
    } else {
      const { data: inserted, error } = await supabase
        .from("employee_assets")
        .insert([formData])
        .select()
        .single();

      if (error) {
        toast({ title: "Error creating employee asset", variant: "destructive" });
      } else {
        if (inserted) {
          await supabase.rpc("log_audit_entry", {
            _action: "INSERT",
            _table_name: "employee_assets",
            _record_id: inserted.id,
            _new_data: inserted as any,
            _user_agent: navigator.userAgent,
          });
        }
        toast({ title: "Employee asset created successfully" });
        onSuccess();
        onOpenChange(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {asset ? "Edit Employee Asset" : "New Employee Asset"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="emp_name">Employee Name *</Label>
              <Input
                id="emp_name"
                value={formData.emp_name}
                onChange={(e) => setFormData({ ...formData, emp_name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="emp_id">Employee ID *</Label>
              <Input
                id="emp_id"
                value={formData.emp_id}
                onChange={(e) => setFormData({ ...formData, emp_id: e.target.value })}
                required
              />
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="designation">Designation</Label>
              <Input
                id="designation"
                value={formData.designation}
                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="department">Department</Label>
              <Input
                id="department"
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label>Asset Type</Label>
            <Select
              value={assetTypeId || "__all__"}
              onValueChange={(v) => {
                const next = v === "__all__" ? "" : v;
                setAssetTypeId(next);
                // Clear serial selection when switching type so stale picks don't leak through
                setFormData((f) => ({ ...f, serial_number: "", asset_id: "" }));
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All asset types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All asset types</SelectItem>
                {(assetTypes ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.asset_type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Serial Number *</Label>

            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={comboOpen}
                aria-invalid={!!serialError}
                aria-describedby="serial-number-error"
                className={cn(
                  "w-full justify-between",
                  serialError && "border-destructive focus-visible:ring-destructive",
                )}
                onClick={() => setComboOpen((open) => !open)}
              >
                {selectedSerialOptionValue
                  ? serialOptions.find((o) => o.optionValue === selectedSerialOptionValue)?.serial_number
                  : "Select a serial number"}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
              {comboOpen && (
                <div className="rounded-md border bg-popover text-popover-foreground shadow-md">
                <Command shouldFilter={false}>
                  <CommandInput
                    placeholder="Search serial number..."
                    value={search}
                    onValueChange={setSearch}
                  />
                  <CommandList>
                    <CommandEmpty>No serial number found.</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value=""
                        onSelect={() => {
                          setFormData({ ...formData, serial_number: "", asset_id: "" });
                          setComboOpen(false);
                          setSearch("");
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            !formData.serial_number ? "opacity-100" : "opacity-0"
                          )}
                        />
                        None
                      </CommandItem>
                      {serialOptions
                        .filter((opt) =>
                          opt.serial_number.toLowerCase().includes(search.toLowerCase()) ||
                          opt.model?.toLowerCase().includes(search.toLowerCase())
                        )
                        .map((opt) => {
                          const takenByOther =
                            assignedSerials?.some((x) => x.serial_number === opt.serial_number) &&
                            (!asset || asset.serial_number !== opt.serial_number);
                          return (
                            <CommandItem
                              key={opt.optionValue}
                              value={opt.optionValue}
                              disabled={takenByOther}
                              onSelect={() => {
                                if (
                                  asset &&
                                  asset.serial_number &&
                                  opt.serial_number !== asset.serial_number
                                ) {
                                  const ok = window.confirm(
                                    `Changing the serial number from "${asset.serial_number}" to "${opt.serial_number}" will detach this record from the current asset's assignment history. Continue?`,
                                  );
                                  if (!ok) {
                                    setComboOpen(false);
                                    return;
                                  }
                                }
                                setFormData({
                                  ...formData,
                                  serial_number: opt.serial_number,
                                  asset_id: opt.asset_id || "",
                                });
                                setComboOpen(false);
                                setSearch("");
                              }}


                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  formData.serial_number === opt.serial_number ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <span className={cn(takenByOther && "opacity-50")}>
                                {opt.serial_number}
                                {opt.model ? ` — ${opt.model}` : ""}
                                {takenByOther ? " (already assigned)" : ""}
                              </span>
                            </CommandItem>
                          );
                        })}
                    </CommandGroup>
                  </CommandList>
                </Command>
                </div>
              )}
            </div>
            <p
              id="serial-number-error"
              role={serialError ? "alert" : undefined}
              aria-live="polite"
              className={cn(
                "mt-1 text-sm",
                serialError ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {serialError ||
                (assetTypeId
                  ? "Only serials for the selected asset type are shown. Written-off and already-assigned items are hidden."
                  : "Pick a serial from the dropdown. Written-off and already-assigned items are hidden.")}
            </p>
          </div>


          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="ticket_no">Ticket No</Label>
              <Input
                id="ticket_no"
                value={formData.ticket_no}
                onChange={(e) => setFormData({ ...formData, ticket_no: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="doj">Date of Joining</Label>
              <Input
                id="doj"
                type="date"
                value={formData.doj}
                onChange={(e) => setFormData({ ...formData, doj: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="remarks">Remarks</Label>
            <Textarea
              id="remarks"
              value={formData.remarks}
              onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {asset ? "Update" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
