import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";

const TABLE_LABELS: Record<string, string> = {
  purchase_orders: "Purchase Order",
  vendors: "Vendor",
  invoices: "Invoice",
  assets: "Asset",
  grn: "GRN",
  prn: "PRN",
  vendor_payments: "Payment",
  asset_write_off: "Write-Off",
  employee_assets: "Employee Asset",
};

const FIELD_LABELS: Record<string, string> = {
  id: "ID",
  po_number: "PO Number",
  vendor_id: "Vendor ID",
  vendor_name: "Vendor Name",
  purchase_date: "Purchase Date",
  status: "Status",
  billing_address: "Billing Address",
  shipping_address: "Shipping Address",
  contact_person: "Contact Person",
  contact_email: "Contact Email",
  contact_phone: "Contact Phone",
  address_line1: "Address Line 1",
  address_line2: "Address Line 2",
  city: "City",
  state: "State",
  zip_code: "ZIP Code",
  country: "Country",
  invoice_number: "Invoice Number",
  invoice_date: "Invoice Date",
  po_id: "PO ID",
  po_number_text: "PO Number",
  item_description: "Item Description",
  hsn: "HSN",
  quantity: "Quantity",
  unit_price: "Unit Price",
  total_amount: "Total Amount",
  invoice_file_url: "Invoice File",
  bank_name: "Bank Name",
  bank_account_number: "Account Number",
  bank_ifsc: "IFSC",
  bank_branch: "Bank Branch",
  serial_number: "Serial Number",
  make: "Make",
  model: "Model",
  warranty_start: "Warranty Start",
  warranty_end: "Warranty End",
  asset_type_id: "Asset Type ID",
  grn_number: "GRN Number",
  received_date: "Received Date",
  prn_number: "PRN Number",
  return_date: "Return Date",
  remarks: "Remarks",
  payment_date: "Payment Date",
  payment_amount: "Payment Amount",
  payment_mode: "Payment Mode",
  transaction_reference: "Transaction Reference",
  write_off_date: "Write-Off Date",
  reason: "Reason",
  approved_by: "Approved By",
  asset_id: "Asset ID",
  emp_id: "Employee ID",
  emp_name: "Employee Name",
  department: "Department",
  designation: "Designation",
  doj: "Date of Joining",
  ticket_no: "Ticket No",
  created_at: "Created At",
  updated_at: "Updated At",
};

interface DeletedItemDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: any | null;
}

export const DeletedItemDetailDialog = ({ open, onOpenChange, item }: DeletedItemDetailDialogProps) => {
  if (!item) return null;

  const data = item.record_data || {};
  const entries = Object.entries(data).filter(([, v]) => v !== null && v !== undefined && v !== "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Badge variant="outline">{TABLE_LABELS[item.table_name] || item.table_name}</Badge>
            Record Details
          </DialogTitle>
          <DialogDescription>
            Deleted on {format(new Date(item.deleted_at), "MMM d, yyyy h:mm a")}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[55vh] pr-4">
          <div className="space-y-3">
            {entries.map(([key, value]) => (
              <div key={key} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {FIELD_LABELS[key] || key.replace(/_/g, " ")}
                </span>
                <span className="text-sm text-foreground break-all">
                  {String(value)}
                </span>
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
