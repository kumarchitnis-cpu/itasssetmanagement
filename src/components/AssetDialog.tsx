import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, Plus, Trash2, Upload, Download } from "lucide-react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertCircle, CheckCircle2, Copy, RefreshCw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

interface AssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

interface AssetRow {
  id: string;
  make: string;
  model: string;
  serial_number: string;
  warranty_start: string;
  warranty_end: string;
  status: string;
  employee_id: string;
}

const emptyRow = (): AssetRow => ({
  id: crypto.randomUUID(),
  make: "",
  model: "",
  serial_number: "",
  warranty_start: "",
  warranty_end: "",
  status: "Active",
  employee_id: "",
});

export const AssetDialog = ({ open, onOpenChange, onSuccess }: AssetDialogProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const queryClient = useQueryClient();
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>("");
  const [rows, setRows] = useState<AssetRow[]>([emptyRow()]);
  const [serialPopoverFor, setSerialPopoverFor] = useState<string | null>(null);
  const [pendingRows, setPendingRows] = useState<AssetRow[]>([]);
  const [conflicts, setConflicts] = useState<{ existingId: string; serial: string }[]>([]);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);

  const { data: invoices } = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => {
      const { data } = await supabase
        .from("invoices")
        .select("id, invoice_number, make, model, serial_number")
        .order("created_at", { ascending: false });
      return data || [];
    },
  });

  const { data: invoiceAssets } = useQuery({
    queryKey: ["invoice-assets", selectedInvoiceId],
    queryFn: async () => {
      if (!selectedInvoiceId) return [];
      const { data } = await supabase
        .from("assets")
        .select("*")
        .eq("invoice_id", selectedInvoiceId);
      return data || [];
    },
    enabled: !!selectedInvoiceId,
  });

  const { data: selectedInvoice } = useQuery({
    queryKey: ["invoice-details", selectedInvoiceId],
    queryFn: async () => {
      if (!selectedInvoiceId) return null;
      const { data } = await supabase
        .from("invoices")
        .select("*")
        .eq("id", selectedInvoiceId)
        .single();
      return data;
    },
    enabled: !!selectedInvoiceId,
  });

  const { data: employeeAssets } = useQuery({
    queryKey: ["employee-assets-for-assignment"],
    queryFn: async () => {
      const { data } = await supabase
        .from("employee_assets")
        .select("id, emp_name, emp_id")
        .order("emp_name", { ascending: true })
        .limit(100);
      return data || [];
    },
  });

  const serialOptions = useMemo(() => {
    const raw = String(selectedInvoice?.serial_number || "");
    const parts = raw.split(/[,;\n\r\s]+/).map((s) => s.trim()).filter(Boolean);
    return Array.from(new Set(parts));
  }, [selectedInvoice?.serial_number]);

  const updateRow = (id: string, patch: Partial<AssetRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, emptyRow()]);
  const removeRow = (id: string) =>
    setRows((prev) => (prev.length === 1 ? prev : prev.filter((r) => r.id !== id)));

  const parseCSV = (text: string): string[][] => {
    const result: string[][] = [];
    let cur: string[] = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') { inQuotes = false; }
        else { field += c; }
      } else {
        if (c === '"') inQuotes = true;
        else if (c === ",") { cur.push(field); field = ""; }
        else if (c === "\n" || c === "\r") {
          if (c === "\r" && text[i + 1] === "\n") i++;
          cur.push(field); field = "";
          if (cur.some((v) => v.trim() !== "")) result.push(cur);
          cur = [];
        } else field += c;
      }
    }
    if (field !== "" || cur.length) { cur.push(field); if (cur.some((v) => v.trim() !== "")) result.push(cur); }
    return result;
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCSV(text);
      if (parsed.length < 2) {
        toast.error("CSV needs a header row and at least one data row");
        return;
      }
      const headers = parsed[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
      const idx = (name: string) => headers.indexOf(name);
      const iMake = idx("make");
      const iSerial = idx("serial_number");
      if (iMake === -1 || iSerial === -1) {
        toast.error("CSV must include 'make' and 'serial_number' columns");
        return;
      }
      const iModel = idx("model");
      const iWs = idx("warranty_start");
      const iWe = idx("warranty_end");
      const iStatus = idx("status");
      const newRows: AssetRow[] = parsed.slice(1).map((cols) => ({
        ...emptyRow(),
        make: (cols[iMake] || "").trim(),
        model: iModel >= 0 ? (cols[iModel] || "").trim() : "",
        serial_number: (cols[iSerial] || "").trim(),
        warranty_start: iWs >= 0 ? (cols[iWs] || "").trim() : "",
        warranty_end: iWe >= 0 ? (cols[iWe] || "").trim() : "",
        status: iStatus >= 0 && (cols[iStatus] || "").trim() ? (cols[iStatus] || "").trim() : "Active",
      })).filter((r) => r.make || r.serial_number);
      if (newRows.length === 0) {
        toast.error("No valid rows found in CSV");
        return;
      }
      setRows(newRows);
      toast.success(`Loaded ${newRows.length} row(s) from CSV`);
    } catch (err: any) {
      toast.error("Failed to read CSV", { description: err.message });
    }
  };

  const downloadCsvTemplate = () => {
    const csv = "make,model,serial_number,warranty_start,warranty_end,status\nDell,OptiPlex 7090,ABC123,2025-01-01,2028-01-01,Active\n";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "assets-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };


  const populateFromInvoice = () => {
    if (!selectedInvoice) return;
    const makes = String(selectedInvoice.make || "").split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const models = String(selectedInvoice.model || "").split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const serials = serialOptions;
    const count = Math.max(serials.length, makes.length, models.length, 1);
    const newRows: AssetRow[] = Array.from({ length: count }, (_, i) => ({
      ...emptyRow(),
      make: makes[i] || makes[0] || "",
      model: models[i] || models[0] || "",
      serial_number: serials[i] || "",
    }));
    setRows(newRows);
    toast.success(`Populated ${count} row${count > 1 ? "s" : ""} from invoice`);
  };

  const performWrite = async (
    cleanRows: AssetRow[],
    existingMap: Map<string, string>,
    mode: "insert-only" | "skip" | "update"
  ) => {
    setIsLoading(true);
    try {
      const newRows = cleanRows.filter((r) => !existingMap.has(r.serial_number.toLowerCase()));
      const dupRows = cleanRows.filter((r) => existingMap.has(r.serial_number.toLowerCase()));

      const inserts = newRows.map((r) => ({
        invoice_id: selectedInvoiceId,
        make: r.make,
        model: r.model || null,
        serial_number: r.serial_number,
        warranty_start: r.warranty_start || null,
        warranty_end: r.warranty_end || null,
        status: r.status || "Active",
      }));

      let inserted: any[] = [];
      if (inserts.length > 0) {
        const { data, error } = await supabase.from("assets").insert(inserts).select();
        if (error) throw error;
        inserted = data || [];
      }

      let updatedCount = 0;
      if (mode === "update" && dupRows.length > 0) {
        for (const r of dupRows) {
          const existingId = existingMap.get(r.serial_number.toLowerCase());
          if (!existingId) continue;
          const { error } = await supabase
            .from("assets")
            .update({
              invoice_id: selectedInvoiceId,
              make: r.make,
              model: r.model || null,
              warranty_start: r.warranty_start || null,
              warranty_end: r.warranty_end || null,
              status: r.status || "Active",
            })
            .eq("id", existingId);
          if (!error) {
            updatedCount++;
            if (r.make && r.serial_number) {
              supabase.functions
                .invoke("warranty-lookup", {
                  body: { assetId: existingId, serialNumber: r.serial_number, brand: r.make },
                })
                .catch((e) => console.error("Warranty lookup failed:", e));
            }
          }
        }
      }

      for (let i = 0; i < newRows.length; i++) {
        const row = newRows[i];
        const assetRecord = inserted[i];
        if (row.employee_id && assetRecord) {
          await supabase
            .from("employee_assets")
            .update({ asset_id: assetRecord.id })
            .eq("id", row.employee_id);
        }
        if (assetRecord && row.make && row.serial_number) {
          supabase.functions
            .invoke("warranty-lookup", {
              body: { asset_id: assetRecord.id, make: row.make, serial_number: row.serial_number },
            })
            .catch((e) => console.error("Warranty lookup failed:", e));
        }
      }

      const parts: string[] = [];
      if (inserted.length) parts.push(`${inserted.length} created`);
      if (updatedCount) parts.push(`${updatedCount} updated`);
      if (mode === "skip" && dupRows.length) parts.push(`${dupRows.length} skipped`);
      toast.success(parts.join(", ") || "No changes");

      setRows([emptyRow()]);
      setSelectedInvoiceId("");
      setPendingRows([]);
      setConflicts([]);
      onOpenChange(false);
      onSuccess();
    } catch (e: any) {
      toast.error(e.message || "Failed to save assets");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAll = async () => {
    const cleanRows = rows
      .map((r) => ({ ...r, make: r.make.trim(), serial_number: r.serial_number.trim() }))
      .filter((r) => r.make || r.serial_number);

    if (cleanRows.length === 0) {
      toast.error("Fill in Make and Serial Number for at least one row (or click 'Populate Rows From Invoice')");
      return;
    }
    for (const r of cleanRows) {
      if (!r.make || !r.serial_number) {
        toast.error("Each row needs Make and Serial Number");
        return;
      }
    }
    const serials = cleanRows.map((r) => r.serial_number.toLowerCase());
    if (new Set(serials).size !== serials.length) {
      toast.error("Duplicate serial numbers within the list");
      return;
    }

    setIsLoading(true);
    try {
      const { data: existing, error: dupError } = await supabase
        .from("assets")
        .select("id, serial_number")
        .in("serial_number", cleanRows.map((r) => r.serial_number));
      if (dupError) throw dupError;

      const existingMap = new Map<string, string>(
        (existing || []).map((e: any) => [String(e.serial_number).toLowerCase(), e.id])
      );

      if (existingMap.size === 0) {
        await performWrite(cleanRows, existingMap, "insert-only");
        return;
      }

      const conflictList = cleanRows
        .filter((r) => existingMap.has(r.serial_number.toLowerCase()))
        .map((r) => ({ serial: r.serial_number, existingId: existingMap.get(r.serial_number.toLowerCase())! }));
      setPendingRows(cleanRows);
      setConflicts(conflictList);
      setConflictDialogOpen(true);
      setIsLoading(false);
    } catch (e: any) {
      toast.error(e.message || "Failed to check for duplicates");
      setIsLoading(false);
    }
  };

  const resolveConflicts = async (mode: "skip" | "update") => {
    setConflictDialogOpen(false);
    const existingMap = new Map<string, string>(
      conflicts.map((c) => [c.serial.toLowerCase(), c.existingId])
    );
    await performWrite(pendingRows, existingMap, mode);
  };

  const handleInvoiceChange = (value: string) => {
    setSelectedInvoiceId(value);
    setRows([emptyRow()]);
  };

  // Auto-populate rows from the selected invoice's extracted make/model/serial(s)
  useEffect(() => {
    if (!selectedInvoice) return;
    const allEmpty = rows.every((r) => !r.make && !r.model && !r.serial_number);
    if (!allEmpty) return;
    const makes = String(selectedInvoice.make || "").split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const models = String(selectedInvoice.model || "").split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const serials = serialOptions;
    if (!makes.length && !models.length && !serials.length) return;
    const count = Math.max(serials.length, makes.length, models.length, 1);
    const newRows: AssetRow[] = Array.from({ length: count }, (_, i) => ({
      ...emptyRow(),
      make: makes[i] || makes[0] || "",
      model: models[i] || models[0] || "",
      serial_number: serials[i] || "",
    }));
    setRows(newRows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInvoice?.id]);



  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>Manage Assets</DialogTitle>
        </DialogHeader>

        <div className="px-6 pb-2 space-y-3 border-b">
          <Label htmlFor="invoice_select">Select Invoice *</Label>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Select value={selectedInvoiceId} onValueChange={handleInvoiceChange}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select an invoice to view or add assets" />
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
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  await queryClient.invalidateQueries({ queryKey: ["invoices"] });
                  toast.success("Invoices refreshed");
                } catch {
                  toast.error("Failed to refresh invoices");
                }
              }}
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>
        </div>

        <ScrollArea className="flex-1 px-6">
          <div className="py-4">
            {selectedInvoiceId ? (
              <div className="space-y-4">
                {selectedInvoice &&
                  (selectedInvoice.make || selectedInvoice.model || selectedInvoice.serial_number) && (
                    <Card className="p-4 bg-blue-50 border-blue-200">
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-5 w-5 text-blue-600" />
                          <h3 className="font-semibold text-blue-900">Extracted Asset Details from Invoice</h3>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          {selectedInvoice.make && (
                            <div className="space-y-1">
                              <p className="text-xs text-blue-700 font-medium">Make</p>
                              <p className="text-sm font-mono bg-white p-2 rounded border border-blue-200">{selectedInvoice.make}</p>
                            </div>
                          )}
                          {selectedInvoice.model && (
                            <div className="space-y-1">
                              <p className="text-xs text-blue-700 font-medium">Model</p>
                              <p className="text-sm font-mono bg-white p-2 rounded border border-blue-200">{selectedInvoice.model}</p>
                            </div>
                          )}
                          {selectedInvoice.serial_number && (
                            <div className="space-y-1">
                              <p className="text-xs text-blue-700 font-medium">Serial Number(s)</p>
                              <p className="text-sm font-mono bg-white p-2 rounded border border-blue-200">{selectedInvoice.serial_number}</p>
                            </div>
                          )}
                        </div>
                        <Button size="sm" onClick={populateFromInvoice} className="w-full bg-blue-600 hover:bg-blue-700">
                          <Copy className="h-4 w-4 mr-2" />
                          Populate Rows From Invoice
                        </Button>
                      </div>
                    </Card>
                  )}

                <Tabs defaultValue="add" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="existing">
                      Existing Assets ({invoiceAssets?.length || 0})
                    </TabsTrigger>
                    <TabsTrigger value="add">Add New Assets</TabsTrigger>
                  </TabsList>

                  <TabsContent value="existing" className="space-y-4">
                    {(invoiceAssets || []).length === 0 ? (
                      <Card className="p-8 text-center">
                        <AlertCircle className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                        <p className="text-muted-foreground">No assets linked to this invoice</p>
                      </Card>
                    ) : (
                      <div className="border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/50">
                              <TableHead>Make</TableHead>
                              <TableHead>Model</TableHead>
                              <TableHead>Serial Number</TableHead>
                              <TableHead>Warranty Start</TableHead>
                              <TableHead>Warranty End</TableHead>
                              <TableHead>Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {invoiceAssets?.map((asset) => (
                              <TableRow key={asset.id} className="hover:bg-muted/50">
                                <TableCell className="font-medium">{asset.make || "-"}</TableCell>
                                <TableCell>{asset.model || "-"}</TableCell>
                                <TableCell className="font-mono text-xs">{asset.serial_number || "-"}</TableCell>
                                <TableCell>
                                  {asset.warranty_start ? new Date(asset.warranty_start).toLocaleDateString() : "-"}
                                </TableCell>
                                <TableCell>
                                  {asset.warranty_end ? new Date(asset.warranty_end).toLocaleDateString() : "-"}
                                </TableCell>
                                <TableCell>
                                  <Badge variant="outline">{asset.status}</Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="add" className="space-y-3">
                    <Card className="p-3 bg-muted/30 border-dashed">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">Bulk import:</span> Upload a CSV with columns{" "}
                          <code className="text-xs">make, model, serial_number, warranty_start, warranty_end, status</code>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={downloadCsvTemplate}>
                            <Download className="h-4 w-4 mr-1" /> Template
                          </Button>
                          <Button type="button" size="sm" variant="outline" asChild>
                            <label className="cursor-pointer">
                              <Upload className="h-4 w-4 mr-1" /> Upload CSV
                              <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
                            </label>
                          </Button>
                        </div>
                      </div>
                    </Card>

                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm">Asset Line Items ({rows.length})</h3>
                      <Button type="button" size="sm" variant="outline" onClick={addRow}>
                        <Plus className="h-4 w-4 mr-1" /> Add Row
                      </Button>
                    </div>


                    <div className="space-y-3">
                      {rows.map((row, idx) => (
                        <Card key={row.id} className="p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-muted-foreground">Asset #{idx + 1}</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => removeRow(row.id)}
                              disabled={rows.length === 1}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <Label>Make *</Label>
                              <Input
                                value={row.make}
                                placeholder="e.g., Dell"
                                onChange={(e) => updateRow(row.id, { make: e.target.value })}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label>Model</Label>
                              <Input
                                value={row.model}
                                placeholder="e.g., OptiPlex 7090"
                                onChange={(e) => updateRow(row.id, { model: e.target.value })}
                              />
                            </div>
                            <div className="md:col-span-2 space-y-1">
                              <Label>Serial Number *</Label>
                              {serialOptions.length > 0 ? (
                                <Popover
                                  open={serialPopoverFor === row.id}
                                  onOpenChange={(o) => setSerialPopoverFor(o ? row.id : null)}
                                >
                                  <PopoverTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      role="combobox"
                                      className={cn(
                                        "w-full justify-between font-normal",
                                        !row.serial_number && "text-muted-foreground"
                                      )}
                                    >
                                      {row.serial_number || "Select or type a serial number"}
                                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                                    <Command>
                                      <CommandInput
                                        placeholder="Search or type..."
                                        value={row.serial_number}
                                        onValueChange={(v) => updateRow(row.id, { serial_number: v })}
                                      />
                                      <CommandList>
                                        <CommandEmpty>No match. Press Enter to use typed value.</CommandEmpty>
                                        <CommandGroup>
                                          {serialOptions.map((sn) => (
                                            <CommandItem
                                              key={sn}
                                              value={sn}
                                              onSelect={(val) => {
                                                updateRow(row.id, { serial_number: val });
                                                setSerialPopoverFor(null);
                                              }}
                                            >
                                              <Check
                                                className={cn(
                                                  "mr-2 h-4 w-4",
                                                  row.serial_number === sn ? "opacity-100" : "opacity-0"
                                                )}
                                              />
                                              <span className="font-mono text-xs">{sn}</span>
                                            </CommandItem>
                                          ))}
                                        </CommandGroup>
                                      </CommandList>
                                    </Command>
                                  </PopoverContent>
                                </Popover>
                              ) : (
                                <Input
                                  placeholder="e.g., ABC123456"
                                  value={row.serial_number}
                                  onChange={(e) => updateRow(row.id, { serial_number: e.target.value })}
                                />
                              )}
                            </div>
                            <div className="space-y-1">
                              <Label>Warranty Start</Label>
                              <Input
                                type="date"
                                value={row.warranty_start}
                                onChange={(e) => updateRow(row.id, { warranty_start: e.target.value })}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label>Warranty End</Label>
                              <Input
                                type="date"
                                value={row.warranty_end}
                                onChange={(e) => updateRow(row.id, { warranty_end: e.target.value })}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label>Status</Label>
                              <Select
                                value={row.status}
                                onValueChange={(v) => updateRow(row.id, { status: v })}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Active">Active</SelectItem>
                                  <SelectItem value="WrittenOff">Written Off</SelectItem>
                                  <SelectItem value="Disposed">Disposed</SelectItem>
                                  <SelectItem value="InRepair">In Repair</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-1">
                              <Label>Assign Employee (Optional)</Label>
                              <Select
                                value={row.employee_id || "__none__"}
                                onValueChange={(v) =>
                                  updateRow(row.id, { employee_id: v === "__none__" ? "" : v })
                                }
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select employee" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__none__">None</SelectItem>
                                  {employeeAssets?.map((emp) => (
                                    <SelectItem key={emp.id} value={emp.id}>
                                      {emp.emp_name} ({emp.emp_id})
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>

                    <Button type="button" variant="outline" className="w-full" onClick={addRow}>
                      <Plus className="h-4 w-4 mr-2" /> Add Another Asset
                    </Button>
                  </TabsContent>
                </Tabs>
              </div>
            ) : (
              <div className="text-center py-12 text-muted-foreground">
                <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>Select an invoice above to view or add assets</p>
              </div>
            )}
          </div>
        </ScrollArea>

        {selectedInvoiceId && (
          <div className="flex justify-end gap-3 px-6 py-4 border-t bg-background">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isLoading}
              onClick={handleSubmitAll}
              className="min-w-[180px]"
            >
              {isLoading ? "Creating..." : `Create ${rows.length} Asset${rows.length > 1 ? "s" : ""}`}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <AlertDialog open={conflictDialogOpen} onOpenChange={setConflictDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Duplicate serial numbers detected</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>
                {conflicts.length} serial number{conflicts.length > 1 ? "s" : ""} already exist in
                Assets. How should we handle them?
              </p>
              <div className="max-h-40 overflow-y-auto rounded border bg-muted/30 p-2 font-mono text-xs">
                {conflicts.map((c) => (
                  <div key={c.existingId}>{c.serial}</div>
                ))}
              </div>
              <p className="text-xs">
                <strong>Skip duplicates</strong>: import only new serials, leave existing
                untouched.
                <br />
                <strong>Update existing</strong>: overwrite the existing assets with the new
                row data (make, model, warranty, status, invoice link).
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isLoading}
            onClick={(e) => {
              e.preventDefault();
              resolveConflicts("skip");
            }}
          >
            Skip duplicates
          </AlertDialogAction>
          <AlertDialogAction
            disabled={isLoading}
            onClick={(e) => {
              e.preventDefault();
              resolveConflicts("update");
            }}
          >
            Update existing
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
};
