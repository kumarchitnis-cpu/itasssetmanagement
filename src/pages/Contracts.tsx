import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatsCard } from "@/components/StatsCard";
import { Plus, FileSignature, CheckCircle2, XCircle, History, RefreshCw, ShieldCheck, AlertTriangle, FileText } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";

const CONTRACT_TYPES = ["NDA", "AMC", "SLA", "MSA", "Support", "Lease", "Subscription", "Other"];
const STATUSES = ["draft", "active", "expired", "terminated", "renewed"];

const daysLeft = (d?: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86400000) : null);

export default function Contracts() {
  const { role } = useUserRole();
  const isPriv = role === "admin" || role === "manager";
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [versionsFor, setVersionsFor] = useState<any | null>(null);
  const [signFor, setSignFor] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const { data: contracts, refetch } = useQuery({
    queryKey: ["contracts"],
    queryFn: async () =>
      (await supabase
        .from("contracts" as any)
        .select("*, vendors(vendor_name), assets(serial_number, make, model, warranty_end_date)")
        .order("end_date", { ascending: true })).data || [],
  });

  const rows = useMemo(() => {
    const list = (contracts as any[]) || [];
    return list.filter((c) => {
      const matchType = typeFilter === "all" || c.contract_type === typeFilter;
      const q = search.trim().toLowerCase();
      const matchQ = !q ||
        [c.contract_number, c.title, c.vendors?.vendor_name].some((v: any) => String(v || "").toLowerCase().includes(q));
      return matchType && matchQ;
    });
  }, [contracts, search, typeFilter]);

  const stats = useMemo(() => {
    const list = (contracts as any[]) || [];
    return {
      total: list.length,
      expiring: list.filter((c) => { const d = daysLeft(c.end_date); return d !== null && d >= 0 && d <= 60; }).length,
      pending: list.filter((c) => c.approval_status === "pending").length,
      renewals: list.filter((c) => c.auto_renew || c.renewal_status === "in_progress").length,
    };
  }, [contracts]);

  const decide = async (c: any, approve: boolean) => {
    const reason = approve ? null : window.prompt("Rejection reason") || "Rejected";
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("contracts" as any).update({
      approval_status: approve ? "approved" : "rejected",
      approved_by: user?.id ?? null,
      approved_at: new Date().toISOString(),
      rejection_reason: reason,
      status: approve ? "active" : c.status,
    }).eq("id", c.id);
    if (error) return toast({ title: "Failed", description: error.message, variant: "destructive" });
    toast({ title: approve ? "Contract approved" : "Contract rejected" });
    refetch();
  };

  const startRenewal = async (c: any) => {
    const months = Number(window.prompt("Renewal term in months", "12") || 12);
    if (!Number.isFinite(months) || months <= 0) return;
    const base = c.end_date ? new Date(c.end_date) : new Date();
    const newStart = new Date(base); newStart.setDate(newStart.getDate() + 1);
    const newEnd = new Date(newStart); newEnd.setMonth(newEnd.getMonth() + months);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const { data, error } = await supabase.from("contracts" as any).insert({
      title: `${c.title} (Renewal)`,
      contract_type: c.contract_type,
      description: c.description,
      vendor_id: c.vendor_id,
      asset_id: c.asset_id,
      amc_contract_id: c.amc_contract_id,
      start_date: iso(newStart),
      end_date: iso(newEnd),
      contract_value: c.contract_value,
      currency: c.currency,
      payment_terms: c.payment_terms,
      auto_renew: c.auto_renew,
      renewal_notice_days: c.renewal_notice_days,
      sla_response_hours: c.sla_response_hours,
      sla_resolution_hours: c.sla_resolution_hours,
      sla_uptime_target: c.sla_uptime_target,
      sla_penalty_terms: c.sla_penalty_terms,
      confidentiality_period_months: c.confidentiality_period_months,
      governing_law: c.governing_law,
      renewed_from_id: c.id,
      status: "draft",
      approval_status: "pending",
      renewal_status: "in_progress",
    }).select("id").single();
    if (error) return toast({ title: "Renewal failed", description: error.message, variant: "destructive" });
    await supabase.from("contracts" as any)
      .update({ renewal_status: "in_progress", renewed_to_id: (data as any).id }).eq("id", c.id);
    toast({ title: "Renewal draft created", description: "Review and submit for approval." });
    refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Contract Management</h1>
          <p className="text-muted-foreground">Central repository for NDAs, AMCs, SLAs and vendor agreements</p>
        </div>
        {isPriv && <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="w-4 h-4 mr-2" /> New Contract</Button>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatsCard title="Total contracts" value={String(stats.total)} icon={FileText} />
        <StatsCard title="Expiring in 60 days" value={String(stats.expiring)} icon={AlertTriangle} />
        <StatsCard title="Pending approval" value={String(stats.pending)} icon={ShieldCheck} />
        <StatsCard title="Renewals tracked" value={String(stats.renewals)} icon={RefreshCw} />
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Input placeholder="Search contract #, title or vendor" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {CONTRACT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Contract #</TableHead><TableHead>Title</TableHead><TableHead>Type</TableHead>
              <TableHead>Vendor</TableHead><TableHead>Period</TableHead><TableHead>Value</TableHead>
              <TableHead>Approval</TableHead><TableHead>Signatures</TableHead><TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.map((c: any) => {
                const d = daysLeft(c.end_date);
                const notice = c.renewal_notice_days ?? 30;
                return (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono text-xs">{c.contract_number}</TableCell>
                    <TableCell className="font-medium">{c.title}</TableCell>
                    <TableCell><Badge variant="outline">{c.contract_type}</Badge></TableCell>
                    <TableCell>{c.vendors?.vendor_name || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {c.start_date || "—"} → {c.end_date || "—"}
                      {d !== null && d >= 0 && d <= notice && <Badge variant="destructive" className="ml-2 text-[10px]">{d}d left</Badge>}
                      {d !== null && d < 0 && <Badge variant="destructive" className="ml-2 text-[10px]">Expired</Badge>}
                    </TableCell>
                    <TableCell>{c.currency || "INR"} {Number(c.contract_value || 0).toLocaleString()}</TableCell>
                    <TableCell>
                      <Badge className={c.approval_status === "approved" ? "bg-emerald-600" : c.approval_status === "rejected" ? "bg-destructive" : ""}
                        variant={c.approval_status === "pending" ? "outline" : "default"}>{c.approval_status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {c.signed_at ? "Internal ✓" : "Internal —"}<br />{c.vendor_signed_at ? "Vendor ✓" : "Vendor —"}
                    </TableCell>
                    <TableCell><Badge variant="outline">{c.status}</Badge></TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => setVersionsFor(c)} title="Version history"><History className="w-4 h-4" /></Button>
                      {isPriv && <Button size="sm" variant="ghost" onClick={() => setSignFor(c)} title="Digital signature"><FileSignature className="w-4 h-4" /></Button>}
                      {isPriv && c.approval_status === "pending" && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => decide(c, true)} title="Approve"><CheckCircle2 className="w-4 h-4 text-emerald-600" /></Button>
                          <Button size="sm" variant="ghost" onClick={() => decide(c, false)} title="Reject"><XCircle className="w-4 h-4 text-destructive" /></Button>
                        </>
                      )}
                      {isPriv && !c.renewed_to_id && (
                        <Button size="sm" variant="ghost" onClick={() => startRenewal(c)} title="Start renewal"><RefreshCw className="w-4 h-4" /></Button>
                      )}
                      {isPriv && <Button size="sm" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}>Edit</Button>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!rows.length && <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">No contracts</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <ContractDialog open={open} onOpenChange={setOpen} row={editing} onSuccess={refetch} />
      <VersionsDialog contract={versionsFor} onClose={() => setVersionsFor(null)} />
      <SignatureDialog contract={signFor} onClose={() => setSignFor(null)} onSuccess={refetch} />
    </div>
  );
}

function ContractDialog({ open, onOpenChange, row, onSuccess }: { open: boolean; onOpenChange: (v: boolean) => void; row: any; onSuccess: () => void }) {
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [changeSummary, setChangeSummary] = useState("");

  const { data: vendors } = useQuery({
    queryKey: ["contract-vendors"],
    queryFn: async () => (await supabase.from("vendors").select("id, vendor_name").order("vendor_name")).data || [],
  });
  const { data: assets } = useQuery({
    queryKey: ["contract-assets"],
    queryFn: async () => (await supabase.from("assets").select("id, serial_number, make, model, warranty_end_date").order("serial_number").limit(500)).data || [],
  });
  const { data: amcs } = useQuery({
    queryKey: ["contract-amcs"],
    queryFn: async () => (await supabase.from("amc_contracts" as any).select("id, contract_number, title").order("contract_number")).data || [],
  });

  useMemo(() => {
    if (open) {
      setForm(row ? { ...row } : {
        contract_type: "NDA", status: "draft", currency: "INR", auto_renew: false,
        renewal_notice_days: 30, approval_status: "pending", nda_signed: false,
      });
      setChangeSummary("");
    }
  }, [open, row]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title?.trim()) return toast({ title: "Title is required", variant: "destructive" });
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      return toast({ title: "End date must be after start date", variant: "destructive" });
    }
    setSaving(true);
    const payload: any = {
      title: form.title, contract_type: form.contract_type, description: form.description || null,
      vendor_id: form.vendor_id || null, asset_id: form.asset_id || null, amc_contract_id: form.amc_contract_id || null,
      warranty_end_date: form.warranty_end_date || null,
      start_date: form.start_date || null, end_date: form.end_date || null,
      contract_value: Number(form.contract_value || 0), currency: form.currency || "INR",
      payment_terms: form.payment_terms || null, status: form.status || "draft",
      auto_renew: !!form.auto_renew, renewal_notice_days: Number(form.renewal_notice_days || 30),
      sla_response_hours: form.sla_response_hours ? Number(form.sla_response_hours) : null,
      sla_resolution_hours: form.sla_resolution_hours ? Number(form.sla_resolution_hours) : null,
      sla_uptime_target: form.sla_uptime_target ? Number(form.sla_uptime_target) : null,
      sla_penalty_terms: form.sla_penalty_terms || null,
      nda_signed: !!form.nda_signed,
      confidentiality_period_months: form.confidentiality_period_months ? Number(form.confidentiality_period_months) : null,
      governing_law: form.governing_law || null,
      notes: changeSummary || form.notes || null,
    };
    let error;
    if (row?.id) {
      payload.version = Number(row.version || 1) + 1;
      ({ error } = await supabase.from("contracts" as any).update(payload).eq("id", row.id));
    } else {
      ({ error } = await supabase.from("contracts" as any).insert(payload));
    }
    setSaving(false);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: row?.id ? "Contract updated (new version)" : "Contract created" });
    onOpenChange(false);
    onSuccess();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{row?.id ? `Edit ${row.contract_number}` : "New Contract"}</DialogTitle>
          <DialogDescription>Capture agreement terms, SLA commitments, NDA details and renewal rules.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="details">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="sla">SLA</TabsTrigger>
            <TabsTrigger value="nda">NDA</TabsTrigger>
            <TabsTrigger value="renewal">Renewal</TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="space-y-3 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><Label>Title *</Label><Input value={form.title || ""} onChange={(e) => set("title", e.target.value)} /></div>
              <div>
                <Label>Contract type</Label>
                <Select value={form.contract_type || "NDA"} onValueChange={(v) => set("contract_type", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CONTRACT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status || "draft"} onValueChange={(v) => set("status", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>Vendor</Label>
                <Select value={form.vendor_id || "none"} onValueChange={(v) => set("vendor_id", v === "none" ? null : v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— None —</SelectItem>
                    {(vendors || []).map((v: any) => <SelectItem key={v.id} value={v.id}>{v.vendor_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Linked AMC contract</Label>
                <Select value={form.amc_contract_id || "none"} onValueChange={(v) => set("amc_contract_id", v === "none" ? null : v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— None —</SelectItem>
                    {(amcs as any[] || []).map((a: any) => <SelectItem key={a.id} value={a.id}>{a.contract_number} — {a.title}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <Label>Linked asset (warranty linkage)</Label>
                <Select
                  value={form.asset_id || "none"}
                  onValueChange={(v) => {
                    const asset = (assets as any[] || []).find((a: any) => a.id === v);
                    set("asset_id", v === "none" ? null : v);
                    if (asset?.warranty_end_date) set("warranty_end_date", asset.warranty_end_date);
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— None —</SelectItem>
                    {(assets as any[] || []).map((a: any) => (
                      <SelectItem key={a.id} value={a.id}>{a.serial_number} — {a.make} {a.model}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Warranty end date</Label><Input type="date" value={form.warranty_end_date || ""} onChange={(e) => set("warranty_end_date", e.target.value)} /></div>
              <div><Label>Payment terms</Label><Input value={form.payment_terms || ""} onChange={(e) => set("payment_terms", e.target.value)} placeholder="Net 30" /></div>
              <div><Label>Start date</Label><Input type="date" value={form.start_date || ""} onChange={(e) => set("start_date", e.target.value)} /></div>
              <div><Label>End date</Label><Input type="date" value={form.end_date || ""} onChange={(e) => set("end_date", e.target.value)} /></div>
              <div><Label>Contract value</Label><Input type="number" value={form.contract_value ?? ""} onChange={(e) => set("contract_value", e.target.value)} /></div>
              <div><Label>Currency</Label><Input value={form.currency || "INR"} onChange={(e) => set("currency", e.target.value)} /></div>
              <div className="col-span-2"><Label>Description</Label><Textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} /></div>
            </div>
          </TabsContent>

          <TabsContent value="sla" className="space-y-3 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Response time (hours)</Label><Input type="number" value={form.sla_response_hours ?? ""} onChange={(e) => set("sla_response_hours", e.target.value)} /></div>
              <div><Label>Resolution time (hours)</Label><Input type="number" value={form.sla_resolution_hours ?? ""} onChange={(e) => set("sla_resolution_hours", e.target.value)} /></div>
              <div><Label>Uptime target (%)</Label><Input type="number" step="0.01" value={form.sla_uptime_target ?? ""} onChange={(e) => set("sla_uptime_target", e.target.value)} /></div>
              <div className="col-span-2"><Label>Penalty terms</Label><Textarea value={form.sla_penalty_terms || ""} onChange={(e) => set("sla_penalty_terms", e.target.value)} /></div>
            </div>
          </TabsContent>

          <TabsContent value="nda" className="space-y-3 pt-3">
            <div className="flex items-center gap-2">
              <Switch checked={!!form.nda_signed} onCheckedChange={(v) => set("nda_signed", v)} />
              <Label>NDA signed</Label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Confidentiality period (months)</Label><Input type="number" value={form.confidentiality_period_months ?? ""} onChange={(e) => set("confidentiality_period_months", e.target.value)} /></div>
              <div><Label>Governing law</Label><Input value={form.governing_law || ""} onChange={(e) => set("governing_law", e.target.value)} placeholder="India / Karnataka" /></div>
            </div>
          </TabsContent>

          <TabsContent value="renewal" className="space-y-3 pt-3">
            <div className="flex items-center gap-2">
              <Switch checked={!!form.auto_renew} onCheckedChange={(v) => set("auto_renew", v)} />
              <Label>Auto renew at end of term</Label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Renewal notice (days before expiry)</Label><Input type="number" value={form.renewal_notice_days ?? 30} onChange={(e) => set("renewal_notice_days", e.target.value)} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Expiry and renewal reminders are sent automatically to admins/managers based on the notice period.</p>
          </TabsContent>
        </Tabs>

        {row?.id && (
          <div><Label>Change summary (recorded in version history)</Label>
            <Input value={changeSummary} onChange={(e) => setChangeSummary(e.target.value)} placeholder="e.g. Extended term by 6 months" /></div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VersionsDialog({ contract, onClose }: { contract: any; onClose: () => void }) {
  const { data: versions } = useQuery({
    queryKey: ["contract-versions", contract?.id],
    enabled: !!contract?.id,
    queryFn: async () =>
      (await supabase.from("contract_versions" as any).select("*").eq("contract_id", contract.id).order("version", { ascending: false })).data || [],
  });
  return (
    <Dialog open={!!contract} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Version history — {contract?.contract_number}</DialogTitle></DialogHeader>
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {(versions as any[] || []).map((v: any) => (
            <div key={v.id} className="border rounded p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">v{v.version}</span>
                <span className="text-xs text-muted-foreground">{new Date(v.created_at).toLocaleString()}</span>
              </div>
              <p className="text-sm text-muted-foreground mt-1">{v.change_summary || "—"}</p>
              <p className="text-xs mt-1">
                Term: {v.snapshot?.start_date || "—"} → {v.snapshot?.end_date || "—"} · Value: {v.snapshot?.currency || "INR"} {Number(v.snapshot?.contract_value || 0).toLocaleString()}
              </p>
            </div>
          ))}
          {!versions?.length && <p className="text-muted-foreground text-center py-6">No versions recorded</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SignatureDialog({ contract, onClose, onSuccess }: { contract: any; onClose: () => void; onSuccess: () => void }) {
  const [internalName, setInternalName] = useState("");
  const [internalTitle, setInternalTitle] = useState("");
  const [vendorName, setVendorName] = useState("");

  useMemo(() => {
    if (contract) {
      setInternalName(contract.signed_by_name || "");
      setInternalTitle(contract.signed_by_title || "");
      setVendorName(contract.vendor_signatory_name || "");
    }
  }, [contract]);

  const sign = async (who: "internal" | "vendor") => {
    const name = who === "internal" ? internalName : vendorName;
    if (!name.trim()) return toast({ title: "Signatory name required", variant: "destructive" });
    const stamp = `${name.trim()}|${new Date().toISOString()}`;
    const patch = who === "internal"
      ? { signed_by_name: name.trim(), signed_by_title: internalTitle || null, signature_data: stamp, signed_at: new Date().toISOString() }
      : { vendor_signatory_name: name.trim(), vendor_signature_data: stamp, vendor_signed_at: new Date().toISOString() };
    const { error } = await supabase.from("contracts" as any).update(patch).eq("id", contract.id);
    if (error) return toast({ title: "Signing failed", description: error.message, variant: "destructive" });
    toast({ title: "Signature recorded" });
    onSuccess();
    onClose();
  };

  return (
    <Dialog open={!!contract} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Digital signatures — {contract?.contract_number}</DialogTitle>
          <DialogDescription>Record signatory details; each signature is timestamped and stored with the contract.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="border rounded p-3 space-y-2">
            <div className="font-medium text-sm">Internal signatory {contract?.signed_at && <Badge className="ml-2 bg-emerald-600">Signed</Badge>}</div>
            <Input placeholder="Full name" value={internalName} onChange={(e) => setInternalName(e.target.value)} />
            <Input placeholder="Designation" value={internalTitle} onChange={(e) => setInternalTitle(e.target.value)} />
            {contract?.signed_at && <p className="text-xs text-muted-foreground">Signed {new Date(contract.signed_at).toLocaleString()}</p>}
            <Button size="sm" onClick={() => sign("internal")}><FileSignature className="w-4 h-4 mr-1" /> Sign</Button>
          </div>
          <div className="border rounded p-3 space-y-2">
            <div className="font-medium text-sm">Vendor signatory {contract?.vendor_signed_at && <Badge className="ml-2 bg-emerald-600">Signed</Badge>}</div>
            <Input placeholder="Full name" value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
            {contract?.vendor_signed_at && <p className="text-xs text-muted-foreground">Signed {new Date(contract.vendor_signed_at).toLocaleString()}</p>}
            <Button size="sm" variant="outline" onClick={() => sign("vendor")}><FileSignature className="w-4 h-4 mr-1" /> Record vendor signature</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
