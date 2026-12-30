import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Trash2, RotateCcw, Search, Download } from "lucide-react";
import * as XLSX from "xlsx";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { stripJoinedFields } from "@/lib/archiveHelper";
import { DeletedItemDetailDialog } from "@/components/DeletedItemDetailDialog";
import { logAudit } from "@/lib/auditHelper";

const TABLE_LABELS: Record<string, string> = {
  purchase_orders: "Purchase Order",
  vendors: "Vendor",
  invoices: "Invoice",
  assets: "Asset",
  grn: "GRN",
  prn: "PRN",
  vendor_payments: "Payment",
  asset_write_off: "Write-Off",
  employee_assets: "Employee Asset",
};

const getDisplayName = (item: any): string => {
  const d = item.record_data;
  switch (item.table_name) {
    case "purchase_orders": return d.po_number || "PO";
    case "vendors": return d.vendor_name || "Vendor";
    case "invoices": return d.invoice_number || "Invoice";
    case "assets": return d.serial_number || d.model || "Asset";
    case "grn": return d.grn_number || "GRN";
    case "prn": return d.prn_number || "PRN";
    case "vendor_payments": return `₹${Number(d.payment_amount || 0).toLocaleString()}`;
    case "asset_write_off": return d.reason || "Write-Off";
    case "employee_assets": return `${d.emp_name} (${d.emp_id})`;
    default: return item.record_id;
  }
};

export default function DeletedItems() {
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmAction, setConfirmAction] = useState<{ type: "delete" | "restore" | "bulkDelete" | "bulkRestore"; item?: any } | null>(null);
  const [detailItem, setDetailItem] = useState<any | null>(null);
  const queryClient = useQueryClient();

  const { data: userRole } = useQuery({
    queryKey: ["current-user-role-deleted"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).single();
      return data?.role || "user";
    },
  });

  const isAdmin = userRole === "admin";

  const { data: items, isLoading } = useQuery({
    queryKey: ["deleted-items"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("deleted_items")
        .select("*")
        .order("deleted_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const filtered = (items || []).filter((item: any) => {
    if (typeFilter !== "all" && item.table_name !== typeFilter) return false;
    if (search) {
      const name = getDisplayName(item).toLowerCase();
      if (!name.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((i: any) => i.id)));
    }
  };

  const restoreItem = async (item: any) => {
    const cleanData = stripJoinedFields(item.table_name, item.record_data);
    const { error: insertError } = await supabase.from(item.table_name).insert(cleanData as any);
    if (insertError) {
      toast({ title: "Error restoring item", description: insertError.message, variant: "destructive" });
      return false;
    }
    const { error: deleteError } = await supabase.from("deleted_items").delete().eq("id", item.id);
    if (deleteError) {
      toast({ title: "Restored but failed to clean up", variant: "destructive" });
    }
    await logAudit("RESTORE", item.table_name, item.record_id, null, cleanData);
    return true;
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;

    if (confirmAction.type === "restore" && confirmAction.item) {
      const success = await restoreItem(confirmAction.item);
      if (success) toast({ title: "Item restored successfully" });
    } else if (confirmAction.type === "delete" && confirmAction.item) {
      const { error } = await supabase.from("deleted_items").delete().eq("id", confirmAction.item.id);
      if (error) toast({ title: "Error permanently deleting", variant: "destructive" });
      else {
        await logAudit("PERMANENT_DELETE", confirmAction.item.table_name, confirmAction.item.record_id, confirmAction.item.record_data, null);
        toast({ title: "Permanently deleted" });
      }
    } else if (confirmAction.type === "bulkRestore") {
      const selectedItems = (items || []).filter((i: any) => selectedIds.has(i.id));
      let restored = 0;
      for (const item of selectedItems) {
        const success = await restoreItem(item);
        if (success) restored++;
      }
      toast({ title: `${restored} item(s) restored` });
      setSelectedIds(new Set());
    } else if (confirmAction.type === "bulkDelete") {
      const ids = Array.from(selectedIds);
      const { error } = await supabase.from("deleted_items").delete().in("id", ids);
      if (error) toast({ title: "Error deleting items", variant: "destructive" });
      else toast({ title: `${ids.length} item(s) permanently deleted` });
      setSelectedIds(new Set());
    }

    setConfirmAction(null);
    queryClient.invalidateQueries({ queryKey: ["deleted-items"] });
  };

  const uniqueTypes = [...new Set((items || []).map((i: any) => i.table_name))];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Deleted Items</h1>
        <p className="text-muted-foreground">View and restore deleted records from all modules</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search deleted items..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {uniqueTypes.map((t) => (
              <SelectItem key={t} value={t}>{TABLE_LABELS[t] || t}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {selectedIds.size > 0 && isAdmin && (
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-muted-foreground">{selectedIds.size} selected</span>
            <Button size="sm" variant="outline" onClick={() => setConfirmAction({ type: "bulkRestore" })}>
              <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore All
            </Button>
            <Button size="sm" variant="destructive" onClick={() => setConfirmAction({ type: "bulkDelete" })}>
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete All
            </Button>
          </div>
        )}

        {selectedIds.size === 0 && (
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-muted-foreground">
              {filtered.length} of {(items || []).length} items
            </span>
            {filtered.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => {
                const rows = filtered.map((item: any) => ({
                  Type: TABLE_LABELS[item.table_name] || item.table_name,
                  Name: getDisplayName(item),
                  "Deleted At": format(new Date(item.deleted_at), "yyyy-MM-dd HH:mm"),
                  ...item.record_data,
                }));
                const ws = XLSX.utils.json_to_sheet(rows);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, "Deleted Items");
                XLSX.writeFile(wb, "deleted-items.xlsx");
              }}>
                <Download className="h-3.5 w-3.5 mr-1" /> Export
              </Button>
            )}
          </div>
        )}
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={filtered.length > 0 && selectedIds.size === filtered.length}
                  onCheckedChange={toggleSelectAll}
                />
              </TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Name / Identifier</TableHead>
              <TableHead>Deleted At</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading...</TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  {(items || []).length === 0 ? "No deleted items" : "No items match your filters"}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((item: any) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Checkbox
                      checked={selectedIds.has(item.id)}
                      onCheckedChange={() => toggleSelect(item.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{TABLE_LABELS[item.table_name] || item.table_name}</Badge>
                  </TableCell>
                  <TableCell className="font-medium cursor-pointer hover:underline" onClick={() => setDetailItem(item)}>{getDisplayName(item)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {format(new Date(item.deleted_at), "MMM d, yyyy h:mm a")}
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    {isAdmin && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setConfirmAction({ type: "restore", item })}>
                          <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore
                        </Button>
                        <Button size="sm" variant="destructive" onClick={() => setConfirmAction({ type: "delete", item })}>
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                        </Button>
                      </>
                    )}
                    {!isAdmin && (
                      <span className="text-xs text-muted-foreground">Admin only</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <DeletedItemDetailDialog open={!!detailItem} onOpenChange={(open) => !open && setDetailItem(null)} item={detailItem} />

      {/* Confirmation Dialog */}
      <AlertDialog open={!!confirmAction} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction?.type === "restore" || confirmAction?.type === "bulkRestore"
                ? "Confirm Restore"
                : "Confirm Permanent Delete"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction?.type === "restore" && (
                <>Are you sure you want to restore <strong>{getDisplayName(confirmAction.item)}</strong>? It will be re-added to its original module.</>
              )}
              {confirmAction?.type === "delete" && (
                <>Are you sure you want to permanently delete <strong>{getDisplayName(confirmAction.item)}</strong>? This cannot be undone.</>
              )}
              {confirmAction?.type === "bulkRestore" && (
                <>Are you sure you want to restore <strong>{selectedIds.size} item(s)</strong>? They will be re-added to their original modules.</>
              )}
              {confirmAction?.type === "bulkDelete" && (
                <>Are you sure you want to permanently delete <strong>{selectedIds.size} item(s)</strong>? This cannot be undone.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAction}
              className={confirmAction?.type === "delete" || confirmAction?.type === "bulkDelete" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
            >
              {confirmAction?.type === "restore" || confirmAction?.type === "bulkRestore" ? "Restore" : "Delete Permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
