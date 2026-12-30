import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Plus, Package, ClipboardCheck, XCircle, IndianRupee, FileText, Undo2, Search, Download } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GRNDialog } from "@/components/GRNDialog";
import { PRNDialog } from "@/components/PRNDialog";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { toast } from "@/hooks/use-toast";
import { downloadGRNPdf } from "@/lib/grnPdfGenerator";

const STATUS_COLORS: Record<string, string> = {
  "Draft": "bg-gray-100 text-gray-800",
  "Pending Inspection": "bg-amber-100 text-amber-800",
  "Approved": "bg-green-100 text-green-800",
  "Partially Received": "bg-blue-100 text-blue-800",
  "Completed": "bg-emerald-100 text-emerald-800",
  "Cancelled": "bg-red-100 text-red-800",
  "Rejected": "bg-red-100 text-red-800",
};

export default function GRN() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingGRN, setEditingGRN] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [prnFromGrn, setPrnFromGrn] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: grns, refetch } = useQuery({
    queryKey: ["grn"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grn")
        .select("*, purchase_orders(po_number, vendors(vendor_name))")
        .order("received_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: matchRows } = useQuery({
    queryKey: ["three-way-match"],
    queryFn: async () => (await supabase.from("three_way_match" as any).select("*")).data ?? [],
  });

  const matchMap = useMemo(() => {
    const m: Record<string, string> = {};
    (matchRows || []).forEach((r: any) => { m[r.po_id] = r.match_status; });
    return m;
  }, [matchRows]);

  const kpis = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      today: (grns || []).filter((g: any) => g.received_date === today).length,
      pendingInspection: (grns || []).filter((g: any) => g.status === "Pending Inspection").length,
      approved: (grns || []).filter((g: any) => ["Approved", "Completed"].includes(g.status)).length,
      rejected: (grns || []).filter((g: any) => g.status === "Rejected").length,
      totalValue: (grns || []).reduce((s: number, g: any) => s + Number(g.grand_total || 0), 0),
    };
  }, [grns]);

  const filtered = useMemo(() => {
    return (grns || []).filter((g: any) => {
      if (statusFilter !== "all" && g.status !== statusFilter) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (g.grn_number || "").toLowerCase().includes(q)
        || (g.purchase_orders?.po_number || "").toLowerCase().includes(q)
        || (g.purchase_orders?.vendors?.vendor_name || "").toLowerCase().includes(q)
        || (g.warehouse || "").toLowerCase().includes(q);
    });
  }, [grns, search, statusFilter]);

  const handleDelete = async (id: string) => {
    const item = grns?.find((g: any) => g.id === id);
    if (item) await archiveBeforeDelete("grn", id, item);
    const { error } = await supabase.from("grn").delete().eq("id", id);
    if (error) toast({ title: "Error deleting GRN", variant: "destructive" });
    else { toast({ title: "GRN deleted" }); refetch(); }
  };

  const KPI = ({ icon: Icon, label, value, tone }: any) => (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-bold">{value}</p>
        </div>
      </div>
    </Card>
  );

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Goods Receipt Notes</h1>
          <p className="text-muted-foreground">Receipt, inspection & three-way matching</p>
        </div>
        <Button onClick={() => { setEditingGRN(null); setDialogOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> New GRN
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KPI icon={Package} label="Today's Receipts" value={kpis.today} tone="bg-blue-100 text-blue-700" />
        <KPI icon={ClipboardCheck} label="Pending Inspection" value={kpis.pendingInspection} tone="bg-amber-100 text-amber-700" />
        <KPI icon={FileText} label="Approved" value={kpis.approved} tone="bg-green-100 text-green-700" />
        <KPI icon={XCircle} label="Rejected" value={kpis.rejected} tone="bg-red-100 text-red-700" />
        <KPI icon={IndianRupee} label="Total Value" value={`₹${Math.round(kpis.totalValue).toLocaleString()}`} tone="bg-teal-100 text-teal-700" />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-2 items-center mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search GRN, PO, vendor, warehouse..." className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {Object.keys(STATUS_COLORS).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>GRN Number</TableHead>
                <TableHead>PO / Vendor</TableHead>
                <TableHead>Received</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>3-Way Match</TableHead>
                <TableHead className="text-right">Grand Total</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((grn: any) => {
                const match = matchMap[grn.po_id];
                return (
                  <TableRow key={grn.id}>
                    <TableCell className="font-medium">{grn.grn_number}</TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        {grn.po_id ? (
                          <Link to={`/purchase-orders/${grn.po_id}`} className="text-primary hover:underline">{grn.purchase_orders?.po_number || "-"}</Link>
                        ) : "-"}
                        <span className="text-xs text-muted-foreground">{grn.purchase_orders?.vendors?.vendor_name || "-"}</span>
                      </div>
                    </TableCell>
                    <TableCell>{new Date(grn.received_date).toLocaleDateString()}</TableCell>
                    <TableCell>{grn.warehouse || "-"}</TableCell>
                    <TableCell><span className={`px-2 py-1 rounded text-xs font-medium ${STATUS_COLORS[grn.status] || "bg-gray-100"}`}>{grn.status}</span></TableCell>
                    <TableCell>
                      {match === "Matched" && <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Matched</Badge>}
                      {match === "Mismatch" && <Badge variant="destructive">Mismatch</Badge>}
                      {(!match || match === "No GRN") && <Badge variant="outline">-</Badge>}
                    </TableCell>
                    <TableCell className="text-right">₹{Number(grn.grand_total || 0).toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex gap-1 justify-end">
                        <Button size="sm" variant="outline" onClick={() => { setEditingGRN(grn); setDialogOpen(true); }}>Edit</Button>
                        <Button size="sm" variant="outline" onClick={() => downloadGRNPdf(grn.id, grn.grn_number)}><Download className="h-3 w-3" /></Button>
                        <Button size="sm" variant="outline" onClick={() => setPrnFromGrn(grn.id)}><Undo2 className="h-3 w-3 mr-1" />PRN</Button>
                        <Button size="sm" variant="destructive" onClick={() => setDeletingId(grn.id)}>×</Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!filtered.length && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No GRNs found</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <GRNDialog open={dialogOpen} onOpenChange={setDialogOpen} grn={editingGRN} onSuccess={refetch} />
      <PRNDialog open={!!prnFromGrn} onOpenChange={(o) => !o && setPrnFromGrn(null)} grnId={prnFromGrn || undefined} onSuccess={refetch} />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />
    </div>
  );
}
