import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { CheckCircle2, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { useBranding } from "@/hooks/useBranding";

type InviteState =
  | { status: "loading" }
  | { status: "invalid"; error: string }
  | { status: "valid"; email?: string; vendor_name?: string; notes?: string; expires_at: string }
  | { status: "submitted" };

const initialForm = {
  vendor_name: "",
  contact_person: "",
  contact_email: "",
  contact_phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  country: "",
  zip_code: "",
  website: "",
  category: "",
  gst_number: "",
  pan_number: "",
  tax_id: "",
  bank_name: "",
  bank_account_number: "",
  bank_ifsc: "",
  bank_branch: "",
  certifications: "",
  notes: "",
};

export default function VendorOnboardPublic() {
  const { token = "" } = useParams();
  const branding = useBranding();
  const [state, setState] = useState<InviteState>({ status: "loading" });
  const [form, setForm] = useState({ ...initialForm });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("vendor-onboard-public", {
          method: "GET" as any,
          headers: {},
          body: undefined,
          // supabase-js v2 doesn't support GET query params directly; use fetch fallback
        } as any);
        // Fallback to fetch for GET with query string
        const projectUrl = (supabase as any).supabaseUrl as string;
        const anon = (supabase as any).supabaseKey as string;
        const res = await fetch(`${projectUrl}/functions/v1/vendor-onboard-public?token=${encodeURIComponent(token)}`, {
          headers: { apikey: anon, Authorization: `Bearer ${anon}` },
        });
        const j = await res.json();
        if (!j.valid) {
          setState({ status: "invalid", error: j.error ?? "Invalid invite" });
          return;
        }
        setState({ status: "valid", ...j });
        setForm((f) => ({
          ...f,
          vendor_name: j.vendor_name ?? "",
          contact_email: j.email ?? "",
        }));
        // silence unused
        void data; void error;
      } catch (e: any) {
        setState({ status: "invalid", error: e.message ?? "Unable to validate invite" });
      }
    })();
  }, [token]);

  const update = (k: keyof typeof initialForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const required = ["vendor_name", "contact_person", "contact_email", "contact_phone", "address_line1", "city", "country"] as const;

  const submit = async () => {
    for (const f of required) {
      if (!form[f].trim()) {
        toast({ title: "Missing information", description: `Please fill in ${f.replace(/_/g, " ")}`, variant: "destructive" });
        return;
      }
    }
    setSubmitting(true);
    try {
      const projectUrl = (supabase as any).supabaseUrl as string;
      const anon = (supabase as any).supabaseKey as string;
      const res = await fetch(`${projectUrl}/functions/v1/vendor-onboard-public`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: anon, Authorization: `Bearer ${anon}` },
        body: JSON.stringify({ token, form }),
      });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? "Submission failed");
      setState({ status: "submitted" });
    } catch (e: any) {
      toast({ title: "Submission failed", description: e.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5 py-10 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          {branding.logoUrl ? (
            <img src={branding.logoUrl} alt={branding.appName} className="h-10" />
          ) : (
            <ShieldCheck className="h-9 w-9 text-primary" />
          )}
          <div>
            <h1 className="text-2xl font-bold">{branding.appName ?? "Procure Management"}</h1>
            <p className="text-sm text-muted-foreground">Vendor Onboarding</p>
          </div>
        </div>

        {state.status === "loading" && (
          <Card className="p-10 flex items-center justify-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin" /> Validating invite…
          </Card>
        )}

        {state.status === "invalid" && (
          <Card className="p-10 flex flex-col items-center text-center gap-3">
            <XCircle className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Invite unavailable</h2>
            <p className="text-sm text-muted-foreground">{state.error}</p>
            <p className="text-xs text-muted-foreground">Please contact the procurement team for a new invitation link.</p>
          </Card>
        )}

        {state.status === "submitted" && (
          <Card className="p-10 flex flex-col items-center text-center gap-3">
            <CheckCircle2 className="h-10 w-10 text-green-600" />
            <h2 className="text-lg font-semibold">Thank you!</h2>
            <p className="text-sm text-muted-foreground">
              Your onboarding request has been submitted. Our procurement team will review it and reach out shortly.
            </p>
          </Card>
        )}

        {state.status === "valid" && (
          <Card className="p-6 space-y-6">
            <div>
              <h2 className="text-lg font-semibold">Complete your vendor details</h2>
              <p className="text-sm text-muted-foreground">
                This secure link expires on {new Date(state.expires_at).toLocaleDateString()}. Fields marked * are required.
              </p>
              {state.notes && <p className="text-sm mt-2 rounded bg-muted p-2">{state.notes}</p>}
            </div>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Company</h3>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="Vendor / Company name *" v={form.vendor_name} onChange={(v) => update("vendor_name", v)} />
                <Field label="Category" v={form.category} onChange={(v) => update("category", v)} placeholder="e.g. IT Hardware, Services" />
                <Field label="Website" v={form.website} onChange={(v) => update("website", v)} />
                <Field label="Certifications" v={form.certifications} onChange={(v) => update("certifications", v)} placeholder="ISO, MSME…" />
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Primary contact</h3>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="Contact person *" v={form.contact_person} onChange={(v) => update("contact_person", v)} />
                <Field label="Email *" v={form.contact_email} onChange={(v) => update("contact_email", v)} type="email" />
                <Field label="Phone *" v={form.contact_phone} onChange={(v) => update("contact_phone", v)} />
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Address</h3>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="Address line 1 *" v={form.address_line1} onChange={(v) => update("address_line1", v)} />
                <Field label="Address line 2" v={form.address_line2} onChange={(v) => update("address_line2", v)} />
                <Field label="City *" v={form.city} onChange={(v) => update("city", v)} />
                <Field label="State" v={form.state} onChange={(v) => update("state", v)} />
                <Field label="Country *" v={form.country} onChange={(v) => update("country", v)} />
                <Field label="Zip code" v={form.zip_code} onChange={(v) => update("zip_code", v)} />
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Tax & compliance</h3>
              <div className="grid md:grid-cols-3 gap-3">
                <Field label="GST number" v={form.gst_number} onChange={(v) => update("gst_number", v)} />
                <Field label="PAN number" v={form.pan_number} onChange={(v) => update("pan_number", v)} />
                <Field label="Tax ID" v={form.tax_id} onChange={(v) => update("tax_id", v)} />
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase text-muted-foreground">Banking</h3>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label="Bank name" v={form.bank_name} onChange={(v) => update("bank_name", v)} />
                <Field label="Account number" v={form.bank_account_number} onChange={(v) => update("bank_account_number", v)} />
                <Field label="IFSC / SWIFT" v={form.bank_ifsc} onChange={(v) => update("bank_ifsc", v)} />
                <Field label="Branch" v={form.bank_branch} onChange={(v) => update("bank_branch", v)} />
              </div>
            </section>

            <section className="space-y-2">
              <Label>Additional notes</Label>
              <Textarea rows={3} value={form.notes} onChange={(e) => update("notes", e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Supporting documents can be shared after your request is reviewed.
              </p>
            </section>

            <div className="flex justify-end pt-2">
              <Button onClick={submit} disabled={submitting} size="lg">
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Submit onboarding request
              </Button>
            </div>
          </Card>
        )}

        <p className="text-center text-xs text-muted-foreground mt-6">
          Secure link · Do not share this URL outside your organisation.
        </p>
      </div>
    </div>
  );
}

function Field({
  label, v, onChange, type = "text", placeholder,
}: { label: string; v: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={v} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
