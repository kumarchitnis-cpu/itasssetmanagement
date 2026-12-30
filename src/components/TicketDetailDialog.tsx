import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { format } from "date-fns";
import { MessageSquare, Trash2, Send } from "lucide-react";
import { toast } from "@/hooks/use-toast";

function AttachmentLink({ attachmentUrl }: { attachmentUrl: string }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    async function getUrl() {
      // If it's already a full URL (legacy public URL), use it directly
      if (attachmentUrl.startsWith("http")) {
        setSignedUrl(attachmentUrl);
        return;
      }
      const { data, error } = await supabase.storage
        .from("ticket-attachments")
        .createSignedUrl(attachmentUrl, 3600);
      if (!error && data?.signedUrl) {
        setSignedUrl(data.signedUrl);
      }
    }
    getUrl();
  }, [attachmentUrl]);

  return (
    <div>
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">Attachment</h3>
      {signedUrl ? (
        <a
          href={signedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm text-primary hover:underline bg-muted/30 rounded-lg px-3 py-2"
        >
          📎 View Attachment
        </a>
      ) : (
        <span className="text-sm text-muted-foreground">Loading...</span>
      )}
    </div>
  );
}

const STATUS_COLORS: Record<string, string> = {
  Open: "bg-yellow-100 text-yellow-800",
  "In Progress": "bg-blue-100 text-blue-800",
  Closed: "bg-green-100 text-green-800",
};

const PRIORITY_COLORS: Record<string, string> = {
  Low: "bg-muted text-muted-foreground",
  Medium: "bg-yellow-100 text-yellow-800",
  High: "bg-orange-100 text-orange-800",
  Critical: "bg-red-100 text-red-800",
};

interface TicketDetailDialogProps {
  ticket: any | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TicketDetailDialog({ ticket, open, onOpenChange }: TicketDetailDialogProps) {
  const [comment, setComment] = useState("");
  const queryClient = useQueryClient();

  const { data: comments, isLoading: commentsLoading } = useQuery({
    queryKey: ["ticket-comments", ticket?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticket_comments")
        .select("*, profiles(full_name, email)")
        .eq("ticket_id", ticket!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!ticket?.id && open,
  });

  const addComment = useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase.from("ticket_comments").insert({
        ticket_id: ticket!.id,
        user_id: user.id,
        comment: comment.trim(),
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ticket-comments", ticket?.id] });
      setComment("");
      toast({ title: "Comment added" });
    },
    onError: (err: any) => {
      toast({ title: "Error adding comment", description: err.message, variant: "destructive" });
    },
  });

  const deleteComment = useMutation({
    mutationFn: async (commentId: string) => {
      const { error } = await supabase.from("ticket_comments").delete().eq("id", commentId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ticket-comments", ticket?.id] });
      toast({ title: "Comment deleted" });
    },
  });

  if (!ticket) return null;

  const DetailRow = ({ label, value }: { label: string; value: string | null | undefined }) => (
    <div className="flex justify-between py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value || "—"}</span>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span className="font-mono">{ticket.ticket_number}</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[ticket.status]}`}>
              {ticket.status}
            </span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${PRIORITY_COLORS[ticket.priority]}`}>
              {ticket.priority}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Ticket Info */}
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">Ticket Info</h3>
            <div className="bg-muted/30 rounded-lg p-3">
              <DetailRow label="Type" value={ticket.ticket_type} />
              <DetailRow label="Created" value={ticket.created_at ? format(new Date(ticket.created_at), "MMM d, yyyy h:mm a") : undefined} />
              <DetailRow label="Updated" value={ticket.updated_at ? format(new Date(ticket.updated_at), "MMM d, yyyy h:mm a") : undefined} />
            </div>
          </div>

          {/* Employee Details */}
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">Employee Details</h3>
            <div className="bg-muted/30 rounded-lg p-3">
              <DetailRow label="Name" value={ticket.employee_name} />
              <DetailRow label="Employee ID" value={ticket.employee_id} />
              <DetailRow label="Designation" value={ticket.designation} />
              <DetailRow label="Department" value={ticket.department} />
            </div>
          </div>

          {/* Asset Details */}
          {(ticket.asset_make || ticket.asset_model || ticket.serial_number) && (
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">Asset Details</h3>
              <div className="bg-muted/30 rounded-lg p-3">
                <DetailRow label="Make" value={ticket.asset_make} />
                <DetailRow label="Model" value={ticket.asset_model} />
                <DetailRow label="Serial Number" value={ticket.serial_number} />
                <DetailRow label="Purchase Date" value={ticket.purchase_date ? format(new Date(ticket.purchase_date), "MMM d, yyyy") : undefined} />
                <DetailRow label="Warranty" value={ticket.warranty_period} />
              </div>
            </div>
          )}

          {/* Description */}
          {ticket.description && (
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2">Description</h3>
              <p className="text-sm text-foreground bg-muted/30 rounded-lg p-3 whitespace-pre-wrap">{ticket.description}</p>
            </div>
          )}

          {/* Attachment */}
          {ticket.attachment_url && (
            <AttachmentLink attachmentUrl={ticket.attachment_url} />
          )}

          <Separator />

          {/* Comments */}
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              Comments ({comments?.length || 0})
            </h3>

            <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
              {commentsLoading ? (
                <p className="text-sm text-muted-foreground">Loading comments...</p>
              ) : !comments?.length ? (
                <p className="text-sm text-muted-foreground italic">No comments yet</p>
              ) : (
                comments.map((c: any) => (
                  <div key={c.id} className="bg-muted/40 rounded-lg p-3 group">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-foreground">
                        {(c.profiles as any)?.full_name || (c.profiles as any)?.email || "Unknown"}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(c.created_at), "MMM d, h:mm a")}
                        </span>
                        <button
                          onClick={() => deleteComment.mutate(c.id)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity text-destructive hover:text-destructive/80"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-foreground whitespace-pre-wrap">{c.comment}</p>
                  </div>
                ))
              )}
            </div>

            {/* Add comment */}
            <div className="flex gap-2">
              <Textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1"
              />
              <Button
                size="sm"
                className="self-end"
                onClick={() => addComment.mutate()}
                disabled={!comment.trim() || addComment.isPending}
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
