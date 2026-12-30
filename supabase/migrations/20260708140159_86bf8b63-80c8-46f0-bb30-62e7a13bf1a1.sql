
CREATE POLICY "Auth read grn-attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'grn-attachments');
CREATE POLICY "Managers write grn-attachments" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'grn-attachments' AND public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Managers update grn-attachments" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'grn-attachments' AND public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Managers delete grn-attachments" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'grn-attachments' AND public.is_admin_or_manager(auth.uid()));

CREATE POLICY "Auth read prn-attachments" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'prn-attachments');
CREATE POLICY "Managers write prn-attachments" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'prn-attachments' AND public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Managers update prn-attachments" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'prn-attachments' AND public.is_admin_or_manager(auth.uid()));
CREATE POLICY "Managers delete prn-attachments" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'prn-attachments' AND public.is_admin_or_manager(auth.uid()));
