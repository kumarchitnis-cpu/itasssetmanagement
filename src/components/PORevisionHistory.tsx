import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { History } from "lucide-react";

export function PORevisionHistory({ poId }: { poId: string }) {
  const { data: revs } = useQuery({
    queryKey: ["po-revisions", poId],
    queryFn: async () => {
      const { data } = await supabase
        .from("po_revisions" as any)
        .select("*")
        .eq("po_id", poId)
        .order("revision_no", { ascending: false });
      return (data as any[]) || [];
    },
  });

  if (!revs?.length) return null;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 p-4 border-b bg-muted/30">
        <History className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">Revision History</h2>
        <Badge variant="outline" className="ml-auto">{revs.length}</Badge>
      </div>
      <ul className="divide-y">
        {revs.map((r) => {
          const snap = r.snapshot?.po || {};
          const items = r.snapshot?.line_items || [];
          const total = items.reduce((s: number, li: any) => s + Number(li.amount || 0), 0);
          return (
            <li key={r.id} className="p-4 flex items-start justify-between gap-4">
              <div>
                <div className="font-medium">Revision {r.revision_no}</div>
                <div className="text-xs text-muted-foreground">{new Date(r.revised_at).toLocaleString()}</div>
                {r.notes && <div className="text-sm mt-1">{r.notes}</div>}
              </div>
              <div className="text-right text-sm">
                <div className="text-muted-foreground">Prior total</div>
                <div className="font-semibold">₹{total.toLocaleString()}</div>
                {snap.status && <Badge variant="outline" className="mt-1">{snap.status}</Badge>}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
