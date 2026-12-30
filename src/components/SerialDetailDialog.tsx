import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShieldCheck, User, Briefcase, Calendar, Ticket, AlertCircle, ExternalLink, Ban, Plus, History } from "lucide-react";
import { toast } from "sonner";
import { EmployeeAssetDialog } from "./EmployeeAssetDialog";



type WriteOffReason = "Employee Absconding" | "Laptop Theft" | "Misplaced" | "Unable to track or Missing";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  serialNumber: string | null;
}

export function SerialDetailDialog({ open, onOpenChange, serialNumber }: Props) {
  const enabled = open && !!serialNumber;
  const [showWriteOff, setShowWriteOff] = useState(false);
  const [showAssign, setShowAssign] = useState(false);
  const [woDate, setWoDate] = useState("");
  const [woReason, setWoReason] = useState<WriteOffReason>("Employee Absconding");
  const [woApprovedBy, setWoApprovedBy] = useState("");
  const [woSubmitting, setWoSubmitting] = useState(false);


  const { data: asset, isLoading: assetLoading } = useQuery({
    queryKey: ["serial-asset", serialNumber],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("*, asset_types(asset_type), invoices(id, invoice_number)")
        .eq("serial_number", serialNumber!)
        .maybeSingle();
      return data;
    },
    enabled,
  });

  const { data: assignments, isLoading: assignLoading, refetch: refetchAssignments } = useQuery({
    queryKey: ["serial-employee-assets", serialNumber, asset?.id],
    queryFn: async () => {
      // match by serial_number column OR by linked asset_id
      const orParts: string[] = [`serial_number.eq.${serialNumber}`];
      if (asset?.id) orParts.push(`asset_id.eq.${asset.id}`);
      const { data } = await supabase
        .from("employee_assets")
        .select("*, assets(model, serial_number)")
        .or(orParts.join(","))
        .order("created_at", { ascending: false });
      return data || [];
    },
    enabled,
  });


  const { data: writeOffs, refetch: refetchWriteOffs } = useQuery({
    queryKey: ["serial-write-offs", asset?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("asset_write_off")
        .select("*")
        .eq("asset_id", asset!.id)
        .order("write_off_date", { ascending: false });
      return data || [];
    },
    enabled: enabled && !!asset?.id,
  });

  const { data: assignmentHistory, refetch: refetchHistory } = useQuery({
    queryKey: ["serial-assignment-history", serialNumber],
    queryFn: async () => {
      const { data: logs, error } = await supabase
        .from("audit_logs")
        .select("id, action, old_data, new_data, user_id, created_at")
        .eq("table_name", "employee_assets")
        .or(
          `old_data->>serial_number.eq.${serialNumber},new_data->>serial_number.eq.${serialNumber}`,
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      const userIds = Array.from(
        new Set((logs || []).map((l: any) => l.user_id).filter(Boolean)),
      );
      let profilesById: Record<string, { full_name: string | null; email: string | null }> = {};
      if (userIds.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", userIds);
        (profs || []).forEach((p: any) => {
          profilesById[p.id] = { full_name: p.full_name, email: p.email };
        });
      }
      return (logs || []).map((l: any) => {
        const oldSerial = l.old_data?.serial_number ?? null;
        const newSerial = l.new_data?.serial_number ?? null;
        const targetIsNew = newSerial === serialNumber;
        const targetIsOld = oldSerial === serialNumber;
        let event: "Assigned" | "Unassigned" | "Reassigned" | "Updated" | "Removed";
        if (l.action === "INSERT" && targetIsNew) event = "Assigned";
        else if (l.action === "DELETE" && targetIsOld) event = "Removed";
        else if (l.action === "UPDATE" && targetIsOld && !targetIsNew) event = "Unassigned";
        else if (l.action === "UPDATE" && !targetIsOld && targetIsNew) event = "Assigned";
        else event = "Updated";
        const emp =
          (targetIsNew ? l.new_data?.emp_name : l.old_data?.emp_name) ||
          l.old_data?.emp_name ||
          l.new_data?.emp_name ||
          "—";
        const empId =
          (targetIsNew ? l.new_data?.emp_id : l.old_data?.emp_id) ||
          l.old_data?.emp_id ||
          l.new_data?.emp_id ||
          null;
        const actor = l.user_id
          ? profilesById[l.user_id]?.full_name || profilesById[l.user_id]?.email || "Unknown user"
          : "System";
        return {
          id: l.id,
          event,
          emp_name: emp,
          emp_id: empId,
          actor,
          created_at: l.created_at,
        };
      });
    },
    enabled,
  });


  const handleAddWriteOff = async () => {
    if (!asset?.id) return;
    if (!woDate) {
      toast.error("Write-off date is required");
      return;
    }
    setWoSubmitting(true);
    try {
      const { error } = await supabase.from("asset_write_off").insert([{
        asset_id: asset.id,
        write_off_date: woDate,
        reason: woReason,
        approved_by: woApprovedBy || null,
      }]);
      if (error) throw error;
      await supabase.from("assets").update({ status: "WrittenOff" }).eq("id", asset.id);
      toast.success("Write-off recorded");
      setShowWriteOff(false);
      setWoDate("");
      setWoApprovedBy("");
      setWoReason("Employee Absconding");
      refetchWriteOffs();
    } catch (e: any) {
      toast.error("Failed to record write-off", { description: e.message });
    } finally {
      setWoSubmitting(false);
    }
  };

  const warrantyBadge = (status?: string | null) => {
    if (!status) return <Badge variant="outline">Unknown</Badge>;
    if (status === "Active") return <Badge className="bg-green-600 hover:bg-green-700">Active</Badge>;
    if (status === "Expiring Soon")
      return <Badge className="bg-amber-500 text-white hover:bg-amber-600">Expiring Soon</Badge>;
    if (status === "Expired") return <Badge variant="destructive">Expired</Badge>;
    return <Badge variant="secondary">{status}</Badge>;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Serial Number
            <span className="font-mono text-base text-muted-foreground">{serialNumber}</span>
          </DialogTitle>
          <DialogDescription>
            Employee assignment and warranty details for this asset.
          </DialogDescription>
        </DialogHeader>

        {assetLoading ? (
          <div className="py-10 text-center text-muted-foreground">Loading...</div>
        ) : !asset ? (
          <div className="py-10 text-center text-muted-foreground flex flex-col items-center gap-2">
            <AlertCircle className="h-6 w-6" />
            No asset found for this serial number.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Asset summary */}
            <Card className="p-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="font-semibold text-lg">
                    {asset.make || "—"} {asset.model || ""}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {(asset as any).asset_types?.asset_type || "Unknown type"} · Status:{" "}
                    <Badge variant="outline">{asset.status}</Badge>
                  </p>
                </div>
                <Link
                  to={`/assets/${asset.id}`}
                  className="text-sm text-primary hover:underline inline-flex items-center gap-1"
                  onClick={() => onOpenChange(false)}
                >
                  Open asset <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </Card>

            {/* Warranty */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <h4 className="font-semibold">Warranty Details</h4>
                {warrantyBadge(asset.warranty_status)}
              </div>
              <Separator />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs">Start</p>
                  <p>{asset.warranty_start ? new Date(asset.warranty_start).toLocaleDateString() : "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">End</p>
                  <p>{asset.warranty_end ? new Date(asset.warranty_end).toLocaleDateString() : "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Support Level</p>
                  <p>{asset.support_level || "—"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Lookup Status</p>
                  <p>{asset.warranty_lookup_status || "—"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-muted-foreground text-xs">Coverage</p>
                  <p>{asset.service_tag_coverage || "—"}</p>
                </div>
              </div>
              {asset.warranty_error_message && (
                <p className="text-xs text-destructive">{asset.warranty_error_message}</p>
              )}
            </Card>

            {/* Employee assignments */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" />
                  <h4 className="font-semibold">Employee Assignment</h4>
                  <Badge variant="secondary">{assignments?.length || 0}</Badge>
                </div>
                {asset.status !== "WrittenOff" && (
                  <Button size="sm" variant="outline" onClick={() => setShowAssign(true)}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Assign
                  </Button>
                )}
              </div>
              <Separator />
              {assignLoading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : !assignments || assignments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Not assigned to any employee.</p>

              ) : (
                <div className="space-y-3">
                  {assignments.map((a: any) => (
                    <div key={a.id} className="rounded-lg border p-3 bg-muted/30">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="font-medium">{a.emp_name}</div>
                        <Badge variant="outline">{a.emp_id}</Badge>
                      </div>
                      <div className="mt-2 grid grid-cols-2 md:grid-cols-3 gap-2 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Briefcase className="h-3 w-3" />
                          {a.designation || "—"}
                        </div>
                        <div>{a.department || "—"}</div>
                        <div className="flex items-center gap-1">
                          <Ticket className="h-3 w-3" />
                          {a.ticket_no || "—"}
                        </div>
                        <div className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          DoJ: {a.doj ? new Date(a.doj).toLocaleDateString() : "—"}
                        </div>
                      </div>
                      {a.remarks && (
                        <p className="mt-2 text-xs text-muted-foreground">Remarks: {a.remarks}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Assignment History */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-primary" />
                <h4 className="font-semibold">Assignment History</h4>
                <Badge variant="secondary">{assignmentHistory?.length || 0}</Badge>
              </div>
              <Separator />
              {!assignmentHistory || assignmentHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">No assignment history recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {assignmentHistory.map((h) => (
                    <div key={h.id} className="rounded-lg border p-3 bg-muted/30 text-sm">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              h.event === "Assigned"
                                ? "default"
                                : h.event === "Removed" || h.event === "Unassigned"
                                  ? "destructive"
                                  : "outline"
                            }
                          >
                            {h.event}
                          </Badge>
                          <span className="font-medium">{h.emp_name}</span>
                          {h.emp_id && (
                            <span className="text-xs text-muted-foreground">({h.emp_id})</span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {new Date(h.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">by {h.actor}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>


            {/* Write-Off */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Ban className="h-4 w-4 text-destructive" />
                  <h4 className="font-semibold">Write-Off</h4>
                  <Badge variant="secondary">{writeOffs?.length || 0}</Badge>
                </div>
                {!showWriteOff && asset.status !== "WrittenOff" && (
                  <Button size="sm" variant="outline" onClick={() => setShowWriteOff(true)}>
                    Add Write-Off
                  </Button>
                )}
              </div>
              <Separator />

              {writeOffs && writeOffs.length > 0 && (
                <div className="space-y-2">
                  {writeOffs.map((w: any) => (
                    <div key={w.id} className="rounded-lg border p-3 bg-muted/30 text-sm">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="font-medium">{new Date(w.write_off_date).toLocaleDateString()}</div>
                        <Badge variant="destructive">{w.reason}</Badge>
                      </div>
                      {w.approved_by && (
                        <p className="text-xs text-muted-foreground mt-1">Approved by: {w.approved_by}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {showWriteOff && (
                <div className="space-y-3 pt-2">
                  <div>
                    <Label htmlFor="wo_date">Write-Off Date *</Label>
                    <Input
                      id="wo_date"
                      type="date"
                      value={woDate}
                      onChange={(e) => setWoDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="wo_reason">Reason *</Label>
                    <Select value={woReason} onValueChange={(v: WriteOffReason) => setWoReason(v)}>
                      <SelectTrigger id="wo_reason">
                        <SelectValue placeholder="Select reason" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Employee Absconding">Employee Absconding</SelectItem>
                        <SelectItem value="Laptop Theft">Laptop Theft</SelectItem>
                        <SelectItem value="Misplaced">Misplaced</SelectItem>
                        <SelectItem value="Unable to track or Missing">Unable to track or Missing</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="wo_approver">Approved By</Label>
                    <Input
                      id="wo_approver"
                      value={woApprovedBy}
                      onChange={(e) => setWoApprovedBy(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => setShowWriteOff(false)} disabled={woSubmitting}>
                      Cancel
                    </Button>
                    <Button size="sm" onClick={handleAddWriteOff} disabled={woSubmitting}>
                      {woSubmitting ? "Saving..." : "Save Write-Off"}
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </DialogContent>
      {serialNumber && (
        <EmployeeAssetDialog
          open={showAssign}
          onOpenChange={setShowAssign}
          defaultSerial={serialNumber}
          onSuccess={() => {
            refetchAssignments();
            refetchHistory();
          }}

        />
      )}
    </Dialog>
  );
}

