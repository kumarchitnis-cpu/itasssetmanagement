import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Plus, RotateCcw, Clock, PackageCheck, XCircle, Search, Download } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRNDialog } from "@/components/PRNDialog";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { toast } from "@/hooks/use-toast";
import { downloadPRNPdf } from "@/lib/prnPdfGenerator";

const STATUS_COLORS: Record<string, string> = {
  "Draft": "bg-gray-100 text-gray-800",
  "Pending Approval": "bg-amber-100 text-amber-800",
  "Approved": "bg-blue-100 text-blue-800",
  "Returned": "bg-teal-100 text-teal-800",
  "Replacement Received": "bg-green-100 text-green-800",
  "Closed": "bg-emerald-100 text-emerald-800",
  "Cancelled": "bg-red-100 text-red-800",
};

export default function PRN() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPRN, setEditingPRN] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: prns, refetch } = useQuery({
    queryKey: ["prn"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("prn")
        .select("*, purchase_orders(po_number, vendors(vendor_name)), grn(grn_number)")
        .order("return_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const kpis = useMemo(() => ({
    pending: (prns || []).filter((p: any) => ["Draft", "Pending Approval"].includes(p.status)).length,
    inTransit: (prns || []).filter((p: any) => ["Approved", "Returned"].includes(p.status)).length,
    replacementReceived: (prns || []).filter((p: any) => p.status === "Replacement Received").length,
    closed: (prns || []).filter((p: any) => p.status === "Closed").length,
  }), [prns]);

  const filtered = useMemo(() => {
    return (prns || []).filter((p: any) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return (p.prn_number || "").toLowerCase().includes(q)
        || (p.purchase_orders?.po_number || "").toLowerCase().includes(q)
        || (p.grn?.grn_number || "").toLowerCase().includes(q)
        || (p.purchase_orders?.vendors?.vendor_name || "").toLowerCase().includes(q)
        || (p.reason || "").toLowerCase().includes(q);
    });
  }, [prns, search, statusFilter]);

  const handleDelete = async (id: string) => {
    const item = prns?.find((p: any) => p.id === id);
    if (item) await archiveBeforeDelete("prn", id, item);
    const { error } = await supabase.from("prn").delete().eq("id", id);
    if (error) toast({ title: "Error deleting PRN", variant: "destructive" });
    else { toast({ title: "PRN deleted" }); refetch(); }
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
          <h1 className="text-3xl font-bold">Purchase Return Notes</h1>
          <p className="text-muted-foreground">Vendor returns, replacements & credit notes</p>
        </div>
        <Button onClick={() => { setEditingPRN(null); setDialogOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> New PRN
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI icon={Clock} label="Pending Approval" value={kpis.pending} tone="bg-amber-100 text-amber-700" />
        <KPI icon={RotateCcw} label="In Transit" value={kpis.inTransit} tone="bg-blue-100 text-blue-700" />
        <KPI icon={PackageCheck} label="Replacement Received" value={kpis.replacementReceived} tone="bg-green-100 text-green-700" />
        <KPI icon={XCircle} label="Closed" value={kpis.closed} tone="bg-emerald-100 text-emerald-700" />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-2 items-center mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search PRN, PO, GRN, vendor, reason..." className="pl-9" />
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
                <TableHead>PRN Number</TableHead>
                <TableHead>PO / GRN</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Return Date</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((prn: any) => (
                <TableRow key={prn.id}>
                  <TableCell className="font-medium">{prn.prn_number}</TableCell>
                  <TableCell>
                    <div className="flex flex-col text-sm">
                      {prn.po_id ? <Link to={`/purchase-orders/${prn.po_id}`} className="text-primary hover:underline">{prn.purchase_orders?.po_number || "-"}</Link> : "-"}
                      <span className="text-xs text-muted-foreground">{prn.grn?.grn_number || "—"}</span>
                    </div>
                  </TableCell>
                  <TableCell>{prn.purchase_orders?.vendors?.vendor_name || "-"}</TableCell>
                  <TableCell>{new Date(prn.return_date).toLocaleDateString()}</TableCell>
                  <TableCell>{prn.reason || "-"}</TableCell>
                  <TableCell><span className={`px-2 py-1 rounded text-xs font-medium ${STATUS_COLORS[prn.status] || "bg-gray-100"}`}>{prn.status}</span></TableCell>
                  <TableCell className="text-right">₹{Number(prn.grand_total || 0).toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex gap-1 justify-end">
                      <Button size="sm" variant="outline" onClick={() => { setEditingPRN(prn); setDialogOpen(true); }}>Edit</Button>
                      <Button size="sm" variant="outline" onClick={() => downloadPRNPdf(prn.id, prn.prn_number)}><Download className="h-3 w-3" /></Button>
                      <Button size="sm" variant="destructive" onClick={() => setDeletingId(prn.id)}>×</Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!filtered.length && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-8">No PRNs found</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>

      <PRNDialog open={dialogOpen} onOpenChange={setDialogOpen} prn={editingPRN} onSuccess={refetch} />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />
    </div>
  );
}
