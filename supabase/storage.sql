-- Product photos. Run after schema.sql, in Supabase only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('products', 'products', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']);
create policy "staff upload product photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and public.my_role() is not null);
grant execute on function public.my_role() to authenticated;
