
CREATE POLICY "vendor_docs_upload_own"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'vendor-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "vendor_docs_read_own_or_managers"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'vendor-documents'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin_or_manager(auth.uid())
    )
  );

CREATE POLICY "vendor_docs_delete_own_or_admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'vendor-documents'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_role(auth.uid(), 'admin')
    )
  );
