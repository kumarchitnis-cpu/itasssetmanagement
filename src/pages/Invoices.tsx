import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Plus, Upload, Eye, MoreVertical, Download } from "lucide-react";
import { Link } from "react-router-dom";
import { InvoiceUploadDialog } from "@/components/InvoiceUploadDialog";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { InvoicePdfPreviewDialog } from "@/components/InvoicePdfPreviewDialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { InvoiceDialog } from "@/components/InvoiceDialog";
import { toast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import { TablePagination } from "@/components/TablePagination";
import { findBestVendorMatch } from "@/lib/vendorMatch";

const getStatusBadge = (status: string) => {
  const statusConfig = {
    pending: { label: 'Pending', className: 'bg-red-500 hover:bg-red-600' },
    processing: { label: 'Under Process', className: 'bg-orange-500 hover:bg-orange-600' },
    processed: { label: 'Processed', className: 'bg-green-500 hover:bg-green-600' }
  };
  const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;
  return <Badge className={config.className}>{config.label}</Badge>;
};

export default function Invoices() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<any>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [previewFileUrl, setPreviewFileUrl] = useState("");
  const [previewInvoiceNumber, setPreviewInvoiceNumber] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const { data: invoices, refetch } = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("*, purchase_orders(po_number, vendor_id, vendors(id, vendor_name))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: vendorList } = useQuery({
    queryKey: ["vendors-name-id"],
    queryFn: async () => {
      const { data } = await supabase.from("vendors").select("id, vendor_name");
      return data || [];
    },
  });

  const findVendorId = (invoice: any): string | null => {
    const linkedId = invoice.purchase_orders?.vendors?.id || invoice.purchase_orders?.vendor_id;
    if (linkedId) return linkedId;
    const match = findBestVendorMatch(invoice.vendor_name, vendorList || []);
    return match?.id || null;
  };

  const handleEdit = (invoice: any) => {
    setEditingInvoice(invoice);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const item = invoices?.find((i: any) => i.id === id);
    if (item) await archiveBeforeDelete("invoices", id, item);
    const { error } = await supabase.from("invoices").delete().eq("id", id);
    if (error) {
      toast({ title: "Error deleting invoice", variant: "destructive" });
    } else {
      toast({ title: "Invoice deleted successfully" });
      refetch();
    }
  };

  const handleStatusChange = async (invoiceId: string, newStatus: string) => {
    const { error } = await supabase.from("invoices").update({ status: newStatus }).eq("id", invoiceId);
    if (error) {
      toast({ title: "Error updating status", variant: "destructive" });
    } else {
      toast({ title: "Status updated successfully" });
      refetch();
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (!invoices) return;
    if (selectedIds.size === invoices.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(invoices.map(i => i.id)));
    }
  };

  const getSelectedInvoices = () => {
    return invoices?.filter(i => selectedIds.has(i.id)) || [];
  };

  const exportRows = (rows: any[]) => rows.map(inv => ({
    "Invoice Number": inv.invoice_number,
    "PO Number": inv.purchase_orders?.po_number || inv.po_number_text || "",
    "Vendor Name": inv.vendor_name || "",
    "Invoice Date": inv.invoice_date,
    "Description": inv.item_description || "",
    "HSN": inv.hsn || "",
    "Quantity": inv.quantity || "",
    "Unit Price": inv.unit_price || "",
    "Total Amount": inv.total_amount || "",
    "Status": inv.status || "pending",
    "Bank Name": inv.bank_name || "",
    "Account No": inv.bank_account_number || "",
    "IFSC": inv.bank_ifsc || "",
    "Branch": inv.bank_branch || "",
  }));

  const downloadExcel = () => {
    const rows = getSelectedInvoices();
    if (!rows.length) { toast({ title: "Select at least one invoice", variant: "destructive" }); return; }
    const ws = XLSX.utils.json_to_sheet(exportRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoices");
    XLSX.writeFile(wb, "invoices-report.xlsx");
  };

  const downloadPdf = () => {
    const rows = getSelectedInvoices();
    if (!rows.length) { toast({ title: "Select at least one invoice", variant: "destructive" }); return; }
    const data = exportRows(rows);
    const headers = Object.keys(data[0]);
    
    let html = `<html><head><title>Invoice Report</title><style>
      body{font-family:Arial,sans-serif;padding:20px}
      table{border-collapse:collapse;width:100%;font-size:11px}
      th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
      th{background:#f0f0f0;font-weight:bold}
      h1{font-size:18px;margin-bottom:12px}
    </style></head><body><h1>Invoice Report</h1><table><thead><tr>`;
    headers.forEach(h => html += `<th>${h}</th>`);
    html += `</tr></thead><tbody>`;
    data.forEach(row => {
      html += `<tr>`;
      headers.forEach(h => html += `<td>${row[h as keyof typeof row]}</td>`);
      html += `</tr>`;
    });
    html += `</tbody></table></body></html>`;
    
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.print();
    }
  };

  return (
    <div className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
        <h1 className="text-2xl lg:text-3xl font-bold">Invoices</h1>
        <div className="flex items-center gap-2">
          {selectedIds.size > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="sm">
                  <Download className="mr-2 h-4 w-4" /> Download ({selectedIds.size})
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={downloadExcel}>Export as Excel</DropdownMenuItem>
                <DropdownMenuItem onClick={downloadPdf}>Export as PDF</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button onClick={() => setUploadDialogOpen(true)} variant="default">
            <Upload className="mr-2 h-4 w-4" /> <span className="hidden sm:inline">Upload Invoice</span><span className="sm:hidden">Upload</span>
          </Button>
          <Button onClick={() => { setEditingInvoice(null); setDialogOpen(true); }} variant="outline">
            <Plus className="mr-2 h-4 w-4" /> <span className="hidden sm:inline">Manual Entry</span><span className="sm:hidden">New</span>
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-lg border overflow-x-auto max-w-full">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={invoices?.length ? selectedIds.size === invoices.length : false}
                  onCheckedChange={toggleSelectAll}
                />
              </TableHead>
              <TableHead>Invoice Number</TableHead>
              <TableHead>PO Number</TableHead>
              <TableHead>Vendor Name</TableHead>
              <TableHead>Invoice Date</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>HSN</TableHead>
              <TableHead>QTY</TableHead>
              <TableHead>Unit Price</TableHead>
              <TableHead>Total Amount</TableHead>
              <TableHead>Bank Details</TableHead>
              <TableHead>File</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(() => {
              const totalItems = invoices?.length ?? 0;
              const totalPages = Math.ceil(totalItems / pageSize);
              const paginatedInvoices = invoices?.slice((currentPage - 1) * pageSize, currentPage * pageSize) ?? [];
              return (
                <>
                  {paginatedInvoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(invoice.id)}
                          onCheckedChange={() => toggleSelect(invoice.id)}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        <Link to={`/invoices/${invoice.id}`} className="text-primary hover:underline">
                          {invoice.invoice_number}
                        </Link>
                        {(invoice as any).duplicate_of_invoice_id && (
                          <Badge variant="destructive" className="ml-2 text-[10px]">Duplicate</Badge>
                        )}
                        {(invoice as any).due_date && (
                          <div className="text-[11px] text-muted-foreground">Due {new Date((invoice as any).due_date).toLocaleDateString()}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {invoice.po_id && invoice.purchase_orders?.po_number ? (
                          <Link to={`/purchase-orders/${invoice.po_id}`} className="text-primary hover:underline">
                            {invoice.purchase_orders.po_number}
                          </Link>
                        ) : (invoice.purchase_orders?.po_number || invoice.po_number_text || '—')}
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const vid = findVendorId(invoice);
                          const name = invoice.vendor_name || invoice.purchase_orders?.vendors?.vendor_name;
                          if (!name) return '—';
                          return vid ? (
                            <Link to={`/vendors/${vid}`} className="text-primary hover:underline">{name}</Link>
                          ) : name;
                        })()}
                      </TableCell>
                      <TableCell>{new Date(invoice.invoice_date).toLocaleDateString()}</TableCell>
                      <TableCell className="max-w-[200px] truncate" title={invoice.item_description || ''}>
                        {invoice.item_description || '—'}
                      </TableCell>
                      <TableCell>{invoice.hsn || '—'}</TableCell>
                      <TableCell>{invoice.quantity || '—'}</TableCell>
                      <TableCell>{invoice.unit_price ? `₹${Number(invoice.unit_price).toLocaleString()}` : '—'}</TableCell>
                      <TableCell>{invoice.total_amount ? `₹${Number(invoice.total_amount).toLocaleString()}` : '—'}</TableCell>
                      <TableCell className="text-xs">
                        {invoice.bank_name ? (
                          <div>
                            <div>{invoice.bank_name}</div>
                            <div className="text-muted-foreground">A/C: {invoice.bank_account_number || '—'}</div>
                            <div className="text-muted-foreground">IFSC: {invoice.bank_ifsc || '—'}</div>
                          </div>
                        ) : '—'}
                      </TableCell>
                      <TableCell>
                        {invoice.invoice_file_url ? (
                          <Button variant="ghost" size="sm" onClick={() => {
                            setPreviewFileUrl(invoice.invoice_file_url!);
                            setPreviewInvoiceNumber(invoice.invoice_number);
                            setPreviewOpen(true);
                          }}>
                            <Eye className="h-4 w-4 mr-1" /> View
                          </Button>
                        ) : <span className="text-sm text-muted-foreground">No file</span>}
                      </TableCell>
                      <TableCell>{getStatusBadge(invoice.status || 'pending')}</TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm"><MoreVertical className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => handleEdit(invoice)}>Edit Details</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>Change Status</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => handleStatusChange(invoice.id, 'pending')}>Mark as Pending</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleStatusChange(invoice.id, 'processing')}>Mark as Under Process</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleStatusChange(invoice.id, 'processed')}>Mark as Processed</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => setDeletingId(invoice.id)} className="text-destructive">Delete Invoice</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </>
              );
            })()}
          </TableBody>
        </Table>
        <TablePagination
          currentPage={currentPage}
          totalPages={Math.ceil((invoices?.length ?? 0) / pageSize)}
          pageSize={pageSize}
          totalItems={invoices?.length ?? 0}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
        />
      </div>

      <InvoiceDialog open={dialogOpen} onOpenChange={setDialogOpen} invoice={editingInvoice} onSuccess={refetch} />
      <InvoiceUploadDialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen} onSuccess={refetch} />
      <InvoicePdfPreviewDialog open={previewOpen} onOpenChange={setPreviewOpen} fileUrl={previewFileUrl} invoiceNumber={previewInvoiceNumber} />
      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />
    </div>
  );
}
