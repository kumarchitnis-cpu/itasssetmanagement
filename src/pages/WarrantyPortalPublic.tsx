import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { AlertCircle, CheckCircle2, Loader2, Send, ShieldCheck } from "lucide-react";

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/warranty-portal-public`;

export default function WarrantyPortalPublic() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState<any>({});
  const [entry, setEntry] = useState<any>({
    service_date: new Date().toISOString().slice(0, 10),
    service_type: "repair",
    covered_under_warranty: true,
  });

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${FN_URL}?token=${encodeURIComponent(token || "")}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || "Unable to load this claim");
        setData(body);
        setForm({
          status: body.claim?.status === "draft" ? "in_progress" : body.claim?.status,
          vendor_reference: body.claim?.vendor_reference || "",
          vendor_notes: body.claim?.vendor_notes || "",
          resolution: body.claim?.resolution || "",
          replacement_serial: body.claim?.replacement_serial || "",
        });
      } catch (e: any) {
        setError(e.message || "Failed to load");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(FN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...form, service_entry: entry.description ? entry : undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Submission failed");
      setSubmitted(true);
      toast({ title: "Update submitted", description: "Thank you — the asset team has been notified." });
    } catch (e: any) {
      toast({ title: "Submission failed", description: e.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const sel = "w-full border rounded h-10 px-2 bg-background text-sm";

  if (loading) {
    return (
      <main className="min-h-screen grid place-items-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen grid place-items-center p-6">
        <Card className="max-w-md p-6 text-center space-y-2">
          <AlertCircle className="w-8 h-8 mx-auto text-destructive" />
          <h1 className="text-lg font-semibold">Link unavailable</h1>
          <p className="text-sm text-muted-foreground">{error}</p>
        </Card>
      </main>
    );
  }

  if (submitted) {
    return (
      <main className="min-h-screen grid place-items-center p-6">
        <Card className="max-w-md p-6 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-600" />
          <h1 className="text-lg font-semibold">Update received</h1>
          <p className="text-sm text-muted-foreground">
            Claim {data?.claim?.claim_number} has been updated with your response.
          </p>
        </Card>
      </main>
    );
  }

  const { claim, asset, warranty, history } = data;

  return (
    <main className="min-h-screen bg-muted/30 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6" /> Vendor Warranty Portal
          </h1>
          <p className="text-sm text-muted-foreground">
            Claim {claim.claim_number} · reported {new Date(claim.reported_at).toLocaleDateString()}
          </p>
        </header>

        <Card className="p-4 grid gap-2 sm:grid-cols-2 text-sm">
          <div><span className="text-muted-foreground">Asset: </span>{asset ? `${asset.make || ""} ${asset.model || ""}` : "—"}</div>
          <div><span className="text-muted-foreground">Serial: </span>{asset?.serial_number || "—"}</div>
          <div><span className="text-muted-foreground">Warranty: </span>{warranty ? `${warranty.warranty_type} · ${warranty.provider || ""}` : "Not linked"}</div>
          <div><span className="text-muted-foreground">Coverage ends: </span>{warranty?.end_date || "—"}</div>
          <div className="sm:col-span-2"><span className="text-muted-foreground">Issue: </span>{claim.issue_description || "—"}</div>
          <div>
            <Badge variant="secondary" className="capitalize">{String(claim.status).replace(/_/g, " ")}</Badge>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <h2 className="font-semibold">Update claim</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Status</Label>
              <select className={sel} value={form.status || "in_progress"} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {["submitted", "in_progress", "awaiting_parts", "resolved", "rejected"].map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                ))}
              </select>
            </div>
            <div><Label>Your reference / ticket no.</Label><Input value={form.vendor_reference || ""} onChange={(e) => setForm({ ...form, vendor_reference: e.target.value })} /></div>
            <div><Label>Replacement serial (if any)</Label><Input value={form.replacement_serial || ""} onChange={(e) => setForm({ ...form, replacement_serial: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Resolution</Label><Textarea rows={3} value={form.resolution || ""} onChange={(e) => setForm({ ...form, resolution: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Notes for the asset team</Label><Textarea rows={2} value={form.vendor_notes || ""} onChange={(e) => setForm({ ...form, vendor_notes: e.target.value })} /></div>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <h2 className="font-semibold">Log a service visit (optional)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Service date</Label><Input type="date" value={entry.service_date} onChange={(e) => setEntry({ ...entry, service_date: e.target.value })} /></div>
            <div>
              <Label>Service type</Label>
              <select className={sel} value={entry.service_type} onChange={(e) => setEntry({ ...entry, service_type: e.target.value })}>
                <option value="repair">Repair</option>
                <option value="preventive">Preventive</option>
                <option value="replacement">Replacement</option>
                <option value="inspection">Inspection</option>
              </select>
            </div>
            <div><Label>Engineer name</Label><Input value={entry.engineer_name || ""} onChange={(e) => setEntry({ ...entry, engineer_name: e.target.value })} /></div>
            <div><Label>Parts replaced</Label><Input value={entry.parts_replaced || ""} onChange={(e) => setEntry({ ...entry, parts_replaced: e.target.value })} /></div>
            <div><Label>Downtime (hours)</Label><Input type="number" min={0} value={entry.downtime_hours ?? ""} onChange={(e) => setEntry({ ...entry, downtime_hours: e.target.value })} /></div>
            <div><Label>Cost</Label><Input type="number" min={0} value={entry.cost ?? ""} onChange={(e) => setEntry({ ...entry, cost: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Work done</Label><Textarea rows={3} value={entry.description || ""} onChange={(e) => setEntry({ ...entry, description: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={entry.covered_under_warranty !== false} onChange={(e) => setEntry({ ...entry, covered_under_warranty: e.target.checked })} />
              Covered under warranty
            </label>
          </div>
        </Card>

        {history?.length > 0 && (
          <Card className="p-4 space-y-2">
            <h2 className="font-semibold">Service history for this claim</h2>
            <ul className="text-sm space-y-1">
              {history.map((h: any, i: number) => (
                <li key={i} className="text-muted-foreground">
                  {h.service_date} · {h.service_type} · {h.description || "—"}
                  {h.engineer_name ? ` (${h.engineer_name})` : ""}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="flex justify-end">
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />}
            Submit update
          </Button>
        </div>
      </div>
    </main>
  );
}
