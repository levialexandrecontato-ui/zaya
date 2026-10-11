begin;
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

alter table public.products add column combo_id uuid references public.combos(id) on delete restrict;
create index products_composition on public.products(combo_id) where combo_id is not null;
alter table public.booking_settings
  add column pickup_day_offset integer check (pickup_day_offset between -30 and 0),
  add column pickup_time time,
  add column return_day_offset integer check (return_day_offset between 0 and 30),
  add column return_time time,
  add constraint operational_period_complete check (
    num_nonnulls(pickup_day_offset,pickup_time,return_day_offset,return_time) in (0,4)
    and (pickup_day_offset is null or pickup_day_offset < return_day_offset or pickup_time < return_time)
  );

alter table public.availability_holds
  add column start_at timestamptz,
  add column end_at timestamptz,
  add column attempt_id uuid,
  add constraint hold_interval check (status not in ('active','converted') or
    (start_at is not null and end_at is not null and isfinite(start_at) and isfinite(end_at) and end_at > start_at)) not valid;
-- Legacy occupied rows need an explicit operational decision, never an invented interval.
do $$ begin
  if exists(select 1 from public.availability_holds where status in ('active','converted')) then
    raise exception 'Legacy occupied holds require explicit interval migration';
  end if;
end $$;
drop index public.availability_holds_exclusive;
alter table public.availability_holds add constraint availability_holds_no_overlap
  exclude using gist (inventory_item_id with =, tstzrange(start_at,end_at,'[)') with &&)
  where (status in ('active','converted'));
create index availability_holds_session on public.availability_holds(session_reference) where session_reference is not null;
alter table public.availability_blocks add column start_at timestamptz, add column end_at timestamptz,
  add constraint block_interval check (num_nonnulls(start_at,end_at) = 0 or
    (start_at is not null and end_at is not null and isfinite(start_at) and isfinite(end_at) and end_at > start_at));
alter table public.bookings add column start_at timestamptz, add column end_at timestamptz,
  add constraint booking_interval check (num_nonnulls(start_at,end_at)=0 or
    (start_at is not null and end_at is not null and isfinite(start_at) and isfinite(end_at) and end_at>start_at));
create function zaya_private.guard_booking_period() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op='UPDATE' and row(new.start_at,new.end_at) is distinct from row(old.start_at,old.end_at) then
    raise exception 'Booking period is immutable' using errcode='23514';
  end if;
  return new;
end $$;
create trigger booking_period before update on public.bookings for each row execute function zaya_private.guard_booking_period();

create table zaya_private.commerce_gateway (
  id boolean primary key default true check (id), key_hash bytea not null check (octet_length(key_hash)=32)
);
create table zaya_private.commerce_carts (
  id uuid primary key default gen_random_uuid(), session_hash bytea not null unique check (octet_length(session_hash)=32),
  created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '2 hours',
  hold_deadline timestamptz, prices jsonb not null default '{}'::jsonb,
  check (expires_at > created_at), check (hold_deadline is null or hold_deadline <= expires_at)
);
alter table zaya_private.commerce_gateway enable row level security;
alter table zaya_private.commerce_gateway force row level security;
alter table zaya_private.commerce_carts enable row level security;
alter table zaya_private.commerce_carts force row level security;
revoke all on zaya_private.commerce_gateway,zaya_private.commerce_carts from public,anon,authenticated,service_role;
create trigger protect_identity before update or delete on zaya_private.commerce_carts
  for each row execute function zaya_private.protect_identity();

-- Scope writes to catalog/operations only; membership and financial grants are unchanged.
do $$ declare t text; begin
  foreach t in array array['categories','products','product_images','inventory_items','combos','combo_items','availability_blocks','booking_settings'] loop
    grant usage on schema zaya_private to authenticated;
    execute format('grant insert,update on public.%I to authenticated',t);
    execute format('create policy admin_insert on public.%I for insert to authenticated with check ((select zaya_private.is_admin()))',t);
    execute format('create policy admin_update on public.%I for update to authenticated using ((select zaya_private.is_admin())) with check ((select zaya_private.is_admin()))',t);
  end loop;
end $$;

create function zaya_private.guard_resource_period() returns trigger
language plpgsql security definer set search_path = '' as $$
declare from_at timestamptz; to_at timestamptz; occupied boolean;
begin
  if tg_op='UPDATE' then
    if tg_table_name='availability_holds' then
    if
      row(new.inventory_item_id,new.customer_id,new.session_reference,new.event_date,new.start_at,new.end_at,new.attempt_id,new.expires_at)
      is distinct from row(old.inventory_item_id,old.customer_id,old.session_reference,old.event_date,old.start_at,old.end_at,old.attempt_id,old.expires_at) then
      raise exception 'Hold identity and period are immutable' using errcode='23514';
    end if;
    if old.status in ('released','expired','converted') and new.status<>old.status then
      raise exception 'Finished holds cannot be reused' using errcode='23514';
    end if;
    else
    if
      row(new.inventory_item_id,new.start_date,new.end_date,new.start_at,new.end_at,new.created_by)
      is distinct from row(old.inventory_item_id,old.start_date,old.end_date,old.start_at,old.end_at,old.created_by) then
      raise exception 'Block identity and period are immutable' using errcode='23514';
    end if;
    if old.released_at is not null and new.released_at is distinct from old.released_at then
      raise exception 'Released blocks cannot be reused' using errcode='23514';
    end if;
    end if;
  end if;
  -- Shared lock is the cross-table concurrency boundary (block vs hold).
  perform 1 from public.inventory_items where id=new.inventory_item_id for update;
  if tg_table_name='availability_holds' then
    if new.status not in ('active','converted') then return new; end if;
    from_at:=new.start_at; to_at:=new.end_at;
    if exists(select 1 from public.availability_blocks b where b.inventory_item_id=new.inventory_item_id and b.released_at is null
      and tstzrange(coalesce(b.start_at,b.start_date::timestamp at time zone 'America/Sao_Paulo'),
        coalesce(b.end_at,(b.end_date+1)::timestamp at time zone 'America/Sao_Paulo'),'[)') && tstzrange(from_at,to_at,'[)')) then
      raise exception 'Resource blocked' using errcode='23P01';
    end if;
  else
    if new.released_at is not null then return new; end if;
    from_at:=coalesce(new.start_at,new.start_date::timestamp at time zone 'America/Sao_Paulo');
    to_at:=coalesce(new.end_at,(new.end_date+1)::timestamp at time zone 'America/Sao_Paulo');
    if to_at<=from_at then raise exception 'Invalid block interval' using errcode='23514'; end if;
    select exists(select 1 from public.availability_holds h where h.inventory_item_id=new.inventory_item_id
      and h.status in ('active','converted') and (h.status='converted' or h.expires_at>now())
      and tstzrange(h.start_at,h.end_at,'[)') && tstzrange(from_at,to_at,'[)')) into occupied;
    if occupied then raise exception 'Resource already held' using errcode='23P01'; end if;
  end if;
  return new;
end $$;
create trigger resource_period before insert or update on public.availability_holds
  for each row execute function zaya_private.guard_resource_period();
create trigger resource_period before insert or update on public.availability_blocks
  for each row execute function zaya_private.guard_resource_period();
revoke all on function zaya_private.guard_resource_period() from public,anon,authenticated,service_role;

create function zaya_private.lock_composition() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.combos where id=new.combo_id for update;
  if tg_op='UPDATE' and new.combo_id is distinct from old.combo_id then
    raise exception 'Composition membership identity is immutable' using errcode='23514';
  end if;
  return new;
end $$;
create trigger composition_lock before insert or update on public.combo_items for each row execute function zaya_private.lock_composition();

create function public.admin_set_product_components(p_product uuid,p_resources uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare composition uuid; product_name text;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  if cardinality(p_resources) not between 1 and 50 or cardinality(p_resources)<>(select count(distinct r) from unnest(p_resources) r)
    or exists(select 1 from unnest(p_resources) r left join public.inventory_items i on i.id=r where i.id is null or not i.is_active) then
    raise exception 'Invalid composition' using errcode='22023'; end if;
  select combo_id,name into strict composition,product_name from public.products where id=p_product for update;
  if composition is null then
    insert into public.combos(name,slug,price_cents) values(product_name,'composicao-'||p_product::text,0) returning id into composition;
    update public.products set combo_id=composition where id=p_product;
  end if;
  perform 1 from public.combos where id=composition for update;
  update public.combo_items set archived_at=now() where combo_id=composition and not(inventory_item_id=any(p_resources)) and archived_at is null;
  insert into public.combo_items(combo_id,inventory_item_id) select composition,r from unnest(p_resources) r
    on conflict(combo_id,inventory_item_id) do update set archived_at=null;
end $$;
grant execute on function public.admin_set_product_components(uuid,uuid[]) to authenticated;

create function public.admin_save_product(p_document jsonb,p_resources uuid[],p_product uuid default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare product uuid;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  if p_product is null then
    insert into public.products(name,slug,description,category_id,price_cents,is_active,is_featured,sort_order)
    values(p_document->>'name',p_document->>'slug',p_document->>'description',(p_document->>'category_id')::uuid,
      (p_document->>'price_cents')::bigint,(p_document->>'is_active')::boolean,(p_document->>'is_featured')::boolean,(p_document->>'sort_order')::integer)
    returning id into product;
  else
    update public.products set name=p_document->>'name',slug=p_document->>'slug',description=p_document->>'description',
      category_id=(p_document->>'category_id')::uuid,price_cents=(p_document->>'price_cents')::bigint,
      is_active=(p_document->>'is_active')::boolean,is_featured=(p_document->>'is_featured')::boolean,sort_order=(p_document->>'sort_order')::integer
      where id=p_product and deleted_at is null returning id into product;
    if product is null then raise exception 'Unknown product' using errcode='22023'; end if;
  end if;
  perform public.admin_set_product_components(product,p_resources);
  return product;
end $$;
grant execute on function public.admin_save_product(jsonb,uuid[],uuid) to authenticated;

create function public.admin_product_image(p_image uuid,p_action text) returns void
language plpgsql security invoker set search_path = '' as $$
declare product uuid;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  if p_action not in ('primary','archive') then raise exception 'Invalid action' using errcode='22023'; end if;
  select product_id into strict product from public.product_images where id=p_image and archived_at is null;
  perform 1 from public.products where id=product for update;
  if p_action='primary' then
    update public.product_images set is_primary=false where product_id=product and is_primary;
    update public.product_images set is_primary=true where id=p_image and archived_at is null;
  else
    update public.product_images set archived_at=now(),is_primary=false where id=p_image;
  end if;
end $$;
grant execute on function public.admin_product_image(uuid,text) to authenticated;

-- Included component names only; no inventory IDs/internal notes are disclosed.
create function zaya_private.catalog_components(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name',i.name) order by i.name),'[]'::jsonb)
  from public.products p join public.categories c on c.id=p.category_id
  join public.combos co on co.id=p.combo_id
  join public.combo_items ci on ci.combo_id=co.id and ci.archived_at is null
  join public.inventory_items i on i.id=ci.inventory_item_id
  where p.id=p_product and p.is_active and p.deleted_at is null and c.is_active and co.is_active and co.archived_at is null;
$$;
create function public.catalog_components(p_product uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select zaya_private.catalog_components(p_product); $$;
grant usage on schema zaya_private to anon;
grant execute on function zaya_private.catalog_components(uuid),public.catalog_components(uuid) to anon,authenticated;

create function zaya_private.commerce_cart(p_gateway_key text,p_cart_token text,p_items jsonb,p_event_date date,p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype; settings public.booking_settings%rowtype;
  from_at timestamptz; to_at timestamptz; row_item jsonb; item_id uuid; qty integer;
  selected_product public.products%rowtype; c_active boolean; co_active boolean; resources uuid[]:=array[]::uuid[]; item_resources uuid[];
  result jsonb:='[]'::jsonb; new_prices jsonb:='{}'::jsonb; status text; valid boolean:=true;
  amount bigint:=0; attempt uuid; held_count integer; deadline timestamptz;
begin
  -- No Auth claim can confer this capability. Only our server's dedicated gateway key does.
  if p_gateway_key is null or length(p_gateway_key)<>64 or not exists(
    select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_gateway_key,'UTF8'))
  ) then raise exception 'Gateway denied' using errcode='42501'; end if;
  if p_cart_token is null or p_cart_token !~ '^[a-f0-9]{64}$' or p_action not in ('validate','hold','release')
    or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>20 then
    raise exception 'Invalid cart' using errcode='22023'; end if;
  insert into zaya_private.commerce_carts(session_hash) values(sha256(convert_to(p_cart_token,'UTF8')))
    on conflict(session_hash) do nothing;
  select * into strict cart from zaya_private.commerce_carts where session_hash=sha256(convert_to(p_cart_token,'UTF8')) for update;
  if cart.expires_at<=now() then return jsonb_build_object('status','SESSION_EXPIRED','items','[]'::jsonb); end if;
  if p_action='release' then
    update public.availability_holds set status='released' where session_reference=cart.id and status='active';
    return jsonb_build_object('status','RELEASED','items','[]'::jsonb);
  end if;
  select * into strict settings from public.booking_settings where singleton for share;
  if p_event_date is not null and isfinite(p_event_date) and p_event_date >= (now() at time zone settings.business_timezone)::date
      and p_event_date <= (now() at time zone settings.business_timezone)::date+730 and settings.pickup_day_offset is not null then
    from_at:=((p_event_date+settings.pickup_day_offset)+settings.pickup_time) at time zone settings.business_timezone;
    to_at:=((p_event_date+settings.return_day_offset)+settings.return_time) at time zone settings.business_timezone;
  end if;
  -- Validate shape before casting and lock products/compositions in deterministic UUID order.
  for row_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(row_item)<>'object' or row_item->>'product_id' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      or row_item->>'product_id' is null or row_item->>'quantity' !~ '^[1-9][0-9]?$' or row_item->>'quantity' is null then
      raise exception 'Invalid item' using errcode='22023'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_items) j group by j->>'product_id' having count(*)>1) then
    raise exception 'Duplicate product' using errcode='22023'; end if;
  perform 1 from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by id for share;
  perform 1 from public.categories where id in (select category_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.combos where id in (select combo_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.combo_items where combo_id in (select combo_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  select coalesce(array_agg(distinct ci.inventory_item_id order by ci.inventory_item_id),array[]::uuid[]) into resources
    from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null
    where p.id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j);
  perform 1 from public.inventory_items where id=any(resources) order by id for update;
  -- Expire on the same locks used to allocate; never update the original period or extend expiry.
  update public.availability_holds set status='expired',expired_at=clock_timestamp()
    where inventory_item_id=any(resources) and status='active' and expires_at<=now();
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid; qty:=(row_item->>'quantity')::integer;
    select * into selected_product from public.products where id=item_id;
    select is_active into c_active from public.categories where id=selected_product.category_id;
    select is_active and archived_at is null into co_active from public.combos where id=selected_product.combo_id;
    select coalesce(array_agg(inventory_item_id),array[]::uuid[]) into item_resources from public.combo_items where combo_id=selected_product.combo_id and archived_at is null;
    status:='AVAILABLE';
    if selected_product.id is null or not selected_product.is_active or selected_product.deleted_at is not null or not coalesce(c_active,false) then status:='PRODUCT_INACTIVE';
    elsif p_event_date is null or not isfinite(p_event_date) or p_event_date<(now() at time zone settings.business_timezone)::date
      or p_event_date>(now() at time zone settings.business_timezone)::date+730 then status:='INVALID_DATE';
    elsif settings.pickup_day_offset is null then status:='PERIOD_NOT_CONFIGURED';
    elsif from_at<=now() then status:='INVALID_DATE';
    elsif not coalesce(co_active,false) or cardinality(item_resources)=0 then status:='UNAVAILABLE';
    elsif qty<>1 or exists(select 1 from public.inventory_items i where i.id=any(item_resources) and (not i.is_active or i.status<>'available'))
      or exists(select 1 from public.products pp join public.combo_items ci on ci.combo_id=pp.combo_id and ci.archived_at is null
        where pp.id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)
        and ci.inventory_item_id=any(item_resources) group by ci.inventory_item_id having count(*)>1) then status:='INSUFFICIENT_AVAILABILITY';
    elsif exists(select 1 from public.availability_holds h where h.inventory_item_id=any(item_resources) and h.status in ('active','converted')
      and (h.status='converted' or h.expires_at>now()) and h.session_reference is distinct from cart.id
      and tstzrange(h.start_at,h.end_at,'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.availability_blocks b where b.inventory_item_id=any(item_resources) and b.released_at is null
        and tstzrange(coalesce(b.start_at,b.start_date::timestamp at time zone settings.business_timezone),coalesce(b.end_at,(b.end_date+1)::timestamp at time zone settings.business_timezone),'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.bookings bk join public.booking_items bi on bi.booking_id=bk.id
        left join public.products bp on bp.id=bi.product_id join public.combo_items ci on ci.combo_id=coalesce(bi.combo_id,bp.combo_id)
        where bk.status in ('held','awaiting_deposit','confirmed','balance_pending','fully_paid') and ci.inventory_item_id=any(item_resources)
        -- Unknown legacy booked interval fails closed, never invent a pickup/return.
        and (bk.start_at is null or tstzrange(bk.start_at,bk.end_at,'[)') && tstzrange(from_at,to_at,'[)'))) then status:='UNAVAILABLE';
    elsif cart.prices ? item_id::text and (cart.prices->>item_id::text)::bigint<>selected_product.price_cents then status:='PRICE_CHANGED';
    end if;
    if status<>'AVAILABLE' then valid:=false; end if;
    if selected_product.id is not null then new_prices:=new_prices||jsonb_build_object(item_id::text,selected_product.price_cents); amount:=amount+selected_product.price_cents*qty; end if;
    result:=result||jsonb_build_array(jsonb_build_object('product_id',item_id,'name',coalesce(selected_product.name,'Decoração indisponível'),'slug',selected_product.slug,
      'quantity',qty,'price_cents',selected_product.price_cents,'status',status,'image_path',(select storage_path from public.product_images where product_id=selected_product.id and archived_at is null order by is_primary desc,sort_order limit 1)));
  end loop;
  -- A failed hold cannot acknowledge a changed price implicitly.
  if p_action='validate' then update zaya_private.commerce_carts set prices=new_prices where id=cart.id; end if;
  if p_action='hold' and valid and jsonb_array_length(p_items)>0 then
    if cart.hold_deadline is not null and cart.hold_deadline<=now() then return jsonb_build_object('status','HOLD_EXPIRED','items',result); end if;
    deadline:=coalesce(cart.hold_deadline,least(now()+interval '15 minutes',cart.expires_at));
    -- Repeat the same request without extending the deadline or allocating new identities.
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count<>cardinality(resources) or exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      update public.availability_holds set status='released' where session_reference=cart.id and status='active';
      attempt:=gen_random_uuid();
      insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,attempt_id,expires_at)
        select cart.id,r,p_event_date,from_at,to_at,attempt,deadline from unnest(resources) r;
    end if;
    update zaya_private.commerce_carts set hold_deadline=deadline where id=cart.id;
  end if;
  return jsonb_build_object('status',case when not valid then 'NEEDS_REVIEW' when jsonb_array_length(p_items)=0 then 'EMPTY' when p_action='hold' then 'HELD' else 'AVAILABLE' end,
    'items',result,'total_cents',amount,'deposit_percentage',settings.deposit_percentage,
    'deposit_cents',(amount*settings.deposit_percentage+50)/100,'balance_cents',amount-(amount*settings.deposit_percentage+50)/100,
    'start_at',from_at,'end_at',to_at,'expires_at',deadline);
end $$;
create function public.commerce_cart(p_gateway_key text,p_cart_token text,p_items jsonb,p_event_date date default null,p_action text default 'validate')
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select zaya_private.commerce_cart(p_gateway_key,p_cart_token,p_items,p_event_date,p_action);
$$;
revoke all on function zaya_private.commerce_cart(text,text,jsonb,date,text),public.commerce_cart(text,text,jsonb,date,text) from public,anon,authenticated,service_role;
grant execute on function zaya_private.commerce_cart(text,text,jsonb,date,text),public.commerce_cart(text,text,jsonb,date,text) to anon;
insert into public.categories(name,slug,sort_order,image_path) values
  ('Kids','kids',0,'site/kids.webp'),('Teen','teen',1,'site/teen.webp'),('Adulto','adulto',2,'site/adulto.webp'),
  ('Casal','casal',3,'site/casal.webp'),('Revelação','revelacao',4,'site/revelacao.webp') on conflict(slug) do nothing;
commit;
