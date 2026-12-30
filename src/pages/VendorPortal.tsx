import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { Building2, CheckCircle2, Clock, XCircle, FileText, Upload, Trash2, Save, Send, ExternalLink, ShieldCheck } from "lucide-react";

type OnboardingRequest = {
  id: string;
  vendor_name: string;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  zip_code: string | null;
  website: string | null;
  category: string | null;
  gst_number: string | null;
  pan_number: string | null;
  tax_id: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  certifications: string | null;
  documents: Array<{ name: string; path: string }>;
  notes: string | null;
  status: "draft" | "submitted" | "under_review" | "approved" | "rejected";
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_vendor_id: string | null;
  created_at: string;
  updated_at: string;
};

const contactSchema = z.object({
  contact_person: z.string().trim().min(1, "Contact person required").max(120),
  contact_email: z.string().trim().email("Valid email required").max(255),
  contact_phone: z.string().trim().min(4, "Phone required").max(40),
  address_line1: z.string().trim().min(1, "Address required").max(200),
  city: z.string().trim().min(1, "City required").max(80),
  country: z.string().trim().min(1, "Country required").max(80),
});

const StatusPill = ({ s }: { s: OnboardingRequest["status"] }) => {
  const map: Record<string, { cls: string; icon: JSX.Element; label: string }> = {
    draft: { cls: "bg-muted text-muted-foreground", icon: <FileText className="h-3 w-3" />, label: "Draft" },
    submitted: { cls: "bg-blue-500/15 text-blue-700 dark:text-blue-300", icon: <Clock className="h-3 w-3" />, label: "Submitted" },
    under_review: { cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300", icon: <Clock className="h-3 w-3" />, label: "Under review" },
    approved: { cls: "bg-green-500/15 text-green-700 dark:text-green-300", icon: <CheckCircle2 className="h-3 w-3" />, label: "Approved" },
    rejected: { cls: "bg-red-500/15 text-red-700 dark:text-red-300", icon: <XCircle className="h-3 w-3" />, label: "Rejected" },
  };
  const m = map[s];
  return (
    <Badge className={`${m.cls} gap-1`} variant="secondary">
      {m.icon}
      {m.label}
    </Badge>
  );
};

export default function VendorPortal() {
  const [userId, setUserId] = useState<string | null>(null);
  const [selected, setSelected] = useState<OnboardingRequest | null>(null);
  const [form, setForm] = useState<Partial<OnboardingRequest>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState<"approved" | "pending" | "rejected" | "draft">("approved");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, []);

  const { data: requests = [], refetch, isLoading } = useQuery<OnboardingRequest[]>({
    queryKey: ["vendor-portal", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_onboarding_requests")
        .select("*")
        .eq("submitted_by", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as OnboardingRequest[];
    },
  });

  const groups = useMemo(() => ({
    approved: requests.filter((r) => r.status === "approved"),
    pending: requests.filter((r) => r.status === "submitted" || r.status === "under_review"),
    rejected: requests.filter((r) => r.status === "rejected"),
    draft: requests.filter((r) => r.status === "draft"),
  }), [requests]);

  const stats = {
    total: requests.length,
    approved: groups.approved.length,
    pending: groups.pending.length,
    rejected: groups.rejected.length,
  };

  const openManage = (r: OnboardingRequest) => {
    setSelected(r);
    setForm(r);
  };

  const closeManage = () => {
    setSelected(null);
    setForm({});
  };

  const uploadDoc = async (file: File) => {
    if (!userId || !selected) return;
    if (file.size > 20 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 20 MB per file.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error } = await supabase.storage.from("vendor-documents").upload(path, file);
      if (error) throw error;
      setForm((f) => ({ ...f, documents: [...(f.documents ?? []), { name: file.name, path }] }));
      toast({ title: "Uploaded", description: file.name });
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const removeDoc = async (path: string) => {
    await supabase.storage.from("vendor-documents").remove([path]);
    setForm((f) => ({ ...f, documents: (f.documents ?? []).filter((d) => d.path !== path) }));
  };

  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage.from("vendor-documents").createSignedUrl(path, 60);
    if (error || !data) {
      toast({ title: "Cannot open", description: error?.message ?? "no url", variant: "destructive" });
      return;
    }
    window.open(data.signedUrl, "_blank");
  };

  const save = async () => {
    if (!selected) return;
    const parsed = contactSchema.safeParse(form);
    if (!parsed.success) {
      toast({ title: "Please fix errors", description: parsed.error.issues[0].message, variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from("vendor_onboarding_requests")
        .update({
          contact_person: form.contact_person || null,
          contact_email: form.contact_email || null,
          contact_phone: form.contact_phone || null,
          address_line1: form.address_line1 || null,
          address_line2: form.address_line2 || null,
          city: form.city || null,
          state: form.state || null,
          country: form.country || null,
          zip_code: form.zip_code || null,
          website: form.website || null,
          bank_name: form.bank_name || null,
          bank_account_number: form.bank_account_number || null,
          bank_ifsc: form.bank_ifsc || null,
          bank_branch: form.bank_branch || null,
          certifications: form.certifications || null,
          notes: form.notes || null,
          documents: form.documents ?? [],
        })
        .eq("id", selected.id);
      if (error) throw error;
      toast({ title: "Changes saved" });
      closeManage();
      refetch();
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const resubmit = async (r: OnboardingRequest) => {
    try {
      const { error } = await supabase
        .from("vendor_onboarding_requests")
        .update({ status: "submitted", submitted_at: new Date().toISOString() })
        .eq("id", r.id);
      if (error) throw error;
      toast({ title: "Resubmitted for review" });
      refetch();
    } catch (e: any) {
      toast({ title: "Resubmit failed", description: e.message, variant: "destructive" });
    }
  };

  const list =
    tab === "approved" ? groups.approved :
    tab === "pending" ? groups.pending :
    tab === "rejected" ? groups.rejected : groups.draft;

  const editable = selected?.status === "approved" || selected?.status === "draft" || selected?.status === "rejected";

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-primary" />
            Vendor Portal
          </h1>
          <p className="text-muted-foreground mt-1">
            View your onboarding status, upload required documents, and keep your contact details up to date.
          </p>
        </div>
        <Button variant="outline" onClick={() => (window.location.href = "/vendor-onboarding")}>
          New onboarding request
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Total requests</div>
          <div className="text-2xl font-semibold mt-1">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Approved</div>
          <div className="text-2xl font-semibold mt-1 text-green-600">{stats.approved}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Pending review</div>
          <div className="text-2xl font-semibold mt-1 text-amber-600">{stats.pending}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Rejected</div>
          <div className="text-2xl font-semibold mt-1 text-red-600">{stats.rejected}</div>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="approved">Approved ({groups.approved.length})</TabsTrigger>
          <TabsTrigger value="pending">Pending ({groups.pending.length})</TabsTrigger>
          <TabsTrigger value="rejected">Rejected ({groups.rejected.length})</TabsTrigger>
          <TabsTrigger value="draft">Drafts ({groups.draft.length})</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-4">
          {isLoading ? (
            <Card className="p-8 text-center text-muted-foreground">Loading…</Card>
          ) : list.length === 0 ? (
            <Card className="p-8 text-center text-muted-foreground">
              No requests in this category yet.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {list.map((r) => (
                <Card key={r.id} className="p-5 hover:shadow-md transition">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-primary" />
                      <div>
                        <div className="font-semibold">{r.vendor_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.category || "—"} · {r.contact_email || "no email"}
                        </div>
                      </div>
                    </div>
                    <StatusPill s={r.status} />
                  </div>

                  <div className="mt-3 text-sm text-muted-foreground space-y-1">
                    <div>{r.contact_person || "No contact"} · {r.contact_phone || "—"}</div>
                    <div>
                      {[r.city, r.state, r.country].filter(Boolean).join(", ") || "—"}
                    </div>
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5" />
                      {(r.documents?.length ?? 0)} document{(r.documents?.length ?? 0) === 1 ? "" : "s"}
                    </div>
                    {r.status === "rejected" && r.rejection_reason && (
                      <div className="text-red-600 text-xs mt-1">
                        <span className="font-medium">Reason:</span> {r.rejection_reason}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex gap-2 flex-wrap">
                    <Button size="sm" onClick={() => openManage(r)}>
                      Manage
                    </Button>
                    {r.status === "rejected" && (
                      <Button size="sm" variant="outline" onClick={() => resubmit(r)}>
                        <Send className="h-3.5 w-3.5 mr-1" /> Resubmit
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={!!selected} onOpenChange={(o) => !o && closeManage()}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {selected?.vendor_name} <StatusPill s={selected?.status ?? "draft"} />
            </DialogTitle>
          </DialogHeader>

          {selected && (
            <div className="space-y-6">
              {selected.status === "submitted" || selected.status === "under_review" ? (
                <Card className="p-3 bg-amber-500/10 border-amber-500/30 text-sm">
                  Your request is under review. Contact/document edits are locked until a decision is made.
                </Card>
              ) : selected.status === "approved" ? (
                <Card className="p-3 bg-green-500/10 border-green-500/30 text-sm">
                  You're an approved vendor. Contact and banking updates here are synced to your vendor record automatically.
                </Card>
              ) : null}

              <section>
                <h3 className="font-semibold mb-3">Contact details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label>Contact person</Label>
                    <Input
                      value={form.contact_person ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Contact email</Label>
                    <Input
                      type="email"
                      value={form.contact_email ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Contact phone</Label>
                    <Input
                      value={form.contact_phone ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Website</Label>
                    <Input
                      value={form.website ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label>Address line 1</Label>
                    <Input
                      value={form.address_line1 ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, address_line1: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label>Address line 2</Label>
                    <Input
                      value={form.address_line2 ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, address_line2: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>City</Label>
                    <Input
                      value={form.city ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>State</Label>
                    <Input
                      value={form.state ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Country</Label>
                    <Input
                      value={form.country ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>ZIP / Postal code</Label>
                    <Input
                      value={form.zip_code ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, zip_code: e.target.value })}
                    />
                  </div>
                </div>
              </section>

              <section>
                <h3 className="font-semibold mb-3">Banking</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label>Bank name</Label>
                    <Input
                      value={form.bank_name ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Account number</Label>
                    <Input
                      value={form.bank_account_number ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>IFSC / Routing</Label>
                    <Input
                      value={form.bank_ifsc ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Branch</Label>
                    <Input
                      value={form.bank_branch ?? ""}
                      disabled={!editable}
                      onChange={(e) => setForm({ ...form, bank_branch: e.target.value })}
                    />
                  </div>
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold">Documents</h3>
                  {editable && (
                    <label className="inline-flex">
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadDoc(f);
                          e.target.value = "";
                        }}
                      />
                      <Button asChild size="sm" variant="outline" disabled={uploading}>
                        <span>
                          <Upload className="h-3.5 w-3.5 mr-1" />
                          {uploading ? "Uploading…" : "Upload"}
                        </span>
                      </Button>
                    </label>
                  )}
                </div>
                {(form.documents ?? []).length === 0 ? (
                  <Card className="p-4 text-sm text-muted-foreground text-center">
                    No documents uploaded yet.
                  </Card>
                ) : (
                  <div className="space-y-2">
                    {(form.documents ?? []).map((d) => (
                      <div key={d.path} className="flex items-center justify-between border rounded-md px-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="truncate">{d.name}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openDoc(d.path)}>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                          {editable && (
                            <Button size="sm" variant="ghost" onClick={() => removeDoc(d.path)}>
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <Label>Notes</Label>
                <Textarea
                  value={form.notes ?? ""}
                  disabled={!editable}
                  rows={3}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </section>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={closeManage}>Close</Button>
            {editable && (
              <Button onClick={save} disabled={saving}>
                <Save className="h-4 w-4 mr-1" />
                {saving ? "Saving…" : "Save changes"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
