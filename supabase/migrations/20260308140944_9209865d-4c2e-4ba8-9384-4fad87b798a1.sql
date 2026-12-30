ALTER TABLE public.purchase_orders ADD COLUMN status text NOT NULL DEFAULT 'draft';

-- Update existing records to 'draft'
UPDATE public.purchase_orders SET status = 'draft' WHERE status IS NULL OR status = 'draft';