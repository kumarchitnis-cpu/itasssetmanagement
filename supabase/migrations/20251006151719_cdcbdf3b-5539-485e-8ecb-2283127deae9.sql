-- Add status column to invoices table
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed'));

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);