-- Add warranty lookup fields to assets table
ALTER TABLE assets ADD COLUMN IF NOT EXISTS warranty_status VARCHAR(20);
ALTER TABLE assets ADD COLUMN IF NOT EXISTS warranty_lookup_status VARCHAR(20) DEFAULT 'pending' CHECK (warranty_lookup_status IN ('pending', 'fetching', 'success', 'failed', 'not_found'));
ALTER TABLE assets ADD COLUMN IF NOT EXISTS support_level VARCHAR(100);
ALTER TABLE assets ADD COLUMN IF NOT EXISTS service_tag_coverage TEXT;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS support_type VARCHAR(100);
ALTER TABLE assets ADD COLUMN IF NOT EXISTS next_business_day_support BOOLEAN;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS warranty_details JSONB;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS last_warranty_check TIMESTAMP WITH TIME ZONE;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS warranty_error_message TEXT;

-- Create warranty_lookups table for audit trail
CREATE TABLE IF NOT EXISTS warranty_lookups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    manufacturer VARCHAR(100),
    serial_number VARCHAR(100),
    lookup_status VARCHAR(20) CHECK (lookup_status IN ('pending', 'fetching', 'success', 'failed', 'not_found')),
    warranty_data JSONB,
    error_message TEXT,
    api_used VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on warranty_lookups
ALTER TABLE warranty_lookups ENABLE ROW LEVEL SECURITY;

-- Create policies for warranty_lookups
CREATE POLICY "Anyone can view warranty_lookups" ON warranty_lookups FOR SELECT USING (true);
CREATE POLICY "Authenticated can insert warranty_lookups" ON warranty_lookups FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Authenticated can update warranty_lookups" ON warranty_lookups FOR UPDATE USING (auth.role() = 'authenticated');
