
-- Create enum for ticket types
CREATE TYPE public.ticket_type AS ENUM (
  'Asset Allocation',
  'Software Licensing',
  'Asset Replacement',
  'Asset Handover',
  'Asset Write Off'
);

-- Create enum for ticket priority
CREATE TYPE public.ticket_priority AS ENUM ('Low', 'Medium', 'High', 'Critical');

-- Create enum for ticket status
CREATE TYPE public.ticket_status AS ENUM ('Open', 'In Progress', 'Closed');

-- Create tickets table
CREATE TABLE public.tickets (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ticket_number TEXT NOT NULL UNIQUE,
  ticket_type public.ticket_type NOT NULL,
  employee_name TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  designation TEXT,
  department TEXT,
  asset_id UUID REFERENCES public.assets(id),
  asset_make TEXT,
  asset_model TEXT,
  serial_number TEXT,
  purchase_date DATE,
  warranty_period TEXT,
  description TEXT,
  priority public.ticket_priority NOT NULL DEFAULT 'Medium',
  attachment_url TEXT,
  status public.ticket_status NOT NULL DEFAULT 'Open',
  created_by UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;

-- Users can create their own tickets
CREATE POLICY "Users can create own tickets"
ON public.tickets FOR INSERT TO authenticated
WITH CHECK (created_by = auth.uid());

-- Users can view their own tickets
CREATE POLICY "Users can view own tickets"
ON public.tickets FOR SELECT TO authenticated
USING (created_by = auth.uid());

-- Admins and managers can view all tickets
CREATE POLICY "Admins and managers can view all tickets"
ON public.tickets FOR SELECT TO authenticated
USING (is_admin_or_manager(auth.uid()));

-- Admins and managers can update all tickets
CREATE POLICY "Admins and managers can update tickets"
ON public.tickets FOR UPDATE TO authenticated
USING (is_admin_or_manager(auth.uid()))
WITH CHECK (is_admin_or_manager(auth.uid()));

-- Admins can delete tickets
CREATE POLICY "Admins can delete tickets"
ON public.tickets FOR DELETE TO authenticated
USING (has_role(auth.uid(), 'admin'));

-- Auto-update updated_at
CREATE TRIGGER update_tickets_updated_at
BEFORE UPDATE ON public.tickets
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create sequence for ticket numbers
CREATE SEQUENCE public.ticket_number_seq START 1;
