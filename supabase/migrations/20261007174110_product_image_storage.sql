begin;
-- Image delivery is public; listing and mutations remain constrained by RLS.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('zaya-product-images','zaya-product-images',true,5242880,array['image/jpeg','image/png','image/webp','image/avif']);
create policy zaya_product_images_read on storage.objects for select to anon,authenticated
  using (bucket_id = 'zaya-product-images');
create policy zaya_product_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'zaya-product-images' and (select zaya_private.is_admin()));
create policy zaya_product_images_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'zaya-product-images' and (select zaya_private.is_admin()))
  with check (bucket_id = 'zaya-product-images' and (select zaya_private.is_admin()));
create policy zaya_product_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'zaya-product-images' and (select zaya_private.is_admin()));
commit;
