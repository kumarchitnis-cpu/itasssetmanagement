
CREATE TABLE public.help_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT UNIQUE,
  category TEXT,
  content TEXT NOT NULL,
  keywords TEXT,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.help_articles TO authenticated;
GRANT ALL ON public.help_articles TO service_role;

ALTER TABLE public.help_articles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can read published help articles"
  ON public.help_articles FOR SELECT
  TO authenticated
  USING (is_published = true OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can insert help articles"
  ON public.help_articles FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update help articles"
  ON public.help_articles FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete help articles"
  ON public.help_articles FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER update_help_articles_updated_at
  BEFORE UPDATE ON public.help_articles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Seed a few baseline articles
INSERT INTO public.help_articles (title, slug, category, content, keywords) VALUES
('How Purchase Orders work', 'purchase-orders-overview', 'Purchase Orders',
 E'## Purchase Orders\n\nCreate a PO from **Purchase Orders > + New PO**. Select a vendor, add line items, set the purchase date and amounts.\n\n**Statuses:** draft → pending_approval → approved → completed (or rejected).\n\nOnly **admins** can approve or reject POs. Generated PDFs are branded and can be emailed to the vendor.',
 'po purchase order vendor approval'),
('How Invoices work', 'invoices-overview', 'Invoices',
 E'## Invoices\n\nUpload an invoice PDF and the AI (Gemini) extracts vendor, line items, totals, and PO reference automatically.\n\n**Statuses:** pending → approved → paid (or rejected). If the OCR can''t resolve the PO, the number is preserved in `po_number_text` so you don''t lose data.',
 'invoice ocr ai extract payment'),
('How Assets work', 'assets-overview', 'Assets',
 E'## Assets\n\nAssets are linked to invoices. Each asset has a serial number, make/model, asset type, warranty dates, and a status (Active, In Repair, Written Off, etc.).\n\nUse **+ Add Asset** to add many at once (scrollable form or CSV upload). Duplicate serial numbers are detected on import. Admins can write off assets.',
 'asset hardware inventory warranty serial'),
('How Tickets work', 'tickets-overview', 'IT Tickets',
 E'## IT Tickets\n\nUsers raise tickets with a type (hardware/software/access/etc.), priority, title, and description. Attachments are stored privately and served via signed URLs. Comments support threaded discussion.',
 'ticket support helpdesk it'),
('How Quotations work', 'quotations-overview', 'Quotations',
 E'## Quotations\n\nUpload vendor quotes; AI extracts line items so you can compare prices side-by-side before issuing a PO.',
 'quote quotation rfq comparison'),
('Roles & Permissions', 'roles-permissions', 'Security',
 E'## Roles\n\n- **Admin**: full access, including hard-delete, restore, PO approval, audit logs, and AI mutation tools.\n- **Manager**: elevated access to most modules.\n- **User**: standard access.\n\nRoles live in `user_roles`; never store roles on profiles.',
 'role rbac admin manager permission');
