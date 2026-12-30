-- Add asset extraction fields to invoices table
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS make VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS model VARCHAR(100);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS serial_number VARCHAR(100);
