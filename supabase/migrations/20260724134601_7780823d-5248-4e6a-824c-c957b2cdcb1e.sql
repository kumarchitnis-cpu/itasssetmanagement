drop policy if exists "Branding read authenticated" on storage.objects;
create policy "Branding read authenticated"
  on storage.objects for select to authenticated
  using (bucket_id = 'branding');

drop policy if exists "Branding admin write" on storage.objects;
create policy "Branding admin write"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.has_role(auth.uid(), 'admin'));

drop policy if exists "Branding admin update" on storage.objects;
create policy "Branding admin update"
  on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.has_role(auth.uid(), 'admin'))
  with check (bucket_id = 'branding' and public.has_role(auth.uid(), 'admin'));

drop policy if exists "Branding admin delete" on storage.objects;
create policy "Branding admin delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.has_role(auth.uid(), 'admin'));