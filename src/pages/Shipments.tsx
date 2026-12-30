import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatsCard } from "@/components/StatsCard";
import { ShipmentDialog } from "@/components/ShipmentDialog";
import { ShipmentTrackingDialog } from "@/components/ShipmentTrackingDialog";
import { toast } from "@/hooks/use-toast";
import { useUserRole } from "@/hooks/useUserRole";
import { Plus, Truck, ExternalLink, MapPin, PackageCheck, AlertTriangle, Clock, Pencil, Trash2 } from "lucide-react";
import {
  SHIPMENT_STATUSES,
  etaDays,
  statusLabel,
  statusVariant,
  trackingUrlFor,
} from "@/lib/courierTracking";

export default function Shipments() {
  const { role } = useUserRole();
  const isPriv = role === "admin" || role === "manager";
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [tracking, setTracking] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: shipments, refetch } = useQuery({
    queryKey: ["shipments"],
    queryFn: async () =>
      ((await supabase
        .from("shipments" as any)
        .select("*, vendors(vendor_name), purchase_orders(po_number)")
        .order("created_at", { ascending: false })).data as any[]) || [],
  });

  const rows = useMemo(() => {
    const list = (shipments as any[]) || [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      const matchStatus = statusFilter === "all" || s.status === statusFilter;
      const matchQ =
        !q ||
        [s.shipment_number, s.tracking_number, s.courier_name, s.vendors?.vendor_name, s.purchase_orders?.po_number, s.destination]
          .some((v: any) => String(v || "").toLowerCase().includes(q));
      return matchStatus && matchQ;
    });
  }, [shipments, search, statusFilter]);

  const stats = useMemo(() => {
    const list = (shipments as any[]) || [];
    return {
      total: list.length,
      transit: list.filter((s) => ["picked_up", "in_transit", "out_for_delivery"].includes(s.status)).length,
      delivered: list.filter((s) => s.status === "delivered").length,
      late: list.filter((s) => {
        const d = etaDays(s.eta_date);
        return s.status !== "delivered" && d !== null && d < 0;
      }).length,
    };
  }, [shipments]);

  const remove = async (s: any) => {
    if (!window.confirm(`Delete shipment ${s.shipment_number}?`)) return;
    const { error } = await supabase.from("shipments" as any).delete().eq("id", s.id);
    if (error) return toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    toast({ title: "Shipment deleted" });
    refetch();
  };

  const current = useMemo(
    () => (tracking ? ((shipments as any[]) || []).find((s) => s.id === tracking.id) || tracking : null),
    [tracking, shipments],
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold">Shipment Tracking</h1>
          <p className="text-muted-foreground">
            Courier integration, tracking numbers, delivery ETAs, proof of delivery, GPS and customs paperwork
          </p>
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" /> New Shipment
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatsCard title="Total shipments" value={String(stats.total)} icon={Truck} />
        <StatsCard title="In transit" value={String(stats.transit)} icon={Clock} />
        <StatsCard title="Delivered" value={String(stats.delivered)} icon={PackageCheck} />
        <StatsCard title="Past ETA" value={String(stats.late)} icon={AlertTriangle} />
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="Search shipment #, tracking #, courier, PO or vendor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {SHIPMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Shipment</TableHead>
                <TableHead>PO / Vendor</TableHead>
                <TableHead>Courier</TableHead>
                <TableHead>Tracking #</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>ETA</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                    No shipments yet.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((s) => {
                  const d = etaDays(s.eta_date);
                  const url = trackingUrlFor(s);
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        <button className="underline" onClick={() => setTracking(s)}>{s.shipment_number}</button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-sm">{s.purchase_orders?.po_number || "—"}</div>
                        <div className="text-xs text-muted-foreground">{s.vendors?.vendor_name || "—"}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{s.courier_name || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{s.tracking_number || "—"}</TableCell>
                      <TableCell><Badge variant={statusVariant(s.status)}>{statusLabel(s.status)}</Badge></TableCell>
                      <TableCell className="whitespace-nowrap">
                        {s.eta_date || "—"}
                        {s.status !== "delivered" && d !== null && (
                          <div className={`text-xs ${d < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                            {d < 0 ? `${Math.abs(d)}d overdue` : `in ${d}d`}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{s.destination || "—"}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setTracking(s)} title="Track">
                          <MapPin className="w-4 h-4" />
                        </Button>
                        {url && (
                          <Button size="sm" variant="ghost" title="Courier site" onClick={() => window.open(url, "_blank", "noopener")}>
                            <ExternalLink className="w-4 h-4" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => { setEditing(s); setOpen(true); }} title="Edit">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        {isPriv && (
                          <Button size="sm" variant="ghost" onClick={() => remove(s)} title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <ShipmentDialog open={open} onOpenChange={setOpen} shipment={editing} onSaved={refetch} />
      <ShipmentTrackingDialog
        shipment={current}
        onOpenChange={(o) => !o && setTracking(null)}
        onChanged={refetch}
        canEdit
      />
    </div>
  );
}
