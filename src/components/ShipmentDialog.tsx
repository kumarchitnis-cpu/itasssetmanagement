import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import {
  COURIERS,
  CUSTOMS_STATUSES,
  INCOTERMS,
  SHIPMENT_STATUSES,
  detectCourier,
  statusLabel,
} from "@/lib/courierTracking";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  shipment?: any | null;
  onSaved: () => void;
};

const empty = {
  po_id: "",
  vendor_id: "",
  courier_name: "",
  courier_code: "",
  tracking_number: "",
  tracking_url: "",
  status: "created",
  origin: "",
  destination: "",
  shipped_date: "",
  eta_date: "",
  received_by: "",
  package_count: "",
  weight_kg: "",
  freight_cost: "",
  currency: "INR",
  last_location: "",
  last_latitude: "",
  last_longitude: "",
  customs_reference: "",
  incoterms: "",
  hs_code: "",
  declared_value: "",
  duty_amount: "",
  customs_status: "not_applicable",
  notes: "",
};

export function ShipmentDialog({ open, onOpenChange, shipment, onSaved }: Props) {
  const [form, setForm] = useState<any>(empty);
  const [saving, setSaving] = useState(false);
  const [pos, setPos] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!open) return;
    (async () => {
      const [po, vd] = await Promise.all([
        supabase.from("purchase_orders").select("id, po_number, vendor_id").order("created_at", { ascending: false }).limit(200),
        supabase.from("vendors").select("id, vendor_name").order("vendor_name"),
      ]);
      setPos(po.data || []);
      setVendors(vd.data || []);
    })();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (shipment) {
      const next: any = { ...empty };
      Object.keys(empty).forEach((k) => {
        const v = (shipment as any)[k];
        next[k] = v === null || v === undefined ? (empty as any)[k] : String(v);
      });
      setForm(next);
    } else {
      setForm(empty);
    }
  }, [open, shipment]);

  const onTracking = (val: string) => {
    set("tracking_number", val);
    if (!form.courier_code) {
      const c = detectCourier(val);
      if (c) {
        set("courier_code", c.code);
        set("courier_name", c.name);
      }
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast({ title: "GPS unavailable in this browser", variant: "destructive" });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set("last_latitude", p.coords.latitude.toFixed(6));
        set("last_longitude", p.coords.longitude.toFixed(6));
        toast({ title: "GPS coordinates captured" });
      },
      (err) => toast({ title: "Could not read location", description: err.message, variant: "destructive" }),
    );
  };

  const save = async () => {
    if (!form.tracking_number.trim() && !form.courier_name.trim()) {
      return toast({ title: "Add a courier or tracking number", variant: "destructive" });
    }
    setSaving(true);
    const num = (v: string) => (v === "" ? null : Number(v));
    const txt = (v: string) => (v === "" ? null : v);
    const payload: any = {
      po_id: txt(form.po_id),
      vendor_id: txt(form.vendor_id),
      courier_name: txt(form.courier_name),
      courier_code: txt(form.courier_code),
      tracking_number: txt(form.tracking_number),
      tracking_url: txt(form.tracking_url),
      status: form.status,
      origin: txt(form.origin),
      destination: txt(form.destination),
      shipped_date: txt(form.shipped_date),
      eta_date: txt(form.eta_date),
      received_by: txt(form.received_by),
      package_count: num(form.package_count),
      weight_kg: num(form.weight_kg),
      freight_cost: num(form.freight_cost),
      currency: txt(form.currency),
      last_location: txt(form.last_location),
      last_latitude: num(form.last_latitude),
      last_longitude: num(form.last_longitude),
      customs_reference: txt(form.customs_reference),
      incoterms: txt(form.incoterms),
      hs_code: txt(form.hs_code),
      declared_value: num(form.declared_value),
      duty_amount: num(form.duty_amount),
      customs_status: txt(form.customs_status),
      notes: txt(form.notes),
    };
    if (payload.last_latitude !== null || payload.last_longitude !== null) {
      payload.last_ping_at = new Date().toISOString();
    }
    if (form.status === "delivered" && !shipment?.delivered_at) {
      payload.delivered_at = new Date().toISOString();
    }

    let shipmentId = shipment?.id as string | undefined;
    if (shipmentId) {
      const { error } = await supabase.from("shipments" as any).update(payload).eq("id", shipmentId);
      if (error) {
        setSaving(false);
        return toast({ title: "Update failed", description: error.message, variant: "destructive" });
      }
    } else {
      const { data, error } = await supabase.from("shipments" as any).insert(payload).select("id").single();
      if (error) {
        setSaving(false);
        return toast({ title: "Create failed", description: error.message, variant: "destructive" });
      }
      shipmentId = (data as any).id;
    }

    // Keep the status timeline in sync with the current status.
    if (shipmentId && form.status !== shipment?.status) {
      await supabase.from("shipment_events" as any).insert({
        shipment_id: shipmentId,
        status: form.status,
        description: shipment ? "Status updated" : "Shipment created",
        location: txt(form.last_location),
        latitude: num(form.last_latitude),
        longitude: num(form.last_longitude),
        source: "manual",
      });
    }

    setSaving(false);
    toast({ title: shipment ? "Shipment updated" : "Shipment created" });
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{shipment ? `Edit ${shipment.shipment_number}` : "New Shipment"}</DialogTitle>
          <DialogDescription>Courier, tracking, delivery ETA and optional customs details.</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="shipment">
          <TabsList>
            <TabsTrigger value="shipment">Shipment</TabsTrigger>
            <TabsTrigger value="logistics">Logistics &amp; GPS</TabsTrigger>
            <TabsTrigger value="customs">Customs</TabsTrigger>
          </TabsList>

          <TabsContent value="shipment" className="space-y-4 pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Purchase Order</Label>
                <Select
                  value={form.po_id || "none"}
                  onValueChange={(v) => {
                    set("po_id", v === "none" ? "" : v);
                    const po = pos.find((p) => p.id === v);
                    if (po?.vendor_id) set("vendor_id", po.vendor_id);
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select PO" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not linked</SelectItem>
                    {pos.map((p) => <SelectItem key={p.id} value={p.id}>{p.po_number}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Vendor</Label>
                <Select value={form.vendor_id || "none"} onValueChange={(v) => set("vendor_id", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not linked</SelectItem>
                    {vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.vendor_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Courier</Label>
                <Select
                  value={form.courier_code || "none"}
                  onValueChange={(v) => {
                    if (v === "none") { set("courier_code", ""); return; }
                    set("courier_code", v);
                    set("courier_name", COURIERS.find((c) => c.code === v)?.name || "");
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select courier" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unspecified</SelectItem>
                    {COURIERS.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Tracking number</Label>
                <Input value={form.tracking_number} onChange={(e) => onTracking(e.target.value)} placeholder="e.g. 1Z999AA10123456784" />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Custom tracking URL (optional)</Label>
                <Input value={form.tracking_url} onChange={(e) => set("tracking_url", e.target.value)} placeholder="Leave blank to use the courier's tracking page" />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => set("status", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SHIPMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Delivery ETA</Label>
                <Input type="date" value={form.eta_date} onChange={(e) => set("eta_date", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Shipped date</Label>
                <Input type="date" value={form.shipped_date} onChange={(e) => set("shipped_date", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Received by</Label>
                <Input value={form.received_by} onChange={(e) => set("received_by", e.target.value)} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="logistics" className="space-y-4 pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Origin</Label>
                <Input value={form.origin} onChange={(e) => set("origin", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Destination</Label>
                <Input value={form.destination} onChange={(e) => set("destination", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Packages</Label>
                <Input type="number" value={form.package_count} onChange={(e) => set("package_count", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Weight (kg)</Label>
                <Input type="number" step="0.01" value={form.weight_kg} onChange={(e) => set("weight_kg", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Freight cost</Label>
                <Input type="number" step="0.01" value={form.freight_cost} onChange={(e) => set("freight_cost", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Currency</Label>
                <Input value={form.currency} onChange={(e) => set("currency", e.target.value)} />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Last known location</Label>
                <Input value={form.last_location} onChange={(e) => set("last_location", e.target.value)} placeholder="e.g. Bengaluru hub" />
              </div>
              <div className="space-y-2">
                <Label>Latitude</Label>
                <Input value={form.last_latitude} onChange={(e) => set("last_latitude", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Longitude</Label>
                <Input value={form.last_longitude} onChange={(e) => set("last_longitude", e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <Button type="button" variant="outline" onClick={useMyLocation}>Capture GPS from this device</Button>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Notes</Label>
                <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="customs" className="space-y-4 pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Customs status</Label>
                <Select value={form.customs_status} onValueChange={(v) => set("customs_status", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CUSTOMS_STATUSES.map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Incoterms</Label>
                <Select value={form.incoterms || "none"} onValueChange={(v) => set("incoterms", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not set</SelectItem>
                    {INCOTERMS.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Customs reference / BOE no.</Label>
                <Input value={form.customs_reference} onChange={(e) => set("customs_reference", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>HS code</Label>
                <Input value={form.hs_code} onChange={(e) => set("hs_code", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Declared value</Label>
                <Input type="number" step="0.01" value={form.declared_value} onChange={(e) => set("declared_value", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Duty amount</Label>
                <Input type="number" step="0.01" value={form.duty_amount} onChange={(e) => set("duty_amount", e.target.value)} />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Customs paperwork can be attached from the shipment tracking view after saving.
            </p>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : shipment ? "Save changes" : "Create shipment"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
