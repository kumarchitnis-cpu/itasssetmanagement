import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Plus, Download } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmployeeAssetDialog } from "@/components/EmployeeAssetDialog";
import { SerialDetailDialog } from "@/components/SerialDetailDialog";
import { toast } from "@/hooks/use-toast";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import * as XLSX from "xlsx";

export default function EmployeeAssetManagement() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [serialDetail, setSerialDetail] = useState<string | null>(null);

  const { data: employeeAssets, refetch } = useQuery({
    queryKey: ["employee-assets"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employee_assets")
        .select(`
          *,
          assets (
            model,
            serial_number
          )
        `)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const handleEdit = (asset: any) => {
    setEditingAsset(asset);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string, assetModel: string) => {
    const item = employeeAssets?.find((a: any) => a.id === id);
    if (item) await archiveBeforeDelete("employee_assets", id, item);
    const { error } = await supabase.from("employee_assets").delete().eq("id", id);
    if (error) {
      toast({ title: "Error deleting employee asset", variant: "destructive" });
    } else {
      await supabase.rpc("log_audit_entry", {
        _action: "DELETE",
        _table_name: "employee_assets",
        _record_id: id,
        _old_data: item as any,
        _user_agent: navigator.userAgent,
      });
      toast({ title: `Employee asset deleted successfully` });
      refetch();
    }
  };

  const downloadExcel = () => {
    if (!employeeAssets || employeeAssets.length === 0) {
      toast({ title: "No data to download", variant: "destructive" });
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(
      employeeAssets.map((asset: any) => ({
        "Employee Name": asset.emp_name,
        "Employee ID": asset.emp_id,
        "Designation": asset.designation || "-",
        "Department": asset.department || "-",
        "Asset Model": asset.assets?.model || "-",
        "Serial Number": asset.serial_number || asset.assets?.serial_number || "-",
        "Ticket No": asset.ticket_no || "-",
        "Date of Joining": asset.doj ? new Date(asset.doj).toLocaleDateString() : "-",
        "Remarks": asset.remarks || "-",
      }))
    );

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Employee Assets");
    XLSX.writeFile(workbook, `Employee_Asset_Management_${new Date().toISOString().split('T')[0]}.xlsx`);
    
    toast({ title: "Excel file downloaded successfully" });
  };

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Employee Asset Management</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={downloadExcel}>
            <Download className="mr-2 h-4 w-4" /> Download Excel
          </Button>
          <Button onClick={() => { setEditingAsset(null); setDialogOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" /> New Assignment
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-lg border overflow-x-auto max-w-full">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employee Name</TableHead>
              <TableHead>Employee ID</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Asset Model</TableHead>
              <TableHead>Serial Number</TableHead>
              <TableHead>Ticket No</TableHead>
              <TableHead>DoJ</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
          {employeeAssets?.map((asset: any) => (
              <TableRow key={asset.id}>
                <TableCell className="font-medium">{asset.emp_name}</TableCell>
                <TableCell>{asset.emp_id}</TableCell>
                <TableCell>{asset.designation || "-"}</TableCell>
                <TableCell>{asset.department || "-"}</TableCell>
                <TableCell>{asset.assets?.model || "-"}</TableCell>
                <TableCell>
                  {(() => {
                    const sn = asset.serial_number || asset.assets?.serial_number;
                    return sn ? (
                      <button
                        type="button"
                        onClick={() => setSerialDetail(sn)}
                        className="text-primary hover:underline font-mono text-xs"
                      >
                        {sn}
                      </button>
                    ) : "-";
                  })()}
                </TableCell>
                <TableCell>{asset.ticket_no || "-"}</TableCell>
                <TableCell>{asset.doj ? new Date(asset.doj).toLocaleDateString() : "-"}</TableCell>
                <TableCell>{asset.remarks || "-"}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => handleEdit(asset)}>
                      Edit
                    </Button>
                    <Button 
                      variant="destructive" 
                      size="sm" 
                      onClick={() => setDeletingId(asset.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <EmployeeAssetDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        asset={editingAsset}
        onSuccess={refetch}
      />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId, ""); setDeletingId(null); }}
      />
      <SerialDetailDialog
        open={!!serialDetail}
        onOpenChange={(o) => !o && setSerialDetail(null)}
        serialNumber={serialDetail}
      />
    </div>
  );
}
