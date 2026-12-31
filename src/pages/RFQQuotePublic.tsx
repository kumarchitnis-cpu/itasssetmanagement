import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle2, AlertCircle, Send } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { ReverseAuctionPanel } from "@/components/ReverseAuctionPanel";

const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/rfq-public`;

export default function RFQQuotePublic() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rfq, setRfq] = useState<any>(null);
  const [invite, setInvite] = useState<any>(null);
  const [templateLines, setTemplateLines] = useState<any[]>([]);
  const [lines, setLines] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${FN_URL}?token=${encodeURIComponent(token || "")}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error || "Unable to load RFQ");
        setRfq(body.rfq);
        setInvite(body.invite);
        setTemplateLines(body.lineItems || []);
        // Prefill from existing per-vendor lines if any, else from templates
        const seed = (body.myLines?.length ? body.myLines : body.lineItems || []).map((l: any) => ({
          template_id: l.id,
          item_description: l.item_description,
          quantity: l.quantity,
          quoted_unit_price: l.quoted_unit_price ?? "",
          quoted_lead_time_days: l.quoted_lead_time_days ?? "",
          warranty_months: l.warranty_months ?? "",
          quote_notes: l.quote_notes ?? "",
        }));
        setLines(seed);
        setForm({
          submitted_by_name: body.invite?.submitted_by_name || body.invite?.vendors?.contact_person || "",
          submitted_by_email: body.invite?.submitted_by_email || body.invite?.invite_email || body.invite?.vendors?.contact_email || "",
          total_quote: body.invite?.total_quote || "",
          delivery_days: body.invite?.delivery_days || "",
          payment_terms: body.invite?.payment_terms || "",
          warranty_months: body.invite?.warranty_months || "",
          technical_notes: body.invite?.technical_notes || "",
          commercial_terms: body.invite?.commercial_terms || "",
          notes: body.invite?.notes || "",
        });
      } catch (e: any) {
        setError(e.message || "Failed to load");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  // Recompute total from line items
  useEffect(() => {
    if (rfq?.event_type === "RFI") return;
    const t = lines.reduce((s, l) => {
      const qty = Number(l.quantity) || 0;
      const up = Number(l.quoted_unit_price) || 0;
      return s + qty * up;
    }, 0);
    if (t > 0) setForm((f: any) => ({ ...f, total_quote: t }));
  }, [lines, rfq?.event_type]);

  const submit = async () => {
    if (!form.submitted_by_name || !form.submitted_by_email) {
      toast({ title: "Name and email required", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${FN_URL}?token=${encodeURIComponent(token || "")}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          total_quote: rfq?.event_type === "RFI" ? null : Number(form.total_quote) || null,
          delivery_days: Number(form.delivery_days) || null,
          warranty_months: Number(form.warranty_months) || null,
          lines: rfq?.event_type === "RFI" ? [] : lines.map((l) => ({
            ...l,
            quantity: Number(l.quantity) || 1,
            quoted_unit_price: Number(l.quoted_unit_price) || null,
            quoted_lead_time_days: Number(l.quoted_lead_time_days) || null,
            warranty_months: Number(l.warranty_months) || null,
          })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || "Failed");
      setSubmitted(true);
      toast({ title: rfq?.event_type === "RFI" ? "Information response submitted" : "Quotation submitted", description: `Version ${body.version} saved.` });
    } catch (e: any) {
      toast({ title: "Submission failed", description: e.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-6 text-center">
          <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-3" />
          <h1 className="text-xl font-semibold mb-2">Unable to open RFQ</h1>
          <p className="text-muted-foreground">{error}</p>
        </Card>
      </div>
    );
  }
  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-8 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
          <h1 className="text-2xl font-semibold mb-2">Thank you</h1>
          <p className="text-muted-foreground">
            Your response has been received. You may close this window. If you need to revise it, reopen this link before the deadline.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <Card className="p-6 bg-gradient-to-r from-teal-700 to-sky-700 text-white">
          <div className="flex justify-between items-start flex-wrap gap-2">
            <div>
              <div className="text-sm opacity-80">{rfq.event_type === "RFI" ? "Request for Information" : rfq.event_type === "RFP" ? "Request for Proposal" : "Request for Quotation"}</div>
              <h1 className="text-2xl font-bold">{rfq.rfq_number} — {rfq.title}</h1>
              {rfq.description && <p className="opacity-90 mt-2 max-w-2xl text-sm">{rfq.description}</p>}
            </div>
            <div className="text-right">
              <Badge className="bg-white/20 text-white border-white/30">Deadline: {rfq.deadline || "—"}</Badge>
              <div className="text-xs opacity-80 mt-2">Round {rfq.current_round || 1}{rfq.sealed_bidding ? " · Sealed response" : ""}</div>
              <div className="text-xs opacity-80 mt-2">Vendor: {invite?.vendors?.vendor_name}</div>
              {invite?.version > 0 && <div className="text-xs mt-1">Previously submitted v{invite.version}</div>}
            </div>
          </div>
        </Card>

        {rfq.is_reverse_auction && rfq.event_type !== "RFI" && (
          <ReverseAuctionPanel
            rfq={rfq}
            invite={invite}
            bidToken={token}
            vendorId={invite?.vendor_id}
            bidderName={form.submitted_by_name}
            bidderEmail={form.submitted_by_email}
          />
        )}

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold text-lg">Your Contact</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <Label>Full name *</Label>
              <Input value={form.submitted_by_name} onChange={(e) => setForm({ ...form, submitted_by_name: e.target.value })} />
            </div>
            <div>
              <Label>Email *</Label>
              <Input type="email" value={form.submitted_by_email} onChange={(e) => setForm({ ...form, submitted_by_email: e.target.value })} />
            </div>
          </div>
        </Card>

        {rfq.event_type !== "RFI" && <Card className="p-6 space-y-3">
          <h2 className="font-semibold text-lg">Line items</h2>
          <p className="text-xs text-muted-foreground">Fill in your unit price, lead time and warranty per item. Total updates automatically.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2">Item</th>
                  <th className="text-right p-2 w-20">Qty</th>
                  <th className="text-right p-2 w-32">Unit price</th>
                  <th className="text-right p-2 w-28">Lead (days)</th>
                  <th className="text-right p-2 w-28">Warranty (mo)</th>
                  <th className="text-left p-2 w-48">Notes</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-2">{l.item_description}</td>
                    <td className="p-2 text-right">{l.quantity}</td>
                    <td className="p-2"><Input type="number" step="0.01" value={l.quoted_unit_price} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], quoted_unit_price: e.target.value }; setLines(c); }} /></td>
                    <td className="p-2"><Input type="number" value={l.quoted_lead_time_days} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], quoted_lead_time_days: e.target.value }; setLines(c); }} /></td>
                    <td className="p-2"><Input type="number" value={l.warranty_months} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], warranty_months: e.target.value }; setLines(c); }} /></td>
                    <td className="p-2"><Input value={l.quote_notes} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], quote_notes: e.target.value }; setLines(c); }} /></td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No line items — use the summary section below.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>}

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold text-lg">{rfq.event_type === "RFI" ? "Information response" : "Commercial summary"}</h2>
          {rfq.event_type === "RFI" ? (
            <div>
              <Label>Describe your capabilities, approach, and relevant experience *</Label>
              <Textarea rows={8} value={form.technical_notes} onChange={(e) => setForm({ ...form, technical_notes: e.target.value })} />
            </div>
          ) : <div className="grid md:grid-cols-3 gap-4">
            <div>
              <Label>Total quote</Label>
              <Input type="number" min="0.01" step="0.01" value={form.total_quote} onChange={(e) => setForm({ ...form, total_quote: e.target.value })} />
            </div>
            <div>
              <Label>Overall delivery (days)</Label>
              <Input type="number" value={form.delivery_days} onChange={(e) => setForm({ ...form, delivery_days: e.target.value })} />
            </div>
            <div>
              <Label>Warranty (months)</Label>
              <Input type="number" value={form.warranty_months} onChange={(e) => setForm({ ...form, warranty_months: e.target.value })} />
            </div>
            <div className="md:col-span-3">
              <Label>Payment terms</Label>
              <Input value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} placeholder="e.g. Net 30, 50% advance…" />
            </div>
            <div className="md:col-span-3">
              <Label>Commercial terms &amp; conditions</Label>
              <Textarea rows={3} value={form.commercial_terms} onChange={(e) => setForm({ ...form, commercial_terms: e.target.value })} />
            </div>
            <div className="md:col-span-3">
              <Label>Technical notes</Label>
              <Textarea rows={3} value={form.technical_notes} onChange={(e) => setForm({ ...form, technical_notes: e.target.value })} />
            </div>
            </div>}
          {rfq.event_type === "RFI" ? (
            <div>
              <Label>Additional notes</Label>
              <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          ) : null}
        </Card>

        <div className="flex justify-end gap-2 pb-8">
          <Button onClick={submit} disabled={submitting} size="lg">
            {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
            {rfq.event_type === "RFI" ? "Submit information response" : "Submit proposal"}
            {invite?.version ? ` (v${(invite.version || 0) + 1})` : ""}
          </Button>
        </div>
      </div>
    </div>
  );
}
