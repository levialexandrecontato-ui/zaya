begin;
-- Optional offers are not mandatory composition rows and are not selectable publicly yet.
create table public.product_addons (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  addon_product_id uuid not null references public.products(id) on delete restrict,
  price_override_cents bigint check (price_override_cents between 0 and 1000000000000),
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 100000),
  archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(product_id,addon_product_id), check (product_id<>addon_product_id),
  check (archived_at is null or not is_active)
);
create index product_addons_target on public.product_addons(addon_product_id);
create index product_addons_order on public.product_addons(product_id,sort_order,id) where archived_at is null;
alter table public.product_addons enable row level security;
alter table public.product_addons force row level security;
revoke all on public.product_addons from public,anon,authenticated,service_role;
grant select,insert,update on public.product_addons to authenticated;
create policy admin_read on public.product_addons for select to authenticated using ((select zaya_private.is_admin()));
create policy admin_insert on public.product_addons for insert to authenticated with check ((select zaya_private.is_admin()));
create policy admin_update on public.product_addons for update to authenticated using ((select zaya_private.is_admin())) with check ((select zaya_private.is_admin()));
create trigger protect_identity before update or delete on public.product_addons for each row execute function zaya_private.protect_identity();
create trigger prevent_truncate before truncate on public.product_addons for each statement execute function zaya_private.protect_identity();
create trigger touch_updated_at before update on public.product_addons for each row execute function zaya_private.touch_updated_at();
create trigger audit_changes after insert or update on public.product_addons for each row execute function zaya_private.record_audit();

create function zaya_private.guard_product_addon() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and not zaya_private.is_admin() then
    raise exception 'Admin denied' using errcode='42501';
  end if;
  if tg_op='UPDATE' and row(new.product_id,new.addon_product_id) is distinct from row(old.product_id,old.addon_product_id) then
    raise exception 'Addon association is immutable' using errcode='23514';
  end if;
  -- Serialize graph edits so two simultaneous associations cannot introduce a cycle.
  perform pg_advisory_xact_lock(94721,2);
  perform 1 from public.products where id in (new.product_id,new.addon_product_id) order by id for update;
  if new.is_active and new.archived_at is null then
    if not exists(select 1 from public.products p join public.combos c on c.id=p.combo_id
      join public.combo_items ci on ci.combo_id=c.id and ci.archived_at is null
      where p.id=new.addon_product_id and p.deleted_at is null and c.archived_at is null) then
      raise exception 'Addon needs a physical composition' using errcode='22023';
    end if;
    if exists(with recursive reachable(id) as (
      select a.addon_product_id from public.product_addons a where a.product_id=new.addon_product_id and a.is_active and a.archived_at is null and a.id<>new.id
      union select a.addon_product_id from public.product_addons a join reachable r on a.product_id=r.id where a.is_active and a.archived_at is null and a.id<>new.id
    ) select 1 from reachable where id=new.product_id) then
      raise exception 'Addon cycle denied' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger addon_composition before insert or update on public.product_addons for each row execute function zaya_private.guard_product_addon();
revoke all on function zaya_private.guard_product_addon() from public,anon,authenticated,service_role;

create function zaya_private.guard_product_photo() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare amount integer;
begin
  if current_user in ('anon','authenticated') and not zaya_private.is_admin() then
    raise exception 'Admin denied' using errcode='42501';
  end if;
  if tg_op='UPDATE' then
    if row(new.product_id,new.storage_path) is distinct from row(old.product_id,old.storage_path) then
      raise exception 'Photo origin is immutable' using errcode='23514';
    end if;
    if old.archived_at is not null and new.archived_at is distinct from old.archived_at then
      raise exception 'Archived photo cannot be reused' using errcode='23514';
    end if;
  elsif new.archived_at is null then
    perform 1 from public.products where id=new.product_id for update;
    select count(*) into amount from public.product_images where product_id=new.product_id and archived_at is null;
    if amount>=20 then raise exception 'Photo limit reached' using errcode='23514'; end if;
    if amount=0 then new.is_primary:=true; end if;
  end if;
  if new.archived_at is not null then new.is_primary:=false; end if;
  return new;
end $$;
create trigger photo_origin before insert or update on public.product_images for each row execute function zaya_private.guard_product_photo();
revoke all on function zaya_private.guard_product_photo() from public,anon,authenticated,service_role;

create function public.admin_product_photo(p_product uuid,p_action text,p_image uuid default null,p_document jsonb default '{}'::jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare photo uuid; sorted uuid[]; item jsonb; count_active integer;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  perform 1 from public.products where id=p_product and deleted_at is null for update;
  if not found then raise exception 'Unknown product' using errcode='22023'; end if;
  if p_action in ('primary','archive','alt') then
    select id into photo from public.product_images where id=p_image and product_id=p_product and archived_at is null;
    if photo is null then raise exception 'Unknown photo for product' using errcode='22023'; end if;
  end if;
  if p_action='register' then
    if p_document->>'storage_path' is null or p_document->>'storage_path' !~ ('^product/'||p_product::text||'/[a-f0-9-]{36}[.]webp$') then
      raise exception 'Invalid storage path' using errcode='22023'; end if;
    if length(btrim(coalesce(p_document->>'alt_text',''))) not between 1 and 200 then raise exception 'Invalid alt' using errcode='22023'; end if;
    insert into public.product_images(product_id,storage_path,alt_text,sort_order)
      values(p_product,p_document->>'storage_path',btrim(p_document->>'alt_text'),coalesce((select max(sort_order)+1 from public.product_images where product_id=p_product and archived_at is null),0)) returning id into photo;
  elsif p_action='primary' then
    update public.product_images set is_primary=false where product_id=p_product and is_primary;
    update public.product_images set is_primary=true where id=photo;
  elsif p_action='archive' then
    update public.product_images set archived_at=now(),is_primary=false where id=photo;
  elsif p_action='alt' then
    if length(btrim(coalesce(p_document->>'alt_text',''))) not between 1 and 200 then raise exception 'Invalid alt' using errcode='22023'; end if;
    update public.product_images set alt_text=btrim(p_document->>'alt_text') where id=photo;
  elsif p_action='reorder' then
    if p_document->'order' is null or jsonb_typeof(p_document->'order')<>'array' then raise exception 'Invalid order' using errcode='22023'; end if;
    for item in select value from jsonb_array_elements(p_document->'order') loop
      if jsonb_typeof(item)<>'string' or item#>>'{}' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'Invalid photo identifier' using errcode='22023'; end if;
    end loop;
    select coalesce(array_agg((value#>>'{}')::uuid),array[]::uuid[]) into sorted from jsonb_array_elements(p_document->'order');
    select count(*) into count_active from public.product_images where product_id=p_product and archived_at is null;
    if cardinality(sorted)<>count_active or cardinality(sorted)<>(select count(distinct requested.id) from unnest(sorted) requested(id))
      or exists(select 1 from unnest(sorted) requested(id) where not exists(select 1 from public.product_images i where i.id=requested.id and i.product_id=p_product and i.archived_at is null)) then
      raise exception 'Photo list changed; refresh' using errcode='22023'; end if;
    update public.product_images i set sort_order=position.n-1 from unnest(sorted) with ordinality position(id,n) where i.id=position.id;
    photo:=p_product;
  else raise exception 'Invalid photo action' using errcode='22023'; end if;
  if not exists(select 1 from public.product_images where product_id=p_product and archived_at is null and is_primary) then
    update public.product_images set is_primary=true where id=(select id from public.product_images where product_id=p_product and archived_at is null order by sort_order,created_at,id limit 1);
  end if;
  return photo;
end $$;
grant execute on function public.admin_product_photo(uuid,text,uuid,jsonb) to authenticated;

-- Backward-compatible signature: the currently published Phase 2 admin remains usable.
create or replace function public.admin_product_image(p_image uuid,p_action text) returns void
language plpgsql security invoker set search_path = '' as $$
declare product uuid;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  select product_id into strict product from public.product_images where id=p_image and archived_at is null;
  perform public.admin_product_photo(product,p_action,p_image);
end $$;

-- Normalize only legacy galleries lacking a principal; no storage/history removed.
update public.product_images set is_primary=true where id in (
  select distinct on (i.product_id) i.id from public.product_images i where i.archived_at is null
    and not exists(select 1 from public.product_images current_photo where current_photo.product_id=i.product_id and current_photo.archived_at is null and current_photo.is_primary)
  order by i.product_id,i.sort_order,i.created_at,i.id
);
commit;
