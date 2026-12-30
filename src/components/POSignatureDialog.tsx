import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { ShieldCheck } from "lucide-react";

async function sha256(text: string) {
  const buf = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function POSignatureDialog({
  open, onOpenChange, po, onSigned,
}: { open: boolean; onOpenChange: (v: boolean) => void; po: any; onSigned?: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const sign = async () => {
    if (!name.trim()) { toast({ title: "Full name is required", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      const nowIso = new Date().toISOString();
      const hash = await sha256(`${po.id}|${po.po_number}|${name}|${nowIso}|${uid}`);
      const { error } = await supabase
        .from("purchase_orders" as any)
        .update({
          status: "approved",
          signature_name: name.trim(),
          signature_hash: hash,
          signed_at: nowIso,
          signed_by: uid,
        })
        .eq("id", po.id);
      if (error) throw error;
      toast({ title: `PO ${po.po_number} signed & approved` });
      onSigned?.();
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: "Signature failed", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-primary" /> Sign & Approve PO</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Type your full legal name to affix a digital signature to <strong>{po?.po_number}</strong>.
            A SHA-256 hash of your name, timestamp and PO details will be stored as proof.
          </p>
          <div>
            <Label>Full name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jane A. Smith" autoFocus />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={sign} disabled={busy || !name.trim()}>{busy ? "Signing…" : "Sign & Approve"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
