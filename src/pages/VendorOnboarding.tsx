import { useMemo, useState } from "react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";
import { Plus, Upload, Trash2, CheckCircle2, XCircle, FileText, Send, Link as LinkIcon, Copy, Mail, RefreshCcw, Ban, History, ListChecks } from "lucide-react";
import { format } from "date-fns";

type InviteRow = {
  id: string;
  token: string;
  email: string | null;
  vendor_name: string | null;
  notes: string | null;
  status: "pending" | "used" | "expired" | "revoked";
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  replaced_by_invite_id: string | null;
  last_opened_at: string | null;
  open_count: number;
  email_sent_at: string | null;
  created_request_id: string | null;
  created_by: string | null;
  created_at: string;
};

type InviteAuditRow = {
  id: string;
  invite_id: string;
  event: string;
  actor_id: string | null;
  metadata: any;
  created_at: string;
};

const inviteStatusBadge = (s: InviteRow["status"]) => {
  const map: Record<string, string> = {
    pending: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    used: "bg-green-500/15 text-green-700 dark:text-green-300",
    expired: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    revoked: "bg-red-500/15 text-red-700 dark:text-red-300",
  };
  return <Badge className={map[s]} variant="secondary">{s}</Badge>;
};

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
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_vendor_id: string | null;
  created_at: string;
  updated_at: string;
};

const emptyForm: Partial<OnboardingRequest> = {
  vendor_name: "",
  contact_person: "",
  contact_email: "",
  contact_phone: "",
  address_line1: "",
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
  documents: [],
};

const submitSchema = z.object({
  vendor_name: z.string().trim().min(2, "Vendor name is required").max(200),
  contact_email: z.string().trim().email("Valid email required").max(255),
  contact_phone: z.string().trim().min(4, "Phone required").max(40),
  contact_person: z.string().trim().min(1, "Contact person required").max(120),
  address_line1: z.string().trim().min(1, "Address required").max(200),
  city: z.string().trim().min(1, "City required").max(80),
  country: z.string().trim().min(1, "Country required").max(80),
});

const statusBadge = (s: OnboardingRequest["status"]) => {
  const map: Record<string, string> = {
    draft: "bg-muted text-muted-foreground",
    submitted: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    under_review: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    approved: "bg-green-500/15 text-green-700 dark:text-green-300",
    rejected: "bg-red-500/15 text-red-700 dark:text-red-300",
  };
  return <Badge className={map[s]} variant="secondary">{s.replace("_", " ")}</Badge>;
};

export default function VendorOnboarding() {
  const { role } = useUserRole();
  const isAdmin = role === "admin";
  const isMgr = role === "admin" || role === "manager";

  const [dialogOpen, setDialogOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selected, setSelected] = useState<OnboardingRequest | null>(null);
  const [form, setForm] = useState<Partial<OnboardingRequest>>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [tab, setTab] = useState<"all" | "pending" | "approved" | "rejected" | "mine">(isMgr ? "pending" : "mine");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteVendor, setInviteVendor] = useState("");
  const [inviteNotes, setInviteNotes] = useState("");
  const [inviteExpiryDays, setInviteExpiryDays] = useState(14);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteCreating, setInviteCreating] = useState(false);
  const [invitesOpen, setInvitesOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditFor, setAuditFor] = useState<InviteRow | null>(null);
  const [auditRows, setAuditRows] = useState<InviteAuditRow[]>([]);
  const [sendEmailOnCreate, setSendEmailOnCreate] = useState(true);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<InviteRow | null>(null);

  const { data: invites = [], refetch: refetchInvites } = useQuery<InviteRow[]>({
    queryKey: ["vendor-onboarding-invites"],
    enabled: isMgr,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_onboarding_invites")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      // Client-side auto-expire display
      const now = Date.now();
      return (data ?? []).map((r: any) => ({
        ...r,
        status:
          r.status === "pending" && new Date(r.expires_at).getTime() < now
            ? "expired"
            : r.status,
      })) as InviteRow[];
    },
  });

  const { data: requests = [], refetch, isLoading } = useQuery<OnboardingRequest[]>({
    queryKey: ["vendor-onboarding"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vendor_onboarding_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as OnboardingRequest[];
    },
  });

  const filtered = useMemo(() => {
    switch (tab) {
      case "pending": return requests.filter(r => r.status === "submitted" || r.status === "under_review");
      case "approved": return requests.filter(r => r.status === "approved");
      case "rejected": return requests.filter(r => r.status === "rejected");
      case "mine": return requests.filter(r => r.submitted_by !== null);
      default: return requests;
    }
  }, [requests, tab]);

  const openNew = () => { setSelected(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (r: OnboardingRequest) => { setSelected(r); setForm(r); setDialogOpen(true); };

  const uploadDoc = async (file: File) => {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return;
    const path = `${uid}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
    const { error } = await supabase.storage.from("vendor-documents").upload(path, file);
    if (error) { toast({ title: "Upload failed", description: error.message, variant: "destructive" }); return; }
    setForm(f => ({ ...f, documents: [...(f.documents ?? []), { name: file.name, path }] }));
  };

  const removeDoc = async (path: string) => {
    await supabase.storage.from("vendor-documents").remove([path]);
    setForm(f => ({ ...f, documents: (f.documents ?? []).filter(d => d.path !== path) }));
  };

  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage.from("vendor-documents").createSignedUrl(path, 60);
    if (error || !data) { toast({ title: "Cannot open", description: error?.message ?? "no url", variant: "destructive" }); return; }
    window.open(data.signedUrl, "_blank");
  };

  const saveDraft = async (submit = false) => {
    setSaving(true);
    try {
      if (submit) {
        const parsed = submitSchema.safeParse(form);
        if (!parsed.success) {
          const first = parsed.error.issues[0];
          toast({ title: "Please fix errors", description: first.message, variant: "destructive" });
          setSaving(false);
          return;
        }
      } else if (!(form.vendor_name ?? "").trim()) {
        toast({ title: "Vendor name required", variant: "destructive" });
        setSaving(false);
        return;
      }

      const payload: any = {
        vendor_name: form.vendor_name ?? "",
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
        category: form.category || null,
        gst_number: form.gst_number || null,
        pan_number: form.pan_number || null,
        tax_id: form.tax_id || null,
        bank_name: form.bank_name || null,
        bank_account_number: form.bank_account_number || null,
        bank_ifsc: form.bank_ifsc || null,
        bank_branch: form.bank_branch || null,
        certifications: form.certifications || null,
        notes: form.notes || null,
        documents: form.documents ?? [],
        status: submit ? "submitted" : (selected?.status ?? "draft"),
        submitted_at: submit ? new Date().toISOString() : selected?.submitted_at ?? null,
      };

      if (selected?.id) {
        const { error } = await supabase.from("vendor_onboarding_requests").update(payload).eq("id", selected.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("vendor_onboarding_requests").insert(payload);
        if (error) throw error;
      }
      toast({ title: submit ? "Onboarding request submitted" : "Draft saved" });
      setDialogOpen(false);
      refetch();
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const approve = async (r: OnboardingRequest) => {
    if (!isAdmin) return;
    try {
      // Create the vendor record from onboarding data
      const { data: vendor, error: vErr } = await supabase
        .from("vendors")
        .insert({
          vendor_name: r.vendor_name,
          contact_person: r.contact_person,
          contact_email: r.contact_email,
          contact_phone: r.contact_phone,
          address_line1: r.address_line1,
          address_line2: r.address_line2,
          city: r.city,
          state: r.state,
          country: r.country,
          zip_code: r.zip_code,
        })
        .select("id")
        .single();
      if (vErr) throw vErr;

      const { data: authData } = await supabase.auth.getUser();
      const { error: uErr } = await supabase
        .from("vendor_onboarding_requests")
        .update({
          status: "approved",
          reviewed_by: authData.user?.id ?? null,
          reviewed_at: new Date().toISOString(),
          created_vendor_id: vendor?.id ?? null,
          rejection_reason: null,
        })
        .eq("id", r.id);
      if (uErr) throw uErr;

      toast({ title: "Vendor approved & created", description: r.vendor_name });
      setReviewOpen(false);
      setSelected(null);
      refetch();
    } catch (e: any) {
      toast({ title: "Approval failed", description: e.message, variant: "destructive" });
    }
  };

  const reject = async (r: OnboardingRequest) => {
    if (!isAdmin) return;
    if (!rejectionReason.trim()) { toast({ title: "Reason required", variant: "destructive" }); return; }
    try {
      const { data: authData } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("vendor_onboarding_requests")
        .update({
          status: "rejected",
          reviewed_by: authData.user?.id ?? null,
          reviewed_at: new Date().toISOString(),
          rejection_reason: rejectionReason.trim(),
        })
        .eq("id", r.id);
      if (error) throw error;
      toast({ title: "Request rejected" });
      setReviewOpen(false);
      setRejectionReason("");
      setSelected(null);
      refetch();
    } catch (e: any) {
      toast({ title: "Reject failed", description: e.message, variant: "destructive" });
    }
  };

  const markUnderReview = async (r: OnboardingRequest) => {
    if (!isAdmin) return;
    if (r.status !== "submitted") return;
    await supabase.from("vendor_onboarding_requests").update({ status: "under_review" }).eq("id", r.id);
    refetch();
  };

  const openReview = (r: OnboardingRequest) => {
    setSelected(r);
    setRejectionReason(r.rejection_reason ?? "");
    setReviewOpen(true);
    markUnderReview(r);
  };

  const stats = useMemo(() => ({
    total: requests.length,
    pending: requests.filter(r => r.status === "submitted" || r.status === "under_review").length,
    approved: requests.filter(r => r.status === "approved").length,
    rejected: requests.filter(r => r.status === "rejected").length,
  }), [requests]);


  const logInviteEvent = async (invite_id: string, event: string, metadata: any = {}) => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      await supabase.from("vendor_onboarding_invite_audit").insert({
        invite_id,
        event,
        actor_id: userData.user?.id ?? null,
        metadata,
      });
    } catch { /* best-effort */ }
  };

  const sendInviteEmail = async (invite: InviteRow) => {
    if (!invite.email) {
      toast({ title: "No vendor email on file", variant: "destructive" });
      return false;
    }
    const url = `${window.location.origin}/onboard/${invite.token}`;
    const { error } = await supabase.functions.invoke("send-invite-email", {
      body: {
        invite_id: invite.id,
        to_email: invite.email,
        vendor_name: invite.vendor_name,
        invite_url: url,
        expires_at: invite.expires_at,
        notes: invite.notes,
      },
    });
    if (error) {
      toast({ title: "Email not sent", description: (error as any).message ?? "See logs", variant: "destructive" });
      return false;
    }
    toast({ title: "Invite email sent", description: invite.email });
    refetchInvites();
    return true;
  };

  const createInvite = async () => {
    setInviteCreating(true);
    try {
      const token = crypto.randomUUID().replace(/-/g, "") + Math.random().toString(36).slice(2, 8);
      const expires = new Date(Date.now() + Math.max(1, inviteExpiryDays) * 24 * 3600 * 1000).toISOString();
      const { data: userData } = await supabase.auth.getUser();
      const { data: inserted, error } = await supabase
        .from("vendor_onboarding_invites")
        .insert({
          token,
          email: inviteEmail.trim() || null,
          vendor_name: inviteVendor.trim() || null,
          notes: inviteNotes.trim() || null,
          expires_at: expires,
          created_by: userData.user?.id ?? null,
          status: "pending",
        })
        .select("*")
        .single();
      if (error) throw error;
      const created = inserted as InviteRow;
      const url = `${window.location.origin}/onboard/${token}`;
      setInviteLink(url);
      setLastCreatedInvite(created);
      await logInviteEvent(created.id, "created", { vendor_name: created.vendor_name, email: created.email });
      toast({ title: "Invite link created" });
      if (sendEmailOnCreate && created.email) {
        await sendInviteEmail(created);
      }
      refetchInvites();
    } catch (e: any) {
      toast({ title: "Failed to create invite", description: e.message, variant: "destructive" });
    } finally {
      setInviteCreating(false);
    }
  };

  const revokeInvite = async (invite: InviteRow) => {
    if (invite.status !== "pending") {
      toast({ title: "Only pending invites can be revoked", variant: "destructive" });
      return;
    }
    const reason = window.prompt("Reason for revoking this invite?", "No longer needed") ?? "";
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("vendor_onboarding_invites")
      .update({
        status: "revoked",
        revoked_at: new Date().toISOString(),
        revoked_by: userData.user?.id ?? null,
        revoke_reason: reason || null,
      })
      .eq("id", invite.id);
    if (error) {
      toast({ title: "Revoke failed", description: error.message, variant: "destructive" });
      return;
    }
    await logInviteEvent(invite.id, "revoked", { reason });
    toast({ title: "Invite revoked" });
    refetchInvites();
  };

  const regenerateInvite = async (invite: InviteRow) => {
    try {
      // Revoke old one (if still pending)
      if (invite.status === "pending") {
        const { data: userData } = await supabase.auth.getUser();
        await supabase
          .from("vendor_onboarding_invites")
          .update({
            status: "revoked",
            revoked_at: new Date().toISOString(),
            revoked_by: userData.user?.id ?? null,
            revoke_reason: "Regenerated",
          })
          .eq("id", invite.id);
        await logInviteEvent(invite.id, "revoked", { reason: "regenerated" });
      }

      const token = crypto.randomUUID().replace(/-/g, "") + Math.random().toString(36).slice(2, 8);
      const expires = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();
      const { data: userData } = await supabase.auth.getUser();
      const { data: inserted, error } = await supabase
        .from("vendor_onboarding_invites")
        .insert({
          token,
          email: invite.email,
          vendor_name: invite.vendor_name,
          notes: invite.notes,
          expires_at: expires,
          created_by: userData.user?.id ?? null,
          status: "pending",
        })
        .select("*")
        .single();
      if (error) throw error;
      const created = inserted as InviteRow;

      await supabase
        .from("vendor_onboarding_invites")
        .update({ replaced_by_invite_id: created.id })
        .eq("id", invite.id);

      await logInviteEvent(created.id, "regenerated_from", { previous_invite_id: invite.id });
      await logInviteEvent(invite.id, "regenerated_to", { new_invite_id: created.id });

      toast({ title: "New invite generated" });
      if (created.email) {
        await sendInviteEmail(created);
      }
      refetchInvites();
    } catch (e: any) {
      toast({ title: "Regenerate failed", description: e.message, variant: "destructive" });
    }
  };

  const openAuditFor = async (invite: InviteRow) => {
    setAuditFor(invite);
    setAuditOpen(true);
    const { data } = await supabase
      .from("vendor_onboarding_invite_audit")
      .select("*")
      .eq("invite_id", invite.id)
      .order("created_at", { ascending: false });
    setAuditRows((data ?? []) as InviteAuditRow[]);
  };

  const openInvite = () => {
    setInviteEmail(""); setInviteVendor(""); setInviteNotes(""); setInviteExpiryDays(14); setInviteLink(null);
    setLastCreatedInvite(null);
    setSendEmailOnCreate(true);
    setInviteOpen(true);
  };

  const copyInvite = async () => {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    toast({ title: "Link copied" });
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Vendor Onboarding</h1>
          <p className="text-sm text-muted-foreground">Submit and track new vendor registration requests</p>
        </div>
        <div className="flex gap-2">
          {isMgr && (
            <>
              <Button variant="outline" onClick={() => setInvitesOpen(true)}>
                <ListChecks className="w-4 h-4 mr-1" /> Manage Invites ({invites.filter(i => i.status === "pending").length})
              </Button>
              <Button variant="outline" onClick={openInvite}>
                <LinkIcon className="w-4 h-4 mr-1" /> Share Invite Link
              </Button>
            </>
          )}
          <Button onClick={openNew}><Plus className="w-4 h-4 mr-1" /> New Request</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="p-4"><div className="text-xs text-muted-foreground">Total</div><div className="text-2xl font-semibold">{stats.total}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Pending Review</div><div className="text-2xl font-semibold">{stats.pending}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Approved</div><div className="text-2xl font-semibold text-green-600">{stats.approved}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">Rejected</div><div className="text-2xl font-semibold text-red-600">{stats.rejected}</div></Card>
      </div>

      <Tabs value={tab} onValueChange={(v: any) => setTab(v)}>
        <TabsList>
          {isMgr && <TabsTrigger value="all">All</TabsTrigger>}
          {isMgr && <TabsTrigger value="pending">Pending</TabsTrigger>}
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
          <TabsTrigger value="mine">My Requests</TabsTrigger>
        </TabsList>

        <TabsContent value={tab}>
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">Loading…</TableCell></TableRow>}
                {!isLoading && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-6">No requests</TableCell></TableRow>
                )}
                {filtered.map(r => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.vendor_name}</div>
                      <div className="text-xs text-muted-foreground">{r.city}{r.city && r.country && ", "}{r.country}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{r.contact_person}</div>
                      <div className="text-muted-foreground">{r.contact_email}</div>
                    </TableCell>
                    <TableCell>{r.category ?? "—"}</TableCell>
                    <TableCell>{statusBadge(r.status)}</TableCell>
                    <TableCell className="text-xs">{r.submitted_at ? new Date(r.submitted_at).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-right space-x-2">
                      {(r.status === "draft" || r.status === "rejected") && (
                        <Button size="sm" variant="outline" onClick={() => openEdit(r)}>Edit</Button>
                      )}
                      {isMgr && (r.status === "submitted" || r.status === "under_review") && (
                        <Button size="sm" onClick={() => openReview(r)}>Review</Button>
                      )}
                      {(r.status === "approved" || r.status === "rejected") && (
                        <Button size="sm" variant="ghost" onClick={() => openReview(r)}>View</Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create / edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selected?.id ? "Edit Onboarding Request" : "New Vendor Onboarding"}</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Vendor Name *"><Input value={form.vendor_name ?? ""} onChange={e => setForm({ ...form, vendor_name: e.target.value })} maxLength={200} /></Field>
            <Field label="Category"><Input value={form.category ?? ""} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Hardware, Software, Services…" /></Field>
            <Field label="Contact Person *"><Input value={form.contact_person ?? ""} onChange={e => setForm({ ...form, contact_person: e.target.value })} /></Field>
            <Field label="Website"><Input value={form.website ?? ""} onChange={e => setForm({ ...form, website: e.target.value })} placeholder="https://" /></Field>
            <Field label="Email *"><Input type="email" value={form.contact_email ?? ""} onChange={e => setForm({ ...form, contact_email: e.target.value })} /></Field>
            <Field label="Phone *"><Input value={form.contact_phone ?? ""} onChange={e => setForm({ ...form, contact_phone: e.target.value })} /></Field>
            <Field label="Address Line 1 *" className="col-span-2"><Input value={form.address_line1 ?? ""} onChange={e => setForm({ ...form, address_line1: e.target.value })} /></Field>
            <Field label="Address Line 2" className="col-span-2"><Input value={form.address_line2 ?? ""} onChange={e => setForm({ ...form, address_line2: e.target.value })} /></Field>
            <Field label="City *"><Input value={form.city ?? ""} onChange={e => setForm({ ...form, city: e.target.value })} /></Field>
            <Field label="State"><Input value={form.state ?? ""} onChange={e => setForm({ ...form, state: e.target.value })} /></Field>
            <Field label="Country *"><Input value={form.country ?? ""} onChange={e => setForm({ ...form, country: e.target.value })} /></Field>
            <Field label="ZIP"><Input value={form.zip_code ?? ""} onChange={e => setForm({ ...form, zip_code: e.target.value })} /></Field>

            <div className="col-span-2 pt-2 border-t">
              <div className="text-sm font-medium mb-2">Tax & Compliance</div>
            </div>
            <Field label="GST Number"><Input value={form.gst_number ?? ""} onChange={e => setForm({ ...form, gst_number: e.target.value })} /></Field>
            <Field label="PAN Number"><Input value={form.pan_number ?? ""} onChange={e => setForm({ ...form, pan_number: e.target.value })} /></Field>
            <Field label="Tax ID / VAT" className="col-span-2"><Input value={form.tax_id ?? ""} onChange={e => setForm({ ...form, tax_id: e.target.value })} /></Field>
            <Field label="Certifications" className="col-span-2"><Textarea rows={2} value={form.certifications ?? ""} onChange={e => setForm({ ...form, certifications: e.target.value })} placeholder="ISO 9001, MSME, etc." /></Field>

            <div className="col-span-2 pt-2 border-t">
              <div className="text-sm font-medium mb-2">Banking</div>
            </div>
            <Field label="Bank Name"><Input value={form.bank_name ?? ""} onChange={e => setForm({ ...form, bank_name: e.target.value })} /></Field>
            <Field label="Branch"><Input value={form.bank_branch ?? ""} onChange={e => setForm({ ...form, bank_branch: e.target.value })} /></Field>
            <Field label="Account Number"><Input value={form.bank_account_number ?? ""} onChange={e => setForm({ ...form, bank_account_number: e.target.value })} /></Field>
            <Field label="IFSC / SWIFT"><Input value={form.bank_ifsc ?? ""} onChange={e => setForm({ ...form, bank_ifsc: e.target.value })} /></Field>

            <div className="col-span-2 pt-2 border-t">
              <div className="text-sm font-medium mb-2">Documents</div>
              <div className="space-y-2">
                {(form.documents ?? []).map(d => (
                  <div key={d.path} className="flex items-center justify-between bg-muted/40 rounded px-3 py-2 text-sm">
                    <button type="button" className="flex items-center gap-2 hover:underline" onClick={() => openDoc(d.path)}>
                      <FileText className="w-4 h-4" /> {d.name}
                    </button>
                    <Button size="sm" variant="ghost" onClick={() => removeDoc(d.path)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                ))}
                <label className="inline-flex items-center gap-2 px-3 py-2 border rounded cursor-pointer hover:bg-muted text-sm">
                  <Upload className="w-4 h-4" /> Upload document
                  <input
                    type="file"
                    className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) { uploadDoc(f); e.target.value = ""; } }}
                  />
                </label>
              </div>
            </div>

            <Field label="Notes" className="col-span-2"><Textarea rows={2} value={form.notes ?? ""} onChange={e => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button variant="secondary" onClick={() => saveDraft(false)} disabled={saving}>Save Draft</Button>
            <Button onClick={() => saveDraft(true)} disabled={saving}>
              <Send className="w-4 h-4 mr-1" /> Submit for Approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review dialog */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review Onboarding Request</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <div className="text-lg font-semibold">{selected.vendor_name}</div>
                {statusBadge(selected.status)}
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                <Info label="Category" v={selected.category} />
                <Info label="Website" v={selected.website} />
                <Info label="Contact" v={selected.contact_person} />
                <Info label="Email" v={selected.contact_email} />
                <Info label="Phone" v={selected.contact_phone} />
                <Info label="Address" v={[selected.address_line1, selected.city, selected.state, selected.country, selected.zip_code].filter(Boolean).join(", ")} />
                <Info label="GST" v={selected.gst_number} />
                <Info label="PAN" v={selected.pan_number} />
                <Info label="Tax ID" v={selected.tax_id} />
                <Info label="Bank" v={[selected.bank_name, selected.bank_branch].filter(Boolean).join(" - ")} />
                <Info label="Account" v={selected.bank_account_number} />
                <Info label="IFSC" v={selected.bank_ifsc} />
              </div>
              {selected.certifications && <div><div className="text-xs text-muted-foreground">Certifications</div><div>{selected.certifications}</div></div>}
              {selected.notes && <div><div className="text-xs text-muted-foreground">Notes</div><div>{selected.notes}</div></div>}
              {(selected.documents ?? []).length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">Documents</div>
                  <div className="space-y-1">
                    {selected.documents.map(d => (
                      <button key={d.path} type="button" onClick={() => openDoc(d.path)} className="flex items-center gap-2 hover:underline">
                        <FileText className="w-4 h-4" /> {d.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {selected.status === "rejected" && selected.rejection_reason && (
                <div className="bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/30 rounded p-2">
                  <div className="text-xs font-medium">Rejection reason</div>
                  <div>{selected.rejection_reason}</div>
                </div>
              )}
              {selected.status === "approved" && selected.created_vendor_id && (
                <div className="bg-green-500/10 text-green-700 dark:text-green-300 border border-green-500/30 rounded p-2">
                  Approved — vendor record created.
                </div>
              )}

              {isAdmin && (selected.status === "submitted" || selected.status === "under_review") && (
                <div className="pt-3 border-t space-y-2">
                  <Label>Rejection reason (if rejecting)</Label>
                  <Textarea rows={2} value={rejectionReason} onChange={e => setRejectionReason(e.target.value)} placeholder="Provide reason if you plan to reject…" />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>Close</Button>
            {isAdmin && selected && (selected.status === "submitted" || selected.status === "under_review") && (
              <>
                <Button variant="destructive" onClick={() => reject(selected)}>
                  <XCircle className="w-4 h-4 mr-1" /> Reject
                </Button>
                <Button onClick={() => approve(selected)}>
                  <CheckCircle2 className="w-4 h-4 mr-1" /> Approve & Create Vendor
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite link dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Share vendor onboarding link</DialogTitle>
          </DialogHeader>
          {!inviteLink ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Generate a secure external link. The vendor can open it without an account and submit their onboarding details.
              </p>
              <div className="space-y-1">
                <Label>Vendor name (optional)</Label>
                <Input value={inviteVendor} onChange={e => setInviteVendor(e.target.value)} placeholder="Acme Corp" />
              </div>
              <div className="space-y-1">
                <Label>Vendor email (optional)</Label>
                <Input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="contact@acme.com" />
              </div>
              <div className="space-y-1">
                <Label>Note for vendor (optional)</Label>
                <Textarea rows={2} value={inviteNotes} onChange={e => setInviteNotes(e.target.value)} placeholder="Please complete before Friday…" />
              </div>
              <div className="space-y-1">
                <Label>Expires in (days)</Label>
                <Input type="number" min={1} max={90} value={inviteExpiryDays} onChange={e => setInviteExpiryDays(Number(e.target.value) || 14)} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sendEmailOnCreate} onChange={e => setSendEmailOnCreate(e.target.checked)} />
                Email the invite link to the vendor (requires vendor email)
              </label>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
                <Button onClick={createInvite} disabled={inviteCreating}>
                  <LinkIcon className="w-4 h-4 mr-1" /> {inviteCreating ? "Generating…" : "Generate link"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Share this link with the vendor. It's valid for {inviteExpiryDays} day(s) and can be used once.
              </p>
              <div className="flex gap-2">
                <Input readOnly value={inviteLink} onFocus={e => e.currentTarget.select()} />
                <Button onClick={copyInvite}><Copy className="w-4 h-4 mr-1" /> Copy</Button>
              </div>
              {lastCreatedInvite?.email && (
                <Button
                  variant="outline"
                  onClick={() => lastCreatedInvite && sendInviteEmail(lastCreatedInvite)}
                >
                  <Mail className="w-4 h-4 mr-1" /> Resend email to {lastCreatedInvite.email}
                </Button>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => { setInviteLink(null); setLastCreatedInvite(null); }}>Create another</Button>
                <Button onClick={() => setInviteOpen(false)}>Done</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Manage Invites dialog */}
      <Dialog open={invitesOpen} onOpenChange={setInvitesOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vendor Onboarding Invites</DialogTitle>
          </DialogHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor / Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Opens</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Request</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.length === 0 && (
                <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-6">No invites yet</TableCell></TableRow>
              )}
              {invites.map(inv => (
                <TableRow key={inv.id}>
                  <TableCell>
                    <div className="font-medium">{inv.vendor_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{inv.email ?? "no email"}</div>
                  </TableCell>
                  <TableCell>{inviteStatusBadge(inv.status)}</TableCell>
                  <TableCell className="text-xs">{format(new Date(inv.created_at), "PP p")}</TableCell>
                  <TableCell className="text-xs">{format(new Date(inv.expires_at), "PP")}</TableCell>
                  <TableCell className="text-xs">{inv.open_count}{inv.last_opened_at ? ` · ${format(new Date(inv.last_opened_at), "PP")}` : ""}</TableCell>
                  <TableCell className="text-xs">{inv.email_sent_at ? format(new Date(inv.email_sent_at), "PP p") : "—"}</TableCell>
                  <TableCell className="text-xs">{inv.created_request_id ? "Bound" : "—"}</TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/onboard/${inv.token}`); toast({ title: "Link copied" }); }}>
                      <Copy className="w-3.5 h-3.5" />
                    </Button>
                    {inv.status === "pending" && inv.email && (
                      <Button size="sm" variant="ghost" onClick={() => sendInviteEmail(inv)}>
                        <Mail className="w-3.5 h-3.5" />
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => openAuditFor(inv)}>
                      <History className="w-3.5 h-3.5" />
                    </Button>
                    {inv.status === "pending" && (
                      <Button size="sm" variant="ghost" onClick={() => revokeInvite(inv)} title="Revoke">
                        <Ban className="w-3.5 h-3.5 text-red-600" />
                      </Button>
                    )}
                    {(inv.status === "revoked" || inv.status === "expired" || inv.status === "pending") && (
                      <Button size="sm" variant="ghost" onClick={() => regenerateInvite(inv)} title="Regenerate">
                        <RefreshCcw className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInvitesOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite audit log dialog */}
      <Dialog open={auditOpen} onOpenChange={setAuditOpen}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Invite audit log</DialogTitle>
          </DialogHeader>
          {auditFor && (
            <div className="text-sm text-muted-foreground mb-3">
              {auditFor.vendor_name ?? "Invite"} · {auditFor.email ?? "no email"} · {inviteStatusBadge(auditFor.status)}
            </div>
          )}
          <div className="space-y-2">
            {auditRows.length === 0 && <div className="text-sm text-muted-foreground">No events</div>}
            {auditRows.map(a => (
              <div key={a.id} className="border rounded p-2 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{a.event}</span>
                  <span className="text-xs text-muted-foreground">{format(new Date(a.created_at), "PP p")}</span>
                </div>
                {a.metadata && Object.keys(a.metadata).length > 0 && (
                  <pre className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{JSON.stringify(a.metadata, null, 2)}</pre>
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAuditOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={"space-y-1 " + (className ?? "")}>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function Info({ label, v }: { label: string; v: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div>{v || "—"}</div>
    </div>
  );
}
