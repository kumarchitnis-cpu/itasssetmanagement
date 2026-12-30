import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { ExternalLink, Copy, ShieldCheck } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset: {
    id: string;
    serial_number: string | null;
    make: string | null;
    model: string | null;
  };
  onVerified?: () => void;
}

const APPLE_URL = "https://checkcoverage.apple.com";

export function AppleCoverageDialog({ open, onOpenChange, asset, onVerified }: Props) {
  const [status, setStatus] = useState<"Active" | "Expired" | "Not Found">("Active");
  const [endDate, setEndDate] = useState("");
  const [hasAppleCarePlus, setHasAppleCarePlus] = useState(false);
  const [coverageDetail, setCoverageDetail] = useState("");
  const [notes, setNotes] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const copyAndOpen = async () => {
    if (asset.serial_number) {
      try { await navigator.clipboard.writeText(asset.serial_number); } catch { /* ignore */ }
      toast({ title: "Serial copied", description: "Paste it into Apple's coverage check page." });
    }
    window.open(APPLE_URL, "_blank", "noopener,noreferrer");
  };

  const handleSave = async () => {
    if (!asset.serial_number) {
      toast({ title: "Missing serial number", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const userId = userRes.user?.id ?? null;

      const lookupStatus = status === "Not Found" ? "not_found" : "success";
      const coverageType = hasAppleCarePlus
        ? `AppleCare+${coverageDetail ? ` — ${coverageDetail}` : ""}`
        : (coverageDetail || "Apple Limited Warranty");

      const { error } = await supabase
        .from("assets")
        .update({
          warranty_status: status,
          warranty_end: endDate || null,
          warranty_lookup_status: lookupStatus,
          support_level: coverageType,
          service_tag_coverage: `Verified at ${APPLE_URL} on ${new Date().toISOString().slice(0, 10)}${notes ? ` — ${notes}` : ""}`,
          warranty_error_message: null,
          apple_coverage_verified: status !== "Not Found",
          apple_coverage_verified_at: new Date().toISOString(),
          apple_coverage_verified_by: userId,
          apple_coverage_source: "manual_checkcoverage",
          apple_coverage_notes: notes || null,
          apple_coverage_screenshot_url: screenshotUrl || null,
        })
        .eq("id", asset.id);
      if (error) throw error;

      await supabase.rpc("log_audit_entry", {
        _action: "APPLE_COVERAGE_VERIFIED",
        _table_name: "assets",
        _record_id: asset.id,
        _new_data: {
          serial: asset.serial_number,
          status, endDate, hasAppleCarePlus, coverageDetail, notes,
        } as any,
      }).then(() => {}, () => { /* audit best-effort */ });

      toast({ title: "Coverage verified", description: `${asset.serial_number} marked as ${status}.` });
      onOpenChange(false);
      onVerified?.();
    } catch (e: any) {
      toast({ title: "Could not save", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" /> Verify Apple Coverage
          </DialogTitle>
          <DialogDescription>
            Apple does not provide a public warranty API. Open Apple's official coverage page,
            confirm what it shows for this serial, and record the result here.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border bg-muted/40 p-3 space-y-2">
            <div className="text-sm">
              <span className="text-muted-foreground">Serial:</span>{" "}
              <span className="font-mono">{asset.serial_number || "—"}</span>
            </div>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={copyAndOpen}>
                <Copy className="h-3 w-3 mr-1" /> Copy serial & open Apple
                <ExternalLink className="h-3 w-3 ml-1" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Status shown by Apple</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as any)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Expired">Expired</SelectItem>
                  <SelectItem value="Not Found">Not Found</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Coverage end date</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="acplus"
              checked={hasAppleCarePlus}
              onCheckedChange={(v) => setHasAppleCarePlus(v === true)}
            />
            <Label htmlFor="acplus" className="cursor-pointer">
              AppleCare+ coverage shown on Apple's page
            </Label>
          </div>

          <div>
            <Label>Coverage detail (optional)</Label>
            <Input
              placeholder="e.g. Hardware + ADP, 3 years"
              value={coverageDetail}
              onChange={(e) => setCoverageDetail(e.target.value)}
            />
          </div>

          <div>
            <Label>Notes (optional)</Label>
            <Textarea
              placeholder="Anything else Apple's page reported"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <div>
            <Label>Screenshot URL (optional)</Label>
            <Input
              placeholder="Link to a stored screenshot of Apple's confirmation"
              value={screenshotUrl}
              onChange={(e) => setScreenshotUrl(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save verification"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
