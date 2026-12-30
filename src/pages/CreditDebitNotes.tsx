import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { Plus, FileText } from "lucide-react";
import { Link } from "react-router-dom";

type NoteType = "credit" | "debit";

export default function CreditDebitNotes() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<any>({
    note_type: "credit",
    note_number: "",
    note_date: new Date().toISOString().slice(0, 10),
    vendor_id: "",
    invoice_id: "",
    taxable_amount: 0,
    tax_amount: 0,
    total_amount: 0,
    reason: "",
    notes: "",
    status: "issued",
  });

  const { data: notes, refetch } = useQuery({
    queryKey: ["credit-debit-notes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("credit_debit_notes")
        .select("*, vendors(vendor_name), invoices(invoice_number)")
        .order("note_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: vendors } = useQuery({
    queryKey: ["vendors-min"],
    queryFn: async () => (await supabase.from("vendors").select("id, vendor_name").order("vendor_name")).data ?? [],
  });

  const { data: invoices } = useQuery({
    queryKey: ["invoices-min"],
    queryFn: async () => (await supabase.from("invoices").select("id, invoice_number, vendor_id").order("invoice_date", { ascending: false }).limit(500)).data ?? [],
  });

  const save = async () => {
    if (!form.note_number || !form.total_amount) {
      toast({ title: "Note number and total are required", variant: "destructive" });
      return;
    }
    const payload = {
      ...form,
      vendor_id: form.vendor_id || null,
      invoice_id: form.invoice_id || null,
      taxable_amount: Number(form.taxable_amount || 0),
      tax_amount: Number(form.tax_amount || 0),
      total_amount: Number(form.total_amount || 0),
    };
    const { error } = await supabase.from("credit_debit_notes").insert(payload);
    if (error) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Note created" });
    setOpen(false);
    setForm({
      note_type: "credit",
      note_number: "",
      note_date: new Date().toISOString().slice(0, 10),
      vendor_id: "",
      invoice_id: "",
      taxable_amount: 0,
      tax_amount: 0,
      total_amount: 0,
      reason: "",
      notes: "",
      status: "issued",
    });
    refetch();
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Credit / Debit Notes</h1>
          <p className="text-muted-foreground">Issue credit or debit notes against vendor invoices</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="mr-2 h-4 w-4" /> New Note</Button>
      </div>

      <Card className="p-0 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Note #</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(notes || []).map((n: any) => (
              <TableRow key={n.id}>
                <TableCell className="font-medium">{n.note_number}</TableCell>
                <TableCell>
                  <Badge className={n.note_type === "credit" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}>
                    {n.note_type}
                  </Badge>
                </TableCell>
                <TableCell>{new Date(n.note_date).toLocaleDateString()}</TableCell>
                <TableCell>{n.vendors?.vendor_name || "-"}</TableCell>
                <TableCell>
                  {n.invoice_id ? (
                    <Link to={`/invoices/${n.invoice_id}`} className="text-primary hover:underline">
                      {n.invoices?.invoice_number || "View"}
                    </Link>
                  ) : "-"}
                </TableCell>
                <TableCell className="max-w-[240px] truncate">{n.reason || "-"}</TableCell>
                <TableCell><Badge variant="outline">{n.status}</Badge></TableCell>
                <TableCell className="text-right font-medium">₹{Number(n.total_amount).toLocaleString()}</TableCell>
              </TableRow>
            ))}
            {!notes?.length && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                  <FileText className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  No credit/debit notes yet
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>New Credit/Debit Note</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Type</Label>
              <Select value={form.note_type} onValueChange={(v: NoteType) => setForm({ ...form, note_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="credit">Credit Note</SelectItem>
                  <SelectItem value="debit">Debit Note</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Note Number *</Label>
              <Input value={form.note_number} onChange={(e) => setForm({ ...form, note_number: e.target.value })} />
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.note_date} onChange={(e) => setForm({ ...form, note_date: e.target.value })} />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="issued">Issued</SelectItem>
                  <SelectItem value="applied">Applied</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Vendor</Label>
              <Select value={form.vendor_id} onValueChange={(v) => setForm({ ...form, vendor_id: v, invoice_id: "" })}>
                <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                <SelectContent>
                  {(vendors || []).map((v: any) => <SelectItem key={v.id} value={v.id}>{v.vendor_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Invoice</Label>
              <Select value={form.invoice_id} onValueChange={(v) => setForm({ ...form, invoice_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select invoice" /></SelectTrigger>
                <SelectContent>
                  {(invoices || [])
                    .filter((i: any) => !form.vendor_id || i.vendor_id === form.vendor_id)
                    .map((i: any) => <SelectItem key={i.id} value={i.id}>{i.invoice_number}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Taxable Amount</Label>
              <Input type="number" step="0.01" value={form.taxable_amount} onChange={(e) => setForm({ ...form, taxable_amount: e.target.value })} />
            </div>
            <div>
              <Label>Tax Amount</Label>
              <Input type="number" step="0.01" value={form.tax_amount} onChange={(e) => setForm({ ...form, tax_amount: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label>Total Amount *</Label>
              <Input type="number" step="0.01" value={form.total_amount} onChange={(e) => setForm({ ...form, total_amount: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label>Reason</Label>
              <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g., Damaged goods, price adjustment" />
            </div>
            <div className="col-span-2">
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
