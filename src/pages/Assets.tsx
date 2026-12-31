import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, RefreshCw, ShieldCheck, Zap, BarChart3 } from "lucide-react";
import { AssetDialog } from "@/components/AssetDialog";
import { BulkWarrantyDialog } from "@/components/BulkWarrantyDialog";
import { WarrantyOverview } from "@/components/WarrantyOverview";
import { SerialDetailDialog } from "@/components/SerialDetailDialog";
import { toast } from "sonner";
import { isSoftwareOnlyInvoiceAsset } from "@/lib/assetClassification";

export default function Assets() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [serialDetail, setSerialDetail] = useState<string | null>(null);

  const handleCheckWarranty = async (asset: any) => {
    if (!asset.serial_number) {
      toast.error("Asset has no serial number");
      return;
    }
    setCheckingId(asset.id);
    try {
      await supabase.from("assets").update({ warranty_lookup_status: "fetching" }).eq("id", asset.id);
      refetch();
      const { data, error } = await supabase.functions.invoke("warranty-lookup", {
        body: {
          assetId: asset.id,
          serialNumber: asset.serial_number,
          brand: asset.make || undefined,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const r = data?.result;
      toast.success(`Warranty: ${r?.warranty?.status || "Not Found"}`, {
        description: `${r?.brand || ""} ${r?.model || ""} — ends ${r?.warranty?.endDate || "n/a"}`,
      });
      refetch();
    } catch (e: any) {
      await supabase.from("assets").update({
        warranty_lookup_status: "failed",
        warranty_error_message: e.message,
      }).eq("id", asset.id);
      toast.error("Warranty lookup failed", { description: e.message });
      refetch();
    } finally {
      setCheckingId(null);
    }
  };

  const { data: assets, refetch } = useQuery({
    queryKey: ["assets"],
    queryFn: async () => {
      const { data } = await supabase
        .from("assets")
        .select("*, invoices(invoice_number, software_license_details)")
        .order("created_at", { ascending: false });
      return (data || []).filter((asset: any) => !isSoftwareOnlyInvoiceAsset(asset));
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Assets</h1>
          <p className="text-muted-foreground">Manage your IT assets and warranty coverage</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button asChild variant="outline">
            <Link to="/reports/warranty">
              <BarChart3 className="w-4 h-4 mr-2" />
              Warranty Reports
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setBulkOpen(true)}>
            <Zap className="w-4 h-4 mr-2" />
            Bulk Refresh
          </Button>
          <Button onClick={() => setIsDialogOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            Add Asset
          </Button>
        </div>
      </div>

      <WarrantyOverview assets={(assets as any) || []} />

      <Card className="p-6">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-border">
              <tr className="text-left">
                <th className="pb-3 text-sm font-medium text-muted-foreground">Make</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Model</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Serial Number</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Invoice</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Warranty Start</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Warranty End</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Warranty Status</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Status</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {assets?.map((asset) => (
                <tr key={asset.id} className="hover:bg-muted/50">
                  <td className="py-3 text-sm">
                    <Link to={`/assets/${asset.id}`} className="text-primary hover:underline">
                      {asset.make || "N/A"}
                    </Link>
                  </td>
                  <td className="py-3 text-sm">{asset.model || "N/A"}</td>
                  <td className="py-3 text-sm font-mono text-xs">
                    {asset.serial_number ? (
                      <button
                        type="button"
                        onClick={() => setSerialDetail(asset.serial_number!)}
                        className="text-primary hover:underline"
                      >
                        {asset.serial_number}
                      </button>
                    ) : "N/A"}
                  </td>
                  <td className="py-3 text-sm">
                    {(asset as any).invoice_id && (asset as any).invoices?.invoice_number ? (
                      <Link to={`/invoices/${(asset as any).invoice_id}`} className="text-primary hover:underline">
                        {(asset as any).invoices.invoice_number}
                      </Link>
                    ) : "N/A"}
                  </td>
                  <td className="py-3 text-sm">{asset.warranty_start ? new Date(asset.warranty_start).toLocaleDateString() : "N/A"}</td>
                  <td className="py-3 text-sm">{asset.warranty_end ? new Date(asset.warranty_end).toLocaleDateString() : "N/A"}</td>
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      {asset.warranty_lookup_status === "success" && asset.warranty_status && (
                        <Badge
                          variant={
                            asset.warranty_status === "Active" ? "default"
                            : asset.warranty_status === "Expiring Soon" ? "secondary"
                            : "destructive"
                          }
                          className={asset.warranty_status === "Expiring Soon" ? "bg-amber-500 text-white hover:bg-amber-600" : ""}
                        >
                          {asset.warranty_status}
                        </Badge>
                      )}
                      {asset.warranty_lookup_status === "fetching" && (
                        <Badge variant="secondary" className="flex items-center gap-1">
                          <RefreshCw className="h-3 w-3 animate-spin" />
                          Checking Warranty...
                        </Badge>
                      )}
                      {asset.warranty_lookup_status === "failed" && (
                        <Badge variant="destructive">Failed</Badge>
                      )}
                      {asset.warranty_lookup_status === "not_found" && (
                        <Badge variant="secondary">Not Found</Badge>
                      )}
                      {!asset.warranty_lookup_status && (
                        <Badge variant="outline">Pending</Badge>
                      )}
                    </div>
                  </td>
                  <td className="py-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      asset.status === "Active" 
                        ? "bg-green-100 text-green-800" 
                        : asset.status === "WrittenOff"
                        ? "bg-red-100 text-red-800"
                        : "bg-gray-100 text-gray-800"
                    }`}>
                      {asset.status}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={checkingId === asset.id || !asset.serial_number}
                      onClick={() => handleCheckWarranty(asset)}
                    >
                      {checkingId === asset.id ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3 w-3 mr-1" />
                      )}
                      Check Warranty
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <AssetDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSuccess={refetch}
      />
      <BulkWarrantyDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onComplete={refetch}
      />
      <SerialDetailDialog
        open={!!serialDetail}
        onOpenChange={(o) => !o && setSerialDetail(null)}
        serialNumber={serialDetail}
      />
    </div>
  );
}
