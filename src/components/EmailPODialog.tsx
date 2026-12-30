import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { Loader2, Send } from "lucide-react";

interface EmailPODialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purchaseOrder: any;
}

export function EmailPODialog({ open, onOpenChange, purchaseOrder }: EmailPODialogProps) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  // Pre-fill when dialog opens
  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen && purchaseOrder) {
      const vendorEmail = purchaseOrder.vendors?.contact_email || "";
      setTo(vendorEmail);
      setSubject(`Purchase Order ${purchaseOrder.po_number}`);
      setBody(
        `Dear ${purchaseOrder.vendors?.vendor_name || "Vendor"},\n\nPlease find attached the Purchase Order ${purchaseOrder.po_number} dated ${new Date(purchaseOrder.purchase_date).toLocaleDateString()}.\n\nPlease review and confirm.\n\nBest regards,\nProcure Management`
      );
    }
    onOpenChange(isOpen);
  };

  const handleSend = async () => {
    if (!to) {
      toast({ title: "Recipient email is required", variant: "destructive" });
      return;
    }

    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-po-email", {
        body: {
          to,
          subject,
          body_text: body,
          po_id: purchaseOrder.id,
          po_number: purchaseOrder.po_number,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast({ title: "Email sent successfully" });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Failed to send email",
        description: err.message || "Please check email configuration",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Email Purchase Order</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="email-to">To</Label>
            <Input
              id="email-to"
              type="email"
              placeholder="vendor@example.com"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="email-subject">Subject</Label>
            <Input
              id="email-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="email-body">Message</Label>
            <Textarea
              id="email-body"
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending}>
              {sending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Send className="h-4 w-4 mr-2" />
              )}
              Send Email
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
