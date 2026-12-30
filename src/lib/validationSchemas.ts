import { z } from "zod";
import { COUNTRY_NAMES } from "./countries";

export const vendorSchema = z.object({
  vendor_name: z.string().trim().min(1, "Vendor name is required").max(255),
  contact_person: z.string().trim().max(255).optional(),
  contact_email: z.string().trim().email("Invalid email").max(255).optional().or(z.literal("")),
  contact_phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+\d\s\-()]*$/, "Phone may only contain digits, spaces, +, -, ()")
    .optional()
    .or(z.literal("")),
  address_line1: z.string().trim().max(255).optional(),
  address_line2: z.string().trim().max(255).optional(),
  city: z
    .string()
    .trim()
    .max(100)
    .regex(/^[\p{L}\s.\-']*$/u, "City may only contain letters, spaces, . - '")
    .optional()
    .or(z.literal("")),
  state: z
    .string()
    .trim()
    .max(100)
    .regex(/^[\p{L}\s.\-']*$/u, "State may only contain letters, spaces, . - '")
    .optional()
    .or(z.literal("")),
  country: z
    .string()
    .trim()
    .max(100)
    .refine((v) => !v || COUNTRY_NAMES.includes(v), {
      message: "Please select a country from the list",
    })
    .optional()
    .or(z.literal("")),
  zip_code: z
    .string()
    .trim()
    .max(20)
    .regex(/^[A-Za-z0-9\s\-]*$/, "Zip code may only contain letters, digits, spaces and -")
    .optional()
    .or(z.literal("")),
});

export const purchaseOrderSchema = z.object({
  po_number: z.string().trim().min(1, "PO number is required").max(100),
  vendor_id: z.string().uuid("Invalid vendor selected"),
  purchase_date: z.string().min(1, "Purchase date is required"),
  billing_address: z.string().trim().max(500).optional(),
  shipping_address: z.string().trim().max(500).optional(),
});

export const invoiceSchema = z.object({
  invoice_number: z.string().trim().min(1, "Invoice number is required").max(100),
  po_id: z.string().uuid("Invalid purchase order selected"),
  invoice_date: z.string().min(1, "Invoice date is required"),
});

export const assetSchema = z.object({
  invoice_id: z.string().uuid("Invalid invoice selected"),
  make: z.string().trim().max(100).optional(),
  model: z.string().trim().max(100).optional(),
  serial_number: z.string().trim().max(100).optional(),
  warranty_start: z.string().optional(),
  warranty_end: z.string().optional(),
  status: z.string().max(50).optional(),
}).refine(
  (data) => {
    if (data.warranty_start && data.warranty_end) {
      return new Date(data.warranty_end) >= new Date(data.warranty_start);
    }
    return true;
  },
  {
    message: "Warranty end date must be after start date",
    path: ["warranty_end"],
  }
);

export const grnSchema = z.object({
  grn_number: z.string().trim().min(1, "GRN number is required").max(100),
  po_id: z.string().uuid("Invalid purchase order selected"),
  received_date: z.string().min(1, "Received date is required"),
  remarks: z.string().trim().max(1000).optional(),
});

export const prnSchema = z.object({
  prn_number: z.string().trim().min(1, "PRN number is required").max(100),
  po_id: z.string().uuid("Invalid purchase order selected"),
  return_date: z.string().min(1, "Return date is required"),
  remarks: z.string().trim().max(1000).optional(),
});

export const paymentSchema = z.object({
  vendor_id: z.string().uuid("Invalid vendor selected"),
  invoice_id: z.string().uuid("Invalid invoice selected").optional().or(z.literal("")),
  payment_date: z.string().min(1, "Payment date is required"),
  payment_amount: z.number().positive("Amount must be positive").max(999999999.99, "Amount too large"),
  payment_mode: z.string().trim().max(50).optional(),
  transaction_reference: z.string().trim().max(100).optional(),
});

export const writeOffSchema = z.object({
  asset_id: z.string().uuid("Invalid asset selected"),
  write_off_date: z.string().min(1, "Write-off date is required"),
  reason: z.union([
    z.literal("Employee Absconding"),
    z.literal("Laptop Theft"),
    z.literal("Misplaced"),
    z.literal("Unable to track or Missing")
  ]),
  approved_by: z.string().trim().max(255).optional(),
});

export const employeeAssetSchema = z.object({
  emp_name: z.string().trim().min(1, "Employee name is required").max(255),
  emp_id: z.string().trim().min(1, "Employee ID is required").max(100),
  designation: z.string().trim().max(100).optional(),
  department: z.string().trim().max(100).optional(),
  laptop_model: z.string().trim().max(100).optional(),
  service_tag: z.string().trim().max(100).optional(),
  ticket_no: z.string().trim().max(100).optional(),
  doj: z.string().optional(),
  remarks: z.string().trim().max(1000).optional(),
});
