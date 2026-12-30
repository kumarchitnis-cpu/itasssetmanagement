import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createLimiter } from "@/lib/concurrency";
import { toast } from "sonner";

type Filter = "all" | "missing" | "failed";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}

interface LogEntry {
  serial: string;
  ok: boolean;
  message: string;
}

export function BulkWarrantyDialog({ open, onOpenChange, onComplete }: Props) {
  const [filter, setFilter] = useState<Filter>("missing");
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [success, setSuccess] = useState(0);
  const [failed, setFailed] = useState(0);
  const [log, setLog] = useState<LogEntry[]>([]);
  const cancelRef = useRef(false);

  const reset = () => {
    setDone(0);
    setTotal(0);
    setSuccess(0);
    setFailed(0);
    setLog([]);
    cancelRef.current = false;
  };

  const start = async () => {
    reset();
    setRunning(true);
    try {
      let q = supabase.from("assets").select("id, make, serial_number, warranty_lookup_status, warranty_end");
      q = q.not("serial_number", "is", null);
      if (filter === "missing") q = q.or("warranty_lookup_status.is.null,warranty_end.is.null");
      if (filter === "failed") q = q.eq("warranty_lookup_status", "failed");
      const { data, error } = await q;
      if (error) throw error;
      const list = (data || []).filter((a) => a.serial_number && a.serial_number.trim().length >= 3);
      setTotal(list.length);
      if (list.length === 0) {
        toast.info("No assets match the selected filter");
        setRunning(false);
        return;
      }

      const run = createLimiter(3);
      await Promise.all(
        list.map((a) =>
          run(async () => {
            if (cancelRef.current) return;
            try {
              const { data: res, error: e } = await supabase.functions.invoke("warranty-lookup", {
                body: { assetId: a.id, serialNumber: a.serial_number, brand: a.make || undefined },
              });
              if (e) throw e;
              if (res?.error) throw new Error(res.error);
              const status = res?.result?.warranty?.status || "Updated";
              setSuccess((s) => s + 1);
              setLog((l) => [{ serial: a.serial_number!, ok: true, message: status }, ...l].slice(0, 200));
            } catch (err: any) {
              setFailed((f) => f + 1);
              setLog((l) => [{ serial: a.serial_number!, ok: false, message: err.message || "failed" }, ...l].slice(0, 200));
            } finally {
              setDone((d) => d + 1);
            }
          }),
        ),
      );
    } catch (e: any) {
      toast.error(e.message || "Bulk refresh failed");
    } finally {
      setRunning(false);
      onComplete();
    }
  };

  const cancel = () => {
    cancelRef.current = true;
  };

  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => (!running ? onOpenChange(o) : null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Bulk Warranty Refresh</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Scope</Label>
            <Select value={filter} onValueChange={(v) => setFilter(v as Filter)} disabled={running}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="missing">Missing warranty / never looked up</SelectItem>
                <SelectItem value="failed">Previously failed lookups</SelectItem>
                <SelectItem value="all">All assets with serial numbers</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {(running || done > 0) && (
            <>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>
                    {done} / {total}
                  </span>
                  <span>
                    <span className="text-emerald-600">{success} ok</span> · <span className="text-destructive">{failed} failed</span>
                  </span>
                </div>
                <Progress value={pct} />
              </div>

              <ScrollArea className="h-64 rounded border border-border">
                <ul className="divide-y divide-border text-xs">
                  {log.map((entry, i) => (
                    <li key={i} className="px-3 py-1.5 flex items-center gap-2">
                      {entry.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
                      )}
                      <span className="font-mono">{entry.serial}</span>
                      <span className="text-muted-foreground truncate">— {entry.message}</span>
                    </li>
                  ))}
                </ul>
              </ScrollArea>
            </>
          )}
        </div>

        <DialogFooter>
          {running ? (
            <Button variant="outline" onClick={cancel}>
              Stop after current
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={start}>
                {done > 0 ? "Run again" : "Start"}
                {running && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
