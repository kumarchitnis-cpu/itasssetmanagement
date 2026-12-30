import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { ExternalLink, MapPin, Trash2, Upload, FileText, Navigation, Truck } from "lucide-react";
import {
  DOC_TYPES,
  SHIPMENT_STATUSES,
  statusLabel,
  statusVariant,
  trackingUrlFor,
} from "@/lib/courierTracking";

type Props = {
  shipment: any | null;
  onOpenChange: (o: boolean) => void;
  onChanged: () => void;
  canEdit: boolean;
};

const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;

export function ShipmentTrackingDialog({ shipment, onOpenChange, onChanged, canEdit }: Props) {
  const [events, setEvents] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [ev, setEv] = useState({ status: "in_transit", description: "", location: "", latitude: "", longitude: "" });
  const [docType, setDocType] = useState("delivery_proof");
  const [signature, setSignature] = useState("");

  const load = useCallback(async () => {
    if (!shipment) return;
    const [e, d] = await Promise.all([
      supabase.from("shipment_events" as any).select("*").eq("shipment_id", shipment.id).order("event_time", { ascending: false }),
      supabase.from("shipment_documents" as any).select("*").eq("shipment_id", shipment.id).order("created_at", { ascending: false }),
    ]);
    setEvents((e.data as any[]) || []);
    setDocs((d.data as any[]) || []);
  }, [shipment]);

  useEffect(() => {
    setSignature(shipment?.delivery_signature_name || "");
    load();
  }, [shipment, load]);

  const captureGps = () => {
    if (!navigator.geolocation) return toast({ title: "GPS unavailable in this browser", variant: "destructive" });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setEv((s) => ({ ...s, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) }));
        toast({ title: "GPS coordinates captured" });
      },
      (err) => toast({ title: "Could not read location", description: err.message, variant: "destructive" }),
    );
  };

  const addEvent = async () => {
    if (!shipment) return;
    setBusy(true);
    const lat = ev.latitude === "" ? null : Number(ev.latitude);
    const lng = ev.longitude === "" ? null : Number(ev.longitude);
    const { error } = await supabase.from("shipment_events" as any).insert({
      shipment_id: shipment.id,
      status: ev.status,
      description: ev.description || null,
      location: ev.location || null,
      latitude: lat,
      longitude: lng,
      source: "manual",
    });
    if (error) {
      setBusy(false);
      return toast({ title: "Could not add event", description: error.message, variant: "destructive" });
    }
    const upd: any = { status: ev.status };
    if (ev.location) upd.last_location = ev.location;
    if (lat !== null) { upd.last_latitude = lat; upd.last_longitude = lng; upd.last_ping_at = new Date().toISOString(); }
    if (ev.status === "delivered") upd.delivered_at = new Date().toISOString();
    await supabase.from("shipments" as any).update(upd).eq("id", shipment.id);
    setEv({ status: ev.status, description: "", location: "", latitude: "", longitude: "" });
    setBusy(false);
    toast({ title: "Timeline updated" });
    await load();
    onChanged();
  };

  const upload = async (file: File) => {
    if (!shipment) return;
    setBusy(true);
    const path = `${shipment.id}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
    const up = await supabase.storage.from("shipment-docs").upload(path, file);
    if (up.error) {
      setBusy(false);
      return toast({ title: "Upload failed", description: up.error.message, variant: "destructive" });
    }
    const { error } = await supabase.from("shipment_documents" as any).insert({
      shipment_id: shipment.id,
      doc_type: docType,
      file_name: file.name,
      file_path: path,
    });
    if (error) {
      setBusy(false);
      return toast({ title: "Could not save document", description: error.message, variant: "destructive" });
    }
    if (docType === "delivery_proof") {
      await supabase.from("shipments" as any)
        .update({ delivery_proof_path: path, delivery_signature_name: signature || null })
        .eq("id", shipment.id);
      onChanged();
    }
    setBusy(false);
    toast({ title: "Document attached" });
    await load();
  };

  const openDoc = async (d: any) => {
    const { data, error } = await supabase.storage.from("shipment-docs").createSignedUrl(d.file_path, 300);
    if (error || !data?.signedUrl) {
      return toast({ title: "Could not open file", description: error?.message, variant: "destructive" });
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const removeDoc = async (d: any) => {
    const { error } = await supabase.from("shipment_documents" as any).delete().eq("id", d.id);
    if (error) return toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    await load();
  };

  const saveSignature = async () => {
    if (!shipment) return;
    const { error } = await supabase.from("shipments" as any)
      .update({ delivery_signature_name: signature || null }).eq("id", shipment.id);
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Delivery proof details saved" });
    onChanged();
  };

  const url = shipment ? trackingUrlFor(shipment) : null;

  return (
    <Dialog open={!!shipment} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="w-5 h-5" /> {shipment?.shipment_number}
            <Badge variant={statusVariant(shipment?.status)}>{statusLabel(shipment?.status)}</Badge>
          </DialogTitle>
          <DialogDescription>
            {shipment?.courier_name || "Courier not set"}
            {shipment?.tracking_number ? ` · ${shipment.tracking_number}` : ""}
            {shipment?.eta_date ? ` · ETA ${shipment.eta_date}` : ""}
          </DialogDescription>
        </DialogHeader>

        {url && (
          <Button variant="outline" className="w-fit" onClick={() => window.open(url, "_blank", "noopener")}>
            <ExternalLink className="w-4 h-4 mr-2" /> Track on courier site
          </Button>
        )}

        <Tabs defaultValue="timeline">
          <TabsList>
            <TabsTrigger value="timeline">Status timeline</TabsTrigger>
            <TabsTrigger value="proof">Delivery proof</TabsTrigger>
            <TabsTrigger value="docs">Documents</TabsTrigger>
            <TabsTrigger value="gps">GPS</TabsTrigger>
          </TabsList>

          <TabsContent value="timeline" className="space-y-4 pt-4">
            {canEdit && (
              <Card className="p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select value={ev.status} onValueChange={(v) => setEv((s) => ({ ...s, status: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {SHIPMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Location</Label>
                    <Input value={ev.location} onChange={(e) => setEv((s) => ({ ...s, location: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>Latitude</Label>
                    <Input value={ev.latitude} onChange={(e) => setEv((s) => ({ ...s, latitude: e.target.value }))} />
                  </div>
                  <div className="space-y-2">
                    <Label>Longitude</Label>
                    <Input value={ev.longitude} onChange={(e) => setEv((s) => ({ ...s, longitude: e.target.value }))} />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Description</Label>
                    <Textarea rows={2} value={ev.description} onChange={(e) => setEv((s) => ({ ...s, description: e.target.value }))} />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={captureGps}><Navigation className="w-4 h-4 mr-2" /> Capture GPS</Button>
                  <Button onClick={addEvent} disabled={busy}>Add timeline entry</Button>
                </div>
              </Card>
            )}

            {events.length === 0 ? (
              <p className="text-sm text-muted-foreground">No timeline entries yet.</p>
            ) : (
              <ol className="relative border-l border-border pl-6 space-y-5">
                {events.map((e) => (
                  <li key={e.id} className="relative">
                    <span className="absolute -left-[31px] top-1.5 w-3 h-3 rounded-full bg-primary" />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={statusVariant(e.status)}>{statusLabel(e.status)}</Badge>
                      <span className="text-sm text-muted-foreground">{new Date(e.event_time).toLocaleString()}</span>
                      {e.location && <span className="text-sm flex items-center gap-1"><MapPin className="w-3 h-3" /> {e.location}</span>}
                    </div>
                    {e.description && <p className="text-sm mt-1">{e.description}</p>}
                    {e.latitude != null && e.longitude != null && (
                      <button
                        className="text-sm text-primary underline mt-1"
                        onClick={() => window.open(mapsUrl(Number(e.latitude), Number(e.longitude)), "_blank", "noopener")}
                      >
                        {Number(e.latitude).toFixed(4)}, {Number(e.longitude).toFixed(4)}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </TabsContent>

          <TabsContent value="proof" className="space-y-4 pt-4">
            <div className="space-y-2 max-w-sm">
              <Label>Received / signed by</Label>
              <Input value={signature} onChange={(e) => setSignature(e.target.value)} disabled={!canEdit} />
            </div>
            {shipment?.delivered_at && (
              <p className="text-sm text-muted-foreground">Delivered on {new Date(shipment.delivered_at).toLocaleString()}</p>
            )}
            {shipment?.delivery_proof_path ? (
              <Button variant="outline" onClick={() => openDoc({ file_path: shipment.delivery_proof_path })}>
                <FileText className="w-4 h-4 mr-2" /> View delivery proof
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">No delivery proof uploaded yet.</p>
            )}
            {canEdit && (
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={saveSignature} variant="secondary">Save signature name</Button>
                <Label className="cursor-pointer inline-flex items-center gap-2 border rounded-md px-3 py-2 text-sm">
                  <Upload className="w-4 h-4" /> Upload proof (POD / photo)
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*,application/pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) { setDocType("delivery_proof"); upload(f); }
                      e.currentTarget.value = "";
                    }}
                  />
                </Label>
              </div>
            )}
          </TabsContent>

          <TabsContent value="docs" className="space-y-4 pt-4">
            {canEdit && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-2">
                  <Label>Document type</Label>
                  <Select value={docType} onValueChange={setDocType}>
                    <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DOC_TYPES.map((d) => <SelectItem key={d} value={d}>{statusLabel(d)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Label className="cursor-pointer inline-flex items-center gap-2 border rounded-md px-3 py-2 text-sm">
                  <Upload className="w-4 h-4" /> Attach file
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) upload(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </Label>
              </div>
            )}
            {docs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No documents attached.</p>
            ) : (
              <div className="space-y-2">
                {docs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between border rounded-md p-3">
                    <div>
                      <p className="text-sm font-medium">{d.file_name}</p>
                      <p className="text-xs text-muted-foreground">{statusLabel(d.doc_type)} · {new Date(d.created_at).toLocaleDateString()}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openDoc(d)}>Open</Button>
                      {canEdit && (
                        <Button size="sm" variant="ghost" onClick={() => removeDoc(d)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="text-sm text-muted-foreground space-y-1">
              <p><span className="font-medium">Customs status:</span> {statusLabel(shipment?.customs_status)}</p>
              <p><span className="font-medium">Incoterms:</span> {shipment?.incoterms || "—"} · <span className="font-medium">HS code:</span> {shipment?.hs_code || "—"}</p>
              <p><span className="font-medium">Customs ref:</span> {shipment?.customs_reference || "—"} · <span className="font-medium">Duty:</span> {shipment?.duty_amount ?? "—"}</p>
            </div>
          </TabsContent>

          <TabsContent value="gps" className="space-y-3 pt-4">
            {shipment?.last_latitude != null && shipment?.last_longitude != null ? (
              <>
                <p className="text-sm">
                  Last ping: {shipment.last_location || "Unknown location"}
                  {shipment.last_ping_at ? ` · ${new Date(shipment.last_ping_at).toLocaleString()}` : ""}
                </p>
                <div className="rounded-md overflow-hidden border">
                  <iframe
                    title="Shipment location map"
                    className="w-full h-72"
                    loading="lazy"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(shipment.last_longitude) - 0.05}%2C${Number(shipment.last_latitude) - 0.05}%2C${Number(shipment.last_longitude) + 0.05}%2C${Number(shipment.last_latitude) + 0.05}&layer=mapnik&marker=${shipment.last_latitude}%2C${shipment.last_longitude}`}
                  />
                </div>
                <Button
                  variant="outline"
                  onClick={() => window.open(mapsUrl(Number(shipment.last_latitude), Number(shipment.last_longitude)), "_blank", "noopener")}
                >
                  <MapPin className="w-4 h-4 mr-2" /> Open in Maps
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                No GPS coordinates recorded. Add a timeline entry with captured GPS to plot the shipment.
              </p>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
