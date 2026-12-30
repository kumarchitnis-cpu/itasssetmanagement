import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { findBestVendorMatch, normalizeVendorName } from "@/lib/vendorMatch";

type Entity = "vendor" | "po" | "asset";

interface Props {
  entity: Entity;
  id: string;
  /** Vendor name (used for fuzzy invoice matching when entity=vendor) */
  vendorName?: string | null;
}

const empty = (cols: number, msg = "No records") => (
  <TableRow>
    <TableCell colSpan={cols} className="text-center text-muted-foreground py-6">{msg}</TableCell>
  </TableRow>
);

export function RelatedRecords({ entity, id, vendorName }: Props) {
  // ---- Shared lookups ----
  const { data: vendorList } = useQuery({
    queryKey: ["all-vendors-min"],
    queryFn: async () => {
      const { data } = await supabase.from("vendors").select("id, vendor_name");
      return data || [];
    },
  });

  // Vendor: POs
  const { data: vendorPOs } = useQuery({
    queryKey: ["rr-vendor-pos", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_orders").select("id, po_number, purchase_date, status")
        .eq("vendor_id", id).order("purchase_date", { ascending: false });
      return data || [];
    },
    enabled: entity === "vendor",
  });

  // Vendor: Invoices (po_id OR fuzzy vendor_name)
  const { data: vendorInvoices } = useQuery({
    queryKey: ["rr-vendor-invoices", id, vendorName, vendorPOs?.length],
    queryFn: async () => {
      const poIds = (vendorPOs || []).map(p => p.id);
      const { data } = await supabase.from("invoices").select("*").order("invoice_date", { ascending: false });
      const all = data || [];
      // filter client-side using fuzzy matcher
      return all.filter(inv => {
        if (inv.po_id && poIds.includes(inv.po_id)) return true;
        if (!vendorName || !inv.vendor_name) return false;
        const match = findBestVendorMatch(inv.vendor_name, vendorList || []);
        return match?.id === id;
      });
    },
    enabled: entity === "vendor" && !!vendorPOs && !!vendorList,
  });

  // Vendor: Payments
  const { data: vendorPayments } = useQuery({
    queryKey: ["rr-vendor-payments", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("vendor_payments")
        .select("*, invoices(invoice_number)")
        .eq("vendor_id", id).order("payment_date", { ascending: false });
      return data || [];
    },
    enabled: entity === "vendor",
  });

  // Vendor: Assets (via invoices)
  const { data: vendorAssets } = useQuery({
    queryKey: ["rr-vendor-assets", id, vendorInvoices?.length],
    queryFn: async () => {
      const invIds = (vendorInvoices || []).map(i => i.id);
      if (!invIds.length) return [];
      const { data } = await supabase.from("assets").select("*, invoices(invoice_number)").in("invoice_id", invIds);
      return data || [];
    },
    enabled: entity === "vendor" && !!vendorInvoices,
  });

  // Vendor: GRN / PRN / WriteOff (via POs / assets)
  const { data: vendorGrns } = useQuery({
    queryKey: ["rr-vendor-grns", id, vendorPOs?.length],
    queryFn: async () => {
      const poIds = (vendorPOs || []).map(p => p.id);
      if (!poIds.length) return [];
      const { data } = await supabase.from("grn").select("*, purchase_orders(po_number)").in("po_id", poIds);
      return data || [];
    },
    enabled: entity === "vendor" && !!vendorPOs,
  });
  const { data: vendorPrns } = useQuery({
    queryKey: ["rr-vendor-prns", id, vendorPOs?.length],
    queryFn: async () => {
      const poIds = (vendorPOs || []).map(p => p.id);
      if (!poIds.length) return [];
      const { data } = await supabase.from("prn").select("*, purchase_orders(po_number)").in("po_id", poIds);
      return data || [];
    },
    enabled: entity === "vendor" && !!vendorPOs,
  });
  const { data: vendorWriteOffs } = useQuery({
    queryKey: ["rr-vendor-wo", id, vendorAssets?.length],
    queryFn: async () => {
      const assetIds = (vendorAssets || []).map(a => a.id);
      if (!assetIds.length) return [];
      const { data } = await supabase.from("asset_write_off").select("*").in("asset_id", assetIds);
      return data || [];
    },
    enabled: entity === "vendor" && !!vendorAssets,
  });

  // PO: Invoices, GRN, PRN, Payments, Assets, WriteOffs
  const { data: poInvoices } = useQuery({
    queryKey: ["rr-po-invoices", id],
    queryFn: async () => {
      const { data } = await supabase.from("invoices").select("*").eq("po_id", id);
      return data || [];
    },
    enabled: entity === "po",
  });
  const { data: poGrns } = useQuery({
    queryKey: ["rr-po-grns", id],
    queryFn: async () => {
      const { data } = await supabase.from("grn").select("*").eq("po_id", id);
      return data || [];
    },
    enabled: entity === "po",
  });
  const { data: poPrns } = useQuery({
    queryKey: ["rr-po-prns", id],
    queryFn: async () => {
      const { data } = await supabase.from("prn").select("*").eq("po_id", id);
      return data || [];
    },
    enabled: entity === "po",
  });
  const { data: poPayments } = useQuery({
    queryKey: ["rr-po-payments", id, poInvoices?.length],
    queryFn: async () => {
      const invIds = (poInvoices || []).map(i => i.id);
      if (!invIds.length) return [];
      const { data } = await supabase.from("vendor_payments").select("*, invoices(invoice_number)").in("invoice_id", invIds);
      return data || [];
    },
    enabled: entity === "po" && !!poInvoices,
  });
  const { data: poAssets } = useQuery({
    queryKey: ["rr-po-assets", id, poInvoices?.length],
    queryFn: async () => {
      const invIds = (poInvoices || []).map(i => i.id);
      if (!invIds.length) return [];
      const { data } = await supabase.from("assets").select("*, invoices(invoice_number)").in("invoice_id", invIds);
      return data || [];
    },
    enabled: entity === "po" && !!poInvoices,
  });
  const { data: poWriteOffs } = useQuery({
    queryKey: ["rr-po-wo", id, poAssets?.length],
    queryFn: async () => {
      const assetIds = (poAssets || []).map(a => a.id);
      if (!assetIds.length) return [];
      const { data } = await supabase.from("asset_write_off").select("*").in("asset_id", assetIds);
      return data || [];
    },
    enabled: entity === "po" && !!poAssets,
  });

  // Asset: Invoice, PO (via invoice), Payments (via invoice), WriteOffs
  const { data: assetInvoice } = useQuery({
    queryKey: ["rr-asset-invoice", id],
    queryFn: async () => {
      const { data: asset } = await supabase.from("assets").select("invoice_id").eq("id", id).maybeSingle();
      if (!asset?.invoice_id) return null;
      const { data: inv } = await supabase.from("invoices")
        .select("*, purchase_orders(id, po_number)")
        .eq("id", asset.invoice_id).maybeSingle();
      return inv;
    },
    enabled: entity === "asset",
  });
  const { data: assetPayments } = useQuery({
    queryKey: ["rr-asset-payments", id, assetInvoice?.id],
    queryFn: async () => {
      if (!assetInvoice?.id) return [];
      const { data } = await supabase.from("vendor_payments").select("*").eq("invoice_id", assetInvoice.id);
      return data || [];
    },
    enabled: entity === "asset" && !!assetInvoice,
  });
  const { data: assetWriteOffs } = useQuery({
    queryKey: ["rr-asset-wo", id],
    queryFn: async () => {
      const { data } = await supabase.from("asset_write_off").select("*").eq("asset_id", id);
      return data || [];
    },
    enabled: entity === "asset",
  });
  const { data: assetGrns } = useQuery({
    queryKey: ["rr-asset-grns", id, assetInvoice?.po_id],
    queryFn: async () => {
      if (!assetInvoice?.po_id) return [];
      const { data } = await supabase.from("grn").select("*").eq("po_id", assetInvoice.po_id);
      return data || [];
    },
    enabled: entity === "asset" && !!assetInvoice,
  });
  const { data: assetPrns } = useQuery({
    queryKey: ["rr-asset-prns", id, assetInvoice?.po_id],
    queryFn: async () => {
      if (!assetInvoice?.po_id) return [];
      const { data } = await supabase.from("prn").select("*").eq("po_id", assetInvoice.po_id);
      return data || [];
    },
    enabled: entity === "asset" && !!assetInvoice,
  });

  // ---- Renderers per record type ----
  const renderInvoices = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>Invoice #</TableHead><TableHead>Date</TableHead>
        <TableHead>PO</TableHead><TableHead className="text-right">Amount</TableHead>
        <TableHead>Status</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(5) : rows.map(inv => (
          <TableRow key={inv.id}>
            <TableCell><Link to={`/invoices/${inv.id}`} className="text-primary hover:underline font-medium">{inv.invoice_number}</Link></TableCell>
            <TableCell>{inv.invoice_date ? new Date(inv.invoice_date).toLocaleDateString() : "-"}</TableCell>
            <TableCell>{inv.po_id ? <Link to={`/purchase-orders/${inv.po_id}`} className="text-primary hover:underline">View PO</Link> : (inv.po_number_text || "-")}</TableCell>
            <TableCell className="text-right">₹{Number(inv.total_amount || 0).toLocaleString()}</TableCell>
            <TableCell><Badge variant="outline">{inv.status}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderPayments = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>Date</TableHead><TableHead>Invoice</TableHead>
        <TableHead>Mode</TableHead><TableHead>Reference</TableHead>
        <TableHead className="text-right">Amount</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(5) : rows.map(p => (
          <TableRow key={p.id}>
            <TableCell>{new Date(p.payment_date).toLocaleDateString()}</TableCell>
            <TableCell>{p.invoice_id ? <Link to={`/invoices/${p.invoice_id}`} className="text-primary hover:underline">{p.invoices?.invoice_number || "View"}</Link> : "-"}</TableCell>
            <TableCell>{p.payment_mode || "-"}</TableCell>
            <TableCell>{p.transaction_reference || "-"}</TableCell>
            <TableCell className="text-right font-medium">₹{Number(p.payment_amount).toLocaleString()}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderGrn = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>GRN #</TableHead><TableHead>PO</TableHead>
        <TableHead>Received</TableHead><TableHead>Remarks</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(4) : rows.map(g => (
          <TableRow key={g.id}>
            <TableCell className="font-medium">{g.grn_number}</TableCell>
            <TableCell>{g.po_id ? <Link to={`/purchase-orders/${g.po_id}`} className="text-primary hover:underline">{g.purchase_orders?.po_number || "View"}</Link> : "-"}</TableCell>
            <TableCell>{new Date(g.received_date).toLocaleDateString()}</TableCell>
            <TableCell>{g.remarks || "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderPrn = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>PRN #</TableHead><TableHead>PO</TableHead>
        <TableHead>Return</TableHead><TableHead>Remarks</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(4) : rows.map(p => (
          <TableRow key={p.id}>
            <TableCell className="font-medium">{p.prn_number}</TableCell>
            <TableCell>{p.po_id ? <Link to={`/purchase-orders/${p.po_id}`} className="text-primary hover:underline">{p.purchase_orders?.po_number || "View"}</Link> : "-"}</TableCell>
            <TableCell>{new Date(p.return_date).toLocaleDateString()}</TableCell>
            <TableCell>{p.remarks || "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderAssets = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>Make</TableHead><TableHead>Model</TableHead>
        <TableHead>Serial</TableHead><TableHead>Invoice</TableHead>
        <TableHead>Status</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(5) : rows.map(a => (
          <TableRow key={a.id}>
            <TableCell>{a.make || "-"}</TableCell>
            <TableCell>{a.model || "-"}</TableCell>
            <TableCell className="font-mono text-xs">{a.serial_number || "-"}</TableCell>
            <TableCell>{a.invoice_id ? <Link to={`/invoices/${a.invoice_id}`} className="text-primary hover:underline">{a.invoices?.invoice_number || "View"}</Link> : "-"}</TableCell>
            <TableCell><Badge variant="outline">{a.status}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderWriteOffs = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>Date</TableHead><TableHead>Reason</TableHead>
        <TableHead>Approved By</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(3) : rows.map(w => (
          <TableRow key={w.id}>
            <TableCell>{new Date(w.write_off_date).toLocaleDateString()}</TableCell>
            <TableCell>{w.reason || "-"}</TableCell>
            <TableCell>{w.approved_by || "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const renderPOs = (rows: any[] = []) => (
    <Table>
      <TableHeader><TableRow>
        <TableHead>PO #</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead>
      </TableRow></TableHeader>
      <TableBody>
        {rows.length === 0 ? empty(3) : rows.map(po => (
          <TableRow key={po.id}>
            <TableCell><Link to={`/purchase-orders/${po.id}`} className="text-primary hover:underline font-medium">{po.po_number}</Link></TableCell>
            <TableCell>{new Date(po.purchase_date).toLocaleDateString()}</TableCell>
            <TableCell><Badge variant="outline">{po.status}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  // ---- Tab definitions ----
  let tabs: { value: string; label: string; count: number; content: React.ReactNode }[] = [];

  if (entity === "vendor") {
    tabs = [
      { value: "pos", label: "Purchase Orders", count: vendorPOs?.length || 0, content: renderPOs(vendorPOs) },
      { value: "invoices", label: "Invoices", count: vendorInvoices?.length || 0, content: renderInvoices(vendorInvoices) },
      { value: "payments", label: "Payments", count: vendorPayments?.length || 0, content: renderPayments(vendorPayments) },
      { value: "assets", label: "Assets", count: vendorAssets?.length || 0, content: renderAssets(vendorAssets) },
      { value: "grn", label: "GRN", count: vendorGrns?.length || 0, content: renderGrn(vendorGrns) },
      { value: "prn", label: "PRN", count: vendorPrns?.length || 0, content: renderPrn(vendorPrns) },
      { value: "wo", label: "Write-Offs", count: vendorWriteOffs?.length || 0, content: renderWriteOffs(vendorWriteOffs) },
    ];
  } else if (entity === "po") {
    tabs = [
      { value: "invoices", label: "Invoices", count: poInvoices?.length || 0, content: renderInvoices(poInvoices) },
      { value: "grn", label: "GRN", count: poGrns?.length || 0, content: renderGrn(poGrns) },
      { value: "prn", label: "PRN", count: poPrns?.length || 0, content: renderPrn(poPrns) },
      { value: "payments", label: "Payments", count: poPayments?.length || 0, content: renderPayments(poPayments) },
      { value: "assets", label: "Assets", count: poAssets?.length || 0, content: renderAssets(poAssets) },
      { value: "wo", label: "Write-Offs", count: poWriteOffs?.length || 0, content: renderWriteOffs(poWriteOffs) },
    ];
  } else {
    tabs = [
      { value: "invoice", label: "Invoice", count: assetInvoice ? 1 : 0, content: renderInvoices(assetInvoice ? [assetInvoice] : []) },
      { value: "payments", label: "Payments", count: assetPayments?.length || 0, content: renderPayments(assetPayments) },
      { value: "grn", label: "GRN", count: assetGrns?.length || 0, content: renderGrn(assetGrns) },
      { value: "prn", label: "PRN", count: assetPrns?.length || 0, content: renderPrn(assetPrns) },
      { value: "wo", label: "Write-Offs", count: assetWriteOffs?.length || 0, content: renderWriteOffs(assetWriteOffs) },
    ];
  }

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b bg-muted/30">
        <h2 className="text-lg font-semibold">Related Records</h2>
      </div>
      <Tabs defaultValue={tabs[0]?.value} className="w-full">
        <TabsList className="w-full justify-start rounded-none border-b bg-transparent h-auto p-0 flex-wrap">
          {tabs.map(t => (
            <TabsTrigger
              key={t.value}
              value={t.value}
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none px-4 py-3"
            >
              {t.label} <Badge variant="secondary" className="ml-2">{t.count}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map(t => (
          <TabsContent key={t.value} value={t.value} className="m-0">
            {t.content}
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  );
}
