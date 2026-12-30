-- Create Asset Types table
CREATE TABLE asset_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_type VARCHAR(100) NOT NULL,
  examples TEXT,
  owner_department VARCHAR(100),
  lifecycle VARCHAR(50) DEFAULT 'Active',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on asset_types
ALTER TABLE asset_types ENABLE ROW LEVEL SECURITY;

-- Policies for asset_types
CREATE POLICY "Admins and managers can view asset types"
  ON asset_types FOR SELECT
  USING (is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins and managers can insert asset types"
  ON asset_types FOR INSERT
  WITH CHECK (is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins and managers can update asset types"
  ON asset_types FOR UPDATE
  USING (is_admin_or_manager(auth.uid()))
  WITH CHECK (is_admin_or_manager(auth.uid()));

CREATE POLICY "Admins can delete asset types"
  ON asset_types FOR DELETE
  USING (has_role(auth.uid(), 'admin'));

-- Add asset_type_id to assets table
ALTER TABLE assets ADD COLUMN asset_type_id UUID REFERENCES asset_types(id);

-- Add trigger for asset_types updated_at
CREATE TRIGGER update_asset_types_updated_at
  BEFORE UPDATE ON asset_types
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Refactor employee_assets to link to assets table
ALTER TABLE employee_assets ADD COLUMN asset_id UUID REFERENCES assets(id);
ALTER TABLE employee_assets DROP COLUMN IF EXISTS laptop_model;
ALTER TABLE employee_assets DROP COLUMN IF EXISTS service_tag;

-- Insert some default asset types
INSERT INTO asset_types (asset_type, examples, owner_department, lifecycle) VALUES
  ('Laptop', 'Dell Latitude, HP EliteBook, Lenovo ThinkPad', 'IT', 'Active'),
  ('Desktop', 'Dell OptiPlex, HP ProDesk', 'IT', 'Active'),
  ('Monitor', 'Dell UltraSharp, LG UltraWide', 'IT', 'Active'),
  ('Printer', 'HP LaserJet, Canon ImageClass', 'IT', 'Active'),
  ('Mobile Device', 'iPhone, Samsung Galaxy', 'IT', 'Active'),
  ('Network Equipment', 'Cisco Router, Switches', 'IT', 'Active'),
  ('Server', 'Dell PowerEdge, HP ProLiant', 'IT', 'Active');