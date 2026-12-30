import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { supabase } from "@/integrations/supabase/client";
import { vendorSchema } from "@/lib/validationSchemas";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, Download, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { CountrySelect } from "@/components/CountrySelect";
import { resolveCountry } from "@/lib/countries";

type DocMatch = {
  key: string;
  type: "quotation" | "invoice";
  label: string;
  raw: any;
};

interface VendorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  /** Existing vendor to edit. If null/undefined => create mode. */
  vendor?: any | null;
  /** Optional prefill (e.g. detected vendor name from OCR) for create mode. */
  prefill?: Partial<VendorFormData> | null;
  /** Optional warnings to display when prefill parsing was uncertain. */
  prefillWarnings?: string[];
}

interface VendorFormData {
  vendor_name: string;
  contact_person: string;
  contact_email: string;
  contact_phone: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  country: string;
  zip_code: string;
}

const EMPTY: VendorFormData = {
  vendor_name: "", contact_person: "", contact_email: "", contact_phone: "",
  address_line1: "", address_line2: "", city: "", state: "", country: "", zip_code: "",
};

export const VendorDialog = ({ open, onOpenChange, onSuccess, vendor, prefill, prefillWarnings }: VendorDialogProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [isRescanning, setIsRescanning] = useState(false);
  const isEdit = !!vendor?.id;
  const { register, handleSubmit, reset, control, getValues, setValue, formState: { errors } } = useForm<VendorFormData>({
    resolver: zodResolver(vendorSchema),
    defaultValues: EMPTY,
  });

  const [matches, setMatches] = useState<DocMatch[]>([]);
  const [selectedMatchKey, setSelectedMatchKey] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  const parseAddress = (raw: string) => {
    const out: Partial<VendorFormData> = {};
    if (!raw) return out;
    const text = raw.replace(/\r/g, "").trim();
    const parts = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const flat = parts.length > 1 ? parts : text.split(",").map(s => s.trim()).filter(Boolean);
    const zipMatch = text.match(/\b(\d{4,10}|[A-Z]\d[A-Z]\s?\d[A-Z]\d)\b/i);
    if (zipMatch) out.zip_code = zipMatch[1];
    if (flat.length >= 1) out.address_line1 = flat[0]?.slice(0, 255);
    if (flat.length >= 2) out.address_line2 = flat[1]?.slice(0, 255);
    if (flat.length >= 3) out.city = flat[flat.length - 3]?.replace(/\d+/g, "").trim().slice(0, 100);
    if (flat.length >= 2) out.state = flat[flat.length - 2]?.replace(zipMatch?.[1] || "", "").trim().slice(0, 100);
    if (flat.length >= 1) {
      const last = flat[flat.length - 1].replace(zipMatch?.[1] || "", "").trim();
      const resolved = resolveCountry(last);
      if (resolved) out.country = resolved;
    }
    return out;
  };

  const fmtDate = (d?: string | null) => {
    if (!d) return "";
    try { return new Date(d).toLocaleDateString(); } catch { return String(d); }
  };
  const fmtAmt = (n?: number | null) => {
    if (n == null) return "";
    const num = Number(n);
    if (Number.isNaN(num)) return "";
    return num.toLocaleString(undefined, { style: "currency", currency: "USD" });
  };

  const applyDoc = (match: DocMatch) => {
    const current = getValues();
    const applied: string[] = [];
    const setIfEmpty = (key: keyof VendorFormData, val?: string) => {
      if (val && !current[key]) {
        setValue(key, val, { shouldDirty: true, shouldValidate: true });
        applied.push(key);
      }
    };

    const raw = match.raw;
    const canonicalName = raw?.vendor_name;
    if (canonicalName && canonicalName !== current.vendor_name) {
      setValue("vendor_name", canonicalName, { shouldDirty: true, shouldValidate: true });
    }

    if (match.type === "quotation") {
      setIfEmpty("contact_person", raw?.vendor_contact_person);
      setIfEmpty("contact_email", raw?.vendor_contact_email);
      setIfEmpty("contact_phone", raw?.vendor_contact_phone);
      setIfEmpty("address_line1", raw?.vendor_address_line1);
      setIfEmpty("address_line2", raw?.vendor_address_line2);
      setIfEmpty("city", raw?.vendor_city);
      setIfEmpty("state", raw?.vendor_state);
      setIfEmpty("zip_code", raw?.vendor_zip_code);
      if (raw?.vendor_country) {
        const resolved = resolveCountry(raw.vendor_country) || raw.vendor_country;
        setIfEmpty("country", resolved);
      }
      // Fallback: parse legacy billing_address text if vendor_* fields are absent
      if (raw?.billing_address) {
        const parsed = parseAddress(raw.billing_address);
        setIfEmpty("address_line1", parsed.address_line1);
        setIfEmpty("address_line2", parsed.address_line2);
        setIfEmpty("city", parsed.city);
        setIfEmpty("state", parsed.state);
        setIfEmpty("country", parsed.country);
        setIfEmpty("zip_code", parsed.zip_code);
      }
    }

    if (match.type === "invoice") {
      setIfEmpty("contact_person", raw?.vendor_contact_person);
      setIfEmpty("contact_email", raw?.vendor_contact_email);
      setIfEmpty("contact_phone", raw?.vendor_contact_phone);
      setIfEmpty("address_line1", raw?.vendor_address_line1);
      setIfEmpty("address_line2", raw?.vendor_address_line2);
      setIfEmpty("city", raw?.vendor_city);
      setIfEmpty("state", raw?.vendor_state);
      setIfEmpty("zip_code", raw?.vendor_zip_code);
      if (raw?.vendor_country) {
        const resolved = resolveCountry(raw.vendor_country) || raw.vendor_country;
        setIfEmpty("country", resolved);
      }
    }

    if (applied.length === 0) {
      toast.info(`Matched ${match.label}, but no vendor address/contact details were available — try AI Re-scan.`);
    } else {
      toast.success(
        `Prefilled from ${match.label} (${applied.length} field${applied.length > 1 ? "s" : ""})`
      );
    }
    setShowPicker(false);
    setMatches([]);
    setSelectedMatchKey(null);
  };

  const fetchFromDocs = async () => {
    const name = (getValues("vendor_name") || "").trim();
    if (!name) {
      toast.error("Enter a vendor name first");
      return;
    }
    setIsFetching(true);
    try {
      const pattern = `%${name}%`;
      const [q, i] = await Promise.all([
        supabase
          .from("quotations")
          .select("id,quotation_number,vendor_name,billing_address,shipping_address,total_amount,quotation_date,created_at,vendor_contact_person,vendor_contact_email,vendor_contact_phone,vendor_address_line1,vendor_address_line2,vendor_city,vendor_state,vendor_country,vendor_zip_code")
          .ilike("vendor_name", pattern)
          .order("created_at", { ascending: false })
          .limit(25),
        supabase
          .from("invoices")
          .select("id,invoice_number,vendor_name,invoice_date,total_amount,created_at,vendor_contact_person,vendor_contact_email,vendor_contact_phone,vendor_address_line1,vendor_address_line2,vendor_city,vendor_state,vendor_country,vendor_zip_code")
          .ilike("vendor_name", pattern)
          .order("created_at", { ascending: false })
          .limit(25),
      ]);

      const all: DocMatch[] = [];
      (q.data || []).forEach((r: any) => {
        const parts = [
          `Quotation${r.quotation_number ? ` #${r.quotation_number}` : ""}`,
          fmtDate(r.quotation_date || r.created_at),
          fmtAmt(r.total_amount),
        ].filter(Boolean);
        all.push({ key: `q:${r.id}`, type: "quotation", label: parts.join(" — "), raw: r });
      });
      (i.data || []).forEach((r: any) => {
        const parts = [
          `Invoice${r.invoice_number ? ` #${r.invoice_number}` : ""}`,
          fmtDate(r.invoice_date || r.created_at),
          fmtAmt(r.total_amount),
        ].filter(Boolean);
        all.push({ key: `i:${r.id}`, type: "invoice", label: parts.join(" — "), raw: r });
      });

      if (all.length === 0) {
        toast.info("No matching quotation or invoice found");
        setMatches([]);
        setShowPicker(false);
        return;
      }

      if (all.length === 1) {
        applyDoc(all[0]);
        return;
      }

      setMatches(all);
      setSelectedMatchKey(all[0].key);
      setShowPicker(true);
      toast.info(`${all.length} matches found — pick one to apply`);
    } catch (e: any) {
      toast.error("Failed to fetch details");
    } finally {
      setIsFetching(false);
    }
  };

  const rescanFromDocs = async () => {
    const name = (getValues("vendor_name") || "").trim();
    if (!name) {
      toast.error("Enter a vendor name first");
      return;
    }
    setIsRescanning(true);
    try {
      const { data, error } = await supabase.functions.invoke("rescan-vendor-details", {
        body: { vendor_name: name },
      });
      if (error) throw error;
      if (!data?.success) {
        toast.info(data?.message || "No vendor details could be extracted from documents");
        return;
      }
      const ex = data.extracted || {};
      const current = getValues();
      const applied: string[] = [];
      const fields: (keyof VendorFormData)[] = [
        "contact_person","contact_email","contact_phone",
        "address_line1","address_line2","city","state","zip_code",
      ];
      for (const f of fields) {
        if (ex[f] && !current[f]) {
          setValue(f, String(ex[f]), { shouldDirty: true, shouldValidate: true });
          applied.push(f);
        }
      }
      if (ex.country && !current.country) {
        const resolved = resolveCountry(ex.country) || ex.country;
        setValue("country", resolved, { shouldDirty: true, shouldValidate: true });
        applied.push("country");
      }
      if (applied.length === 0) {
        toast.info("Document scan returned fields, but all matching inputs are already filled.");
      } else {
        const srcs = (data.sourcesUsed || []).map((s: any) => `${s.source} ${s.ref}`).join(", ");
        toast.success(`Filled ${applied.length} field${applied.length > 1 ? "s" : ""} from ${srcs || "documents"}`);
      }
    } catch (e: any) {
      toast.error(e?.message || "Failed to re-scan documents");
    } finally {
      setIsRescanning(false);
    }
  };


  useEffect(() => {
    setMatches([]);
    setSelectedMatchKey(null);
    setShowPicker(false);
    if (!open) return;
    if (isEdit) {
      reset({
        vendor_name: vendor.vendor_name || "",
        contact_person: vendor.contact_person || "",
        contact_email: vendor.contact_email || "",
        contact_phone: vendor.contact_phone || "",
        address_line1: vendor.address_line1 || "",
        address_line2: vendor.address_line2 || "",
        city: vendor.city || "",
        state: vendor.state || "",
        country: resolveCountry(vendor.country) || vendor.country || "",
        zip_code: vendor.zip_code || "",
      });
    } else {
      const merged = { ...EMPTY, ...(prefill || {}) } as VendorFormData;
      // Normalize any prefilled country (e.g. "USA" -> "United States")
      merged.country = resolveCountry(merged.country) || "";
      reset(merged);
    }
  }, [open, isEdit, vendor, prefill, reset]);

  const onSubmit = async (data: VendorFormData) => {
    setIsLoading(true);
    try {
      if (isEdit) {
        const { error } = await supabase.from("vendors").update(data).eq("id", vendor.id);
        if (error) throw error;
        toast.success("Vendor updated successfully");
      } else {
        const { error } = await supabase.from("vendors").insert([data]);
        if (error) throw error;
        toast.success("Vendor created successfully");
      }
      reset(EMPTY);
      onOpenChange(false);
      onSuccess();
    } catch (error: any) {
      toast.error(isEdit ? "Failed to update vendor" : "Failed to create vendor");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Vendor" : "Add New Vendor"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {!isEdit && prefillWarnings && prefillWarnings.length > 0 && (
            <Alert variant="default" className="border-amber-500/50 text-amber-900 dark:text-amber-200 [&>svg]:text-amber-500">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Review prefilled address</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-5 space-y-1 text-sm">
                  {prefillWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-2">
              <Label htmlFor="vendor_name">Vendor Name *</Label>
              <div className="flex flex-wrap gap-2">
                <Input id="vendor_name" {...register("vendor_name")} maxLength={255} className="flex-1 min-w-[200px]" />
                <Button type="button" variant="outline" size="sm" onClick={fetchFromDocs} disabled={isFetching || isRescanning}>
                  {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  <span className="ml-2 hidden sm:inline">Fetch from Quotation / Invoice</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={rescanFromDocs} disabled={isFetching || isRescanning} title="Re-scan source PDFs with AI to extract missing vendor address & contact">
                  {isRescanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  <span className="ml-2 hidden sm:inline">AI Re-scan Documents</span>
                </Button>
              </div>
              {errors.vendor_name && <p className="text-sm text-destructive">{errors.vendor_name.message}</p>}
              {showPicker && matches.length > 0 && (
                <div className="rounded-md border border-border bg-muted/40 p-3 space-y-2">
                  <Label className="text-sm">Choose document to fetch from ({matches.length} matches)</Label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Select
                      value={selectedMatchKey ?? undefined}
                      onValueChange={(v) => setSelectedMatchKey(v)}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Select a document" />
                      </SelectTrigger>
                      <SelectContent>
                        {matches.map((m) => (
                          <SelectItem key={m.key} value={m.key}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          const m = matches.find((x) => x.key === selectedMatchKey);
                          if (m) applyDoc(m);
                        }}
                        disabled={!selectedMatchKey}
                      >
                        Apply
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setShowPicker(false);
                          setMatches([]);
                          setSelectedMatchKey(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact_person">Contact Person</Label>
              <Input id="contact_person" {...register("contact_person")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact_email">Email</Label>
              <Input id="contact_email" type="email" {...register("contact_email")} maxLength={255} />
              {errors.contact_email && <p className="text-sm text-destructive">{errors.contact_email.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact_phone">Phone</Label>
              <Input id="contact_phone" {...register("contact_phone")} maxLength={20} />
              {errors.contact_phone && <p className="text-sm text-destructive">{errors.contact_phone.message}</p>}
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="address_line1">Address Line 1</Label>
              <Input id="address_line1" {...register("address_line1")} maxLength={255} />
              {errors.address_line1 && <p className="text-sm text-destructive">{errors.address_line1.message}</p>}
            </div>
            <div className="col-span-2 space-y-2">
              <Label htmlFor="address_line2">Address Line 2</Label>
              <Input id="address_line2" {...register("address_line2")} maxLength={255} />
              {errors.address_line2 && <p className="text-sm text-destructive">{errors.address_line2.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="city">City</Label>
              <Input id="city" {...register("city")} maxLength={100} />
              {errors.city && <p className="text-sm text-destructive">{errors.city.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="state">State</Label>
              <Input id="state" {...register("state")} maxLength={100} />
              {errors.state && <p className="text-sm text-destructive">{errors.state.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="country">Country</Label>
              <Controller
                name="country"
                control={control}
                render={({ field }) => (
                  <CountrySelect id="country" value={field.value} onChange={field.onChange} />
                )}
              />
              {errors.country && <p className="text-sm text-destructive">{errors.country.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="zip_code">Zip Code</Label>
              <Input id="zip_code" {...register("zip_code")} maxLength={20} />
              {errors.zip_code && <p className="text-sm text-destructive">{errors.zip_code.message}</p>}
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? (isEdit ? "Saving..." : "Creating...") : (isEdit ? "Save Changes" : "Create Vendor")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
