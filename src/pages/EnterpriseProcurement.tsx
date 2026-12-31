import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { downloadCsv, parseCsv } from "@/lib/csvUtils";
import { isValidGstin, normalizeGstin, splitGst } from "@/lib/gst";
import { useUserRole } from "@/hooks/useUserRole";
import { AlertTriangle, CalendarClock, Download, FileUp, Plus, ShieldCheck } from "lucide-react";

type CatalogDraft = {
  sku: string; name: string; item_type: "product" | "service"; category: string;
  description: string; unit_of_measure: string; specifications: string;
  preferred_vendor_id: string; contract_price: string; reorder_threshold: string;
  hsn_sac_code: string; gst_rate: string;
};
const emptyCatalog: CatalogDraft = {
  sku: "", name: "", item_type: "product", category: "", description: "",
  unit_of_measure: "unit", specifications: "{}", preferred_vendor_id: "",
  contract_price: "", reorder_threshold: "0", hsn_sac_code: "", gst_rate: "0",
};
const scoreFields = [
  ["delivery_score", "Delivery"], ["quality_score", "Quality"],
  ["price_score", "Price competitiveness"], ["response_score", "Response time"],
  ["compliance_score", "Compliance"],
] as const;

interface DynamicTableQuery {
  select(columns: string): {
    order(column: string, options?: { ascending?: boolean }): Promise<{
      data: unknown;
      error: { message: string } | null;
    }>;
  };
  insert(values: Record<string, unknown>): Promise<{ error: { message: string } | null }>;
  update(values: Record<string, unknown>): {
    eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
  };
}

function dynamicTable(name: string): DynamicTableQuery {
  return (supabase as unknown as { from(table: string): DynamicTableQuery }).from(name);
}

async function selectDynamicRows<T>(table: string, columns: string, orderBy: string, ascending = false): Promise<T[]> {
  const { data, error } = await dynamicTable(table).select(columns).order(orderBy, { ascending });
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

interface SupplierRiskAssessment {
  id: string;
  risk_type: string;
  risk_level: string;
  evidence: string | null;
  assessed_at: string;
  vendors?: { vendor_name: string } | null;
}

interface ContractRecord {
  id: string;
  contract_number: string | null;
  title: string;
}

interface ContractObligation {
  id: string;
  contract_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  status: string;
  contracts?: { title: string; contract_number: string | null } | null;
}

export default function EnterpriseProcurement() {
  const [activeTab, setActiveTab] = useState("catalog");
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Enterprise Procurement Controls</h1>
        <p className="text-muted-foreground">Catalog, supplier performance, GST records, and payment reconciliation.</p>
      </div>
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="catalog">Catalog</TabsTrigger>
          <TabsTrigger value="scorecards">Supplier Scorecards</TabsTrigger>
          <TabsTrigger value="gst">GST & Tax</TabsTrigger>
          <TabsTrigger value="exceptions">Match Exceptions</TabsTrigger>
          <TabsTrigger value="reconciliation">Payment Reconciliation</TabsTrigger>
          <TabsTrigger value="risk">Supplier Risk</TabsTrigger>
          <TabsTrigger value="obligations">Contract Obligations</TabsTrigger>
        </TabsList>
        <TabsContent value="catalog"><CatalogPanel /></TabsContent>
        <TabsContent value="scorecards"><ScorecardPanel /></TabsContent>
        <TabsContent value="gst"><GstPanel /></TabsContent>
        <TabsContent value="exceptions"><MatchingExceptionsPanel /></TabsContent>
        <TabsContent value="reconciliation"><ReconciliationPanel /></TabsContent>
        <TabsContent value="risk"><SupplierRiskPanel /></TabsContent>
        <TabsContent value="obligations"><ContractObligationsPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

function CatalogPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CatalogDraft>(emptyCatalog);
  const [search, setSearch] = useState("");
  const { data: items = [] } = useQuery({
    queryKey: ["catalog-items"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("catalog_items").select("*, vendors(vendor_name)").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: vendors = [] } = useQuery({
    queryKey: ["enterprise-vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("id, vendor_name").order("vendor_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      let specifications: unknown;
      try { specifications = JSON.parse(draft.specifications || "{}"); }
      catch { throw new Error("Specifications must be valid JSON."); }
      const { error } = await (supabase as any).from("catalog_items").insert({
        sku: draft.sku.trim(), name: draft.name.trim(), item_type: draft.item_type,
        category: draft.category.trim() || null, description: draft.description.trim() || null,
        unit_of_measure: draft.unit_of_measure.trim() || "unit", specifications,
        preferred_vendor_id: draft.preferred_vendor_id || null,
        contract_price: draft.contract_price === "" ? null : Number(draft.contract_price),
        reorder_threshold: Number(draft.reorder_threshold) || 0,
        hsn_sac_code: draft.hsn_sac_code.trim() || null, gst_rate: Number(draft.gst_rate) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Catalog item added" });
      setDraft(emptyCatalog);
      queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
    },
    onError: (error: Error) => toast({ title: "Unable to add catalog item", description: error.message, variant: "destructive" }),
  });
  const toggleActive = useMutation({
    mutationFn: async (item: any) => {
      const { error } = await (supabase as any).from("catalog_items").update({ active: !item.active }).eq("id", item.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["catalog-items"] }),
    onError: (error: Error) => toast({ title: "Unable to update catalog item", description: error.message, variant: "destructive" }),
  });
  const set = (key: keyof CatalogDraft, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const filtered = items.filter((item: any) => `${item.sku} ${item.name} ${item.category || ""}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <Card className="p-4 space-y-4">
      <div><h2 className="font-semibold">Product and service catalog</h2><p className="text-sm text-muted-foreground">Maintain SKUs, specifications, vendor pricing, tax classification, and stock thresholds.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="SKU *"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
        <Field label="Name *"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Type"><select className={nativeSelect} value={draft.item_type} onChange={(e) => set("item_type", e.target.value)}><option value="product">Product</option><option value="service">Service</option></select></Field>
        <Field label="Category"><Input value={draft.category} onChange={(e) => set("category", e.target.value)} /></Field>
        <Field label="Unit of measure"><Input value={draft.unit_of_measure} onChange={(e) => set("unit_of_measure", e.target.value)} placeholder="unit, hour, box" /></Field>
        <Field label="Preferred vendor"><select className={nativeSelect} value={draft.preferred_vendor_id} onChange={(e) => set("preferred_vendor_id", e.target.value)}><option value="">None</option>{vendors.map((v: any) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}</select></Field>
        <Field label="Contract unit price"><Input type="number" min="0" step="0.01" value={draft.contract_price} onChange={(e) => set("contract_price", e.target.value)} /></Field>
        <Field label="Reorder threshold"><Input type="number" min="0" step="0.01" value={draft.reorder_threshold} onChange={(e) => set("reorder_threshold", e.target.value)} /></Field>
        <Field label="HSN / SAC"><Input value={draft.hsn_sac_code} onChange={(e) => set("hsn_sac_code", e.target.value)} /></Field>
        <Field label="GST rate (%)"><Input type="number" min="0" max="100" step="0.01" value={draft.gst_rate} onChange={(e) => set("gst_rate", e.target.value)} /></Field>
        <Field label="Description"><Input value={draft.description} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field label="Specifications (JSON)"><Input value={draft.specifications} onChange={(e) => set("specifications", e.target.value)} /></Field>
      </div>
      <Button disabled={!draft.sku.trim() || !draft.name.trim() || save.isPending} onClick={() => save.mutate()}><Plus className="mr-2 h-4 w-4" />Add catalog item</Button>
      <div className="flex flex-wrap gap-2"><Input className="max-w-sm" placeholder="Search catalog" value={search} onChange={(e) => setSearch(e.target.value)} /><Button variant="outline" onClick={() => downloadCsv("procurement-catalog.csv", filtered.map((i: any) => ({ sku: i.sku, name: i.name, type: i.item_type, category: i.category, vendor: i.vendors?.vendor_name, contract_price: i.contract_price, reorder_threshold: i.reorder_threshold, hsn_sac: i.hsn_sac_code, gst_rate: i.gst_rate, active: i.active })))}><Download className="mr-2 h-4 w-4" />Export</Button></div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>SKU</TableHead><TableHead>Name</TableHead><TableHead>Category / Type</TableHead><TableHead>Preferred vendor</TableHead><TableHead>Price</TableHead><TableHead>Reorder</TableHead><TableHead>HSN/SAC · GST</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>{filtered.map((item: any) => <TableRow key={item.id}>
          <TableCell className="font-medium">{item.sku}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.category || "—"}<div className="text-xs text-muted-foreground capitalize">{item.item_type} · {item.unit_of_measure}</div></TableCell><TableCell>{item.vendors?.vendor_name || "—"}</TableCell><TableCell>{item.contract_price == null ? "—" : `₹${Number(item.contract_price).toLocaleString()}`}</TableCell><TableCell>{item.reorder_threshold}</TableCell><TableCell>{item.hsn_sac_code || "—"}{item.gst_rate ? ` · ${item.gst_rate}%` : ""}</TableCell><TableCell><Badge variant={item.active ? "default" : "outline"}>{item.active ? "Active" : "Inactive"}</Badge></TableCell><TableCell><Button size="sm" variant="outline" onClick={() => toggleActive.mutate(item)}>{item.active ? "Deactivate" : "Activate"}</Button></TableCell>
        </TableRow>)}{filtered.length === 0 && <EmptyRow columns={9} />}</TableBody>
      </Table></div>
    </Card>
  );
}

function ScorecardPanel() {
  const queryClient = useQueryClient();
  const [vendorId, setVendorId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [scores, setScores] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const { data: scorecards = [] } = useQuery({
    queryKey: ["supplier-scorecards"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("supplier_scorecards").select("*, vendors(vendor_name)").order("period_end", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: vendors = [] } = useQuery({
    queryKey: ["scorecard-vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("id, vendor_name").order("vendor_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!vendorId || !start || !end || start > end) throw new Error("Choose a vendor and a valid scorecard period.");
      const values = Object.fromEntries(scoreFields.map(([key]) => [key, scores[key] === "" ? null : Number(scores[key])]));
      if (Object.values(values).some((v) => v !== null && (Number(v) < 0 || Number(v) > 100))) throw new Error("Scores must be between 0 and 100.");
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from("supplier_scorecards").insert({ vendor_id: vendorId, period_start: start, period_end: end, ...values, notes: notes.trim() || null, created_by: user?.id });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: "Supplier scorecard saved" }); setScores({}); setNotes(""); queryClient.invalidateQueries({ queryKey: ["supplier-scorecards"] }); },
    onError: (error: Error) => toast({ title: "Unable to save scorecard", description: error.message, variant: "destructive" }),
  });
  return <Card className="p-4 space-y-4">
    <div><h2 className="font-semibold">Supplier performance scorecard</h2><p className="text-sm text-muted-foreground">Record period-based delivery, quality, pricing, response, and compliance ratings from 0 to 100.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Vendor"><select className={nativeSelect} value={vendorId} onChange={(e) => setVendorId(e.target.value)}><option value="">Choose vendor</option>{vendors.map((v: any) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}</select></Field>
      <Field label="Period start"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label="Period end"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      {scoreFields.map(([key, label]) => <Field key={key} label={`${label} (0–100)`}><Input type="number" min="0" max="100" step="0.1" value={scores[key] ?? ""} onChange={(e) => setScores((s) => ({ ...s, [key]: e.target.value }))} /></Field>)}
      <Field label="Notes"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </div>
    <Button disabled={save.isPending || !vendorId} onClick={() => save.mutate()}><Plus className="mr-2 h-4 w-4" />Save scorecard</Button>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Vendor</TableHead><TableHead>Period</TableHead><TableHead>Delivery</TableHead><TableHead>Quality</TableHead><TableHead>Price</TableHead><TableHead>Response</TableHead><TableHead>Compliance</TableHead><TableHead>Overall</TableHead><TableHead>Notes</TableHead></TableRow></TableHeader>
      <TableBody>{scorecards.map((row: any) => <TableRow key={row.id}><TableCell>{row.vendors?.vendor_name || row.vendor_id}</TableCell><TableCell>{row.period_start} – {row.period_end}</TableCell><TableCell>{score(row.delivery_score)}</TableCell><TableCell>{score(row.quality_score)}</TableCell><TableCell>{score(row.price_score)}</TableCell><TableCell>{score(row.response_score)}</TableCell><TableCell>{score(row.compliance_score)}</TableCell><TableCell><Badge>{Number(row.overall_score || 0).toFixed(1)}</Badge></TableCell><TableCell className="max-w-56 truncate">{row.notes || "—"}</TableCell></TableRow>)}{scorecards.length === 0 && <EmptyRow columns={9} />}</TableBody>
    </Table></div>
  </Card>;
}

function GstPanel() {
  const queryClient = useQueryClient();
  const [gstin, setGstin] = useState("");
  const [entityType, setEntityType] = useState("invoice");
  const [entityId, setEntityId] = useState("");
  const [hsn, setHsn] = useState("");
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("18");
  const [interState, setInterState] = useState(false);
  const { data: records = [] } = useQuery({
    queryKey: ["gst-tax-records"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("gst_tax_records").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const parsedAmount = Number(amount) || 0;
  const parsedRate = Number(rate) || 0;
  const tax = splitGst(parsedAmount, parsedRate, interState);
  const save = useMutation({
    mutationFn: async () => {
      const normalized = normalizeGstin(gstin);
      if (!isValidGstin(normalized)) throw new Error("Enter a structurally valid 15-character GSTIN.");
      if (!amount || parsedAmount < 0 || parsedRate < 0 || parsedRate > 100) throw new Error("Enter a valid taxable amount and GST rate.");
      if (entityId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entityId)) throw new Error("Entity ID must be a valid UUID, or leave it blank.");
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from("gst_tax_records").insert({
        entity_type: entityType, entity_id: entityId || null, gstin: normalized,
        hsn_sac_code: hsn.trim() || null, cgst_rate: interState ? 0 : parsedRate / 2,
        sgst_rate: interState ? 0 : parsedRate / 2, igst_rate: interState ? parsedRate : 0,
        taxable_amount: parsedAmount, total_tax: tax.totalTax, is_inter_state: interState, created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: "GST tax record saved" }); setEntityId(""); setHsn(""); setAmount(""); queryClient.invalidateQueries({ queryKey: ["gst-tax-records"] }); },
    onError: (error: Error) => toast({ title: "Unable to save GST record", description: error.message, variant: "destructive" }),
  });
  return <Card className="p-4 space-y-4">
    <div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 text-primary" /><div><h2 className="font-semibold">GST and tax records</h2><p className="text-sm text-muted-foreground">Validate GSTIN format, classify HSN/SAC, and calculate intra-state CGST/SGST or inter-state IGST.</p></div></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Supplier GSTIN"><Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15 character GSTIN" /><span className={`text-xs ${gstin && !isValidGstin(gstin) ? "text-destructive" : "text-muted-foreground"}`}>{gstin ? (isValidGstin(gstin) ? "Format and checksum valid" : "GSTIN format/checksum invalid") : "GSTN registration status is not checked online"}</span></Field>
      <Field label="Record type"><select className={nativeSelect} value={entityType} onChange={(e) => setEntityType(e.target.value)}><option value="invoice">Invoice</option><option value="purchase_order">Purchase order</option><option value="catalog_item">Catalog item</option><option value="other">Other</option></select></Field>
      <Field label="Record UUID (optional)"><Input value={entityId} onChange={(e) => setEntityId(e.target.value)} placeholder="Related record ID" /></Field>
      <Field label="HSN / SAC"><Input value={hsn} onChange={(e) => setHsn(e.target.value)} /></Field>
      <Field label="Taxable amount"><Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="GST rate (%)"><Input type="number" min="0" max="100" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <div className="flex items-center gap-2 pt-6"><Checkbox checked={interState} onCheckedChange={(value) => setInterState(value === true)} id="inter-state" /><Label htmlFor="inter-state">Inter-state supply</Label></div>
      <div className="rounded-md bg-muted/50 p-3 text-sm"><div>CGST ₹{tax.cgst.toFixed(2)} · SGST ₹{tax.sgst.toFixed(2)}</div><div>IGST ₹{tax.igst.toFixed(2)} · Total tax ₹{tax.totalTax.toFixed(2)}</div></div>
    </div>
    <Button disabled={save.isPending || !gstin || !amount} onClick={() => save.mutate()}><Plus className="mr-2 h-4 w-4" />Save tax record</Button>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>GSTIN</TableHead><TableHead>Entity</TableHead><TableHead>HSN/SAC</TableHead><TableHead>State</TableHead><TableHead>Taxable</TableHead><TableHead>CGST</TableHead><TableHead>SGST</TableHead><TableHead>IGST</TableHead><TableHead>Total tax</TableHead></TableRow></TableHeader>
      <TableBody>{records.map((r: any) => <TableRow key={r.id}><TableCell className="font-mono">{r.gstin || "—"}</TableCell><TableCell className="capitalize">{String(r.entity_type).replaceAll("_", " ")}</TableCell><TableCell>{r.hsn_sac_code || "—"}</TableCell><TableCell>{r.is_inter_state ? "Inter-state" : "Intra-state"}</TableCell><TableCell>₹{Number(r.taxable_amount).toLocaleString()}</TableCell><TableCell>{Number(r.cgst_rate).toFixed(2)}%</TableCell><TableCell>{Number(r.sgst_rate).toFixed(2)}%</TableCell><TableCell>{Number(r.igst_rate).toFixed(2)}%</TableCell><TableCell>₹{Number(r.total_tax).toLocaleString()}</TableCell></TableRow>)}{records.length === 0 && <EmptyRow columns={9} />}</TableBody>
    </Table></div>
    <p className="text-xs text-muted-foreground">GST e-invoice, e-way bill generation, GSTN lookup, and return reconciliation require configured government or GST Suvidha Provider integrations.</p>
  </Card>;
}

function ReconciliationPanel() {
  const queryClient = useQueryClient();
  const [importing, setImporting] = useState(false);
  const { data: reconciliations = [] } = useQuery({
    queryKey: ["payment-reconciliations"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("payment_reconciliations").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const doImport = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const rows = parseCsv(await file.text());
      if (!rows.length) throw new Error("The CSV has no transaction rows.");
      const { data: payments, error } = await (supabase as any).from("vendor_payments").select("id, payment_amount, transaction_reference, payment_date");
      if (error) throw error;
      const existingRefs = new Set((reconciliations as any[]).map((r) => String(r.bank_reference || r.utr_reference || "").toLowerCase()).filter(Boolean));
      const inserts = rows.flatMap((row) => {
        const ref = firstValue(row, ["utr", "utr_reference", "reference", "bank_reference", "transaction_reference", "ref_no"]);
        const amountText = firstValue(row, ["amount", "transaction_amount", "credit", "debit"]);
        const date = normalizeStatementDate(firstValue(row, ["date", "transaction_date", "bank_statement_date", "value_date"]));
        const direction = firstValue(row, ["type", "status", "transaction_type", "narration", "description"]).toLowerCase();
        const amount = Number(String(amountText).replace(/,/g, ""));
        if (!ref || !Number.isFinite(amount) || amount <= 0) return [];
        if (!date) return [];
        if (existingRefs.has(ref.toLowerCase())) return [];
        existingRefs.add(ref.toLowerCase());
        const payment = (payments || []).find((p: any) => String(p.transaction_reference || "").trim().toLowerCase() === ref.trim().toLowerCase());
        const paid = Number(payment?.payment_amount || 0);
        const isReversal = /revers|return|chargeback|failed|bounced/.test(direction);
        const status = isReversal ? "reversed" : !payment ? "pending" : Math.abs(paid - amount) <= 0.01 ? "matched" : amount < paid ? "partial" : "failed";
        return [{ vendor_payment_id: payment?.id || null, utr_reference: ref, bank_reference: ref, bank_statement_date: date || null, reconciled_amount: amount, status, failure_reason: status === "failed" ? `Statement amount ₹${amount.toFixed(2)} differs from payment ₹${paid.toFixed(2)}.` : null }];
      });
      if (!inserts.length) throw new Error("No importable rows. Expected reference, positive amount, and an optional date column.");
      const { error: insertError } = await (supabase as any).from("payment_reconciliations").insert(inserts);
      if (insertError) throw insertError;
      const matched = inserts.filter((r) => r.status === "matched").length;
      toast({ title: "Bank statement imported", description: `${inserts.length} rows added; ${matched} exact payment matches.` });
      queryClient.invalidateQueries({ queryKey: ["payment-reconciliations"] });
    } catch (error) {
      toast({ title: "Statement import failed", description: error instanceof Error ? error.message : "Could not parse or save the statement.", variant: "destructive" });
    } finally { setImporting(false); }
  };
  return <Card className="p-4 space-y-4">
    <div><h2 className="font-semibold">Payment reconciliation</h2><p className="text-sm text-muted-foreground">Import a bank CSV with reference, amount, and date columns. Exact UTR/reference and amount matches are linked to recorded vendor payments.</p></div>
    <div className="flex flex-wrap items-center gap-3">
      <Label htmlFor="bank-statement" className="sr-only">Import bank statement CSV</Label><Input id="bank-statement" type="file" accept=".csv,text/csv" className="max-w-sm" disabled={importing} onChange={(e) => { void doImport(e.target.files?.[0]); e.currentTarget.value = ""; }} />
      <Button variant="outline" onClick={() => downloadCsv("bank-statement-template.csv", [{ date: "2026-12-31", utr_reference: "UTR123", amount: "1000.00" }])}><Download className="mr-2 h-4 w-4" />CSV template</Button>
      {importing && <span className="text-sm text-muted-foreground"><FileUp className="mr-1 inline h-4 w-4" />Importing…</span>}
    </div>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>UTR / Reference</TableHead><TableHead>Bank date</TableHead><TableHead>Linked payment</TableHead><TableHead>Statement amount</TableHead><TableHead>Status</TableHead><TableHead>Exception</TableHead></TableRow></TableHeader>
      <TableBody>{reconciliations.map((row: any) => <TableRow key={row.id}><TableCell>{row.utr_reference || row.bank_reference || "—"}</TableCell><TableCell>{row.bank_statement_date || "—"}</TableCell><TableCell>{row.vendor_payment_id ? "Linked" : "No payment match"}</TableCell><TableCell>₹{Number(row.reconciled_amount || 0).toLocaleString()}</TableCell><TableCell><Badge variant={row.status === "matched" ? "default" : "outline"}>{row.status}</Badge></TableCell><TableCell className="max-w-72 truncate">{row.failure_reason || "—"}</TableCell></TableRow>)}{reconciliations.length === 0 && <EmptyRow columns={6} />}</TableBody>
    </Table></div>
  </Card>;
}

function MatchingExceptionsPanel() {
  const { role } = useUserRole();
  const { data: settings } = useQuery({
    queryKey: ["invoice-matching-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("invoice_matching_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data;
    },
  });
  const { data: rows = [] } = useQuery({
    queryKey: ["three-way-match-exceptions"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("three_way_match").select("*").neq("match_status", "Matched").order("po_number");
      if (error) throw error;
      return data ?? [];
    },
  });
  return <Card className="p-4 space-y-4">
    <div><h2 className="font-semibold">Three-way match exception queue</h2><p className="text-sm text-muted-foreground">Purchase orders needing a receipt, invoice, or value/quantity review.</p></div>
    {settings && <MatchToleranceSettings settings={settings} editable={role === "admin"} />}
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>PO</TableHead><TableHead>Status</TableHead><TableHead>PO total / qty</TableHead><TableHead>Accepted GRN / qty</TableHead><TableHead>Invoice total / qty</TableHead><TableHead>Invoices</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>{rows.map((r: any) => <TableRow key={r.po_id}><TableCell className="font-medium">{r.po_number}</TableCell><TableCell><Badge variant={r.match_status === "Mismatch" ? "destructive" : "outline"}>{r.match_status}</Badge></TableCell><TableCell>₹{Number(r.po_total).toLocaleString()}<div className="text-xs text-muted-foreground">{Number(r.po_quantity).toLocaleString()} units</div></TableCell><TableCell>₹{Number(r.grn_accepted_value).toLocaleString()}<div className="text-xs text-muted-foreground">{Number(r.grn_accepted_quantity).toLocaleString()} units</div></TableCell><TableCell>₹{Number(r.invoice_total).toLocaleString()}<div className="text-xs text-muted-foreground">{Number(r.invoice_quantity).toLocaleString()} units</div></TableCell><TableCell>{r.invoice_count}</TableCell><TableCell><Button asChild size="sm" variant="outline"><Link to={`/purchase-orders/${r.po_id}`}>Review PO</Link></Button></TableCell></TableRow>)}{rows.length === 0 && <EmptyRow columns={7} />}</TableBody>
    </Table></div>
  </Card>;
}

function MatchToleranceSettings({ settings, editable }: { settings: any; editable: boolean }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(String(settings.amount_tolerance ?? 1));
  const [percent, setPercent] = useState(String(settings.percentage_tolerance ?? 0.5));
  const [quantity, setQuantity] = useState(String(settings.quantity_tolerance ?? 0));
  useEffect(() => {
    setAmount(String(settings.amount_tolerance ?? 1));
    setPercent(String(settings.percentage_tolerance ?? 0.5));
    setQuantity(String(settings.quantity_tolerance ?? 0));
  }, [settings.amount_tolerance, settings.percentage_tolerance, settings.quantity_tolerance]);
  const save = async () => {
    const values = [Number(amount), Number(percent), Number(quantity)];
    if (values.some((v) => !Number.isFinite(v) || v < 0) || values[1] > 100) {
      toast({ title: "Invalid matching tolerance", description: "Use non-negative values; percentage tolerance cannot exceed 100%.", variant: "destructive" });
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await (supabase as any).from("invoice_matching_settings").update({
      amount_tolerance: values[0], percentage_tolerance: values[1], quantity_tolerance: values[2], updated_by: user?.id,
    }).eq("id", 1);
    if (error) return toast({ title: "Could not save tolerances", description: error.message, variant: "destructive" });
    toast({ title: "Invoice match tolerances updated" });
    queryClient.invalidateQueries({ queryKey: ["invoice-matching-settings"] });
    queryClient.invalidateQueries({ queryKey: ["three-way-match-exceptions"] });
  };
  return <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
    <div className="font-medium text-sm">Matching tolerances</div>
    <div className="grid gap-2 sm:grid-cols-3">
      <Field label="Amount tolerance (₹)"><Input type="number" min="0" step="0.01" value={amount} disabled={!editable} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Percentage tolerance (%)"><Input type="number" min="0" max="100" step="0.01" value={percent} disabled={!editable} onChange={(e) => setPercent(e.target.value)} /></Field>
      <Field label="Quantity tolerance"><Input type="number" min="0" step="0.001" value={quantity} disabled={!editable} onChange={(e) => setQuantity(e.target.value)} /></Field>
    </div>
    {editable ? <Button size="sm" variant="outline" onClick={save}>Save tolerances</Button> : <p className="text-xs text-muted-foreground">Only administrators can change matching tolerances.</p>}
  </div>;
}

function SupplierRiskPanel() {
  const queryClient = useQueryClient();
  const [vendorId, setVendorId] = useState("");
  const [riskType, setRiskType] = useState("compliance");
  const [riskLevel, setRiskLevel] = useState("medium");
  const [evidence, setEvidence] = useState("");
  const { data: vendors = [] } = useQuery({
    queryKey: ["supplier-risk-vendors"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("id, vendor_name").order("vendor_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: assessments = [] } = useQuery({
    queryKey: ["supplier-risk-assessments"],
    queryFn: () => selectDynamicRows<SupplierRiskAssessment>("supplier_risk_assessments", "*, vendors(vendor_name)", "assessed_at"),
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!vendorId || !evidence.trim()) throw new Error("Choose a supplier and record supporting evidence.");
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await dynamicTable("supplier_risk_assessments").insert({
        vendor_id: vendorId, risk_type: riskType, risk_level: riskLevel,
        evidence: evidence.trim(), assessed_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Supplier risk assessment recorded" });
      setEvidence("");
      queryClient.invalidateQueries({ queryKey: ["supplier-risk-assessments"] });
    },
    onError: (error: Error) => toast({ title: "Unable to record assessment", description: error.message, variant: "destructive" }),
  });
  return <Card className="p-4 space-y-4">
    <div className="flex gap-3">
      <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
      <div><h2 className="font-semibold">Supplier risk assessments</h2><p className="text-sm text-muted-foreground">Record risk level with evidence and maintain an auditable assessment history.</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Supplier"><select className={nativeSelect} value={vendorId} onChange={(e) => setVendorId(e.target.value)}><option value="">Choose supplier</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.vendor_name}</option>)}</select></Field>
      <Field label="Risk category"><select className={nativeSelect} value={riskType} onChange={(e) => setRiskType(e.target.value)}>{["financial", "compliance", "delivery", "security", "reputation", "other"].map((v) => <option key={v} value={v}>{v}</option>)}</select></Field>
      <Field label="Risk level"><select className={nativeSelect} value={riskLevel} onChange={(e) => setRiskLevel(e.target.value)}>{["low", "medium", "high", "critical"].map((v) => <option key={v} value={v}>{v}</option>)}</select></Field>
      <Field label="Evidence / rationale"><Input value={evidence} onChange={(e) => setEvidence(e.target.value)} maxLength={2000} /></Field>
    </div>
    <Button disabled={save.isPending || !vendorId || !evidence.trim()} onClick={() => save.mutate()}><Plus className="mr-2 h-4 w-4" />Record assessment</Button>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Supplier</TableHead><TableHead>Category</TableHead><TableHead>Risk</TableHead><TableHead>Evidence</TableHead><TableHead>Assessed</TableHead></TableRow></TableHeader>
      <TableBody>{assessments.map((row) => <TableRow key={row.id}><TableCell>{row.vendors?.vendor_name || "—"}</TableCell><TableCell className="capitalize">{row.risk_type}</TableCell><TableCell><Badge variant={row.risk_level === "critical" || row.risk_level === "high" ? "destructive" : "outline"}>{row.risk_level}</Badge></TableCell><TableCell className="max-w-md truncate" title={row.evidence || ""}>{row.evidence || "—"}</TableCell><TableCell>{new Date(row.assessed_at).toLocaleDateString()}</TableCell></TableRow>)}{!assessments.length && <EmptyRow columns={5} />}</TableBody>
    </Table></div>
  </Card>;
}

function ContractObligationsPanel() {
  const queryClient = useQueryClient();
  const [contractId, setContractId] = useState("");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const { data: contracts = [] } = useQuery({
    queryKey: ["obligation-contracts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("id, contract_number, title").order("title");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: obligations = [] } = useQuery({
    queryKey: ["contract-obligations"],
    queryFn: () => selectDynamicRows<ContractObligation>("contract_obligations", "*, contracts(title, contract_number)", "due_date", true),
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!contractId || !title.trim()) throw new Error("Select a contract and enter an obligation title.");
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await dynamicTable("contract_obligations").insert({
        contract_id: contractId, title: title.trim(), due_date: dueDate || null,
        description: description.trim() || null, owner_id: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Contract obligation added" });
      setTitle(""); setDueDate(""); setDescription("");
      queryClient.invalidateQueries({ queryKey: ["contract-obligations"] });
    },
    onError: (error: Error) => toast({ title: "Unable to add obligation", description: error.message, variant: "destructive" }),
  });
  const setStatus = async (id: string, status: string) => {
    const { error } = await dynamicTable("contract_obligations").update({ status }).eq("id", id);
    if (error) return toast({ title: "Unable to update obligation", description: error.message, variant: "destructive" });
    queryClient.invalidateQueries({ queryKey: ["contract-obligations"] });
  };
  return <Card className="p-4 space-y-4">
    <div className="flex gap-3">
      <CalendarClock className="mt-0.5 h-5 w-5 text-primary" />
      <div><h2 className="font-semibold">Contract obligations</h2><p className="text-sm text-muted-foreground">Track deliverables and renewal-related commitments against active contracts.</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Contract"><select className={nativeSelect} value={contractId} onChange={(e) => setContractId(e.target.value)}><option value="">Choose contract</option>{contracts.map((c: ContractRecord) => <option key={c.id} value={c.id}>{c.contract_number || c.title} — {c.title}</option>)}</select></Field>
      <Field label="Obligation"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></Field>
      <Field label="Due date"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
      <Field label="Description"><Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} /></Field>
    </div>
    <Button disabled={save.isPending || !contractId || !title.trim()} onClick={() => save.mutate()}><Plus className="mr-2 h-4 w-4" />Add obligation</Button>
    <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Contract</TableHead><TableHead>Obligation</TableHead><TableHead>Description</TableHead><TableHead>Due</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
      <TableBody>{obligations.map((row) => <TableRow key={row.id}><TableCell>{row.contracts?.contract_number || row.contracts?.title || "—"}</TableCell><TableCell className="font-medium">{row.title}</TableCell><TableCell className="max-w-md truncate" title={row.description || ""}>{row.description || "—"}</TableCell><TableCell>{row.due_date || "—"}</TableCell><TableCell><select className={nativeSelect} value={row.status} onChange={(e) => void setStatus(row.id, e.target.value)}>{["open", "in_progress", "complete", "overdue"].map((v) => <option key={v} value={v}>{v.replace("_", " ")}</option>)}</select></TableCell></TableRow>)}{!obligations.length && <EmptyRow columns={5} />}</TableBody>
    </Table></div>
  </Card>;
}

const nativeSelect = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>; }
function EmptyRow({ columns }: { columns: number }) { return <TableRow><TableCell colSpan={columns} className="py-8 text-center text-muted-foreground">No records yet.</TableCell></TableRow>; }
function score(value: unknown) { return value == null ? "—" : Number(value).toFixed(1); }
function firstValue(row: Record<string, string>, keys: string[]) { for (const key of keys) if (row[key]) return row[key].trim(); return ""; }
function normalizeStatementDate(value: string): string {
  if (!value) return "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const parts = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : dmy ? [Number(dmy[3]), Number(dmy[2]), Number(dmy[1])] : null;
  if (!parts) return "";
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
