import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Paperclip, Trash2, MessageSquare, Send, AlertTriangle, Ban, Download } from "lucide-react";
import { toast } from "@/hooks/use-toast";

const RECUR = ["weekly", "monthly", "quarterly", "yearly"];

export function PREnhancementsPanel({
  form,
  setForm,
  pr,
  readOnly,
  currentUid,
  onCancelled,
}: {
  form: any;
  setForm: (v: any) => void;
  pr: any | null;
  readOnly: boolean;
  currentUid: string | null;
  onCancelled?: () => void;
}) {
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");
  const [attachments, setAttachments] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const canCancel =
    !!pr?.id &&
    pr.requester_id === currentUid &&
    ["Draft", "Pending Manager Approval", "Pending Admin Approval"].includes(pr.status);

  const loadThreads = async (prId: string) => {
    const [{ data: cmts }, { data: atts }] = await Promise.all([
      supabase.from("pr_comments" as any).select("*").eq("pr_id", prId).order("created_at", { ascending: true }),
      supabase.from("pr_attachments" as any).select("*").eq("pr_id", prId).order("created_at", { ascending: false }),
    ]);
    const rows = (cmts as any[]) || [];
    const uids = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
    let nameMap: Record<string, string> = {};
    if (uids.length) {
      const { data: profs } = await supabase.from("profiles").select("id, full_name, email").in("id", uids);
      nameMap = Object.fromEntries((profs || []).map((p: any) => [p.id, p.full_name || p.email || p.id]));
    }
    setComments(rows.map((r) => ({ ...r, user_name: nameMap[r.user_id] || "—" })));
    setAttachments((atts as any[]) || []);
  };

  useEffect(() => {
    if (pr?.id) loadThreads(pr.id);
    else {
      setComments([]);
      setAttachments([]);
    }
  }, [pr?.id]);

  const postComment = async () => {
    if (!newComment.trim() || !pr?.id) return;
    const { error } = await supabase
      .from("pr_comments" as any)
      .insert({ pr_id: pr.id, user_id: currentUid, comment: newComment.trim() });
    if (error) {
      toast({ title: "Comment failed", description: error.message, variant: "destructive" });
      return;
    }
    setNewComment("");
    loadThreads(pr.id);
  };

  const uploadFile = async (file: File) => {
    if (!pr?.id) {
      toast({ title: "Save the requisition first", description: "Attachments require a saved PR.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const path = `${pr.id}/${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage.from("pr-attachments").upload(path, file);
      if (upErr) throw upErr;
      const { error: insErr } = await supabase.from("pr_attachments" as any).insert({
        pr_id: pr.id,
        file_url: path,
        file_name: file.name,
        size_bytes: file.size,
        content_type: file.type,
        uploaded_by: currentUid,
      });
      if (insErr) throw insErr;
      loadThreads(pr.id);
      toast({ title: "Attachment uploaded" });
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = async (a: any) => {
    await supabase.storage.from("pr-attachments").remove([a.file_url]);
    await supabase.from("pr_attachments" as any).delete().eq("id", a.id);
    if (pr?.id) loadThreads(pr.id);
  };

  const downloadAttachment = async (a: any) => {
    const { data } = await supabase.storage.from("pr-attachments").createSignedUrl(a.file_url, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
  };

  const cancelPR = async () => {
    if (!pr?.id) return;
    setCancelling(true);
    const { error } = await supabase
      .from("purchase_requisitions" as any)
      .update({
        status: "Cancelled",
        cancelled_at: new Date().toISOString(),
        cancelled_by: currentUid,
        cancelled_reason: cancelReason || null,
      })
      .eq("id", pr.id);
    setCancelling(false);
    if (error) {
      toast({ title: "Cancel failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Requisition cancelled" });
    onCancelled?.();
  };

  return (
    <div className="space-y-4 border-t pt-4">
      <fieldset disabled={readOnly} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Cost Center</Label>
            <Input value={form.cost_center || ""} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} placeholder="CC-1001" />
          </div>
          <div>
            <Label>Project Code</Label>
            <Input value={form.project_code || ""} onChange={(e) => setForm({ ...form, project_code: e.target.value })} placeholder="PRJ-2026-01" />
          </div>
          <div className="flex items-center justify-between rounded border p-2">
            <div className="flex items-center gap-2 text-sm">
              <AlertTriangle className="w-4 h-4 text-destructive" /> Emergency purchase
            </div>
            <Switch checked={!!form.is_emergency} onCheckedChange={(v) => setForm({ ...form, is_emergency: v })} />
          </div>
          <div className="flex items-center justify-between rounded border p-2">
            <span className="text-sm">Recurring requisition</span>
            <Switch checked={!!form.is_recurring} onCheckedChange={(v) => setForm({ ...form, is_recurring: v })} />
          </div>
          {form.is_recurring && (
            <>
              <div>
                <Label>Recurrence Interval</Label>
                <Select
                  value={form.recurrence_interval || "monthly"}
                  onValueChange={(v) => setForm({ ...form, recurrence_interval: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RECUR.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Next Recurrence Date</Label>
                <Input
                  type="date"
                  value={form.next_recurrence_date || ""}
                  onChange={(e) => setForm({ ...form, next_recurrence_date: e.target.value })}
                />
              </div>
            </>
          )}
        </div>
      </fieldset>

      {pr?.id && (
        <>
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Paperclip className="w-4 h-4" /> Attachments ({attachments.length})
            </Label>
            <div className="flex gap-2 items-center">
              <Input
                type="file"
                onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0])}
                disabled={uploading}
                className="max-w-sm"
              />
              {uploading && <span className="text-xs text-muted-foreground">Uploading…</span>}
            </div>
            <div className="space-y-1">
              {attachments.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-sm border rounded px-2 py-1">
                  <span className="truncate">{a.file_name}</span>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" onClick={() => downloadAttachment(a)} title="Download">
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                    {(a.uploaded_by === currentUid || pr.requester_id === currentUid) && (
                      <Button size="icon" variant="ghost" onClick={() => removeAttachment(a)} title="Remove">
                        <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {!attachments.length && <p className="text-xs text-muted-foreground">No attachments yet.</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" /> Comments ({comments.length})
            </Label>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div key={c.id} className="border rounded p-2 text-sm">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{c.user_name}</span>
                    <span>{new Date(c.created_at).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap">{c.comment}</div>
                </div>
              ))}
              {!comments.length && <p className="text-xs text-muted-foreground">No comments yet.</p>}
            </div>
            <div className="flex gap-2">
              <Textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Leave a comment…"
                rows={2}
              />
              <Button onClick={postComment} disabled={!newComment.trim()}>
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {canCancel && (
            <div className="space-y-2 border-t pt-3">
              <Label className="flex items-center gap-2 text-destructive">
                <Ban className="w-4 h-4" /> Cancel Requisition
              </Label>
              <Textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                rows={2}
              />
              <Button variant="destructive" size="sm" onClick={cancelPR} disabled={cancelling}>
                Cancel this PR
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
