import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScanLine } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

/** Normalise a scanned payload (raw text or JSON QR) into a lookup key. */
export function parseScanPayload(text: string): { code: string; sku?: string; serial?: string } {
  const raw = (text || "").trim();
  try {
    const j = JSON.parse(raw);
    const sku = j.sku || j.SKU || undefined;
    const serial = j.sn || j.serial || j.serial_number || undefined;
    return { code: sku || serial || j.tag || raw, sku, serial };
  } catch {
    return { code: raw };
  }
}

/** Resolve a scanned code to an inventory item (SKU / barcode / QR value / name). */
export async function resolveInventoryScan(text: string) {
  const { code, sku } = parseScanPayload(text);
  const key = (sku || code || "").trim();
  if (!key) return null;
  const { data } = await supabase
    .from("inventory_items" as any)
    .select("*")
    .or(`sku.eq.${key},barcode_value.eq.${key},qr_value.eq.${text.trim()}`)
    .limit(1)
    .maybeSingle();
  return (data as any) || null;
}

export function ScanDialog({
  open,
  onOpenChange,
  onScan,
  title = "Scan barcode / QR",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onScan: (code: string) => void | Promise<void>;
  title?: string;
}) {
  const regionId = useRef(`scan-region-${Math.random().toString(36).slice(2)}`).current;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [manual, setManual] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const stop = async () => {
      try { await scannerRef.current?.stop(); scannerRef.current?.clear(); } catch { /* already stopped */ }
      scannerRef.current = null;
    };
    (async () => {
      try {
        const s = new Html5Qrcode(regionId);
        scannerRef.current = s;
        await s.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 160 } },
          async (text) => {
            if (cancelled) return;
            cancelled = true;
            await stop();
            await onScan(text);
            onOpenChange(false);
          },
          () => {},
        );
      } catch (e: any) {
        setCameraError(e?.message || "Camera unavailable — enter the code manually.");
      }
    })();
    return () => { cancelled = true; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submitManual = async () => {
    if (!manual.trim()) return toast({ title: "Enter or scan a code", variant: "destructive" });
    await onScan(manual.trim());
    setManual("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <div id={regionId} className="w-full aspect-video bg-black rounded overflow-hidden" />
        {cameraError && <p className="text-sm text-destructive">{cameraError}</p>}
        <div>
          <Label htmlFor={`${regionId}-manual`}>Or type / paste the code</Label>
          <div className="flex gap-2 mt-1">
            <Input
              id={`${regionId}-manual`}
              value={manual}
              autoFocus
              placeholder="SKU, barcode or serial"
              onChange={(e) => setManual(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") submitManual(); }}
            />
            <Button onClick={submitManual}>Use</Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Inline scan trigger + dialog. */
export function ScanButton({
  onScan,
  label = "Scan",
  size = "sm",
  variant = "outline",
  title,
}: {
  onScan: (code: string) => void | Promise<void>;
  label?: string;
  size?: "sm" | "default" | "icon";
  variant?: "outline" | "secondary" | "ghost" | "default";
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size={size} variant={variant} onClick={() => setOpen(true)}>
        <ScanLine className="w-4 h-4 mr-1" /> {label}
      </Button>
      <ScanDialog open={open} onOpenChange={setOpen} onScan={onScan} title={title} />
    </>
  );
}
