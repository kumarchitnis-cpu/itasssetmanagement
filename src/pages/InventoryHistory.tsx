import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { History, Download, RefreshCw } from "lucide-react";
import { downloadCsv } from "@/lib/csvUtils";
import { StatsCard } from "@/components/StatsCard";

type Entry = {
  id: string;
  at: string;
  source: "Stock Movement" | "GRN Receipt" | "Reservation" | "Transfer";
  action: string;
  item: string;
  sku?: string;
  qty: number;
  location: string;
  reference: string;
  userId?: string | null;
  notes?: string;
};

const SOURCES: Entry["source"][] = ["Stock Movement", "GRN Receipt", "Reservation", "Transfer"];

function useHistory() {
  return useQuery({
    queryKey: ["inv-history"],
    queryFn: async (): Promise<{ entries: Entry[]; users: Record<string, string> }> => {
      const [movements, grnLines, reservations, transferItems, profiles] = await Promise.all([
        supabase.from("stock_movements" as any)
          .select("*").order("created_at", { ascending: false }).limit(500),
        supabase.from("grn_line_items" as any)
          .select("*, grn:grn(grn_number, received_date, warehouse, status, created_by)")
          .order("created_at", { ascending: false }).limit(500),
        supabase.from("inventory_reservations" as any)
          .select("*, item:inventory_items(sku, name), warehouse:warehouses(name)")
          .order("updated_at", { ascending: false }).limit(500),
        supabase.from("stock_transfer_items" as any)
          .select("*, transfer:stock_transfers(transfer_number, transfer_date, status, initiated_by, from_warehouse_id, to_warehouse_id, from:warehouses!stock_transfers_from_warehouse_id_fkey(name), to:warehouses!stock_transfers_to_warehouse_id_fkey(name))")
          .order("id", { ascending: false }).limit(500),
        supabase.from("profiles" as any).select("id, full_name, email"),
      ]);

      const users: Record<string, string> = {};
      ((profiles.data as any[]) || []).forEach((p: any) => { users[p.id] = p.full_name || p.email || p.id; });

      const entries: Entry[] = [];

      ((movements.data as any[]) || []).forEach((m: any) => {
        entries.push({
          id: `mv-${m.id}`,
          at: m.created_at || m.movement_date,
          source: "Stock Movement",
          action: m.movement_type || "Movement",
          item: m.item_description || m.serial_number || "—",
          qty: Number(m.quantity || 0),
          location: m.location || "—",
          reference: m.reference_number || m.reference_type || "—",
          userId: m.user_id || m.created_by,
          notes: m.notes || "",
        });
      });

      ((grnLines.data as any[]) || []).forEach((l: any) => {
        entries.push({
          id: `grn-${l.id}`,
          at: l.created_at || l.grn?.received_date,
          source: "GRN Receipt",
          action: `Received (${l.grn?.status || "—"})`,
          item: l.description || l.item_code || "—",
          sku: l.item_code || undefined,
          qty: Number(l.accepted_qty ?? l.received_qty ?? 0),
          location: l.location || l.grn?.warehouse || "—",
          reference: l.grn?.grn_number || "—",
          userId: l.created_by || l.grn?.created_by,
          notes: [l.batch_number && `Batch ${l.batch_number}`, l.serial_number && `SN ${l.serial_number}`, l.remarks]
            .filter(Boolean).join(" · "),
        });
      });

      ((reservations.data as any[]) || []).forEach((r: any) => {
        entries.push({
          id: `rsv-${r.id}`,
          at: r.updated_at || r.created_at,
          source: "Reservation",
          action: `Reservation ${r.status || "active"}`,
          item: r.item?.name || r.item_description || "—",
          sku: r.item?.sku,
          qty: Number(r.quantity || 0),
          location: r.warehouse?.name || "—",
          reference: r.reference_number || r.reference_type || "—",
          userId: r.created_by,
          notes: r.reason || "",
        });
      });

      ((transferItems.data as any[]) || []).forEach((t: any) => {
        entries.push({
          id: `trf-${t.id}`,
          at: t.transfer?.transfer_date || null,
          source: "Transfer",
          action: `Transfer ${t.transfer?.status || "Draft"}`,
          item: t.item_description || t.serial_number || "—",
          qty: Number(t.quantity || 0),
          location: `${t.transfer?.from?.name || "—"} → ${t.transfer?.to?.name || "—"}`,
          reference: t.transfer?.transfer_number || "—",
          userId: t.transfer?.initiated_by,
          notes: "",
        });
      });

      entries.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
      return { entries, users };
    },
  });
}

export default function InventoryHistory() {
  const { data, isFetching, refetch } = useHistory();
  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const entries = data?.entries || [];
  const users = data?.users || {};

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (source !== "all" && e.source !== source) return false;
      if (from && (!e.at || e.at.slice(0, 10) < from)) return false;
      if (to && (!e.at || e.at.slice(0, 10) > to)) return false;
      if (!q) return true;
      return [e.item, e.sku, e.reference, e.action, e.location, users[e.userId || ""]]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [entries, source, search, from, to, users]);

  const exportCsv = () => {
    downloadCsv(
      `inventory-history-${new Date().toISOString().slice(0, 10)}.csv`,
      filtered.map((e) => ({
        timestamp: e.at || "",
        source: e.source,
        action: e.action,
        item: e.item,
        sku: e.sku || "",
        quantity: e.qty,
        location: e.location,
        reference: e.reference,
        user: users[e.userId || ""] || "",
        notes: e.notes || "",
      })),
    );
  };

  const counts = useMemo(
    () => SOURCES.map((s) => ({ s, n: entries.filter((e) => e.source === s).length })),
    [entries],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Inventory Movement History</h1>
        <p className="text-muted-foreground">
          Every stock movement, GRN receipt, reservation change and transfer with timestamps and user info
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {counts.map((c) => <StatsCard key={c.s} title={c.s} value={String(c.n)} icon={History} />)}
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="hist-search">Search</Label>
              <Input id="hist-search" className="w-56" placeholder="Item, ref, user…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div>
              <Label>Source</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  {SOURCES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label htmlFor="hist-from">From</Label><Input id="hist-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><Label htmlFor="hist-to">To</Label><Input id="hist-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`w-4 h-4 mr-1 ${isFetching ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Button size="sm" onClick={exportCsv}><Download className="w-4 h-4 mr-1" /> Export CSV</Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead><TableHead>Source</TableHead><TableHead>Action</TableHead>
                <TableHead>Item</TableHead><TableHead className="text-right">Qty</TableHead>
                <TableHead>Location</TableHead><TableHead>Reference</TableHead><TableHead>User</TableHead><TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.slice(0, 500).map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap text-xs">{e.at ? new Date(e.at).toLocaleString() : "—"}</TableCell>
                  <TableCell><Badge variant="secondary">{e.source}</Badge></TableCell>
                  <TableCell>{e.action}</TableCell>
                  <TableCell className="font-medium">{e.item}{e.sku ? <span className="ml-1 font-mono text-xs text-muted-foreground">{e.sku}</span> : null}</TableCell>
                  <TableCell className="text-right">{e.qty}</TableCell>
                  <TableCell>{e.location}</TableCell>
                  <TableCell className="font-mono text-xs">{e.reference}</TableCell>
                  <TableCell>{users[e.userId || ""] || "—"}</TableCell>
                  <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">{e.notes || "—"}</TableCell>
                </TableRow>
              ))}
              {!filtered.length && (
                <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No history entries match these filters</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
