import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Html5Qrcode } from "html5-qrcode";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";

export function QRScannerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const scannerId = "qr-reader-region";
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [scanning, setScanning] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const start = async () => {
      try {
        const s = new Html5Qrcode(scannerId);
        scannerRef.current = s;
        setScanning(true);
        await s.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          async (text) => {
            await handleScan(text);
            await stop();
            onOpenChange(false);
          },
          () => {}
        );
      } catch (e: any) {
        toast({ title: "Camera error", description: e.message, variant: "destructive" });
        setScanning(false);
      }
    };
    const stop = async () => {
      try { await scannerRef.current?.stop(); scannerRef.current?.clear(); } catch {}
      scannerRef.current = null; setScanning(false);
    };
    start();
    return () => { stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleScan = async (text: string) => {
    // try JSON payload first
    let tag = text; let sn = "";
    try { const j = JSON.parse(text); tag = j.tag || tag; sn = j.sn || ""; } catch {}
    const { data } = await supabase.from("assets").select("id, serial_number, make, model")
      .or(`barcode_value.eq.${tag},qr_value.eq.${text},serial_number.eq.${sn || tag}`)
      .limit(1).maybeSingle() as any;
    if (data?.id) {
      toast({ title: "Asset found", description: data.serial_number || `${data.make} ${data.model}` });
      navigate(`/assets/${data.id}`);
    } else {
      toast({ title: "No match", description: text, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Scan barcode / QR</DialogTitle></DialogHeader>
        <div id={scannerId} className="w-full aspect-square bg-black rounded" />
        <div className="flex justify-end"><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></div>
      </DialogContent>
    </Dialog>
  );
}
