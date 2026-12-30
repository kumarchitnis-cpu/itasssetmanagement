import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, RefreshCw, AlertCircle, CheckCircle, ShieldCheck } from "lucide-react";
import { RelatedRecords } from "@/components/RelatedRecords";
import { AppleCoverageDialog } from "@/components/AppleCoverageDialog";
import { toast } from "@/hooks/use-toast";
import { useState } from "react";

export default function AssetDetail() {
  const { id } = useParams<{ id: string }>();
  const [isRefreshingWarranty, setIsRefreshingWarranty] = useState(false);
  const [appleDialogOpen, setAppleDialogOpen] = useState(false);

  const { data: asset, isLoading, refetch } = useQuery({
    queryKey: ["asset-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("assets")
        .select("*, invoices(id, invoice_number, po_id, purchase_orders(id, po_number)), asset_types(asset_type)")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const handleRefreshWarranty = async () => {
    if (!asset?.make || !asset?.serial_number) {
      toast({
        title: "Cannot refresh warranty",
        description: "Asset make and serial number are required",
        variant: "destructive",
      });
      return;
    }

    setIsRefreshingWarranty(true);
    try {
      await supabase.functions.invoke("warranty-lookup", {
        body: {
          asset_id: asset.id,
          make: asset.make,
          serial_number: asset.serial_number,
        },
      });
      toast({
        title: "Warranty lookup initiated",
        description: "Fetching latest warranty information...",
      });
      // Refetch asset data
      setTimeout(() => refetch(), 2000);
    } catch (error: any) {
      toast({
        title: "Warranty refresh failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsRefreshingWarranty(false);
    }
  };

  if (isLoading) return <div className="p-8 text-muted-foreground">Loading...</div>;
  if (!asset) return <div className="p-8 text-muted-foreground">Asset not found.</div>;

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center gap-4">
        <Link to="/assets">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        </Link>
        <h1 className="text-3xl font-bold">{asset.make} {asset.model}</h1>
        <Badge variant="outline">{asset.status}</Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Identification</h3>
          <p className="text-sm"><span className="text-muted-foreground">Type:</span> {(asset as any).asset_types?.asset_type || "—"}</p>
          <p className="text-sm font-mono"><span className="text-muted-foreground font-sans">Serial:</span> {asset.serial_number || "—"}</p>
        </Card>
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-muted-foreground">Warranty</h3>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleRefreshWarranty}
              disabled={isRefreshingWarranty || !asset.make || !asset.serial_number}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

          {/* Warranty Lookup Status */}
          {asset.warranty_lookup_status && (
            <div className="mb-2">
              {asset.warranty_lookup_status === "success" && (
                <div className="flex items-center gap-2 text-green-600 text-xs">
                  <CheckCircle className="h-4 w-4" />
                  Warranty info fetched
                </div>
              )}
              {asset.warranty_lookup_status === "fetching" && (
                <div className="flex items-center gap-2 text-blue-600 text-xs">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Fetching warranty info...
                </div>
              )}
              {asset.warranty_lookup_status === "failed" && (
                <div className="flex items-center gap-2 text-red-600 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  Lookup failed
                </div>
              )}
              {asset.warranty_lookup_status === "not_found" && (
                <div className="flex items-center gap-2 text-orange-600 text-xs">
                  <AlertCircle className="h-4 w-4" />
                  Not supported
                </div>
              )}
            </div>
          )}

          {/* Warranty Dates */}
          <div>
            <p className="text-sm">
              <span className="text-muted-foreground">Start:</span>{" "}
              {asset.warranty_start ? new Date(asset.warranty_start).toLocaleDateString() : "—"}
            </p>
            <p className="text-sm">
              <span className="text-muted-foreground">End:</span>{" "}
              {asset.warranty_end ? new Date(asset.warranty_end).toLocaleDateString() : "—"}
            </p>
          </div>

          {/* Warranty Status */}
          {asset.warranty_status && (
            <div>
              <p className="text-sm">
                <span className="text-muted-foreground">Status:</span>{" "}
                <Badge variant={asset.warranty_status === "Active" ? "default" : "destructive"}>
                  {asset.warranty_status}
                </Badge>
              </p>
            </div>
          )}

          {/* Support Level */}
          {asset.support_level && (
            <p className="text-sm">
              <span className="text-muted-foreground">Support:</span> {asset.support_level}
            </p>
          )}

          {/* Service Tag Coverage */}
          {asset.service_tag_coverage && (
            <p className="text-sm">
              <span className="text-muted-foreground">Coverage:</span> {asset.service_tag_coverage}
            </p>
          )}

          {/* Warranty Error */}
          {asset.warranty_error_message && (
            <p className="text-xs text-red-600">{asset.warranty_error_message}</p>
          )}

          {/* Apple Coverage Verification */}
          {(asset.make || "").toLowerCase().includes("apple") && (
            <div className="pt-2 border-t space-y-2">
              {(asset as any).apple_coverage_verified ? (
                <div className="flex items-center gap-2 text-xs text-green-600">
                  <ShieldCheck className="h-4 w-4" />
                  Verified on Apple
                  {(asset as any).apple_coverage_verified_at && (
                    <span className="text-muted-foreground">
                      · {new Date((asset as any).apple_coverage_verified_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">Apple coverage not yet verified</div>
              )}
              <Button size="sm" variant="outline" onClick={() => setAppleDialogOpen(true)}>
                <ShieldCheck className="h-3 w-3 mr-1" />
                {(asset as any).apple_coverage_verified ? "Re-verify on Apple" : "Verify on Apple"}
              </Button>
            </div>
          )}
        </Card>
        <Card className="p-4 space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Source Invoice</h3>
          {asset.invoice_id ? (
            <Link to={`/invoices/${asset.invoice_id}`} className="font-semibold text-primary hover:underline">
              {(asset as any).invoices?.invoice_number || "View invoice"}
            </Link>
          ) : <p className="text-sm">—</p>}
          {(asset as any).invoices?.po_id && (
            <Link to={`/purchase-orders/${(asset as any).invoices.po_id}`} className="text-sm text-primary hover:underline block">
              PO: {(asset as any).invoices.purchase_orders?.po_number}
            </Link>
          )}
        </Card>
      </div>

      <RelatedRecords entity="asset" id={asset.id} />

      <AppleCoverageDialog
        open={appleDialogOpen}
        onOpenChange={setAppleDialogOpen}
        asset={{
          id: asset.id,
          serial_number: asset.serial_number,
          make: asset.make,
          model: asset.model,
        }}
        onVerified={refetch}
      />
    </div>
  );
}
