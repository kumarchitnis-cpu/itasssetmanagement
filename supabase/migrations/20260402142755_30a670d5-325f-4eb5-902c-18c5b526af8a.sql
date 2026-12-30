
-- Create ticket_comments table
CREATE TABLE public.ticket_comments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.ticket_comments ENABLE ROW LEVEL SECURITY;

-- Users can view comments on tickets they can access
CREATE POLICY "Users can view comments on own tickets"
ON public.ticket_comments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.tickets t
    WHERE t.id = ticket_id AND t.created_by = auth.uid()
  )
);

CREATE POLICY "Admins and managers can view all comments"
ON public.ticket_comments
FOR SELECT
TO authenticated
USING (is_admin_or_manager(auth.uid()));

-- Any authenticated user can insert comments
CREATE POLICY "Users can add comments"
ON public.ticket_comments
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- Admins/managers can delete comments
CREATE POLICY "Admins and managers can delete comments"
ON public.ticket_comments
FOR DELETE
TO authenticated
USING (is_admin_or_manager(auth.uid()));

-- Users can delete own comments
CREATE POLICY "Users can delete own comments"
ON public.ticket_comments
FOR DELETE
TO authenticated
USING (user_id = auth.uid());
