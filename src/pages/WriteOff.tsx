import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { WriteOffDialog } from "@/components/WriteOffDialog";
import { toast } from "@/hooks/use-toast";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";

export default function WriteOff() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingWriteOff, setEditingWriteOff] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: writeOffs, refetch } = useQuery({
    queryKey: ["write-offs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_write_off")
        .select("*, assets(make, model, serial_number)")
        .order("write_off_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const handleEdit = (writeOff: any) => {
    setEditingWriteOff(writeOff);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const item = writeOffs?.find((w: any) => w.id === id);
    if (item) await archiveBeforeDelete("asset_write_off", id, item);
    const { error } = await supabase.from("asset_write_off").delete().eq("id", id);
    if (error) {
      toast({ title: "Error deleting write-off", variant: "destructive" });
    } else {
      toast({ title: "Write-off deleted successfully" });
      refetch();
    }
  };

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Asset Write-Offs</h1>
        <Button onClick={() => { setEditingWriteOff(null); setDialogOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" /> New Write-Off
        </Button>
      </div>

      <div className="bg-card rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Asset</TableHead>
              <TableHead>Write-Off Date</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Approved By</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {writeOffs?.map((writeOff) => (
              <TableRow key={writeOff.id}>
                <TableCell className="font-medium">
                  {writeOff.asset_id ? (
                    <Link to="/assets" className="text-primary hover:underline">
                      {writeOff.assets?.make} {writeOff.assets?.model}
                      {writeOff.assets?.serial_number && ` (${writeOff.assets.serial_number})`}
                    </Link>
                  ) : (
                    <>
                      {writeOff.assets?.make} {writeOff.assets?.model}
                      {writeOff.assets?.serial_number && ` (${writeOff.assets.serial_number})`}
                    </>
                  )}
                </TableCell>
                <TableCell>{new Date(writeOff.write_off_date).toLocaleDateString()}</TableCell>
                <TableCell>{writeOff.reason || "-"}</TableCell>
                <TableCell>{writeOff.approved_by || "-"}</TableCell>
                <TableCell>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => handleEdit(writeOff)}>
                      Edit
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => setDeletingId(writeOff.id)}>
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <WriteOffDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        writeOff={editingWriteOff}
        onSuccess={refetch}
      />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />
    </div>
  );
}
