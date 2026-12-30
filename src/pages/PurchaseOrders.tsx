import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { archiveBeforeDelete } from "@/lib/archiveHelper";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, Download, Mail, Upload, FileText, GitCompareArrows, FileSpreadsheet, CheckCircle, CheckCheck, Search, X, CalendarIcon, MoreHorizontal, History as HistoryIcon, Ban, ShieldCheck } from "lucide-react";
import { POSignatureDialog } from "@/components/POSignatureDialog";
import { POCancelDialog } from "@/components/POCancelDialog";
import { snapshotPORevision } from "@/lib/poActions";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { downloadPOPdf } from "@/lib/poPdfGenerator";
import { sendPOEmailToVendor } from "@/lib/sendPOEmail";
import { EmailPODialog } from "@/components/EmailPODialog";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PurchaseOrderDialog } from "@/components/PurchaseOrderDialog";
import { QuotationUploadDialog } from "@/components/QuotationUploadDialog";
import { QuotationListDialog } from "@/components/QuotationListDialog";
import { QuotationCompareDialog } from "@/components/QuotationCompareDialog";
import { toast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import { TablePagination } from "@/components/TablePagination";

const STATUS_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "draft", label: "Draft" },
  { value: "approved", label: "Approved" },
  { value: "completed", label: "Completed" },
];

const statusBadgeVariant = (status: string) => {
  switch (status) {
    case "approved": return "default";
    case "completed": return "secondary";
    default: return "outline";
  }
};

export default function PurchaseOrders() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<any>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [quotationsOpen, setQuotationsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [prefillData, setPrefillData] = useState<any>(null);
  const [searchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailingPO, setEmailingPO] = useState<any>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [signingPO, setSigningPO] = useState<any>(null);
  const [cancellingPO, setCancellingPO] = useState<any>(null);
  useEffect(() => {
    const fetchRole = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .single();
      setUserRole(data?.role || "user");
    };
    fetchRole();
  }, []);

  const isAdmin = userRole === "admin";

  const handleApprove = async (po: any) => {
    const { error } = await supabase
      .from("purchase_orders")
      .update({ status: "approved" })
      .eq("id", po.id);
    if (error) {
      toast({ title: "Error approving PO", description: error.message, variant: "destructive" });
    } else {
      toast({ title: `PO ${po.po_number} approved` });
      // Auto-email PO copy to vendor on approval
      sendPOEmailToVendor(po.id);
      refetch();
    }
  };

  const handleComplete = async (po: any) => {
    const { error } = await supabase
      .from("purchase_orders")
      .update({ status: "completed" })
      .eq("id", po.id);
    if (error) {
      toast({ title: "Error completing PO", description: error.message, variant: "destructive" });
    } else {
      toast({ title: `PO ${po.po_number} marked as completed` });
      refetch();
    }
  };

  const { data: purchaseOrders, refetch } = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, vendors(vendor_name, contact_email)")
        .order("purchase_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const filteredPOs = purchaseOrders?.filter((po) => {
    const matchesStatus = statusFilter === "all" || po.status === statusFilter;
    if (!matchesStatus) return false;
    // Date range filter
    if (dateFrom || dateTo) {
      const poDate = new Date(po.purchase_date);
      if (dateFrom && poDate < dateFrom) return false;
      if (dateTo) {
        const endOfDay = new Date(dateTo);
        endOfDay.setHours(23, 59, 59, 999);
        if (poDate > endOfDay) return false;
      }
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      po.po_number?.toLowerCase().includes(q) ||
      po.vendors?.vendor_name?.toLowerCase().includes(q) ||
      po.billing_address?.toLowerCase().includes(q) ||
      po.shipping_address?.toLowerCase().includes(q)
    );
  });

  const handleEdit = (po: any) => {
    setEditingPO(po);
    setPrefillData(null);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const poToDelete = purchaseOrders?.find((po: any) => po.id === id);
    if (poToDelete) await archiveBeforeDelete("purchase_orders", id, poToDelete);
    const { error } = await supabase.from("purchase_orders").delete().eq("id", id);
    if (error) {
      toast({ title: "Error deleting purchase order", variant: "destructive" });
    } else {
      toast({ title: "Purchase order deleted successfully" });
      refetch();
    }
  };

  const handleDownloadPDF = async (po: any) => {
    try {
      await downloadPOPdf(po);
      toast({ title: "PDF downloaded" });
    } catch {
      toast({ title: "Failed to generate PDF", variant: "destructive" });
    }
  };

  const handleEmailPO = (po: any) => {
    setEmailingPO(po);
    setEmailDialogOpen(true);
  };

  const handleExportExcel = async () => {
    if (!filteredPOs?.length) {
      toast({ title: "No data to export", variant: "destructive" });
      return;
    }

    // Fetch line items for all visible POs
    const poIds = filteredPOs.map((po) => po.id);
    const { data: lineItems } = await supabase
      .from("po_line_items")
      .select("*")
      .in("po_id", poIds);

    const rows = filteredPOs.flatMap((po) => {
      const items = lineItems?.filter((li) => li.po_id === po.id) || [];
      if (items.length === 0) {
        return [{
          "PO Number": po.po_number,
          "Vendor": po.vendors?.vendor_name || "",
          "Date": po.purchase_date,
          "Status": po.status,
          "Billing Address": po.billing_address || "",
          "Shipping Address": po.shipping_address || "",
          "Item": "",
          "HSN": "",
          "Qty": 0,
          "Unit Price": 0,
          "Amount": 0,
        }];
      }
      return items.map((li, i) => ({
        "PO Number": i === 0 ? po.po_number : "",
        "Vendor": i === 0 ? (po.vendors?.vendor_name || "") : "",
        "Date": i === 0 ? po.purchase_date : "",
        "Status": i === 0 ? po.status : "",
        "Billing Address": i === 0 ? (po.billing_address || "") : "",
        "Shipping Address": i === 0 ? (po.shipping_address || "") : "",
        "Item": li.item_description || "",
        "HSN": li.hsn || "",
        "Qty": li.quantity || 0,
        "Unit Price": li.unit_price || 0,
        "Amount": li.amount || 0,
      }));
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Purchase Orders");
    XLSX.writeFile(wb, `purchase_orders_${new Date().toISOString().split("T")[0]}.xlsx`);
    toast({ title: "Excel exported successfully" });
  };

  const handleGeneratePO = (quotation: any) => {
    setPrefillData({
      po_number: `PO-${Date.now().toString().slice(-6)}`,
      purchase_date: new Date().toISOString().split("T")[0],
      billing_address: quotation.billing_address || "",
      shipping_address: quotation.shipping_address || "",
      vendor_name_hint: quotation.vendor_name || "",
      item_description: quotation.item_description || "",
      hsn: quotation.hsn || "",
      quantity: quotation.quantity,
      unit_price: quotation.unit_price,
      total_amount: quotation.total_amount,
    });
    setEditingPO(null);
    setQuotationsOpen(false);
    setDialogOpen(true);
    toast({ title: "PO pre-filled from quotation", description: "Please select the vendor and review details" });
  };

  return (
    <div className="p-4 lg:p-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
        <h1 className="text-2xl lg:text-3xl font-bold">Purchase Orders</h1>
        <div className="flex items-center gap-2">
          {/* Primary action always visible */}
          <Button onClick={() => { setEditingPO(null); setPrefillData(null); setDialogOpen(true); }}>
            <Plus className="mr-2 h-4 w-4" /> New PO
          </Button>
          {/* Secondary actions in dropdown on mobile, visible on desktop */}
          <div className="hidden lg:flex gap-2">
            <Button variant="outline" onClick={() => setCompareOpen(true)}>
              <GitCompareArrows className="mr-2 h-4 w-4" /> Compare
            </Button>
            <Button variant="outline" onClick={() => setQuotationsOpen(true)}>
              <FileText className="mr-2 h-4 w-4" /> Quotations
            </Button>
            <Button variant="outline" onClick={() => setUploadOpen(true)}>
              <Upload className="mr-2 h-4 w-4" /> Upload Quotation
            </Button>
            <Button variant="outline" onClick={handleExportExcel}>
              <FileSpreadsheet className="mr-2 h-4 w-4" /> Export Excel
            </Button>
          </div>
          <div className="lg:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setCompareOpen(true)}>
                  <GitCompareArrows className="mr-2 h-4 w-4" /> Compare
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setQuotationsOpen(true)}>
                  <FileText className="mr-2 h-4 w-4" /> Quotations
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUploadOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" /> Upload Quotation
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportExcel}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" /> Export Excel
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search PO number, vendor, address..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-9"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setCurrentPage(1); }}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className={cn("w-[140px] justify-start text-left font-normal", !dateFrom && "text-muted-foreground")}>
              <CalendarIcon className="mr-2 h-4 w-4" />
              {dateFrom ? format(dateFrom, "dd/MM/yyyy") : "From date"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus className={cn("p-3 pointer-events-auto")} />
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className={cn("w-[140px] justify-start text-left font-normal", !dateTo && "text-muted-foreground")}>
              <CalendarIcon className="mr-2 h-4 w-4" />
              {dateTo ? format(dateTo, "dd/MM/yyyy") : "To date"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={dateTo} onSelect={setDateTo} disabled={(date) => dateFrom ? date < dateFrom : false} initialFocus className={cn("p-3 pointer-events-auto")} />
          </PopoverContent>
        </Popover>
        {(statusFilter !== "all" || searchQuery || dateFrom || dateTo) && (
          <Button variant="ghost" size="sm" onClick={() => { setStatusFilter("all"); setSearchQuery(""); setDateFrom(undefined); setDateTo(undefined); }}>
            Clear All
          </Button>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          {filteredPOs?.length ?? 0} of {purchaseOrders?.length ?? 0} orders
        </span>
      </div>

      <div className="bg-card rounded-lg border overflow-x-auto max-w-full">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO Number</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Purchase Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Billing Address</TableHead>
              <TableHead>Shipping Address</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(() => {
              const totalItems = filteredPOs?.length ?? 0;
              const totalPages = Math.ceil(totalItems / pageSize);
              const paginatedPOs = filteredPOs?.slice((currentPage - 1) * pageSize, currentPage * pageSize) ?? [];
              return paginatedPOs.map((po) => (
                <TableRow key={po.id}>
                  <TableCell className="font-medium">
                    <Link to={`/purchase-orders/${po.id}`} className="text-primary hover:underline">{po.po_number}</Link>
                  </TableCell>
                  <TableCell>
                    {po.vendor_id ? (
                      <Link to={`/vendors/${po.vendor_id}`} className="text-primary hover:underline">
                        {po.vendors?.vendor_name}
                      </Link>
                    ) : (po.vendors?.vendor_name || "-")}
                  </TableCell>
                  <TableCell>{new Date(po.purchase_date).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <Badge variant={statusBadgeVariant(po.status)}>
                      {po.status?.charAt(0).toUpperCase() + po.status?.slice(1)}
                    </Badge>
                  </TableCell>
                  <TableCell>{po.billing_address || "-"}</TableCell>
                  <TableCell>{po.shipping_address || "-"}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {isAdmin && po.status === "draft" && (
                        <Button variant="default" size="sm" onClick={() => setSigningPO(po)} title="Sign & Approve">
                          <ShieldCheck className="h-4 w-4 mr-1" /> Sign & Approve
                        </Button>
                      )}
                      {isAdmin && po.status === "approved" && (
                        <Button variant="secondary" size="sm" onClick={() => handleComplete(po)} title="Mark Completed">
                          <CheckCheck className="h-4 w-4 mr-1" /> Complete
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleDownloadPDF(po)}>
                            <Download className="h-4 w-4 mr-2" /> Download PDF
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleEmailPO(po)}>
                            <Mail className="h-4 w-4 mr-2" /> Email PO
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleEdit(po)}>
                            Edit
                          </DropdownMenuItem>
                          {po.status !== "cancelled" && (
                            <DropdownMenuItem
                              onClick={async () => {
                                const notes = prompt("Revision notes (why are you revising?)") || "";
                                const ok = await snapshotPORevision(po.id, notes);
                                if (ok) { toast({ title: `Snapshot saved as revision ${(po.revision_no || 0) + 1}` }); handleEdit(po); refetch(); }
                              }}
                            >
                              <HistoryIcon className="h-4 w-4 mr-2" /> Revise
                            </DropdownMenuItem>
                          )}
                          {isAdmin && po.status !== "cancelled" && po.status !== "completed" && (
                            <DropdownMenuItem onClick={() => setCancellingPO(po)} className="text-orange-600 focus:text-orange-600">
                              <Ban className="h-4 w-4 mr-2" /> Cancel PO
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => setDeletingId(po.id)} className="text-destructive focus:text-destructive">
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ));
            })()}
          </TableBody>
        </Table>
        <TablePagination
          currentPage={currentPage}
          totalPages={Math.ceil((filteredPOs?.length ?? 0) / pageSize)}
          pageSize={pageSize}
          totalItems={filteredPOs?.length ?? 0}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
        />
      </div>

      <PurchaseOrderDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        purchaseOrder={editingPO}
        onSuccess={refetch}
        prefillData={prefillData}
      />

      <QuotationUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onSuccess={() => {}}
      />

      <QuotationListDialog
        open={quotationsOpen}
        onOpenChange={setQuotationsOpen}
        onGeneratePO={handleGeneratePO}
      />

      <QuotationCompareDialog
        open={compareOpen}
        onOpenChange={setCompareOpen}
      />

      <EmailPODialog
        open={emailDialogOpen}
        onOpenChange={setEmailDialogOpen}
        purchaseOrder={emailingPO}
      />

      <ConfirmDeleteDialog
        open={!!deletingId}
        onOpenChange={(open) => !open && setDeletingId(null)}
        onConfirm={() => { if (deletingId) handleDelete(deletingId); setDeletingId(null); }}
      />

      {signingPO && (
        <POSignatureDialog
          open={!!signingPO}
          onOpenChange={(v) => !v && setSigningPO(null)}
          po={signingPO}
          onSigned={() => { refetch(); sendPOEmailToVendor(signingPO.id); }}
        />
      )}
      {cancellingPO && (
        <POCancelDialog
          open={!!cancellingPO}
          onOpenChange={(v) => !v && setCancellingPO(null)}
          po={cancellingPO}
          onCancelled={refetch}
        />
      )}
    </div>
  );
}
