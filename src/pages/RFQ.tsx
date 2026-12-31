import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { appUrl } from "@/lib/appUrl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Send, Award, GitCompare, Copy, Mail, History, LinkIcon, Trash2, Download, BellRing } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { canReviewSourcingResponses } from "@/lib/sourcing";

const genToken = () =>
  (crypto.randomUUID?.() || Math.random().toString(36).slice(2)) + "-" + Date.now().toString(36);

export default function RFQ() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [compareOpen, setCompareOpen] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState<{ inviteId: string; vendor: string } | null>(null);

  const { data: rfqs, refetch } = useQuery({
    queryKey: ["rfqs"],
    queryFn: async () =>
      (await supabase.from("rfqs" as any).select("*, vendors:awarded_vendor_id(vendor_name)").order("created_at", { ascending: false })).data || [],
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Request for Quotation</h1>
          <p className="text-muted-foreground">Send RFQs to vendors, collect quotes via secure links, and award the winner.</p>
        </div>
        <Button onClick={() => { setEditing(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" /> New RFQ
        </Button>
      </div>

      <Card className="p-6">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>RFQ #</TableHead><TableHead>Title</TableHead>
                <TableHead>Deadline</TableHead><TableHead>Status</TableHead>
                <TableHead>Awarded To</TableHead><TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rfqs as any[] || []).map((r: any) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.rfq_number}</TableCell>
                  <TableCell>{r.title}</TableCell>
                  <TableCell>{r.deadline || "—"}</TableCell>
                  <TableCell><Badge>{r.status}</Badge></TableCell>
                  <TableCell>{r.vendors?.vendor_name || "—"}</TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="outline" onClick={() => setCompareOpen(r.id)}>
                      <GitCompare className="w-3 h-3 mr-1" /> Compare
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(r); setDialogOpen(true); }}>Edit</Button>
                  </TableCell>
                </TableRow>
              ))}
              {!rfqs?.length && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No RFQs</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <RFQDialog open={dialogOpen} onOpenChange={setDialogOpen} rfq={editing} onSuccess={refetch} />
      {compareOpen && (
        <CompareDialog
          rfqId={compareOpen}
          onOpenChange={(v) => !v && setCompareOpen(null)}
          onAwarded={refetch}
          onOpenHistory={(inviteId, vendor) => setHistoryOpen({ inviteId, vendor })}
        />
      )}
      {historyOpen && (
        <HistoryDialog
          inviteId={historyOpen.inviteId}
          vendor={historyOpen.vendor}
          onOpenChange={(v) => !v && setHistoryOpen(null)}
        />
      )}
    </div>
  );
}

/* -------------------- RFQ create/edit dialog -------------------- */
function RFQDialog({ open, onOpenChange, rfq, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; rfq: any; onSuccess: () => void }) {
  const [form, setForm] = useState<any>({});
  const [selectedVendors, setSelectedVendors] = useState<string[]>([]);
  const [lines, setLines] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [invites, setInvites] = useState<any[]>([]);

  const { data: vendors } = useQuery({
    queryKey: ["rfq-vendors-all"], enabled: open,
    queryFn: async () => (await supabase.from("vendors").select("id, vendor_name, contact_email")).data || [],
  });

  useEffect(() => {
    (async () => {
      if (!open) return;
      if (rfq?.id) {
        setForm(rfq);
        const { data: invited } = await supabase
          .from("rfq_vendors" as any)
          .select("id, vendor_id, invite_token, invite_email, sent_at, status, vendors(vendor_name, contact_email)")
          .eq("rfq_id", rfq.id);
        setInvites((invited as any[]) || []);
        setSelectedVendors(((invited as any[]) || []).map((r) => r.vendor_id));
        const { data: li } = await supabase
          .from("rfq_line_items" as any)
          .select("*").eq("rfq_id", rfq.id).is("vendor_id", null).order("created_at");
        setLines(((li as any[]) || []).map((l) => ({ ...l })));
      } else {
        setForm({ status: "Draft", event_type: "RFQ", current_round: 1, sealed_bidding: false });
        setSelectedVendors([]); setInvites([]);
        setLines([{ item_description: "", quantity: 1 }]);
      }
    })();
  }, [open, rfq]);

  const addLine = () => setLines([...lines, { item_description: "", quantity: 1 }]);
  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));

  const save = async (sendNow = false) => {
    if (!form.title) { toast({ title: "Title required", variant: "destructive" }); return; }
    const currentRound = Number(form.current_round);
    if (!Number.isInteger(currentRound) || currentRound < 1) {
      toast({ title: "Invalid sourcing round", description: "Round must be a positive whole number.", variant: "destructive" });
      return;
    }
    const existingRound = Number(rfq?.current_round) || 1;
    if (rfq?.id && (currentRound < existingRound || currentRound > existingRound + 1)) {
      toast({ title: "Invalid sourcing round", description: "Keep the current round or advance exactly one round at a time.", variant: "destructive" });
      return;
    }
    if (currentRound > existingRound && form.deadline && form.deadline < new Date().toISOString().slice(0, 10)) {
      toast({ title: "New round needs an open deadline", description: "Set a future response deadline before advancing the round.", variant: "destructive" });
      return;
    }
    if (form.sealed_bidding && !form.deadline) {
      toast({ title: "Deadline required", description: "Sealed events need a deadline before bids can be hidden and released.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const status = sendNow ? "Sent" : form.status || "Draft";
      let id = rfq?.id;
      const payload: any = {
        title: form.title,
        event_type: form.event_type || "RFQ",
        current_round: currentRound,
        sealed_bidding: !!form.sealed_bidding,
        description: form.description || null,
        deadline: form.deadline || null,
        pr_id: form.pr_id || null,
        status,
        is_reverse_auction: !!form.is_reverse_auction,
        auction_start_at: form.is_reverse_auction ? (form.auction_start_at || null) : null,
        auction_end_at: form.is_reverse_auction ? (form.auction_end_at || null) : null,
        min_decrement: form.is_reverse_auction ? (Number(form.min_decrement) || null) : null,
      };

      if (id) {
        await supabase.from("rfqs" as any).update(payload).eq("id", id);
      } else {
        const { data: n } = await supabase.rpc("gen_seq_number" as any, { prefix: "RFQ", seq: "rfq_number_seq" });
        payload.rfq_number = (n as unknown as string) || `RFQ-${Date.now()}`;
        const { data } = await supabase.from("rfqs" as any).insert(payload).select("id").maybeSingle();
        id = (data as any)?.id;
      }
      if (!id) throw new Error("Failed to save RFQ");

      // Line items (template rows: vendor_id null)
      await supabase.from("rfq_line_items" as any).delete().eq("rfq_id", id).is("vendor_id", null);
      if (lines.length) {
        await supabase.from("rfq_line_items" as any).insert(
          lines.filter((l) => l.item_description).map((l) => ({
            rfq_id: id,
            item_description: l.item_description,
            quantity: Number(l.quantity) || 1,
            warranty_months: l.warranty_months || null,
            specifications: l.specifications || {},
          })),
        );
      }

      // Reconcile invites: keep existing tokens, add new, remove deselected
      const existingByVendor = new Map(invites.map((i) => [i.vendor_id, i]));
      const toAdd = selectedVendors.filter((v) => !existingByVendor.has(v));
      const toRemove = invites.filter((i) => !selectedVendors.includes(i.vendor_id));

      if (toRemove.length) {
        await supabase.from("rfq_vendors" as any).delete().in("id", toRemove.map((r) => r.id));
      }
      const newInviteRows: any[] = [];
      for (const vid of toAdd) {
        const vendor = vendors?.find((v: any) => v.id === vid);
        newInviteRows.push({
          rfq_id: id,
          vendor_id: vid,
          invite_token: genToken(),
          invite_email: vendor?.contact_email || null,
          token_expires_at: form.deadline ? new Date(new Date(form.deadline).getTime() + 24 * 60 * 60 * 1000).toISOString() : new Date(Date.now() + 30 * 86400000).toISOString(),
          status: "Invited",
        });
      }
      let insertedInvites: any[] = [];
      if (newInviteRows.length) {
        const { data: ins } = await supabase.from("rfq_vendors" as any).insert(newInviteRows).select();
        insertedInvites = (ins as any[]) || [];
      }

      const allInvites: any[] = [
        ...invites.filter((i) => !toRemove.find((r) => r.id === i.id)),
        ...insertedInvites,
      ];

      if (sendNow) {
        const appBaseUrl = appUrl();
        for (const inv of allInvites) {
          if (!inv.invite_email && !inv.vendors?.contact_email) continue;
          try {
            const { error } = await supabase.functions.invoke("send-rfq-email", {
              body: { rfqInviteId: inv.id, appUrl: appBaseUrl },
            });
            if (error) console.error("send-rfq-email error", inv.id, error);
          } catch (e) { console.error(e); }
        }
        toast({ title: `RFQ sent to ${allInvites.length} vendor(s)` });
      } else {
        toast({ title: "Saved" });
      }
      onSuccess();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const copyLink = (token: string) => {
    const url = appUrl(`/rfq-quote/${token}`);
    navigator.clipboard.writeText(url);
    toast({ title: "Link copied", description: url });
  };

  const resendEmail = async (inviteId: string) => {
    const { error } = await supabase.functions.invoke("send-rfq-email", {
      body: { rfqInviteId: inviteId, appUrl: appUrl() },
    });
    if (error) toast({ title: "Email failed", description: error.message, variant: "destructive" });
    else toast({ title: "Email sent" });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{rfq ? `Edit ${rfq.rfq_number}` : "New sourcing event"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Event type</Label>
              <Select value={form.event_type || "RFQ"} onValueChange={(v) => setForm({ ...form, event_type: v, is_reverse_auction: v === "RFI" ? false : form.is_reverse_auction })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="RFI">RFI — information request</SelectItem>
                  <SelectItem value="RFP">RFP — proposal request</SelectItem>
                  <SelectItem value="RFQ">RFQ — quotation request</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>Current round</Label>
              <Input type="number" min="1" step="1" value={form.current_round || 1}
                onChange={(e) => setForm({ ...form, current_round: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!form.sealed_bidding}
            disabled={!form.deadline}
              onChange={(e) => setForm({ ...form, sealed_bidding: e.target.checked })} />
            Hide submitted bids from evaluators until the deadline
          </label>
          <div><Label>Title *</Label>
            <Input value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Deadline</Label>
              <Input type="date" value={form.deadline || ""} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </div>
            <div><Label>Status</Label>
              <Select value={form.status || "Draft"} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Draft", "Sent", "Responses In", "Awarded", "Cancelled"].map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div><Label>Description</Label>
            <Textarea value={form.description || ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          <div className="border rounded p-3 space-y-3 bg-muted/20">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" checked={!!form.is_reverse_auction}
                onChange={(e) => setForm({ ...form, is_reverse_auction: e.target.checked })} />
              Enable reverse auction (live descending bids)
            </label>
            {form.is_reverse_auction && (
              <div className="grid grid-cols-3 gap-2">
                <div><Label className="text-xs">Auction start</Label>
                  <Input type="datetime-local" value={form.auction_start_at || ""} onChange={(e) => setForm({ ...form, auction_start_at: e.target.value })} />
                </div>
                <div><Label className="text-xs">Auction end</Label>
                  <Input type="datetime-local" value={form.auction_end_at || ""} onChange={(e) => setForm({ ...form, auction_end_at: e.target.value })} />
                </div>
                <div><Label className="text-xs">Min decrement (₹)</Label>
                  <Input type="number" value={form.min_decrement || ""} onChange={(e) => setForm({ ...form, min_decrement: e.target.value })} />
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <Label>Line items</Label>
              <Button size="sm" variant="outline" onClick={addLine}><Plus className="w-3 h-3 mr-1" /> Add line</Button>
            </div>
            <div className="border rounded">
              <table className="w-full text-sm">
                <thead className="bg-muted/40"><tr>
                  <th className="text-left p-2">Description</th>
                  <th className="text-right p-2 w-20">Qty</th>
                  <th className="w-8"></th>
                </tr></thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-1"><Input value={l.item_description || ""} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], item_description: e.target.value }; setLines(c); }} /></td>
                      <td className="p-1"><Input type="number" value={l.quantity} onChange={(e) => { const c = [...lines]; c[i] = { ...c[i], quantity: e.target.value }; setLines(c); }} /></td>
                      <td className="p-1"><Button variant="ghost" size="sm" onClick={() => removeLine(i)}><Trash2 className="w-3 h-3" /></Button></td>
                    </tr>
                  ))}
                  {!lines.length && <tr><td colSpan={3} className="p-3 text-center text-muted-foreground">No line items</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <Label>Invite Vendors ({selectedVendors.length} selected)</Label>
            <div className="border rounded p-3 max-h-48 overflow-y-auto space-y-1">
              {(vendors || []).map((v: any) => (
                <label key={v.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={selectedVendors.includes(v.id)}
                    onChange={(e) => setSelectedVendors(e.target.checked ? [...selectedVendors, v.id] : selectedVendors.filter((x) => x !== v.id))} />
                  <span>{v.vendor_name}</span>
                  {v.contact_email ? <span className="text-xs text-muted-foreground">— {v.contact_email}</span> : <span className="text-xs text-amber-600">(no email on file)</span>}
                </label>
              ))}
            </div>
          </div>

          {invites.length > 0 && (
            <div>
              <Label>Existing invitations</Label>
              <div className="border rounded divide-y">
                {invites.map((inv) => (
                  <div key={inv.id} className="p-2 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <div className="font-medium">{inv.vendors?.vendor_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {inv.status}{inv.sent_at ? ` · sent ${new Date(inv.sent_at).toLocaleDateString()}` : ""}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {inv.invite_token && (
                        <Button size="sm" variant="outline" onClick={() => copyLink(inv.invite_token)}>
                          <Copy className="w-3 h-3 mr-1" /> Copy link
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => resendEmail(inv.id)}>
                        <Mail className="w-3 h-3 mr-1" /> Email
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="secondary" onClick={() => save(false)} disabled={saving}>Save</Button>
          <Button onClick={() => save(true)} disabled={saving}>
            <Send className="w-4 h-4 mr-1" /> Save &amp; Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------- Compare + award dialog -------------------- */
function CompareDialog({
  rfqId, onOpenChange, onAwarded, onOpenHistory,
}: {
  rfqId: string;
  onOpenChange: (v: boolean) => void;
  onAwarded: () => void;
  onOpenHistory: (inviteId: string, vendor: string) => void;
}) {
  const [tab, setTab] = useState<"commercial" | "technical" | "lineitems" | "score">("commercial");
  const [weights, setWeights] = useState({ price: 60, delivery: 20, warranty: 20 });

  const { data: quotes, refetch } = useQuery({
    queryKey: ["rfq-compare", rfqId],
    queryFn: async () =>
      (await supabase.from("rfq_vendors" as any)
        .select("*, vendors(vendor_name)")
        .eq("rfq_id", rfqId)).data || [],
  });

  const { data: event } = useQuery({
    queryKey: ["rfq-event-settings", rfqId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("rfqs")
        .select("event_type, current_round, sealed_bidding, deadline, status, award_justification")
        .eq("id", rfqId).single();
      if (error) throw error;
      return data;
    },
    refetchInterval: 30_000,
  });

  const reviewUnsealed = !!event && canReviewSourcingResponses(event);

  useEffect(() => {
    if (reviewUnsealed) void refetch();
    if (event?.event_type === "RFI") setTab("technical");
  }, [reviewUnsealed, event?.event_type, refetch]);

  const { data: lineQuotes } = useQuery({
    queryKey: ["rfq-line-quotes", rfqId],
    queryFn: async () =>
      (await supabase.from("rfq_line_items" as any)
        .select("*")
        .eq("rfq_id", rfqId)).data || [],
  });

  const award = async (vendorId: string, inviteId: string) => {
    if (event?.event_type === "RFI") return;
    const justification = window.prompt("Enter the award justification (required):")?.trim();
    if (!justification) return;
    const { error: awardError } = await (supabase as any).from("rfqs").update({
      status: "Awarded", awarded_vendor_id: vendorId, awarded_at: new Date().toISOString(),
      is_awarded: true, award_justification: justification,
    }).eq("id", rfqId);
    if (awardError) return toast({ title: "Award failed", description: awardError.message, variant: "destructive" });
    const { error: inviteError } = await (supabase as any).from("rfq_vendors").update({ status: "Awarded" }).eq("id", inviteId);
    if (inviteError) return toast({ title: "Vendor award status failed", description: inviteError.message, variant: "destructive" });
    toast({ title: "Vendor awarded", description: justification });
    onAwarded(); onOpenChange(false);
  };

  const responded = ((quotes as any[]) || []).filter((q) => q.submitted_at || Number(q.total_quote) > 0);
  const totals = responded.map((q) => Number(q.total_quote)).filter((total) => total > 0);
  const leads = responded.map((q) => Number(q.delivery_days || Infinity));
  const warranties = responded.map((q) => Number(q.warranty_months || 0));
  const lowestTotal = totals.length ? Math.min(...totals) : Infinity;
  const shortestLead = leads.length ? Math.min(...leads) : Infinity;
  const longestWarranty = warranties.length ? Math.max(...warranties) : 0;

  // Weighted score (0–100). Higher is better. Missing values → 0 for that dimension.
  const scoreOf = (q: any) => {
    const wSum = weights.price + weights.delivery + weights.warranty || 1;
    const priceScore = q.total_quote && lowestTotal !== Infinity ? (lowestTotal / Number(q.total_quote)) * 100 : 0;
    const deliveryScore = q.delivery_days && shortestLead !== Infinity ? (shortestLead / Number(q.delivery_days)) * 100 : 0;
    const warrantyScore = longestWarranty > 0 && q.warranty_months ? (Number(q.warranty_months) / longestWarranty) * 100 : 0;
    return (priceScore * weights.price + deliveryScore * weights.delivery + warrantyScore * weights.warranty) / wSum;
  };

  const sorted = [...((quotes as any[]) || [])].sort(
    (a, b) => (tab === "score" ? scoreOf(b) - scoreOf(a) : Number(a.total_quote || 9e12) - Number(b.total_quote || 9e12)),
  );

  const autoSelectLowest = () => {
    const winner = sorted.find((q) => Number(q.total_quote) === lowestTotal);
    if (winner) award(winner.vendor_id, winner.id);
  };
  const autoSelectBestScore = () => {
    const winner = [...sorted].sort((a, b) => scoreOf(b) - scoreOf(a))[0];
    if (winner && winner.total_quote) award(winner.vendor_id, winner.id);
  };

  const sendReminders = async () => {
    const pending = ((quotes as any[]) || []).filter((q) => !q.submitted_at && q.status !== "Awarded");
    if (!pending.length) { toast({ title: "No pending vendors" }); return; }
    for (const inv of pending) {
      try { await supabase.functions.invoke("send-rfq-email", { body: { rfqInviteId: inv.id, appUrl: appUrl() } }); }
      catch (e) { console.error(e); }
    }
    toast({ title: `Reminder sent to ${pending.length} vendor(s)` });
  };

  const exportCsv = () => {
    const rows: string[][] = [];
    if (event?.event_type === "RFI") {
      rows.push(["Vendor", "Status", "Round", "Technical response"]);
      for (const q of sorted) {
        rows.push([
          q.vendors?.vendor_name || "",
          q.status || "",
          q.round_number ?? "",
          (q.technical_notes || q.notes || "").replace(/\n/g, " "),
        ]);
      }
    } else {
      rows.push(["Vendor", "Status", "Total", "Delivery (days)", "Warranty (mo)", "Payment terms", "Commercial terms", "Technical notes", "Score"]);
    for (const q of sorted) {
      rows.push([
        q.vendors?.vendor_name || "",
        q.status || "",
        q.total_quote ?? "",
        q.delivery_days ?? "",
        q.warranty_months ?? "",
        (q.payment_terms || "").replace(/\n/g, " "),
        (q.commercial_terms || "").replace(/\n/g, " "),
        (q.technical_notes || "").replace(/\n/g, " "),
        scoreOf(q).toFixed(1),
      ]);
    }
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `rfq-comparison-${rfqId.slice(0, 8)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // Group line quotes by template line (vendor_id null rows are templates)
  const templates = ((lineQuotes as any[]) || []).filter((l) => !l.vendor_id);
  const vendorLines = ((lineQuotes as any[]) || []).filter((l) => l.vendor_id);
  const vendorList = ((quotes as any[]) || []);


  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <DialogTitle>Sourcing Response Evaluation</DialogTitle>
            <div className="text-sm text-muted-foreground">
              {event?.event_type || "RFQ"} · Round {event?.current_round || 1}
              {event?.award_justification ? ` · Award rationale: ${event.award_justification}` : ""}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={tab === "commercial" ? "default" : "outline"} onClick={() => setTab("commercial")}>Commercial</Button>
              <Button size="sm" variant={tab === "technical" ? "default" : "outline"} onClick={() => setTab("technical")}>Technical</Button>
              {event?.event_type !== "RFI" && <Button size="sm" variant={tab === "lineitems" ? "default" : "outline"} onClick={() => setTab("lineitems")}>Per line-item</Button>}
              {event?.event_type !== "RFI" && <Button size="sm" variant={tab === "score" ? "default" : "outline"} onClick={() => setTab("score")}>Score</Button>}
              <Button size="sm" variant="outline" onClick={sendReminders}>
                <BellRing className="w-3 h-3 mr-1" /> Remind pending
              </Button>
              <Button size="sm" variant="outline" onClick={exportCsv} disabled={!event || !reviewUnsealed}>
                <Download className="w-3 h-3 mr-1" /> Export CSV
              </Button>
              {event?.event_type !== "RFI" && tab === "score" ? (
                <Button size="sm" onClick={autoSelectBestScore} disabled={!reviewUnsealed}>
                  <Award className="w-3 h-3 mr-1" /> Auto-award best score
                </Button>
              ) : event?.event_type !== "RFI" && (
                lowestTotal !== Infinity && (
                  <Button size="sm" onClick={autoSelectLowest} disabled={!reviewUnsealed}>
                    <Award className="w-3 h-3 mr-1" /> Auto-award lowest
                  </Button>
                )
              )}
            </div>
          </div>
        </DialogHeader>

        {!event ? (
          <div className="rounded-md border bg-muted/30 p-4 text-sm">Loading event access settings…</div>
        ) : event.sealed_bidding && !reviewUnsealed ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            Sealed responses are hidden until the event deadline ({event.deadline || "not set"}). Evaluators can review bids after the deadline.
          </div>
        ) : event?.event_type === "RFI" ? (
          <div className="rounded-md border bg-muted/30 p-4 text-sm">
            RFI responses are informational; commercial scoring and supplier award are disabled for this event.
          </div>
        ) : null}

        {event?.event_type !== "RFI" && tab === "score" && reviewUnsealed && (
          <div className="grid grid-cols-3 gap-3 p-3 bg-muted/30 rounded mb-2 text-sm">
            <div>
              <Label className="text-xs">Price weight ({weights.price}%)</Label>
              <input type="range" min={0} max={100} value={weights.price} className="w-full"
                onChange={(e) => setWeights({ ...weights, price: Number(e.target.value) })} />
            </div>
            <div>
              <Label className="text-xs">Delivery weight ({weights.delivery}%)</Label>
              <input type="range" min={0} max={100} value={weights.delivery} className="w-full"
                onChange={(e) => setWeights({ ...weights, delivery: Number(e.target.value) })} />
            </div>
            <div>
              <Label className="text-xs">Warranty weight ({weights.warranty}%)</Label>
              <input type="range" min={0} max={100} value={weights.warranty} className="w-full"
                onChange={(e) => setWeights({ ...weights, warranty: Number(e.target.value) })} />
            </div>
          </div>
        )}

        {!event || (event.sealed_bidding && !reviewUnsealed) ? null : tab === "lineitems" ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  {vendorList.map((v: any) => (
                    <TableHead key={v.id} className="text-right">{v.vendors?.vendor_name}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((t: any) => {
                  const perVendor = vendorList.map((v: any) => {
                    const row = vendorLines.find((l) => l.vendor_id === v.vendor_id && l.item_description === t.item_description);
                    const price = row?.quoted_unit_price ?? row?.unit_price;
                    return { vendorId: v.id, price: price != null ? Number(price) : null };
                  });
                  const prices = perVendor.map((p) => p.price).filter((p): p is number => p != null);
                  const lowest = prices.length ? Math.min(...prices) : null;
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium">{t.item_description}</TableCell>
                      <TableCell className="text-right">{t.quantity}</TableCell>
                      {perVendor.map((p) => (
                        <TableCell key={p.vendorId} className={`text-right ${p.price != null && p.price === lowest ? "font-semibold text-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/20" : ""}`}>
                          {p.price != null ? `₹${p.price.toLocaleString()}` : "—"}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {!templates.length && (
                  <TableRow><TableCell colSpan={2 + vendorList.length} className="text-center py-6 text-muted-foreground">No line items on this RFQ.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Round</TableHead>
                  {tab === "commercial" && event?.event_type !== "RFI" && (
                    <>
                      <TableHead>Total ₹</TableHead>
                      <TableHead>Payment terms</TableHead>
                      <TableHead>Commercial terms</TableHead>
                    </>
                  )}
                  {tab === "technical" && (
                    <>
                      <TableHead>Lead (days)</TableHead>
                      <TableHead>Warranty (mo)</TableHead>
                      <TableHead>Technical notes</TableHead>
                    </>
                  )}
                  {tab === "score" && event.event_type !== "RFI" && (
                    <>
                      <TableHead>Total ₹</TableHead>
                      <TableHead>Lead</TableHead>
                      <TableHead>Warranty</TableHead>
                      <TableHead className="text-right">Score</TableHead>
                    </>
                  )}
                  <TableHead>Submitted by</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((q: any, idx: number) => {
                  const isLow = q.total_quote != null && Number(q.total_quote) === lowestTotal;
                  const isShort = q.delivery_days != null && Number(q.delivery_days) === shortestLead;
                  const isLongW = q.warranty_months != null && Number(q.warranty_months) === longestWarranty && longestWarranty > 0;
                  const s = scoreOf(q);
                  const isTop = tab === "score" && idx === 0 && q.total_quote != null;
                  return (
                    <TableRow key={q.id} className={(isLow && tab !== "score") || isTop ? "bg-emerald-50 dark:bg-emerald-950/20" : ""}>
                      <TableCell className="font-medium">
                        {q.vendors?.vendor_name}
                        {q.version > 1 && <Badge variant="outline" className="ml-2">v{q.version}</Badge>}
                      </TableCell>
                      <TableCell><Badge variant="outline">{q.status}</Badge></TableCell>
                      <TableCell>{q.round_number ?? 1}</TableCell>
                      {tab === "commercial" && event?.event_type !== "RFI" && (
                        <>
                          <TableCell className={isLow ? "font-semibold text-emerald-700" : ""}>
                            {q.total_quote != null ? `₹${Number(q.total_quote).toLocaleString()}` : "—"}
                            {isLow && <Badge className="ml-2 bg-emerald-600">Lowest</Badge>}
                          </TableCell>
                          <TableCell className="max-w-[180px] truncate" title={q.payment_terms || ""}>{q.payment_terms || "—"}</TableCell>
                          <TableCell className="max-w-[220px] truncate" title={q.commercial_terms || ""}>{q.commercial_terms || "—"}</TableCell>
                        </>
                      )}
                      {tab === "technical" && (
                        <>
                          <TableCell className={isShort ? "font-semibold text-sky-700" : ""}>
                            {q.delivery_days ?? "—"} {isShort && <Badge className="ml-1 bg-sky-600">Fastest</Badge>}
                          </TableCell>
                          <TableCell className={isLongW ? "font-semibold text-amber-700" : ""}>
                            {q.warranty_months ?? "—"} {isLongW && <Badge className="ml-1 bg-amber-600">Best warranty</Badge>}
                          </TableCell>
                          <TableCell className="max-w-[260px] truncate" title={q.technical_notes || ""}>{q.technical_notes || "—"}</TableCell>
                        </>
                      )}
                      {tab === "score" && event.event_type !== "RFI" && (
                        <>
                          <TableCell>{q.total_quote != null ? `₹${Number(q.total_quote).toLocaleString()}` : "—"}</TableCell>
                          <TableCell>{q.delivery_days ?? "—"}</TableCell>
                          <TableCell>{q.warranty_months ?? "—"}</TableCell>
                          <TableCell className="text-right font-semibold">
                            {s > 0 ? s.toFixed(1) : "—"}
                            {isTop && <Badge className="ml-2 bg-emerald-600">Best</Badge>}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-xs">
                        {q.submitted_by_name || "—"}
                        {q.submitted_at && <div className="text-muted-foreground">{new Date(q.submitted_at).toLocaleString()}</div>}
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        {q.version > 0 && (
                          <Button size="sm" variant="outline" onClick={() => onOpenHistory(q.id, q.vendors?.vendor_name || "")}>
                            <History className="w-3 h-3 mr-1" /> History
                          </Button>
                        )}
                        {event && event.event_type !== "RFI" && (
                          <Button size="sm" onClick={() => award(q.vendor_id, q.id)} disabled={!q.total_quote || (event.sealed_bidding && !reviewUnsealed)}>
                            <Award className="w-3 h-3 mr-1" /> Award
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!sorted.length && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-6 text-muted-foreground">
                      No vendors invited yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* -------------------- Version history -------------------- */
function HistoryDialog({ inviteId, vendor, onOpenChange }: { inviteId: string; vendor: string; onOpenChange: (v: boolean) => void }) {
  const { data } = useQuery({
    queryKey: ["rfq-versions", inviteId],
    queryFn: async () =>
      (await supabase.from("rfq_quote_versions" as any)
        .select("*").eq("rfq_vendor_id", inviteId)
        .order("version", { ascending: false })).data || [],
  });

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Quote history — {vendor}</DialogTitle></DialogHeader>
        {!data?.length && <p className="text-muted-foreground">No previous versions.</p>}
        <div className="space-y-3">
          {((data as any[]) || []).map((v) => (
            <Card key={v.id} className="p-4">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <div className="font-semibold">Version {v.version} · Round {v.round_number || v.snapshot?.round_number || 1}</div>
                  <div className="text-xs text-muted-foreground">
                    {v.submitted_by_name} &lt;{v.submitted_by_email}&gt; · {new Date(v.submitted_at).toLocaleString()}
                  </div>
                </div>
                {v.snapshot?.total_quote != null
                  ? <Badge>₹{Number(v.snapshot.total_quote).toLocaleString()}</Badge>
                  : <Badge variant="outline">Information response</Badge>}
              </div>
              <div className="text-sm grid grid-cols-2 gap-1">
                <div><span className="text-muted-foreground">Delivery:</span> {v.snapshot?.delivery_days ?? "—"} days</div>
                <div><span className="text-muted-foreground">Warranty:</span> {v.snapshot?.warranty_months ?? "—"} months</div>
                <div className="col-span-2"><span className="text-muted-foreground">Terms:</span> {v.snapshot?.payment_terms || "—"}</div>
              </div>
            </Card>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
