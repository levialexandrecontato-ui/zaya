begin;
-- Per-schema REVOKE cannot subtract PostgreSQL's global PUBLIC EXECUTE default.
-- Close the global default for functions created by this migration owner. Existing
-- Auth/Storage objects and their grants are not modified.
alter default privileges revoke execute on functions from public,anon,authenticated,service_role;

-- Preserve the existing OR semantics while evaluating one SELECT policy per
-- authenticated role. Anonymous catalog access stays in its own policy.
do $$
declare
  t text;
  admin_expression text;
  reader_expression text;
  reader_policy text;
begin
  foreach t in array array['profiles','customer_addresses','bookings','booking_items','payments','refunds','categories','products','product_images','combos'] loop
    reader_policy := case when t in ('categories','products','product_images','combos') then 'catalog_read' else 'customer_read' end;
    select qual into strict admin_expression from pg_policies
      where schemaname='public' and tablename=t and policyname='admin_read' and cmd='SELECT';
    select qual into strict reader_expression from pg_policies
      where schemaname='public' and tablename=t and policyname=reader_policy and cmd='SELECT';
    execute format('drop policy admin_read on public.%I',t);
    if reader_policy='catalog_read' then
      execute format('alter policy catalog_read on public.%I to anon',t);
    else
      execute format('drop policy customer_read on public.%I',t);
    end if;
    execute format('create policy authorized_read on public.%I for select to authenticated using ((%s) or (%s))',t,admin_expression,reader_expression);
  end loop;
end;
$$;
commit;
