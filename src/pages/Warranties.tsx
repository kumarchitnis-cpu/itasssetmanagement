import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { appUrl } from "@/lib/appUrl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";
import { differenceInDays, format } from "date-fns";
import {
  BellRing, Copy, LifeBuoy, Plus, RefreshCw, ShieldCheck, Wrench, XCircle,
} from "lucide-react";

type Row = Record<string, any>;

const statusTone: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-800",
  expiring: "bg-amber-100 text-amber-800",
  expired: "bg-destructive/15 text-destructive",
  void: "bg-muted text-muted-foreground",
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-blue-100 text-blue-800",
  in_progress: "bg-amber-100 text-amber-800",
  awaiting_parts: "bg-amber-100 text-amber-800",
  resolved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-destructive/15 text-destructive",
  closed: "bg-muted text-muted-foreground",
};

const daysLeft = (end?: string | null) =>
  end ? differenceInDays(new Date(end), new Date()) : null;

export default function Warranties() {
  const qc = useQueryClient();
  const { role } = useUserRole();
  const isMgr = role === "admin" || role === "manager";

  const [warrantyOpen, setWarrantyOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [wForm, setWForm] = useState<Row>({});
  const [cForm, setCForm] = useState<Row>({});
  const [sForm, setSForm] = useState<Row>({});

  const { data: warranties = [] } = useQuery({
    queryKey: ["warranties"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("warranties" as any)
        .select("*")
        .order("end_date", { ascending: true });
      if (error) throw error;
      return (data || []) as Row[];
    },
  });

  const { data: claims = [] } = useQuery({
    queryKey: ["warranty-claims"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("warranty_claims" as any)
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as Row[];
    },
  });

  const { data: history = [] } = useQuery({
    queryKey: ["warranty-service-history"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("warranty_service_history" as any)
        .select("*")
        .order("service_date", { ascending: false });
      if (error) throw error;
      return (data || []) as Row[];
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["warranty-portal-invites"],
    enabled: isMgr,
    queryFn: async () => {
      const { data } = await supabase
        .from("warranty_portal_invites" as any)
        .select("*")
        .order("created_at", { ascending: false });
      return (data || []) as Row[];
    },
  });

  const { data: assets = [] } = useQuery({
    queryKey: ["warranty-assets"],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("id, make, model, serial_number")
        .order("created_at", { ascending: false })
        .limit(500);
      return (data || []) as Row[];
    },
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ["warranty-vendors"],
    queryFn: async () => {
      const { data } = await supabase.from("vendors").select("id, vendor_name, contact_email").order("vendor_name");
      return (data || []) as Row[];
    },
  });

  const { data: amcs = [] } = useQuery({
    queryKey: ["warranty-amcs"],
    queryFn: async () => {
      const { data } = await supabase
        .from("amc_contracts" as any)
        .select("id, contract_number, title, end_date")
        .order("end_date", { ascending: false });
      return (data || []) as Row[];
    },
  });

  const assetLabel = (id?: string | null) => {
    const a = assets.find((x) => x.id === id);
    return a ? `${a.make || ""} ${a.model || ""} · ${a.serial_number || "no serial"}`.trim() : "—";
  };
  const vendorName = (id?: string | null) => vendors.find((v) => v.id === id)?.vendor_name || "—";

  const stats = useMemo(() => {
    const s = { total: warranties.length, active: 0, expiring: 0, expired: 0, extended: 0, amcLinked: 0 };
    warranties.forEach((w) => {
      if (w.status === "active") s.active++;
      if (w.status === "expiring") s.expiring++;
      if (w.status === "expired") s.expired++;
      if (w.warranty_type === "extended") s.extended++;
      if (w.amc_contract_id) s.amcLinked++;
    });
    return s;
  }, [warranties]);

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["warranties"] });
    qc.invalidateQueries({ queryKey: ["warranty-claims"] });
    qc.invalidateQueries({ queryKey: ["warranty-service-history"] });
    qc.invalidateQueries({ queryKey: ["warranty-portal-invites"] });
  };

  const runAlerts = async () => {
    const { data, error } = await supabase.functions.invoke("warranty-alerts");
    if (error) return toast({ title: "Alert run failed", description: error.message, variant: "destructive" });
    toast({ title: "Warranty alerts processed", description: `${(data as any)?.alerts ?? 0} notification(s) sent.` });
    refreshAll();
  };

  /* ---------------- Warranty registration ---------------- */
  const openWarranty = (row?: Row) => {
    setEditing(row || null);
    setWForm(
      row || {
        warranty_type: "extended",
        status: "active",
        alert_days: 30,
        currency: "INR",
        source: "manual",
      },
    );
    setWarrantyOpen(true);
  };

  const saveWarranty = async () => {
    if (!wForm.asset_id) return toast({ title: "Select the covered asset", variant: "destructive" });
    if (!wForm.end_date) return toast({ title: "Coverage end date is required", variant: "destructive" });
    setSaving(true);
    const asset = assets.find((a) => a.id === wForm.asset_id);
    const payload = {
      asset_id: wForm.asset_id,
      serial_number: asset?.serial_number ?? null,
      make: asset?.make ?? null,
      model: asset?.model ?? null,
      vendor_id: wForm.vendor_id || null,
      amc_contract_id: wForm.amc_contract_id || null,
      warranty_type: wForm.warranty_type || "extended",
      provider: wForm.provider || null,
      policy_number: wForm.policy_number || null,
      coverage_level: wForm.coverage_level || null,
      support_level: wForm.support_level || null,
      start_date: wForm.start_date || null,
      end_date: wForm.end_date,
      cost: Number(wForm.cost || 0),
      currency: wForm.currency || "INR",
      alert_days: Number(wForm.alert_days || 30),
      notes: wForm.notes || null,
      source: editing ? wForm.source : "manual",
    };
    const { error } = editing
      ? await supabase.from("warranties" as any).update(payload).eq("id", editing.id)
      : await supabase.from("warranties" as any).insert(payload);
    setSaving(false);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: editing ? "Warranty updated" : "Warranty registered" });
    setWarrantyOpen(false);
    refreshAll();
  };

  /* ---------------- Claims ---------------- */
  const openClaim = (row?: Row) => {
    setEditing(row || null);
    setCForm(row || { claim_type: "repair", priority: "medium", status: "draft" });
    setClaimOpen(true);
  };

  const saveClaim = async () => {
    if (!cForm.asset_id) return toast({ title: "Select the asset for this claim", variant: "destructive" });
    setSaving(true);
    const payload = {
      warranty_id: cForm.warranty_id || null,
      asset_id: cForm.asset_id,
      vendor_id: cForm.vendor_id || null,
      claim_type: cForm.claim_type || "repair",
      priority: cForm.priority || "medium",
      issue_description: cForm.issue_description || null,
      status: cForm.status || "draft",
      vendor_reference: cForm.vendor_reference || null,
      resolution: cForm.resolution || null,
      replacement_serial: cForm.replacement_serial || null,
      cost_covered: Number(cForm.cost_covered || 0),
      cost_borne: Number(cForm.cost_borne || 0),
      resolved_at: cForm.status === "resolved" ? new Date().toISOString() : cForm.resolved_at || null,
    };
    const { error } = editing
      ? await supabase.from("warranty_claims" as any).update(payload).eq("id", editing.id)
      : await supabase.from("warranty_claims" as any).insert(payload);
    setSaving(false);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: editing ? "Claim updated" : "Claim raised" });
    setClaimOpen(false);
    refreshAll();
  };

  const shareClaim = async (claim: Row) => {
    const vendorEmail = vendors.find((v) => v.id === claim.vendor_id)?.contact_email || null;
    const { data, error } = await supabase
      .from("warranty_portal_invites" as any)
      .insert({ claim_id: claim.id, vendor_id: claim.vendor_id || null, vendor_email: vendorEmail })
      .select("token")
      .single();
    if (error) return toast({ title: "Could not create portal link", description: error.message, variant: "destructive" });
    const url = appUrl(`/warranty-portal/${(data as any).token}`);
    await navigator.clipboard.writeText(url).catch(() => undefined);
    toast({ title: "Vendor portal link copied", description: url });
    qc.invalidateQueries({ queryKey: ["warranty-portal-invites"] });
  };

  const revokeInvite = async (invite: Row) => {
    const { error } = await supabase
      .from("warranty_portal_invites" as any)
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", invite.id);
    if (error) return toast({ title: "Revoke failed", description: error.message, variant: "destructive" });
    toast({ title: "Portal link revoked" });
    qc.invalidateQueries({ queryKey: ["warranty-portal-invites"] });
  };

  /* ---------------- Service history ---------------- */
  const openService = (claim?: Row) => {
    setSForm({
      service_date: new Date().toISOString().slice(0, 10),
      service_type: "repair",
      covered_under_warranty: true,
      claim_id: claim?.id || "",
      asset_id: claim?.asset_id || "",
      warranty_id: claim?.warranty_id || "",
      vendor_id: claim?.vendor_id || "",
    });
    setServiceOpen(true);
  };

  const saveService = async () => {
    if (!sForm.asset_id) return toast({ title: "Select the serviced asset", variant: "destructive" });
    setSaving(true);
    const { error } = await supabase.from("warranty_service_history" as any).insert({
      claim_id: sForm.claim_id || null,
      asset_id: sForm.asset_id,
      warranty_id: sForm.warranty_id || null,
      vendor_id: sForm.vendor_id || null,
      service_date: sForm.service_date,
      service_type: sForm.service_type || "repair",
      engineer_name: sForm.engineer_name || null,
      description: sForm.description || null,
      parts_replaced: sForm.parts_replaced || null,
      downtime_hours: Number(sForm.downtime_hours || 0),
      cost: Number(sForm.cost || 0),
      covered_under_warranty: sForm.covered_under_warranty !== false,
      next_service_due: sForm.next_service_due || null,
      source: "internal",
    });
    setSaving(false);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Service entry recorded" });
    setServiceOpen(false);
    refreshAll();
  };

  const sel = "w-full border rounded h-10 px-2 bg-background text-sm";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6" /> Warranty Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Auto registration, expiry alerts, extended warranties, AMC linkage, vendor portal, claims and service history.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isMgr && (
            <Button size="sm" variant="outline" onClick={runAlerts}>
              <BellRing className="w-4 h-4 mr-1" /> Run expiry alerts
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={refreshAll}>
            <RefreshCw className="w-4 h-4 mr-1" /> Refresh
          </Button>
          {isMgr && (
            <Button size="sm" onClick={() => openWarranty()}>
              <Plus className="w-4 h-4 mr-1" /> Extended warranty
            </Button>
          )}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Registered", value: stats.total },
          { label: "Active", value: stats.active },
          { label: "Expiring soon", value: stats.expiring },
          { label: "Expired", value: stats.expired },
          { label: "AMC linked", value: stats.amcLinked },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs text-muted-foreground">{k.label}</p>
            <p className="text-2xl font-semibold">{k.value}</p>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="registrations">
        <TabsList>
          <TabsTrigger value="registrations">Registrations</TabsTrigger>
          <TabsTrigger value="claims">Claims</TabsTrigger>
          <TabsTrigger value="service">Service history</TabsTrigger>
          {isMgr && <TabsTrigger value="portal">Vendor portal</TabsTrigger>}
        </TabsList>

        <TabsContent value="registrations">
          <Card className="p-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Coverage</TableHead>
                  <TableHead>Ends</TableHead>
                  <TableHead>Days left</TableHead>
                  <TableHead>AMC</TableHead>
                  <TableHead>Status</TableHead>
                  {isMgr && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {warranties.length === 0 && (
                  <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    No warranties registered yet. Assets with warranty dates register automatically.
                  </TableCell></TableRow>
                )}
                {warranties.map((w) => {
                  const d = daysLeft(w.end_date);
                  const amc = amcs.find((a) => a.id === w.amc_contract_id);
                  return (
                    <TableRow key={w.id}>
                      <TableCell className="text-sm">
                        {`${w.make || ""} ${w.model || ""}`.trim() || assetLabel(w.asset_id)}
                        <div className="text-xs text-muted-foreground">{w.serial_number || "—"}</div>
                      </TableCell>
                      <TableCell className="capitalize text-sm">{w.warranty_type}</TableCell>
                      <TableCell className="text-sm">{w.provider || vendorName(w.vendor_id)}</TableCell>
                      <TableCell className="text-sm">{w.coverage_level || w.support_level || "—"}</TableCell>
                      <TableCell className="text-sm">{w.end_date ? format(new Date(w.end_date), "dd MMM yyyy") : "—"}</TableCell>
                      <TableCell className="text-sm">{d == null ? "—" : d < 0 ? `${Math.abs(d)}d ago` : `${d}d`}</TableCell>
                      <TableCell className="text-xs">{amc ? amc.contract_number : "—"}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={`capitalize ${statusTone[w.status] || ""}`}>{w.status}</Badge>
                        {w.source === "auto" && <div className="text-[11px] text-muted-foreground">auto-registered</div>}
                      </TableCell>
                      {isMgr && (
                        <TableCell className="text-right whitespace-nowrap space-x-1">
                          <Button size="sm" variant="outline" onClick={() => openWarranty(w)}>Edit</Button>
                          <Button size="sm" variant="outline" onClick={() => { openClaim(); setCForm({ claim_type: "repair", priority: "medium", status: "draft", asset_id: w.asset_id, warranty_id: w.id, vendor_id: w.vendor_id }); }}>
                            <LifeBuoy className="w-4 h-4 mr-1" /> Claim
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="claims">
          <Card className="p-4 space-y-3 overflow-x-auto">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => openClaim()}><Plus className="w-4 h-4 mr-1" /> New claim</Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Claim</TableHead>
                  <TableHead>Asset</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Reported</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {claims.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No warranty claims yet.</TableCell></TableRow>
                )}
                {claims.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="text-sm font-medium">{c.claim_number}
                      <div className="text-xs text-muted-foreground capitalize">{c.priority} priority</div>
                    </TableCell>
                    <TableCell className="text-sm">{assetLabel(c.asset_id)}</TableCell>
                    <TableCell className="text-sm capitalize">{c.claim_type}</TableCell>
                    <TableCell className="text-sm">{vendorName(c.vendor_id)}</TableCell>
                    <TableCell className="text-sm">{c.reported_at ? format(new Date(c.reported_at), "dd MMM yyyy") : "—"}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={`capitalize ${statusTone[c.status] || ""}`}>{String(c.status).replace(/_/g, " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap space-x-1">
                      <Button size="sm" variant="outline" onClick={() => openClaim(c)}>Edit</Button>
                      <Button size="sm" variant="outline" onClick={() => openService(c)}>
                        <Wrench className="w-4 h-4 mr-1" /> Service
                      </Button>
                      {isMgr && (
                        <Button size="sm" variant="outline" onClick={() => shareClaim(c)}>
                          <Copy className="w-4 h-4 mr-1" /> Vendor link
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="service">
          <Card className="p-4 space-y-3 overflow-x-auto">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => openService()}><Plus className="w-4 h-4 mr-1" /> Add service entry</Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Asset</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Engineer / vendor</TableHead>
                  <TableHead>Work done</TableHead>
                  <TableHead>Downtime</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Covered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="text-center py-8 text-muted-foreground">No service history recorded yet.</TableCell></TableRow>
                )}
                {history.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="text-sm">{format(new Date(h.service_date), "dd MMM yyyy")}</TableCell>
                    <TableCell className="text-sm">{assetLabel(h.asset_id)}</TableCell>
                    <TableCell className="text-sm capitalize">{h.service_type}</TableCell>
                    <TableCell className="text-sm">
                      {h.engineer_name || "—"}
                      <div className="text-xs text-muted-foreground">{vendorName(h.vendor_id)}{h.source === "vendor_portal" ? " · via portal" : ""}</div>
                    </TableCell>
                    <TableCell className="text-sm max-w-[260px]">
                      {h.description || "—"}
                      {h.parts_replaced && <div className="text-xs text-muted-foreground">Parts: {h.parts_replaced}</div>}
                    </TableCell>
                    <TableCell className="text-sm">{Number(h.downtime_hours || 0)}h</TableCell>
                    <TableCell className="text-sm">{Number(h.cost || 0).toLocaleString()}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={h.covered_under_warranty ? statusTone.active : statusTone.expired}>
                        {h.covered_under_warranty ? "In warranty" : "Chargeable"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {isMgr && (
          <TabsContent value="portal">
            <Card className="p-4 overflow-x-auto">
              <p className="text-sm text-muted-foreground mb-3">
                Share a claim with the vendor using an expiring link. Vendors can update claim status and log service visits without an account.
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Claim</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>State</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invites.length === 0 && (
                    <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground">No vendor portal links issued yet.</TableCell></TableRow>
                  )}
                  {invites.map((iv) => {
                    const claim = claims.find((c) => c.id === iv.claim_id);
                    const expired = new Date(iv.expires_at).getTime() < Date.now();
                    const state = iv.revoked_at ? "revoked" : expired ? "expired" : iv.used_at ? "used" : "active";
                    return (
                      <TableRow key={iv.id}>
                        <TableCell className="text-sm">{claim?.claim_number || "—"}</TableCell>
                        <TableCell className="text-sm">{vendorName(iv.vendor_id)}<div className="text-xs text-muted-foreground">{iv.vendor_email || "—"}</div></TableCell>
                        <TableCell className="text-sm">{format(new Date(iv.expires_at), "dd MMM yyyy")}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className={`capitalize ${state === "active" ? statusTone.active : state === "used" ? statusTone.submitted : statusTone.expired}`}>{state}</Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap space-x-1">
                          <Button
                            size="sm" variant="outline"
                            onClick={() => {
                              const url = appUrl(`/warranty-portal/${iv.token}`);
                              navigator.clipboard.writeText(url).catch(() => undefined);
                              toast({ title: "Link copied", description: url });
                            }}
                          >
                            <Copy className="w-4 h-4 mr-1" /> Copy
                          </Button>
                          {!iv.revoked_at && (
                            <Button size="sm" variant="destructive" onClick={() => revokeInvite(iv)}>
                              <XCircle className="w-4 h-4 mr-1" /> Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Warranty dialog */}
      <Dialog open={warrantyOpen} onOpenChange={setWarrantyOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Edit warranty" : "Register extended warranty"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Asset *</Label>
              <select className={sel} value={wForm.asset_id || ""} onChange={(e) => setWForm({ ...wForm, asset_id: e.target.value })}>
                <option value="">Select asset</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.make} {a.model} · {a.serial_number}</option>)}
              </select>
            </div>
            <div>
              <Label>Warranty type</Label>
              <select className={sel} value={wForm.warranty_type || "extended"} onChange={(e) => setWForm({ ...wForm, warranty_type: e.target.value })}>
                <option value="standard">Standard (OEM)</option>
                <option value="extended">Extended</option>
                <option value="amc">AMC-backed</option>
              </select>
            </div>
            <div>
              <Label>Provider</Label>
              <Input value={wForm.provider || ""} onChange={(e) => setWForm({ ...wForm, provider: e.target.value })} placeholder="Dell, HP, Lenovo…" />
            </div>
            <div>
              <Label>Vendor</Label>
              <select className={sel} value={wForm.vendor_id || ""} onChange={(e) => setWForm({ ...wForm, vendor_id: e.target.value })}>
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}
              </select>
            </div>
            <div>
              <Label>Linked AMC contract</Label>
              <select className={sel} value={wForm.amc_contract_id || ""} onChange={(e) => setWForm({ ...wForm, amc_contract_id: e.target.value })}>
                <option value="">None</option>
                {amcs.map((a) => <option key={a.id} value={a.id}>{a.contract_number} · {a.title}</option>)}
              </select>
            </div>
            <div><Label>Policy number</Label><Input value={wForm.policy_number || ""} onChange={(e) => setWForm({ ...wForm, policy_number: e.target.value })} /></div>
            <div><Label>Coverage level</Label><Input value={wForm.coverage_level || ""} onChange={(e) => setWForm({ ...wForm, coverage_level: e.target.value })} placeholder="Next business day onsite" /></div>
            <div><Label>Start date</Label><Input type="date" value={wForm.start_date || ""} onChange={(e) => setWForm({ ...wForm, start_date: e.target.value })} /></div>
            <div><Label>End date *</Label><Input type="date" value={wForm.end_date || ""} onChange={(e) => setWForm({ ...wForm, end_date: e.target.value })} /></div>
            <div><Label>Cost</Label><Input type="number" min={0} value={wForm.cost ?? ""} onChange={(e) => setWForm({ ...wForm, cost: e.target.value })} /></div>
            <div><Label>Alert lead days</Label><Input type="number" min={0} value={wForm.alert_days ?? 30} onChange={(e) => setWForm({ ...wForm, alert_days: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Notes</Label><Textarea rows={2} value={wForm.notes || ""} onChange={(e) => setWForm({ ...wForm, notes: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWarrantyOpen(false)}>Cancel</Button>
            <Button onClick={saveWarranty} disabled={saving}>{saving ? "Saving…" : "Save warranty"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Claim dialog */}
      <Dialog open={claimOpen} onOpenChange={setClaimOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? `Claim ${editing.claim_number}` : "Raise warranty claim"}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Asset *</Label>
              <select className={sel} value={cForm.asset_id || ""} onChange={(e) => {
                const w = warranties.find((x) => x.asset_id === e.target.value);
                setCForm({ ...cForm, asset_id: e.target.value, warranty_id: w?.id || "" });
              }}>
                <option value="">Select asset</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.make} {a.model} · {a.serial_number}</option>)}
              </select>
            </div>
            <div>
              <Label>Warranty</Label>
              <select className={sel} value={cForm.warranty_id || ""} onChange={(e) => setCForm({ ...cForm, warranty_id: e.target.value })}>
                <option value="">Not linked</option>
                {warranties.filter((w) => !cForm.asset_id || w.asset_id === cForm.asset_id).map((w) => (
                  <option key={w.id} value={w.id}>{w.warranty_type} · ends {w.end_date}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Vendor</Label>
              <select className={sel} value={cForm.vendor_id || ""} onChange={(e) => setCForm({ ...cForm, vendor_id: e.target.value })}>
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}
              </select>
            </div>
            <div>
              <Label>Claim type</Label>
              <select className={sel} value={cForm.claim_type || "repair"} onChange={(e) => setCForm({ ...cForm, claim_type: e.target.value })}>
                <option value="repair">Repair</option>
                <option value="replacement">Replacement</option>
                <option value="onsite">Onsite support</option>
                <option value="parts">Spare parts</option>
              </select>
            </div>
            <div>
              <Label>Priority</Label>
              <select className={sel} value={cForm.priority || "medium"} onChange={(e) => setCForm({ ...cForm, priority: e.target.value })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <Label>Status</Label>
              <select className={sel} value={cForm.status || "draft"} onChange={(e) => setCForm({ ...cForm, status: e.target.value })}>
                {["draft", "submitted", "in_progress", "awaiting_parts", "resolved", "rejected", "closed"].map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                ))}
              </select>
            </div>
            <div><Label>Vendor reference</Label><Input value={cForm.vendor_reference || ""} onChange={(e) => setCForm({ ...cForm, vendor_reference: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Issue description</Label><Textarea rows={3} value={cForm.issue_description || ""} onChange={(e) => setCForm({ ...cForm, issue_description: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label>Resolution</Label><Textarea rows={2} value={cForm.resolution || ""} onChange={(e) => setCForm({ ...cForm, resolution: e.target.value })} /></div>
            <div><Label>Replacement serial</Label><Input value={cForm.replacement_serial || ""} onChange={(e) => setCForm({ ...cForm, replacement_serial: e.target.value })} /></div>
            <div><Label>Cost covered</Label><Input type="number" min={0} value={cForm.cost_covered ?? ""} onChange={(e) => setCForm({ ...cForm, cost_covered: e.target.value })} /></div>
            <div><Label>Out-of-pocket cost</Label><Input type="number" min={0} value={cForm.cost_borne ?? ""} onChange={(e) => setCForm({ ...cForm, cost_borne: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClaimOpen(false)}>Cancel</Button>
            <Button onClick={saveClaim} disabled={saving}>{saving ? "Saving…" : "Save claim"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Service history dialog */}
      <Dialog open={serviceOpen} onOpenChange={setServiceOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Record service visit</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Asset *</Label>
              <select className={sel} value={sForm.asset_id || ""} onChange={(e) => setSForm({ ...sForm, asset_id: e.target.value })}>
                <option value="">Select asset</option>
                {assets.map((a) => <option key={a.id} value={a.id}>{a.make} {a.model} · {a.serial_number}</option>)}
              </select>
            </div>
            <div><Label>Service date</Label><Input type="date" value={sForm.service_date || ""} onChange={(e) => setSForm({ ...sForm, service_date: e.target.value })} /></div>
            <div>
              <Label>Service type</Label>
              <select className={sel} value={sForm.service_type || "repair"} onChange={(e) => setSForm({ ...sForm, service_type: e.target.value })}>
                <option value="repair">Repair</option>
                <option value="preventive">Preventive</option>
                <option value="replacement">Replacement</option>
                <option value="inspection">Inspection</option>
              </select>
            </div>
            <div><Label>Engineer name</Label><Input value={sForm.engineer_name || ""} onChange={(e) => setSForm({ ...sForm, engineer_name: e.target.value })} /></div>
            <div>
              <Label>Vendor</Label>
              <select className={sel} value={sForm.vendor_id || ""} onChange={(e) => setSForm({ ...sForm, vendor_id: e.target.value })}>
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2"><Label>Work done</Label><Textarea rows={3} value={sForm.description || ""} onChange={(e) => setSForm({ ...sForm, description: e.target.value })} /></div>
            <div><Label>Parts replaced</Label><Input value={sForm.parts_replaced || ""} onChange={(e) => setSForm({ ...sForm, parts_replaced: e.target.value })} /></div>
            <div><Label>Downtime (hours)</Label><Input type="number" min={0} value={sForm.downtime_hours ?? ""} onChange={(e) => setSForm({ ...sForm, downtime_hours: e.target.value })} /></div>
            <div><Label>Cost</Label><Input type="number" min={0} value={sForm.cost ?? ""} onChange={(e) => setSForm({ ...sForm, cost: e.target.value })} /></div>
            <div><Label>Next service due</Label><Input type="date" value={sForm.next_service_due || ""} onChange={(e) => setSForm({ ...sForm, next_service_due: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={sForm.covered_under_warranty !== false} onChange={(e) => setSForm({ ...sForm, covered_under_warranty: e.target.checked })} />
              Covered under warranty / AMC
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setServiceOpen(false)}>Cancel</Button>
            <Button onClick={saveService} disabled={saving}>{saving ? "Saving…" : "Save entry"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
