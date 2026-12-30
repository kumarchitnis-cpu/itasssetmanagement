import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelPO } from "@/lib/poActions";
import { AlertTriangle } from "lucide-react";

export function POCancelDialog({
  open, onOpenChange, po, onCancelled,
}: { open: boolean; onOpenChange: (v: boolean) => void; po: any; onCancelled?: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const ok = await cancelPO(po.id, po.po_number, reason);
    setBusy(false);
    if (ok) { onCancelled?.(); onOpenChange(false); setReason(""); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-destructive" /> Cancel PO {po?.po_number}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            This marks the PO as cancelled. Line items and history are preserved.
          </p>
          <div>
            <Label>Reason *</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Explain why this PO is being cancelled…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Keep PO</Button>
          <Button variant="destructive" onClick={submit} disabled={busy || !reason.trim()}>{busy ? "Cancelling…" : "Confirm cancel"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
