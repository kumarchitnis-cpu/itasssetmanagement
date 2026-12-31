import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Key, Users, Trash2, FileInput, Upload } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { StatsCard } from "@/components/StatsCard";
import { CalendarClock, Package as PkgIcon } from "lucide-react";
import { downloadInvoiceAttachment } from "@/lib/invoiceStorage";
import { InvoiceUploadDialog, type InvoiceUploadResult } from "@/components/InvoiceUploadDialog";

function getInvoiceQueryErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Please try again.";
}

export default function Licenses() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [manageOpen, setManageOpen] = useState<any | null>(null);

  const { data: licenses, refetch } = useQuery({
    queryKey: ["licenses"],
    queryFn: async () => (await supabase.from("software_licenses" as any).select("*").order("created_at", { ascending: false })).data || [],
  });

  const kpis = useMemo(() => {
    const list = (licenses as any[]) || [];
    const now = new Date();
    const soon = new Date(); soon.setDate(now.getDate() + 30);
    return {
      total: list.length,
      seats: list.reduce((s, l) => s + (l.seats_total || 0), 0),
      used: list.reduce((s, l) => s + (l.seats_used || 0), 0),
      expiring: list.filter((l) => l.expiry_date && new Date(l.expiry_date) <= soon && new Date(l.expiry_date) >= now).length,
    };
  }, [licenses]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div><h1 className="text-3xl font-bold">Software Licenses</h1>
          <p className="text-muted-foreground">Track seats, expiry, and compliance</p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-2" /> Add License</Button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatsCard title="Licenses" value={kpis.total} icon={Key} />
        <StatsCard title="Total Seats" value={kpis.seats} icon={PkgIcon} />
        <StatsCard title="Used Seats" value={kpis.used} icon={Users} />
        <StatsCard title="Expiring 30d" value={kpis.expiring} icon={CalendarClock} />
      </div>
      <Card className="p-6">
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow>
            <TableHead>License #</TableHead><TableHead>Product</TableHead><TableHead>Publisher</TableHead>
            <TableHead>Type</TableHead><TableHead>Seats</TableHead><TableHead>Expiry</TableHead>
            <TableHead>Status</TableHead><TableHead></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {(licenses as any[] || []).map((l: any) => {
              const pct = l.seats_total ? Math.round((l.seats_used / l.seats_total) * 100) : 0;
              const daysToExpiry = l.expiry_date ? Math.ceil((new Date(l.expiry_date).getTime() - Date.now()) / 86400000) : null;
              return (
                <TableRow key={l.id}>
                  <TableCell className="font-mono text-xs">{l.license_number}</TableCell>
                  <TableCell className="font-medium">{l.product_name}</TableCell>
                  <TableCell>{l.publisher || "—"}</TableCell>
                  <TableCell><Badge variant="outline">{l.license_type || "—"}</Badge></TableCell>
                  <TableCell className="w-40">
                    <div className="text-xs mb-1">{l.seats_used}/{l.seats_total}</div>
                    <Progress value={pct} className="h-1.5" />
                  </TableCell>
                  <TableCell>
                    {l.expiry_date ? (
                      <>
                        <div className="text-sm">{l.expiry_date}</div>
                        {daysToExpiry !== null && daysToExpiry <= 30 && daysToExpiry >= 0 && <Badge variant="destructive" className="text-[10px]">{daysToExpiry}d</Badge>}
                      </>
                    ) : "—"}
                  </TableCell>
                  <TableCell><Badge className={l.status === "Active" ? "bg-emerald-600" : "bg-muted"}>{l.status}</Badge></TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="outline" onClick={() => setManageOpen(l)}><Users className="w-3 h-3 mr-1" /> Seats</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(l); setOpen(true); }}>Edit</Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {!licenses?.length && <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No licenses</TableCell></TableRow>}
          </TableBody>
        </Table></div>
      </Card>
      <LicenseDialog open={open} onOpenChange={setOpen} lic={editing} onSuccess={refetch} />
      {manageOpen && <SeatsDialog license={manageOpen} onOpenChange={(v) => !v && setManageOpen(null)} onSuccess={refetch} />}
    </div>
  );
}

function LicenseDialog({ open, onOpenChange, lic, onSuccess }: any) {
  const [form, setForm] = useState<any>({ status: "Active", seats_total: 1, seats_used: 0 });
  const queryClient = useQueryClient();
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [uploadedInvoice, setUploadedInvoice] = useState<any>(null);
  const [uploadInvoiceOpen, setUploadInvoiceOpen] = useState(false);
  const [selectedLicenseIndex, setSelectedLicenseIndex] = useState("0");
  const [entryMode, setEntryMode] = useState<"choose" | "invoice" | "manual">("choose");
  const [hasFetchedInvoice, setHasFetchedInvoice] = useState(false);
  const [fetchedItems, setFetchedItems] = useState<{ invoiceId: string; items: any[] } | null>(null);
  const [fetchedInvoiceDetails, setFetchedInvoiceDetails] = useState<{
    invoiceId: string;
    details: Record<string, unknown>;
  } | null>(null);
  const [fetchingInvoice, setFetchingInvoice] = useState(false);
  const {
    data: invoiceOptions = [],
    isLoading: invoicesLoading,
    isError: invoicesError,
    error: invoiceQueryError,
  } = useQuery({
    queryKey: ["license-invoice-import-options"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("id, invoice_number, invoice_date, vendor_name, vendor_id, po_id, invoice_file_url")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const selectedInvoice = (invoiceOptions.find((invoice: any) => invoice.id === selectedInvoiceId)
    || (uploadedInvoice?.id === selectedInvoiceId ? uploadedInvoice : null)) as any;
  const invoiceChoices = uploadedInvoice && !invoiceOptions.some((invoice: any) => invoice.id === uploadedInvoice.id)
    ? [uploadedInvoice, ...invoiceOptions]
    : invoiceOptions;
  const extractedLicenseItems = (fetchedItems?.invoiceId === selectedInvoiceId ? fetchedItems.items : []) as any[];
  useMemo(() => {
    if (open) {
      setForm(lic || { status: "Active", seats_total: 1, seats_used: 0, license_type: "Subscription" });
      setSelectedInvoiceId("");
      setUploadedInvoice(null);
      setUploadInvoiceOpen(false);
      setSelectedLicenseIndex("0");
      setEntryMode(lic ? "manual" : "choose");
      setHasFetchedInvoice(false);
      setFetchedItems(null);
      setFetchedInvoiceDetails(null);
    }
  }, [open, lic]);
  const applyLicenseItem = (item: any, invoiceDetails: Record<string, unknown>, invoice: any) => {
    const invoiceNumber = String(invoiceDetails.invoice_number || invoice.invoice_number || "");
    const vendorName = String(invoiceDetails.vendor_name || invoice.vendor_name || "");
    const invoiceDate = String(invoiceDetails.invoice_date || invoice.invoice_date || "");
    const unitPrice = item.unit_price ?? invoiceDetails.unit_price;
    const notes = [
      item.support_term ? `Support / subscription term: ${item.support_term}` : "",
      `Imported from invoice ${invoiceNumber}`,
      vendorName ? `Vendor: ${vendorName}` : "",
      invoiceDetails.po_number ? `PO reference: ${invoiceDetails.po_number}` : "",
      unitPrice != null ? `Unit price: ${unitPrice} ${invoiceDetails.currency || ""}`.trim() : "",
      invoiceDetails.cgst_amount != null ? `CGST: ${invoiceDetails.cgst_amount}` : "",
      invoiceDetails.sgst_amount != null ? `SGST: ${invoiceDetails.sgst_amount}` : "",
      invoiceDetails.igst_amount != null ? `IGST: ${invoiceDetails.igst_amount}` : "",
      invoiceDetails.total_gst != null ? `Total GST: ${invoiceDetails.total_gst}` : "",
      invoiceDetails.total_amount != null
        ? `Invoice total: ${invoiceDetails.total_amount} ${invoiceDetails.currency || ""}`.trim()
        : "",
    ].filter(Boolean).join("\n");
    const printedType = String(item.license_type || "").toLowerCase();
    const licenseType = ["Perpetual", "Subscription", "Volume", "OEM", "Trial"].find((type) => printedType.includes(type.toLowerCase())) || "Subscription";
    setForm((current: any) => ({
      ...current,
      product_name: item.product_name || current.product_name || "",
      publisher: item.publisher || vendorName || current.publisher || "",
      license_key: item.license_key || "",
      license_type: licenseType,
      seats_total: item.seats_total ?? item.quantity ?? current.seats_total ?? 1,
      start_date: item.start_date || current.start_date || null,
      purchase_date: invoiceDate || current.purchase_date || null,
      expiry_date: item.expiry_date || current.expiry_date || null,
      cost: item.cost ?? unitPrice ?? current.cost ?? 0,
      vendor_id: invoice.vendor_id || current.vendor_id || null,
      po_id: invoice.po_id || current.po_id || null,
      notes,
    }));
    setHasFetchedInvoice(true);
    setEntryMode("invoice");
    toast({ title: "License details fetched", description: `Fields filled from invoice ${invoiceNumber}. Review before saving.` });
  };
  const fetchFromInvoice = async () => {
    if (!selectedInvoice) {
      toast({ title: "Select an invoice", variant: "destructive" });
      return;
    }
    let items = extractedLicenseItems;
    let invoiceDetailsForForm = fetchedInvoiceDetails?.invoiceId === selectedInvoice.id
      ? fetchedInvoiceDetails.details
      : {};
    if (!items.length) {
      setFetchingInvoice(true);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("Please sign in again and retry.");
        const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
        if (!apiBaseUrl) {
          throw new Error("Invoice extraction API is not configured. Set VITE_API_BASE_URL and rebuild the frontend.");
        }

        const { blob, storageKey } = await downloadInvoiceAttachment(
          supabase.storage,
          selectedInvoice.invoice_file_url,
        );
        if (blob.size > 15 * 1024 * 1024) {
          throw new Error("The stored invoice exceeds the 15 MB extraction limit.");
        }

        const fileName = storageKey.split("/").pop() || "invoice.pdf";
        const extension = fileName.split(".").pop()?.toLowerCase() || "";
        const mimeTypes: Record<string, string> = {
          pdf: "application/pdf",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          png: "image/png",
        };
        const expectedMimeType = mimeTypes[extension];
        if (!expectedMimeType) {
          throw new Error("Only PDF, PNG, and JPG invoice attachments can be extracted.");
        }
        const fileType = blob.type && blob.type !== "application/octet-stream"
          ? blob.type
          : expectedMimeType;
        if (fileType !== expectedMimeType) {
          throw new Error("The invoice file extension does not match its stored MIME type.");
        }

        const request = new FormData();
        request.append("file", new File([blob], fileName, { type: fileType }));
        const response = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/invoices/extract`, {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: request,
        });
        const responseText = await response.text();
        let result: any;
        try {
          result = JSON.parse(responseText);
        } catch {
          throw new Error(`Invoice extraction API returned an invalid response (HTTP ${response.status}).`);
        }
        if (!response.ok) {
          const message = typeof result?.error === "string"
            ? result.error
            : result?.error?.message || "Unable to extract license details from invoice.";
          throw new Error(message);
        }
        if (!result.invoice_details || typeof result.invoice_details !== "object") {
          throw new Error("Invoice extraction response did not include invoice details.");
        }
        invoiceDetailsForForm = result.invoice_details;
        items = Array.isArray(result.software_license_details) ? result.software_license_details : [];
        setFetchedInvoiceDetails({
          invoiceId: selectedInvoice.id,
          details: invoiceDetailsForForm,
        });
        setFetchedItems({ invoiceId: selectedInvoice.id, items });
        setSelectedLicenseIndex("0");
        if (!items.length) {
          toast({ title: "No software license details found", description: "The selected invoice did not contain a recognizable software license item." });
          return;
        }
        if (items.length > 1) {
          toast({ title: "License items extracted", description: "Choose a license item, then click Use License Details." });
          return;
        }
      } catch (error: any) {
        toast({ title: "Invoice extraction failed", description: error.message, variant: "destructive" });
        return;
      } finally {
        setFetchingInvoice(false);
      }
    }
    const item = items[Number(selectedLicenseIndex)];
    if (!item) {
      toast({ title: "Select an invoice license item", variant: "destructive" });
      return;
    }
    applyLicenseItem(item, invoiceDetailsForForm, selectedInvoice);
  };

  const handleInvoiceUploaded = ({ invoiceData, parsedData }: InvoiceUploadResult) => {
    const invoiceDetails = {
      ...parsedData,
      invoice_number: parsedData.invoice_number ?? invoiceData.invoice_number,
      invoice_date: parsedData.invoice_date ?? invoiceData.invoice_date,
      vendor_name: parsedData.vendor_name ?? invoiceData.vendor_name,
      po_number: parsedData.po_number ?? invoiceData.po_number_text,
    };
    const items = Array.isArray(parsedData.software_licenses)
      ? parsedData.software_licenses
      : Array.isArray(invoiceData.software_license_details)
        ? invoiceData.software_license_details
        : [];

    setUploadedInvoice(invoiceData);
    setSelectedInvoiceId(invoiceData.id);
    setFetchedInvoiceDetails({ invoiceId: invoiceData.id, details: invoiceDetails });
    setFetchedItems({ invoiceId: invoiceData.id, items });
    setSelectedLicenseIndex("0");
    setEntryMode("invoice");
    setHasFetchedInvoice(false);

    if (!items.length) {
      toast({ title: "Invoice uploaded; no software licenses detected", description: "You can switch to manual entry and continue." });
      return;
    }
    if (items.length > 1) {
      toast({ title: "Invoice uploaded; license items extracted", description: "Choose an item, then use its details to fill the form." });
      return;
    }

    applyLicenseItem(items[0], invoiceDetails, invoiceData);
  };
  const save = async () => {
    if (!form.product_name) return toast({ title: "Product name required", variant: "destructive" });
    if (lic?.id) await supabase.from("software_licenses" as any).update(form).eq("id", lic.id);
    else {
      const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "LIC", seq: "license_number_seq" });
      const { data: { user } } = await supabase.auth.getUser();
      await supabase.from("software_licenses" as any).insert({ ...form, license_number: (n as unknown as string) || `LIC-${Date.now()}`, created_by: user?.id });
    }
    toast({ title: "Saved" }); onSuccess(); onOpenChange(false);
  };
  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{lic ? "Edit License" : "New License"}</DialogTitle></DialogHeader>
        {!lic && entryMode === "choose" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <button type="button" onClick={() => setEntryMode("invoice")} className="rounded-lg border p-5 text-left hover:border-primary hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-2 font-semibold"><FileInput className="h-5 w-5 text-primary" />Use an Invoice</div>
              <p className="mt-2 text-sm text-muted-foreground">Select an uploaded invoice or upload a new one to fill license details.</p>
            </button>
            <button type="button" onClick={() => setEntryMode("manual")} className="rounded-lg border p-5 text-left hover:border-primary hover:bg-muted/40 transition-colors">
              <div className="flex items-center gap-2 font-semibold"><Plus className="h-5 w-5 text-primary" />Manual Entry</div>
              <p className="mt-2 text-sm text-muted-foreground">Enter the software license details yourself.</p>
            </button>
          </div>
        ) : <>
        {!lic && entryMode === "invoice" && <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium"><FileInput className="h-4 w-4" />Fetch details from uploaded invoice</div>
            <p className="text-xs text-muted-foreground">
              New uploads use the existing invoice scanner; detected hardware may also be added to Assets.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Invoice</Label>
                <div className="flex gap-2">
                <Select value={selectedInvoiceId} onValueChange={(value) => { setSelectedInvoiceId(value); setSelectedLicenseIndex("0"); setHasFetchedInvoice(false); }}>
                  <SelectTrigger><SelectValue placeholder={invoicesLoading ? "Loading invoices..." : "Choose invoice"} /></SelectTrigger>
                  <SelectContent>
                    {invoiceChoices.filter((invoice: any) => invoice.invoice_file_url).map((invoice: any) => <SelectItem key={invoice.id} value={invoice.id}>{invoice.invoice_number} · {invoice.vendor_name || "Unknown vendor"}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => setUploadInvoiceOpen(true)}
                  disabled={fetchingInvoice}
                >
                  <Upload className="mr-2 h-4 w-4" />Upload
                </Button>
                </div>
              </div>
              {extractedLicenseItems.length > 1 && <div className="space-y-1"><Label>License item</Label>
                <Select value={selectedLicenseIndex} onValueChange={(value) => { setSelectedLicenseIndex(value); setHasFetchedInvoice(false); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{extractedLicenseItems.map((item: any, index: number) => <SelectItem key={`${item.product_name || "license"}-${index}`} value={String(index)}>{item.product_name || `License item ${index + 1}`}</SelectItem>)}</SelectContent>
                </Select>
              </div>}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={fetchFromInvoice} disabled={!selectedInvoice || fetchingInvoice}>
              <FileInput className="mr-2 h-4 w-4" />{fetchingInvoice ? "Extracting from Invoice..." : extractedLicenseItems.length ? "Use License Details" : "Extract License Details"}
            </Button>
            {invoicesError && <p role="alert" className="text-xs text-destructive">
              Unable to load invoices: {getInvoiceQueryErrorMessage(invoiceQueryError)}
            </p>}
            {!invoicesError && invoiceChoices.filter((invoice: any) => invoice.invoice_file_url).length === 0 && !invoicesLoading && (
              <p className="text-xs text-muted-foreground">
                No uploaded invoice attachments are available. Upload an invoice here or from Invoices.
              </p>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => { setEntryMode("choose"); setHasFetchedInvoice(false); }}>Choose a different method</Button>
          </div>}
        {(lic || entryMode === "manual" || (entryMode === "invoice" && hasFetchedInvoice)) && <div className="grid grid-cols-2 gap-3">
          {!lic && entryMode === "manual" && <div className="col-span-2"><Button type="button" variant="ghost" size="sm" onClick={() => setEntryMode("choose")}>Choose a different method</Button></div>}
          <div className="col-span-2"><Label>Product Name *</Label><Input value={form.product_name || ""} onChange={(e) => setForm({ ...form, product_name: e.target.value })} /></div>
          <div><Label>Publisher</Label><Input value={form.publisher || ""} onChange={(e) => setForm({ ...form, publisher: e.target.value })} placeholder="Microsoft, Adobe..." /></div>
          <div><Label>Type</Label>
            <Select value={form.license_type || ""} onValueChange={(v) => setForm({ ...form, license_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Perpetual", "Subscription", "Volume", "OEM", "Trial"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Seats Total</Label><Input type="number" value={form.seats_total || 0} onChange={(e) => setForm({ ...form, seats_total: Number(e.target.value) })} /></div>
          <div><Label>Seats Used</Label><Input type="number" value={form.seats_used || 0} onChange={(e) => setForm({ ...form, seats_used: Number(e.target.value) })} /></div>
          <div><Label>Purchase Date</Label><Input type="date" value={form.purchase_date || ""} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} /></div>
          <div><Label>License Start Date</Label><Input type="date" value={form.start_date || ""} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
          <div><Label>Expiry Date</Label><Input type="date" value={form.expiry_date || ""} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} /></div>
          <div><Label>Cost</Label><Input type="number" value={form.cost || 0} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
          <div><Label>Status</Label>
            <Select value={form.status || "Active"} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["Active", "Expired", "Cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-2"><Label>License Key</Label><Input value={form.license_key || ""} onChange={(e) => setForm({ ...form, license_key: e.target.value })} /></div>
          <div className="col-span-2"><Label>Notes</Label><Textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>}
        </>}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>{(lic || entryMode === "manual" || hasFetchedInvoice) && <Button onClick={save}>Save</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
    <InvoiceUploadDialog
      open={uploadInvoiceOpen}
      onOpenChange={setUploadInvoiceOpen}
      onSuccess={() => {
        void queryClient.invalidateQueries({ queryKey: ["license-invoice-import-options"] });
      }}
      onInvoiceUploaded={handleInvoiceUploaded}
    />
    </>
  );
}

function SeatsDialog({ license, onOpenChange, onSuccess }: any) {
  const { data: seats, refetch } = useQuery({
    queryKey: ["license-seats", license.id],
    queryFn: async () => (await supabase.from("license_assignments" as any).select("*").eq("license_id", license.id)).data || [],
  });
  const [form, setForm] = useState<any>({ assigned_date: new Date().toISOString().slice(0, 10) });

  const add = async () => {
    if (!form.assigned_to_name) return;
    await supabase.from("license_assignments" as any).insert({ ...form, license_id: license.id });
    await supabase.from("software_licenses" as any).update({ seats_used: (license.seats_used || 0) + 1 }).eq("id", license.id);
    setForm({ assigned_date: new Date().toISOString().slice(0, 10) });
    refetch(); onSuccess();
  };
  const revoke = async (id: string) => {
    await supabase.from("license_assignments" as any).delete().eq("id", id);
    await supabase.from("software_licenses" as any).update({ seats_used: Math.max(0, (license.seats_used || 0) - 1) }).eq("id", license.id);
    refetch(); onSuccess();
  };
  return (
    <Dialog open={true} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{license.product_name} — Seat Assignments</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-4 gap-2 items-end p-3 border rounded">
            <div className="col-span-2"><Label>Assign to (name)</Label><Input value={form.assigned_to_name || ""} onChange={(e) => setForm({ ...form, assigned_to_name: e.target.value })} /></div>
            <div><Label>Email</Label><Input value={form.assigned_to_email || ""} onChange={(e) => setForm({ ...form, assigned_to_email: e.target.value })} /></div>
            <Button onClick={add}>Assign</Button>
          </div>
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Device</TableHead><TableHead>Assigned</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>{((seats as any[]) || []).map((s: any) => (
              <TableRow key={s.id}>
                <TableCell>{s.assigned_to_name}</TableCell>
                <TableCell>{s.assigned_to_email || "—"}</TableCell>
                <TableCell>{s.device_hostname || "—"}</TableCell>
                <TableCell>{s.assigned_date}</TableCell>
                <TableCell><Button size="icon" variant="ghost" onClick={() => revoke(s.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
