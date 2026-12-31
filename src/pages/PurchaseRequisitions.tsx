import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Search, Trash2, CheckCircle2, XCircle, History, ShieldCheck, Info, AlertTriangle, Mail, ListChecks, Copy, FileStack, ShoppingCart } from "lucide-react";
import { convertPRToPO } from "@/lib/poActions";
import { useNavigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { notifyAdmins } from "@/lib/notify";
import { notifyApprovalStakeholders } from "@/lib/approvalCc";
import { StatsCard } from "@/components/StatsCard";
import { FileText, Clock, CheckCheck, AlertCircle } from "lucide-react";
import { useUserRole } from "@/hooks/useUserRole";
import { PREnhancementsPanel } from "@/components/PREnhancementsPanel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const STATUS = [
  "Draft",
  "Pending Manager Approval",
  "Pending Admin Approval",
  "Approved",
  "Rejected",
  "Converted to RFQ",
  "Converted to PO",
  "Cancelled",
];
const PRIORITY = ["Low", "Medium", "High", "Critical"];
const PR_LINK = "/purchase-requisitions";

export default function PurchaseRequisitions() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [refreshTick, setRefreshTick] = useState(0);
  const { role } = useUserRole();
  const navigate = useNavigate();
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUid(data.user?.id ?? null));
  }, []);

  const { data: prs, refetch } = useQuery({
    queryKey: ["prs"],
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_requisitions" as any)
        .select("*")
        .order("created_at", { ascending: false });
      const rows = (data as any[]) || [];
      // Auto-map legacy "Pending Approval" to the correct workflow step (Step 1: Manager).
      const legacyIds = rows.filter((r) => r.status === "Pending Approval").map((r) => r.id);
      if (legacyIds.length) {
        supabase
          .from("purchase_requisitions" as any)
          .update({ status: "Pending Manager Approval" })
          .in("id", legacyIds)
          .then(() => {});
      }
      return rows.map((r) =>
        r.status === "Pending Approval" ? { ...r, status: "Pending Manager Approval", _legacyMapped: true } : r,
      );
    },
  });

  // Keep the open dialog in sync with refreshed list so status/timeline reflect the latest row.
  useEffect(() => {
    if (!editing?.id || !prs) return;
    const fresh = (prs as any[]).find((p) => p.id === editing.id);
    if (fresh && fresh !== editing) setEditing(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prs]);

  // Realtime: refresh list + timeline whenever requisitions or approvals change (any user/tab).
  useEffect(() => {
    const ch = supabase
      .channel("pr-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_requisitions" }, () => {
        refetch();
        setRefreshTick((t) => t + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "approvals" }, () => {
        setRefreshTick((t) => t + 1);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [refetch]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return ((prs as any[]) || []).filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (!q || [p.pr_number, p.title, p.requester_name, p.department].some((f) => (f || "").toLowerCase().includes(q))),
    );
  }, [prs, search, statusFilter]);

  const kpis = useMemo(() => {
    const list = (prs as any[]) || [];
    return {
      total: list.length,
      pendingMgr: list.filter((p) => p.status === "Pending Manager Approval").length,
      pendingAdmin: list.filter((p) => p.status === "Pending Admin Approval").length,
      approved: list.filter((p) => p.status === "Approved").length,
      rejected: list.filter((p) => p.status === "Rejected").length,
    };
  }, [prs]);

  /**
   * Detailed permission + workflow check.
   * Returns { step, reason } — step is 0 when the current user cannot act.
   */
  const evaluateDecision = (pr: any): { step: 0 | 1 | 2; reason: string | null } => {
    if (!uid) return { step: 0, reason: "You must be signed in to approve." };
    if (!role) return { step: 0, reason: "Your role is still loading — try again in a moment." };
    if (pr.requester_id === uid)
      return { step: 0, reason: "Requesters cannot approve or reject their own requisition." };
    if (pr.status === "Pending Manager Approval" || pr.status === "Pending Approval") {
      if (role !== "manager" && role !== "admin")
        return { step: 0, reason: "Only a Manager or Admin can action Step 1 (Manager approval)." };
      return { step: 1, reason: null };
    }
    if (pr.status === "Pending Admin Approval") {
      if (role !== "admin")
        return { step: 0, reason: "Only an Admin can action Step 2 (final approval)." };
      return { step: 2, reason: null };
    }
    return { step: 0, reason: `Requisition status is “${pr.status}”. No approval action is required at this step.` };
  };

  const canApprove = (pr: any): 0 | 1 | 2 => evaluateDecision(pr).step;

  const [decision, setDecision] = useState<{ pr: any; step: 1 | 2; approved: boolean } | null>(null);
  const [lastAction, setLastAction] = useState<{
    pr: any;
    step: 1 | 2;
    approved: boolean;
    comments: string;
    nextStatus: string;
  } | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  /** Log every approve/reject attempt (success or blocked) to audit_logs. */
  const logAttempt = async (pr: any, step: number, approved: boolean, outcome: "success" | "blocked" | "error", reason?: string) => {
    try {
      await supabase.rpc("log_audit_entry" as any, {
        _action: `pr_approval_${outcome}`,
        _table_name: "purchase_requisitions",
        _record_id: pr.id,
        _new_data: {
          pr_number: pr.pr_number,
          attempted_step: step,
          intent: approved ? "approve" : "reject",
          role,
          status_at_attempt: pr.status,
          reason: reason || null,
        } as any,
        _user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      });
    } catch {
      /* audit log failure must not break workflow */
    }
  };

  const sendApprovalNotifications = async (
    pr: any,
    step: 1 | 2,
    approved: boolean,
    comments: string,
    nextStatus: string,
    { resend = false }: { resend?: boolean } = {},
  ) => {
    const decidedTitle = approved
      ? step === 2
        ? `Requisition ${pr.pr_number} fully approved`
        : `Requisition ${pr.pr_number} approved by Manager`
      : `Requisition ${pr.pr_number} rejected`;
    const prefix = resend ? "[Resend] " : "";

    if (approved && step === 1) {
      await notifyAdmins({
        type: "approval",
        title: `${prefix}Requisition ${pr.pr_number} needs Admin approval`,
        message: pr.title,
        link: PR_LINK,
        priority: "high",
      });
    }
    if (pr.requester_id) {
      await supabase.from("notifications" as any).insert({
        user_id: pr.requester_id,
        type: "approval",
        priority: approved ? "normal" : "high",
        title: prefix + decidedTitle,
        message: approved ? pr.title : comments,
        link: PR_LINK,
      });
    }
    const cc = await notifyApprovalStakeholders({
      title: prefix + decidedTitle,
      message: approved ? pr.title : comments,
      link: PR_LINK,
      priority: approved ? "normal" : "high",
    });
    return cc;
  };

  const submitDecision = async (comments: string) => {
    if (!decision) return;
    const { pr, approved } = decision;

    // Re-fetch the latest status to guard against stale UI (another approver may have acted).
    const { data: fresh, error: fetchErr } = await supabase
      .from("purchase_requisitions" as any)
      .select("*")
      .eq("id", pr.id)
      .maybeSingle();
    if (fetchErr || !fresh) {
      const msg = fetchErr?.message || "Requisition could not be loaded.";
      setDecisionError(msg);
      await logAttempt(pr, decision.step, approved, "error", msg);
      return;
    }
    const latest: any = fresh;
    const check = evaluateDecision(latest);
    if (check.step === 0 || check.step !== decision.step) {
      const reason =
        check.reason ||
        `Workflow step changed — this requisition is now at “${latest.status}”. Please refresh.`;
      setDecisionError(reason);
      await logAttempt(latest, decision.step, approved, "blocked", reason);
      toast({ title: "Approval blocked", description: reason, variant: "destructive" });
      refetch();
      return;
    }

    // Idempotency guard — has this step already been decided?
    const { data: prior } = await supabase
      .from("approvals")
      .select("id, status, approver_id, decided_at, approver_role")
      .eq("entity_type", "purchase_requisition")
      .eq("entity_id", latest.id)
      .eq("step_order", check.step)
      .order("created_at", { ascending: false })
      .limit(1);
    if (prior && prior.length) {
      const p0: any = prior[0];
      let who = "another approver";
      if (p0.approver_id) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("full_name, email")
          .eq("id", p0.approver_id)
          .maybeSingle();
        who = (prof as any)?.full_name || (prof as any)?.email || who;
        if (p0.approver_id === uid) who = "You";
      }
      const when = p0.decided_at ? new Date(p0.decided_at).toLocaleString() : "earlier";
      const msg = `${who} already ${p0.status} this requisition at Step ${check.step} on ${when}. Duplicate decisions are not allowed.`;
      setDecisionError(msg);
      await logAttempt(latest, check.step, approved, "blocked", msg);
      toast({ title: "Already decided", description: msg });
      refetch();
      return;
    }

    const step = check.step;
    const nextStatus = approved
      ? step === 1
        ? "Pending Admin Approval"
        : "Approved"
      : "Rejected";

    const patch: any = { status: nextStatus };
    if (!approved) patch.rejection_reason = comments;
    if (approved && step === 2) {
      patch.approved_by = uid;
      patch.approved_at = new Date().toISOString();
    }

    // ---- Optimistic UI ----
    // Immediately reflect the new status in the open dialog and the table row,
    // then reconcile with the DB after the write completes.
    const prevEditing = editing;
    const optimisticRow = { ...latest, ...patch, _optimistic: true };
    setEditing((prev: any) => (prev?.id === latest.id ? optimisticRow : prev));
    setDecision(null);
    setDecisionError(null);
    toast({
      title: approved ? `Approving ${latest.pr_number}…` : `Rejecting ${latest.pr_number}…`,
      description: `Status → ${nextStatus}`,
    });

    const { error: updErr } = await supabase
      .from("purchase_requisitions" as any)
      .update(patch)
      .eq("id", latest.id);
    if (updErr) {
      // Roll back optimistic change
      setEditing((prev: any) => (prev?.id === latest.id ? prevEditing : prev));
      setDecisionError(updErr.message);
      await logAttempt(latest, step, approved, "error", updErr.message);
      toast({ title: "Action failed — reverted", description: updErr.message, variant: "destructive" });
      refetch();
      setRefreshTick((t) => t + 1);
      return;
    }

    await supabase.from("approvals").insert({
      entity_type: "purchase_requisition",
      entity_id: latest.id,
      entity_reference: latest.pr_number,
      step_order: step,
      status: approved ? "approved" : "rejected",
      approver_id: uid,
      approver_role: step === 1 ? "manager" : "admin",
      decision_notes: comments,
      decided_at: new Date().toISOString(),
    });

    await logAttempt(latest, step, approved, "success", comments);

    const cc = await sendApprovalNotifications(latest, step, approved, comments, nextStatus);

    // Notify acting approver (audit trail in their bell)
    if (uid) {
      await supabase.from("notifications" as any).insert({
        user_id: uid,
        type: "approval",
        priority: "low",
        title: approved ? `You approved requisition ${latest.pr_number}` : `You rejected requisition ${latest.pr_number}`,
        message: comments,
        link: PR_LINK,
      });
    }

    toast({
      title: approved ? `Requisition ${latest.pr_number} approved` : `Requisition ${latest.pr_number} rejected`,
      description:
        cc.cc.length || cc.bcc.length
          ? `${comments} · CC: ${cc.cc.join(", ") || "—"}${cc.bcc.length ? ` · BCC: ${cc.bcc.length}` : ""}`
          : comments,
    });
    setLastAction({ pr: latest, step, approved, comments, nextStatus });
    // Reconcile optimistic patch with the authoritative server row.
    const { data: refreshed } = await supabase
      .from("purchase_requisitions" as any)
      .select("*")
      .eq("id", latest.id)
      .maybeSingle();
    if (refreshed) setEditing((prev: any) => (prev?.id === latest.id ? refreshed : prev));
    refetch();
    setRefreshTick((t) => t + 1);
  };

  const resendLastNotifications = async () => {
    if (!lastAction) return;
    try {
      const cc = await sendApprovalNotifications(
        lastAction.pr,
        lastAction.step,
        lastAction.approved,
        lastAction.comments,
        lastAction.nextStatus,
        { resend: true },
      );
      toast({
        title: "Notifications resent",
        description:
          cc.cc.length || cc.bcc.length
            ? `Requester + next approver notified. CC: ${cc.cc.join(", ") || "—"}`
            : "Requester and next approver notified.",
      });
    } catch (e: any) {
      toast({ title: "Resend failed", description: e?.message || "Unknown error", variant: "destructive" });
    }
  };



  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Purchase Requisitions</h1>
          <p className="text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> Two-step approval: Manager then Admin. Requesters cannot approve their own PR.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={async () => {
            const { data } = await supabase.from("pr_templates" as any).select("*").eq("is_active", true).order("name");
            const list = (data as any[]) || [];
            if (!list.length) { toast({ title: "No templates", description: "Create templates from the Templates page." }); return; }
            const name = window.prompt(`Enter template name to apply:\n${list.map((t: any) => `- ${t.name}`).join("\n")}`);
            const tpl = list.find((t: any) => t.name?.toLowerCase() === (name || "").toLowerCase());
            if (!tpl) return;
            setEditing({
              title: tpl.name,
              department: tpl.department,
              cost_center: tpl.cost_center,
              priority: tpl.priority || "Medium",
              justification: tpl.description,
              template_id: tpl.id,
              _tpl_lines: tpl.default_line_items || [],
            });
            setDialogOpen(true);
          }}>
            <FileStack className="w-4 h-4 mr-2" /> From Template
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="w-4 h-4 mr-2" /> New Requisition
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatsCard title="Total" value={kpis.total} icon={FileText} />
        <StatsCard title="Pending Manager" value={kpis.pendingMgr} icon={Clock} />
        <StatsCard title="Pending Admin" value={kpis.pendingAdmin} icon={Clock} />
        <StatsCard title="Approved" value={kpis.approved} icon={CheckCheck} />
        <StatsCard title="Rejected" value={kpis.rejected} icon={AlertCircle} />
      </div>

      <ApprovalMatrixCard role={role} />


      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search PR, title, requester..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PR #</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Requester</TableHead>
                <TableHead>Dept</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Est. ₹</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p: any) => {
                const evalResult = evaluateDecision(p);
                const step = evalResult.step;
                const isSelf = p.requester_id === uid;
                const awaitingApproval =
                  p.status === "Pending Manager Approval" || p.status === "Pending Admin Approval" || p.status === "Pending Approval";
                const showEligibilityHint = awaitingApproval && !isSelf && step === 0 && !!evalResult.reason;
                const isLastActioned = lastAction?.pr?.id === p.id;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.pr_number}</TableCell>
                    <TableCell>{p.title}</TableCell>
                    <TableCell>{p.requester_name || "—"}</TableCell>
                    <TableCell>{p.department || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{p.priority}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={
                          p.status === "Approved"
                            ? "bg-emerald-500"
                            : p.status === "Rejected"
                              ? "bg-destructive"
                              : p.status === "Pending Manager Approval"
                                ? "bg-amber-500"
                                : p.status === "Pending Admin Approval"
                                  ? "bg-orange-500"
                                  : ""
                        }
                        variant={p.status === "Draft" ? "secondary" : "default"}
                      >
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{Number(p.estimated_total || 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right space-x-1">
                      {(step === 1 || step === 2) && (
                        <>
                          <ApprovalBanner step={step} compact />
                          <Button
                            size="sm"
                            variant="ghost"
                            title={step === 1 ? "Approve (Manager step)" : "Approve (Admin step)"}
                            onClick={() => {
                              setDecisionError(null);
                              setDecision({ pr: p, step, approved: true });
                            }}
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Reject"
                            onClick={() => {
                              setDecisionError(null);
                              setDecision({ pr: p, step, approved: false });
                            }}
                          >
                            <XCircle className="w-4 h-4 text-destructive" />
                          </Button>
                        </>
                      )}

                      {showEligibilityHint && (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 mr-1 align-middle"
                          title={evalResult.reason!}
                        >
                          <AlertTriangle className="w-3 h-3" /> Cannot approve
                        </span>
                      )}
                      {isLastActioned && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="mr-1"
                          title="Resend notifications to requester and next approver"
                          onClick={resendLastNotifications}
                        >
                          <Mail className="w-3 h-3 mr-1" /> Resend
                        </Button>
                      )}

                      {awaitingApproval && isSelf && (
                        <span className="text-xs text-muted-foreground italic mr-2">Awaiting reviewer</span>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditing(p);
                          setDialogOpen(true);
                        }}
                      >
                        {isSelf && p.status === "Draft" ? "Edit" : "View"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Duplicate this requisition"
                        onClick={async () => {
                          const { data: lines } = await supabase.from("pr_line_items" as any).select("item_description, category, quantity, estimated_unit_price, notes").eq("pr_id", p.id);
                          setEditing({
                            title: `Copy of ${p.title}`,
                            department: p.department,
                            priority: p.priority,
                            cost_center: p.cost_center,
                            project_code: p.project_code,
                            is_emergency: p.is_emergency,
                            justification: p.justification,
                            _tpl_lines: lines || [],
                          });
                          setDialogOpen(true);
                        }}
                      >
                        <Copy className="w-4 h-4" />
                      </Button>
                      {p.status === "Approved" && !p.linked_po_id && (role === "admin" || role === "manager") && (
                        <Button
                          size="sm"
                          variant="default"
                          title="Convert this PR to a draft Purchase Order"
                          onClick={async () => {
                            // Try to find awarded RFQ vendor first
                            let vendorId: string | null = null;
                            if (p.linked_rfq_id) {
                              const { data: rfq } = await supabase.from("rfqs" as any).select("awarded_vendor_id").eq("id", p.linked_rfq_id).maybeSingle();
                              vendorId = (rfq as any)?.awarded_vendor_id || null;
                            }
                            if (!vendorId) {
                              const { data: vs } = await supabase.from("vendors").select("id, vendor_name").order("vendor_name");
                              const promptText = "Enter vendor ID to use for this PO:\n" + (vs || []).map((v: any) => `${v.id.slice(0,8)}… — ${v.vendor_name}`).join("\n");
                              const pick = prompt(promptText);
                              vendorId = pick ? ((vs || []).find((v: any) => v.id.startsWith(pick.trim()))?.id ?? null) : null;
                            }
                            const poId = await convertPRToPO(p, vendorId);
                            if (poId) { refetch(); navigate(`/purchase-orders/${poId}`); }
                          }}
                        >
                          <ShoppingCart className="w-4 h-4 mr-1" /> To PO
                        </Button>
                      )}
                      {p.linked_po_id && (
                        <Button size="sm" variant="ghost" onClick={() => navigate(`/purchase-orders/${p.linked_po_id}`)} title="Open linked PO">
                          <ShoppingCart className="w-4 h-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!filtered.length && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    No requisitions
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <PRDialog open={dialogOpen} onOpenChange={setDialogOpen} pr={editing} onSuccess={refetch} currentUid={uid} refreshTick={refreshTick} />
      <DecisionDialog
        decision={decision}
        onClose={() => {
          setDecision(null);
          setDecisionError(null);
        }}
        onSubmit={submitDecision}
        serverError={decisionError}
        clearServerError={() => setDecisionError(null)}
      />

    </div>
  );
}

function PRDialog({
  open,
  onOpenChange,
  pr,
  onSuccess,
  currentUid,
  refreshTick = 0,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pr: any;
  onSuccess: () => void;
  currentUid: string | null;
  refreshTick?: number;
}) {
  const [form, setForm] = useState<any>({});
  const [lines, setLines] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);

  const { data: catalogItems = [] } = useQuery({
    queryKey: ["active-catalog-items-for-pr"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("catalog_items").select("id, sku, name, item_type, category, unit_of_measure, contract_price, active").eq("active", true).order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: open,
  });

  const isNew = !pr?.id;
  const isRequester = !!pr && pr.requester_id === currentUid;
  const readOnly = !isNew && !(isRequester && pr.status === "Draft");

  useEffect(() => {
    (async () => {
      if (!open) {
        setHistory([]);
        setAttempts([]);
        return;
      }
      if (pr?.id) {
        setForm(pr);
        const { data } = await supabase.from("pr_line_items" as any).select("*").eq("pr_id", pr.id);
        setLines((data as any[]) || []);
        const { data: hist } = await supabase
          .from("approvals")
          .select("id, step_order, status, approver_id, approver_role, decision_notes, decided_at, created_at")
          .eq("entity_type", "purchase_requisition")
          .eq("entity_id", pr.id)
          .order("created_at", { ascending: true });
        const rows = (hist as any[]) || [];
        const ids = Array.from(new Set(rows.map((r) => r.approver_id).filter(Boolean)));
        // Attempt log (approve/reject attempts including blocked ones)
        const { data: att } = await supabase
          .from("audit_logs")
          .select("id, action, user_id, new_data, created_at")
          .in("action", ["pr_approval_success", "pr_approval_blocked", "pr_approval_error"])
          .eq("table_name", "purchase_requisitions")
          .eq("record_id", pr.id)
          .order("created_at", { ascending: false });
        const attRows = (att as any[]) || [];
        const attIds = attRows.map((r) => r.user_id).filter(Boolean);
        ids.push(...attIds);
        let nameMap: Record<string, string> = {};
        if (ids.length) {
          const { data: profs } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
          nameMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p.full_name || p.email || p.id]));
        }
        setHistory(rows.map((r) => ({ ...r, approver_name: nameMap[r.approver_id] || "—" })));
        setAttempts(attRows.map((r) => ({ ...r, user_name: nameMap[r.user_id] || "—" })));
      } else {
        const { data: { user } } = await supabase.auth.getUser();
        const seed = (pr && (pr as any)._tpl_lines) as any[] | undefined;
        setForm({
          title: (pr as any)?.title || "",
          department: (pr as any)?.department,
          priority: (pr as any)?.priority || "Medium",
          cost_center: (pr as any)?.cost_center,
          project_code: (pr as any)?.project_code,
          is_emergency: (pr as any)?.is_emergency || false,
          justification: (pr as any)?.justification,
          template_id: (pr as any)?.template_id,
          status: "Draft",
          requester_name: user?.email,
          requester_id: user?.id,
        });
        setLines(seed && seed.length ? seed : [{ item_description: "", quantity: 1, estimated_unit_price: 0 }]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pr, refreshTick]);

  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.estimated_unit_price || 0), 0);

  const save = async (submit = false) => {
    setSaving(true);
    const { data: authData } = await supabase.auth.getUser();
    const currentUser = authData.user;
    try {
      const status = submit ? "Pending Manager Approval" : form.status || "Draft";
      const payload: any = { ...form, status, estimated_total: total };
      let id = pr?.id;
      if (id) {
        await supabase.from("purchase_requisitions" as any).update(payload).eq("id", id);
        await supabase.from("pr_line_items" as any).delete().eq("pr_id", id);
      } else {
        const { data: prNumRow } = await supabase.rpc("gen_seq_number" as any, { prefix: "PR", seq: "pr_number_seq" });
        payload.pr_number = (prNumRow as unknown as string) || `PR-${Date.now()}`;
        const { data } = await supabase.from("purchase_requisitions" as any).insert(payload).select("id").maybeSingle();
        id = (data as any)?.id;
      }
      if (lines.length && id) {
        await supabase.from("pr_line_items" as any).insert(lines.map((l) => ({ ...l, pr_id: id })));
      }
      if (submit) {
        // Trigger policy-based approval engine (materializes multi-stage steps).
        // If no policy matches, legacy Manager→Admin flow remains active.
        try {
          await supabase.functions.invoke("approval-engine", {
            body: {
              action: "start",
              entity_type: "purchase_requisition",
              entity_id: id,
              entity_reference: payload.pr_number ?? pr?.pr_number,
              amount: total,
              department: form.department ?? null,
              category: form.category ?? null,
              priority: form.priority ?? null,
              is_emergency: !!form.is_emergency,
              requester_id: currentUser?.id ?? null,
            },
          });
        } catch (err) {
          console.warn("approval-engine start failed (falling back to legacy flow)", err);
        }
        await notifyAdmins({
          type: "approval",
          title: `New requisition needs approval`,
          message: form.title,
          link: PR_LINK,
          priority: "high",
        });
      }
      toast({ title: submit ? "Submitted for Manager approval" : "Saved" });
      onSuccess();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const stepLabel = (n: number) => (n === 1 ? "Manager" : n === 2 ? "Admin" : `Step ${n}`);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{pr ? `${readOnly ? "View" : "Edit"} ${pr.pr_number}` : "New Purchase Requisition"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <fieldset disabled={readOnly} className="space-y-4 disabled:opacity-90">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label>Title *</Label>
                <Input value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div>
                <Label>Department</Label>
                <Input value={form.department || ""} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              </div>
              <div>
                <Label>Priority</Label>
                <Select value={form.priority || "Medium"} onValueChange={(v) => setForm({ ...form, priority: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRIORITY.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Required By</Label>
                <Input
                  type="date"
                  value={form.required_by || ""}
                  onChange={(e) => setForm({ ...form, required_by: e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <Label>Business Justification</Label>
                <Textarea
                  value={form.justification || ""}
                  onChange={(e) => setForm({ ...form, justification: e.target.value })}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-2">
                <Label>Line Items</Label>
                {!readOnly && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setLines([...lines, { item_description: "", quantity: 1, estimated_unit_price: 0 }])
                    }
                  >
                    <Plus className="w-3 h-3 mr-1" /> Add
                  </Button>
                )}
              </div>
              <div className="border rounded overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Catalog item / description</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit ₹</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <div className="space-y-1.5 min-w-48">
                            <Select
                              value={l.catalog_item_id || "custom"}
                              onValueChange={(value) => {
                                const item = catalogItems.find((candidate: any) => candidate.id === value);
                                setLines(lines.map((x, j) => j !== i ? x : value === "custom"
                                  ? { ...x, catalog_item_id: null }
                                  : { ...x, catalog_item_id: item.id, item_description: item.name, category: item.category || item.item_type, estimated_unit_price: item.contract_price ?? x.estimated_unit_price ?? 0 }));
                              }}
                              disabled={readOnly}
                            >
                              <SelectTrigger className="h-8"><SelectValue placeholder="Select catalog item" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="custom">Custom item</SelectItem>
                                {catalogItems.map((item: any) => <SelectItem key={item.id} value={item.id}>{item.sku} · {item.name}</SelectItem>)}
                              </SelectContent>
                            </Select>
                            <Input
                              value={l.item_description || ""}
                              onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, catalog_item_id: null, item_description: e.target.value } : x)))}
                              disabled={readOnly || !!l.catalog_item_id}
                              placeholder="Item or service description"
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <Input
                            value={l.category || ""}
                            onChange={(e) =>
                              setLines(lines.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            className="w-20"
                            value={l.quantity || 0}
                            onChange={(e) =>
                              setLines(lines.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            className="w-28"
                            value={l.estimated_unit_price || 0}
                            onChange={(e) =>
                              setLines(
                                lines.map((x, j) =>
                                  j === i ? { ...x, estimated_unit_price: Number(e.target.value) } : x,
                                ),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          {!readOnly && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setLines(lines.filter((_, j) => j !== i))}
                            >
                              <Trash2 className="w-4 h-4 text-destructive" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="text-right text-sm mt-2">
                <span className="text-muted-foreground">Estimated Total:</span>{" "}
                <span className="font-bold text-primary ml-2">₹{total.toLocaleString()}</span>
              </div>
            </div>
          </fieldset>

          <PREnhancementsPanel
            form={form}
            setForm={setForm}
            pr={pr?.id ? pr : null}
            readOnly={readOnly}
            currentUid={currentUid}
            onCancelled={() => { onSuccess(); onOpenChange(false); }}
          />


          {pr?.id && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <History className="w-4 h-4" /> Workflow Timeline
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const { generateApprovalAuditPdf } = await import("@/lib/approvalPdf");
                    generateApprovalAuditPdf({
                      appName: "Procure Management",
                      entityType: "Purchase Requisition",
                      entityReference: pr.pr_number,
                      requester: pr.requester_name,
                      approvals: history.map((h: any) => ({
                        step_order: h.step_order,
                        approver_name: h.approver_id ?? "—",
                        approver_role: h.approver_role,
                        status: h.status,
                        decided_at: h.decided_at,
                        decision_notes: h.decision_notes,
                        signature_hash: h.signature_hash,
                        signature_name: h.signature_name,
                        signature_ip: h.signature_ip,
                        sla_due_at: h.sla_due_at,
                        escalated_at: h.escalated_at,
                      })),
                    });
                  }}
                >
                  Export Audit PDF
                </Button>
              </div>
              <WorkflowTimeline pr={pr} history={history} />


              <Label className="flex items-center gap-2 pt-2">
                <History className="w-4 h-4" /> Approval History
              </Label>
              <div className="border rounded">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Step</TableHead>
                      <TableHead>Decision</TableHead>
                      <TableHead>Approver</TableHead>
                      <TableHead>When</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-4 text-muted-foreground text-sm">
                          No approval actions yet
                        </TableCell>
                      </TableRow>
                    )}
                    {history.map((h) => (
                      <TableRow key={h.id}>
                        <TableCell>{stepLabel(h.step_order)}</TableCell>
                        <TableCell>
                          <Badge className={h.status === "approved" ? "bg-emerald-500" : "bg-destructive"}>
                            {h.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {h.approver_name}
                          {h.approver_role ? <span className="text-xs text-muted-foreground ml-1">({h.approver_role})</span> : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          {new Date(h.decided_at || h.created_at).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-xs">{h.decision_notes || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <Label className="flex items-center gap-2 pt-2">
                <ListChecks className="w-4 h-4" /> Approval Attempt Log
                <span className="text-xs text-muted-foreground">All approve/reject attempts including blocked ones</span>
              </Label>
              <div className="border rounded">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Step</TableHead>
                      <TableHead>Intent</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>Reason / Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attempts.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-4 text-muted-foreground text-sm">
                          No approval attempts recorded
                        </TableCell>
                      </TableRow>
                    )}
                    {attempts.map((a) => {
                      const nd = (a.new_data || {}) as any;
                      const outcome = a.action.replace("pr_approval_", "");
                      const cls =
                        outcome === "success"
                          ? "bg-emerald-500"
                          : outcome === "blocked"
                            ? "bg-amber-500"
                            : "bg-destructive";
                      return (
                        <TableRow key={a.id}>
                          <TableCell className="text-xs">{new Date(a.created_at).toLocaleString()}</TableCell>
                          <TableCell className="text-xs">
                            {a.user_name}
                            {nd.role ? <span className="text-muted-foreground ml-1">({nd.role})</span> : null}
                          </TableCell>
                          <TableCell className="text-xs">{stepLabel(Number(nd.attempted_step || 0))}</TableCell>
                          <TableCell className="text-xs capitalize">{nd.intent || "—"}</TableCell>
                          <TableCell>
                            <Badge className={cls}>{outcome}</Badge>
                          </TableCell>
                          <TableCell className="text-xs">{nd.reason || "—"}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!readOnly && (
            <>
              <Button variant="secondary" onClick={() => save(false)} disabled={saving}>
                Save Draft
              </Button>
              <Button onClick={() => save(true)} disabled={saving}>
                Submit for Manager Approval
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WorkflowTimeline({ pr, history }: { pr: any; history: any[] }) {
  type Event = {
    ts: string;
    icon: "created" | "submitted" | "approved" | "rejected" | "final" | "converted";
    title: string;
    subtitle?: string;
    tone: "muted" | "info" | "success" | "danger";
  };
  const events: Event[] = [];
  if (pr.created_at) {
    events.push({
      ts: pr.created_at,
      icon: "created",
      title: "Requisition created (Draft)",
      subtitle: pr.requester_name || "—",
      tone: "muted",
    });
  }
  history.forEach((h) => {
    const stepName = h.step_order === 1 ? "Manager (Step 1)" : "Admin (Step 2)";
    const isApproved = h.status === "approved";
    events.push({
      ts: h.decided_at || h.created_at,
      icon: isApproved ? (h.step_order === 2 ? "final" : "approved") : "rejected",
      title: `${isApproved ? "Approved" : "Rejected"} at ${stepName}`,
      subtitle: `${h.approver_name}${h.approver_role ? ` (${h.approver_role})` : ""}${h.decision_notes ? ` — ${h.decision_notes}` : ""}`,
      tone: isApproved ? (h.step_order === 2 ? "success" : "info") : "danger",
    });
  });
  if (pr.status === "Converted to PO" || pr.status === "Converted to RFQ") {
    events.push({
      ts: pr.updated_at || pr.created_at,
      icon: "converted",
      title: pr.status,
      tone: "info",
    });
  }
  events.sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());
  if (!events.length) {
    return <div className="border rounded p-4 text-sm text-muted-foreground text-center">No workflow events yet</div>;
  }
  const dotCls = (tone: Event["tone"]) =>
    tone === "success"
      ? "bg-emerald-500 border-emerald-500"
      : tone === "danger"
        ? "bg-destructive border-destructive"
        : tone === "info"
          ? "bg-blue-500 border-blue-500"
          : "bg-muted-foreground/40 border-muted-foreground/40";
  return (
    <div className="border rounded p-4">
      <ol className="relative border-l border-border ml-3 space-y-4">
        {events.map((e, i) => (
          <li key={i} className="pl-4">
            <span
              className={`absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full border-2 ${dotCls(e.tone)}`}
              aria-hidden
            />
            <div className="text-sm font-medium">{e.title}</div>
            {e.subtitle && <div className="text-xs text-muted-foreground">{e.subtitle}</div>}
            <div className="text-[11px] text-muted-foreground mt-0.5">{new Date(e.ts).toLocaleString()}</div>
          </li>
        ))}
        <li className="pl-4">
          <span className="absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full border-2 bg-background border-primary" aria-hidden />
          <div className="text-sm font-medium">Current status: {pr.status}</div>
        </li>
      </ol>
    </div>
  );
}

function ApprovalMatrixCard({ role }: { role: string | null }) {
  const steps = [
    {
      n: 1,
      status: "Pending Manager Approval",
      roleLabel: "Manager or Admin",
      eligible: role === "manager" || role === "admin",
    },
    {
      n: 2,
      status: "Pending Admin Approval",
      roleLabel: "Admin only",
      eligible: role === "admin",
    },
  ];
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheck className="w-4 h-4 text-primary" />
        <h3 className="font-semibold">Approval Matrix</h3>
        <span className="text-xs text-muted-foreground">Requesters can never approve their own requisition.</span>
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        {steps.map((s) => (
          <div key={s.n} className="border rounded-md p-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Step {s.n} — {s.status}</div>
              <div className="text-xs text-muted-foreground">Required role: {s.roleLabel}</div>
            </div>
            <Badge className={s.eligible ? "bg-emerald-500" : ""} variant={s.eligible ? "default" : "secondary"}>
              {s.eligible ? "You can approve" : "Not eligible"}
            </Badge>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ApprovalBanner({ step, compact = false }: { step: 1 | 2; compact?: boolean }) {
  const isFinal = step === 2;
  const text = isFinal
    ? "You are the FINAL approver — approving will mark this requisition Approved."
    : "You are the Manager (Step 1 of 2) — after your approval, an Admin must give final approval.";
  const Icon = isFinal ? AlertTriangle : Info;
  const cls = isFinal
    ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
    : "bg-blue-50 border-blue-300 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200";
  if (compact) {
    return (
      <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border mr-1 align-middle ${cls}`}>
        <Icon className="w-3 h-3" /> {isFinal ? "Final approver" : "Step 1 of 2"}
      </span>
    );
  }
  return (
    <div className={`flex items-start gap-2 border rounded-md p-3 text-sm ${cls}`}>
      <Icon className="w-4 h-4 mt-0.5" />
      <div>{text}</div>
    </div>
  );
}

function DecisionDialog({
  decision,
  onClose,
  onSubmit,
  serverError,
  clearServerError,
}: {
  decision: { pr: any; step: 1 | 2; approved: boolean } | null;
  onClose: () => void;
  onSubmit: (comments: string) => Promise<void>;
  serverError: string | null;
  clearServerError: () => void;
}) {
  const [comments, setComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (decision) {
      setComments("");
      setTouched(false);
    }
  }, [decision]);
  if (!decision) return null;
  const { pr, step, approved } = decision;
  const trimmed = comments.trim();
  const validationError =
    trimmed.length < 3
      ? "Comments are required (min 3 characters)."
      : trimmed.length > 1000
        ? "Comments must be under 1000 characters."
        : null;
  const title = approved
    ? `Approve ${pr.pr_number} — ${step === 2 ? "Final (Admin)" : "Step 1 (Manager)"}`
    : `Reject ${pr.pr_number}`;
  return (
    <Dialog open={!!decision} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <ApprovalBanner step={step} />
          <div className="text-sm">
            <div className="text-muted-foreground">Requisition</div>
            <div className="font-medium">{pr.pr_number} — {pr.title}</div>
            <div className="text-xs text-muted-foreground mt-1">
              Current status: <span className="font-medium">{pr.status}</span> · Acting on Step {step}
              {step === 2 ? " (final Admin approval)" : " (Manager approval)"}
            </div>
          </div>
          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5" />
              <div>
                <div className="font-medium">Approval blocked</div>
                <div className="text-xs">{serverError}</div>
              </div>
            </div>
          )}
          <div>
            <Label>
              {approved ? "Approval" : "Rejection"} comments <span className="text-destructive">*</span>
            </Label>
            <Textarea
              rows={4}
              value={comments}
              onChange={(e) => {
                setComments(e.target.value);
                if (serverError) clearServerError();
              }}
              onBlur={() => setTouched(true)}
              placeholder={approved ? "Add a note for the requester and audit trail" : "Explain why this requisition is being rejected"}
              aria-invalid={touched && !!validationError}
            />
            {touched && validationError ? (
              <p className="text-xs text-destructive mt-1">{validationError}</p>
            ) : (
              <p className="text-xs text-muted-foreground mt-1">Visible to requester and stored in approval history.</p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            variant={approved ? "default" : "destructive"}
            disabled={!!validationError || saving}
            onClick={async () => {
              setTouched(true);
              if (validationError) return;
              setSaving(true);
              try {
                await onSubmit(trimmed);
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Submitting..." : approved ? "Confirm approval" : "Confirm rejection"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


