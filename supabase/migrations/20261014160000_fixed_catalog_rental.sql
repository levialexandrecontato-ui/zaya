begin;
-- Local-only rollout proposal. No business backfill and no historical deletion.
-- Reuse the existing official commercial price; NULL means an unfinished draft.
alter table public.products alter column price_cents drop not null;
-- NOT VALID preserves historical rows unchanged. New writes are checked; public
-- reads fail closed below. Remote rollout must audit legacy rows before validation.
alter table public.products add constraint published_rental_price
 check(not is_active or (price_cents is not null and price_cents>0)) not valid;
alter policy catalog_read on public.products using(is_active and price_cents>0 and deleted_at is null and category_id in(select id from public.categories where is_active));

-- Public composition contains only names and quantities. Component prices,
-- overrides, unit identities and visual configuration are administrative data.
alter policy public_read on public.builder_components using(false);
alter policy combined_read on public.builder_components using((select zaya_private.is_admin()));
alter policy public_read on public.product_builder_components using(false);
alter policy combined_read on public.product_builder_components using((select zaya_private.is_admin()));
alter policy public_read on public.product_builder_layouts using(false);
alter policy combined_read on public.product_builder_layouts using((select zaya_private.is_admin()));
revoke select on public.builder_components,public.product_builder_components,public.product_builder_layouts from anon;
revoke execute on function public.builder_selection(text,text,uuid,text,jsonb),zaya_private.builder_selection(text,text,uuid,text,jsonb),public.builder_draft(text,text,uuid,text,jsonb),zaya_private.builder_draft(text,text,uuid,text,jsonb) from public,anon,authenticated,service_role;

create or replace function zaya_private.catalog_components(p_product uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('name',included.name,'quantity',included.quantity) order by included.ord,included.name),'[]'::jsonb)
 from public.products p join public.categories cat on cat.id=p.category_id
 cross join lateral(
  select c.title as name,b.quantity_used as quantity,b.sort_order as ord
   from public.product_builder_components b join public.builder_components c on c.id=b.component_id
   where b.product_id=p.id and b.archived_at is null
  union all
  select i.name,count(*)::integer,100001 from public.combo_items ci join public.inventory_items i on i.id=ci.inventory_item_id
   where ci.combo_id=p.combo_id and ci.archived_at is null and not exists(
    select 1 from public.product_builder_components b join public.component_inventory_resources r on r.component_id=b.component_id
    where b.product_id=p.id and b.archived_at is null and r.archived_at is null and r.inventory_item_id=i.id)
   group by i.name
 ) included
 where p.id=p_product and p.is_active and p.price_cents>0 and p.deleted_at is null and cat.is_active;
$$;

-- Every non-archived binding belongs to the closed kit, irrespective of legacy
-- optional/included/override flags. Keep those historical flags untouched.
create or replace function zaya_private.product_inventory_issues(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare issues jsonb:='[]';base uuid[];pools jsonb:='{}';binding record;ids jsonb;demand integer;
begin
 select coalesce(array_agg(ci.inventory_item_id),'{}'::uuid[]) into base
 from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null
 where p.id=p_product and not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null where b.product_id=p.id and b.archived_at is null and m.inventory_item_id=ci.inventory_item_id);
 if exists(select 1 from unnest(base) unit left join public.inventory_items i on i.id=unit where i.id is null or not i.is_active or i.resource_kind<>'piece') then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE'));end if;
 for binding in select b.*,c.is_active,c.track_stock,c.archived_at as component_archived,coalesce(c.track_stock,c.inventory_kind='rental') as controlled from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null order by b.component_id loop
  if not binding.is_active or binding.component_archived is not null then issues:=issues||jsonb_build_array(jsonb_build_object('code','COMPONENT_INACTIVE','component_id',binding.component_id));end if;
  if binding.controlled then
   select coalesce(jsonb_agg(m.inventory_item_id::text order by m.inventory_item_id),'[]') into ids from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=binding.component_id and m.archived_at is null and i.is_active and i.resource_kind='piece';
   if jsonb_array_length(ids)<binding.quantity_used then issues:=issues||jsonb_build_array(jsonb_build_object('code',case when jsonb_array_length(ids)=0 then 'MISSING_INVENTORY_RESOURCE' else 'INSUFFICIENT_COMPONENT_STOCK' end,'component_id',binding.component_id));end if;
   for demand in 1..binding.quantity_used loop pools:=pools||jsonb_build_object(binding.component_id::text||'_'||demand,ids);end loop;
   if exists(select 1 from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=binding.component_id and m.archived_at is null and (not i.is_active or i.resource_kind<>'piece')) then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE','component_id',binding.component_id));end if;
  elsif binding.track_stock is null and exists(select 1 from public.component_inventory_resources where component_id=binding.component_id and archived_at is null) then
   issues:=issues||jsonb_build_array(jsonb_build_object('code','NON_STOCK_RESOURCE','component_id',binding.component_id));
  end if;
 end loop;
 if (select count(*) from jsonb_object_keys(pools))+cardinality(base)>100 then
  issues:=issues||jsonb_build_array(jsonb_build_object('code','PHYSICAL_DEMAND_LIMIT'));
 elsif not exists(select 1 from jsonb_array_elements(issues) j where j->>'code' in('MISSING_INVENTORY_RESOURCE','INSUFFICIENT_COMPONENT_STOCK')) and zaya_private.builder_match(pools,base) is null then issues:=issues||jsonb_build_array(jsonb_build_object('code','DUPLICATE_INVENTORY_RESOURCE'));end if;
 if cardinality(base)=0 and pools='{}' and not exists(select 1 from public.product_builder_components where product_id=p_product and archived_at is null) then issues:=issues||jsonb_build_array(jsonb_build_object('code','MISSING_INVENTORY_RESOURCE'));end if;
 return issues;
end $$;

create or replace function zaya_private.guard_product_activation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.is_active and (tg_op='INSERT' or not old.is_active or new.combo_id is distinct from old.combo_id) then
  if new.price_cents is null or new.price_cents<=0 then raise exception 'RENTAL_PRICE_REQUIRED' using errcode='22023';end if;
  if jsonb_array_length(zaya_private.product_inventory_issues(new.id))>0 then raise exception 'COMPOSITION_INCOMPLETE' using errcode='22023';end if;
 end if;return null;
end $$;
create constraint trigger fixed_kit_insert_activation after insert on public.products deferrable initially deferred for each row execute function zaya_private.guard_product_activation();

create or replace function public.admin_save_product(p_document jsonb,p_resources uuid[],p_product uuid default null) returns uuid
language plpgsql security invoker set search_path='' as $$
declare target uuid;item jsonb;chosen uuid[]:='{}';ord integer:=0;current_row public.products%rowtype;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_resources is null or cardinality(p_resources)>50 or cardinality(p_resources)<>(select count(distinct r) from unnest(p_resources) r) then raise exception 'Invalid base composition' using errcode='22023';end if;
 select coalesce(array_agg(r order by r),'{}'::uuid[]) into p_resources from unnest(p_resources) r;
 if p_document is null or jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in('name','slug','description','category_id','price_cents','is_active','is_featured','sort_order','composition')) then raise exception 'Invalid product document' using errcode='22023';end if;
 if p_document->'price_cents'<>'null'::jsonb and (jsonb_typeof(p_document->'price_cents')<>'number' or (p_document->>'price_cents')!~'^[0-9]+$' or (p_document->>'price_cents')::numeric>1000000000000) then raise exception 'Invalid rental price' using errcode='22023';end if;
 if coalesce((p_document->>'is_active')::boolean,false) and coalesce((p_document->>'price_cents')::bigint,0)<=0 then raise exception 'RENTAL_PRICE_REQUIRED' using errcode='22023';end if;
 if p_product is null then
  insert into public.products(name,slug,description,category_id,price_cents,is_active,is_featured,sort_order)
   values(p_document->>'name',p_document->>'slug',p_document->>'description',(p_document->>'category_id')::uuid,(p_document->>'price_cents')::bigint,(p_document->>'is_active')::boolean,(p_document->>'is_featured')::boolean,(p_document->>'sort_order')::integer) returning id into target;
 else
  select * into current_row from public.products where id=p_product and deleted_at is null for update;if not found then raise exception 'Unknown product' using errcode='22023';end if;
  target:=p_product;
  update public.products set name=p_document->>'name',slug=p_document->>'slug',description=p_document->>'description',category_id=(p_document->>'category_id')::uuid,price_cents=(p_document->>'price_cents')::bigint,is_active=(p_document->>'is_active')::boolean,is_featured=(p_document->>'is_featured')::boolean,sort_order=(p_document->>'sort_order')::integer where id=target;
 end if;
 if p_document ? 'composition' then
  if jsonb_typeof(p_document->'composition') is distinct from 'array' or jsonb_array_length(p_document->'composition')>30 then raise exception 'Invalid composition' using errcode='22023';end if;
  -- Serialize publication/quantity checks with the existing component stock
  -- command without ever writing capacity or physical resource identities.
  perform 1 from public.builder_components where id in(select (j->>'component_id')::uuid from jsonb_array_elements(p_document->'composition') j) order by id for share;
  perform 1 from public.component_inventory_resources where component_id in(select (j->>'component_id')::uuid from jsonb_array_elements(p_document->'composition') j) and archived_at is null order by id for share;
  for item in select value from jsonb_array_elements(p_document->'composition') loop
   if jsonb_typeof(item)<>'object' or exists(select 1 from jsonb_object_keys(item) k where k not in('component_id','quantity_used')) or coalesce(item->>'component_id','')!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' or jsonb_typeof(item->'quantity_used') is distinct from 'number' or coalesce(item->>'quantity_used','')!~'^[1-9][0-9]*$' or (item->>'quantity_used')::numeric>100 then raise exception 'Invalid composition' using errcode='22023';end if;
   if (item->>'component_id')::uuid=any(chosen) or not exists(select 1 from public.builder_components where id=(item->>'component_id')::uuid and archived_at is null) then raise exception 'Invalid component' using errcode='22023';end if;
   chosen:=array_append(chosen,(item->>'component_id')::uuid);
   insert into public.product_builder_components(product_id,component_id,quantity_used,is_included,is_required,default_selected,can_customer_remove,sort_order)
    values(target,(item->>'component_id')::uuid,(item->>'quantity_used')::integer,true,true,true,false,ord)
    on conflict(product_id,component_id) do update set quantity_used=excluded.quantity_used,archived_at=null
     where public.product_builder_components.quantity_used is distinct from excluded.quantity_used or public.product_builder_components.archived_at is not null;
   ord:=ord+1;
  end loop;
  update public.product_builder_components set archived_at=now() where product_id=target and archived_at is null and not(component_id=any(chosen));
 end if;
 -- Preserve the legacy fixed-resource relationship if unchanged (price-only edits
 -- cannot create a combo, unit or composition audit event).
 if p_resources is distinct from (select coalesce(array_agg(ci.inventory_item_id order by ci.inventory_item_id),'{}'::uuid[]) from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=target) then
  perform public.admin_set_product_components(target,p_resources);
 end if;
 if (select is_active from public.products where id=target) and jsonb_array_length(public.admin_composition_check(target))>0 then raise exception 'COMPOSITION_INCOMPLETE' using errcode='22023';end if;
 return target;
end $$;

-- New admin composition command does not mutate visual geometry or optional
-- pricing metadata. Historical direct RPCs remain admin-only for compatibility.

CREATE OR REPLACE FUNCTION zaya_private.commerce_cart(p_gateway_key text, p_cart_token text, p_items jsonb, p_event_date date, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype; settings public.booking_settings%rowtype;
  from_at timestamptz; to_at timestamptz; row_item jsonb; item_id uuid; qty integer;
  selected_product public.products%rowtype; c_active boolean; co_active boolean; resources uuid[]:=array[]::uuid[]; item_resources uuid[];
  result jsonb:='[]'::jsonb; new_prices jsonb:='{}'::jsonb; status text; valid boolean:=true;
  amount bigint:=0; attempt uuid; held_count integer; deadline timestamptz;
  draft zaya_private.builder_drafts%rowtype;selected_price bigint;builder_state text;node record;pool record;payload jsonb; stock_issues jsonb; prefix text;demand integer;
  builds jsonb:='{}';pools jsonb:='{}';assignment jsonb;reserved uuid[]:=array[]::uuid[];mandatory uuid[];all_reserved uuid[]:=array[]::uuid[];global_conflict boolean:=false;
begin
  -- No Auth claim can confer this capability. Only our server's dedicated gateway key does.
  if p_gateway_key is null or length(p_gateway_key)<>64 or not exists(
    select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_gateway_key,'UTF8'))
  ) then raise exception 'Gateway denied' using errcode='42501'; end if;
  if p_cart_token is null or p_cart_token !~ '^[a-f0-9]{64}$' or p_action not in ('inspect','validate','acknowledge','hold','release')
    or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>20 then
    raise exception 'Invalid cart' using errcode='22023'; end if;
  insert into zaya_private.commerce_carts(session_hash) values(sha256(convert_to(p_cart_token,'UTF8')))
    on conflict(session_hash) do nothing;
  select * into strict cart from zaya_private.commerce_carts where session_hash=sha256(convert_to(p_cart_token,'UTF8')) for update;
  if cart.expires_at<=zaya_private.checkout_clock() then return jsonb_build_object('status','SESSION_EXPIRED','items','[]'::jsonb); end if;
  if p_action='release' then
    perform 1 from public.inventory_items where id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
    update public.availability_holds set status='released' where session_reference=cart.id and status='active';
    return jsonb_build_object('status','RELEASED','items','[]'::jsonb);
  end if;
  select * into strict settings from public.booking_settings where singleton for share;
  if p_event_date is not null and isfinite(p_event_date) and p_event_date >= (zaya_private.checkout_clock() at time zone settings.business_timezone)::date
      and p_event_date <= (zaya_private.checkout_clock() at time zone settings.business_timezone)::date+730 and settings.pickup_day_offset is not null then
    from_at:=((p_event_date+settings.pickup_day_offset)+settings.pickup_time) at time zone settings.business_timezone;
    to_at:=((p_event_date+settings.return_day_offset)+settings.return_time) at time zone settings.business_timezone;
  end if;
  -- Validate shape before casting and lock products/compositions in deterministic UUID order.
  for row_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(row_item)<>'object' or row_item->>'product_id' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      or row_item->>'product_id' is null or row_item->>'quantity' !~ '^[1-9][0-9]?$' or row_item->>'quantity' is null then
      raise exception 'Invalid item' using errcode='22023'; end if;
    if exists(select 1 from jsonb_object_keys(row_item) k where k not in('product_id','quantity')) then raise exception 'Fixed kit input only' using errcode='22023';end if;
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
  perform 1 from public.product_builder_layouts where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by product_id for share;
  perform 1 from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by id for share;
  perform 1 from public.builder_components where id in (select component_id from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.component_inventory_resources where component_id in (select component_id from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  resources:=resources||coalesce((select array_agg(distinct r.inventory_item_id) from public.component_inventory_resources r join public.product_builder_components b on b.component_id=r.component_id and b.archived_at is null where r.archived_at is null and b.product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)),array[]::uuid[]);
  perform 1 from public.inventory_items where id=any(resources) or id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
  -- Expire on the same locks used to allocate; never update the original period or extend expiry.
  update public.availability_holds set status='expired',expired_at=clock_timestamp()
    where inventory_item_id=any(resources) and status='active' and expires_at<=zaya_private.checkout_clock();
  -- Build candidate pools only after acquiring every possible unit lock.
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid;
    select coalesce(array_agg(ci.inventory_item_id),array[]::uuid[]) into mandatory from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=item_id;
    -- Closed composition: every binding is mandatory; no geometry or selection.
    prefix:=item_id::text;builder_state:='AVAILABLE';
    stock_issues:=zaya_private.product_inventory_issues(item_id);
    if jsonb_array_length(stock_issues)>0 then builder_state:='COMPOSITION_INCOMPLETE';end if;
    select coalesce(array_agg(r),array[]::uuid[]) into mandatory from unnest(mandatory) r where not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null where b.product_id=item_id and b.archived_at is null and m.inventory_item_id=r);
    for node in select b.component_id,b.quantity_used from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=item_id and b.archived_at is null and coalesce(c.track_stock,c.inventory_kind='rental') order by b.component_id loop
      select coalesce(jsonb_agg(m.inventory_item_id::text order by exists(select 1 from public.availability_holds h where h.inventory_item_id=m.inventory_item_id and h.session_reference=cart.id and h.status='active' and h.expires_at>zaya_private.checkout_clock()) desc,m.inventory_item_id),'[]'::jsonb) into payload from public.component_inventory_resources m where m.component_id=node.component_id and m.archived_at is null and zaya_private.builder_free(m.inventory_item_id,cart.id,from_at,to_at);
      for demand in 1..node.quantity_used loop pools:=pools||jsonb_build_object(prefix||'_'||node.component_id::text||'_'||demand,payload);end loop;
    end loop;
    builds:=builds||jsonb_build_object(item_id::text,jsonb_build_object('prefix',prefix,'mandatory',to_jsonb(mandatory),'status',builder_state));
    all_reserved:=all_reserved||mandatory;
  end loop;
  global_conflict:=cardinality(all_reserved)<>(select count(distinct r) from unnest(all_reserved) r) or (select count(*) from jsonb_object_keys(pools))>100;
  assignment:=case when global_conflict then null else zaya_private.builder_match(pools,all_reserved) end;
  resources:=all_reserved||coalesce((select array_agg(value::uuid) from jsonb_each_text(assignment)),array[]::uuid[]);
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid; qty:=(row_item->>'quantity')::integer;
    select * into selected_product from public.products where id=item_id;
    select is_active into c_active from public.categories where id=selected_product.category_id;
    select is_active and archived_at is null into co_active from public.combos where id=selected_product.combo_id;
    select coalesce(array_agg(inventory_item_id),array[]::uuid[]) into item_resources from public.combo_items where combo_id=selected_product.combo_id and archived_at is null;
    selected_price:=selected_product.price_cents;draft:=null;builder_state:='AVAILABLE';
    if builds ? item_id::text then
      builder_state:=builds->item_id::text->>'status';
      select coalesce(array_agg(value::uuid),array[]::uuid[]) into item_resources from jsonb_array_elements_text(builds->item_id::text->'mandatory');
      item_resources:=item_resources||coalesce((select array_agg(value::uuid) from jsonb_each_text(assignment) where key like (builds->item_id::text->>'prefix')||'_%'),array[]::uuid[]);
      if assignment is null and builder_state='AVAILABLE' then builder_state:=case when global_conflict then 'INSUFFICIENT_AVAILABILITY' else 'COMPONENT_UNAVAILABLE' end;end if;
    end if;
    status:='AVAILABLE';
    if selected_product.id is null or not selected_product.is_active or selected_product.deleted_at is not null or not coalesce(c_active,false) or coalesce(selected_price,0)<=0 then status:='PRODUCT_INACTIVE';
    elsif p_event_date is null or not isfinite(p_event_date) or p_event_date<(zaya_private.checkout_clock() at time zone settings.business_timezone)::date
      or p_event_date>(zaya_private.checkout_clock() at time zone settings.business_timezone)::date+730 then status:='INVALID_DATE';
    elsif settings.pickup_day_offset is null then status:='PERIOD_NOT_CONFIGURED';
    elsif from_at<=zaya_private.checkout_clock() then status:='INVALID_DATE';
    elsif builder_state<>'AVAILABLE' then status:=builder_state;
    elsif global_conflict then status:='INSUFFICIENT_AVAILABILITY';
    elsif (selected_product.combo_id is not null and not coalesce(co_active,false)) then status:='UNAVAILABLE';
    elsif qty<>1 or exists(select 1 from public.inventory_items i where i.id=any(item_resources) and (not i.is_active or i.status<>'available'))
 then status:='INSUFFICIENT_AVAILABILITY';
    elsif exists(select 1 from public.availability_holds h where h.inventory_item_id=any(item_resources) and h.status in ('active','converted')
      and (h.status='converted' or h.expires_at>zaya_private.checkout_clock()) and h.session_reference is distinct from cart.id
      and tstzrange(h.start_at,h.end_at,'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.availability_blocks b where b.inventory_item_id=any(item_resources) and b.released_at is null
        and tstzrange(coalesce(b.start_at,b.start_date::timestamp at time zone settings.business_timezone),coalesce(b.end_at,(b.end_date+1)::timestamp at time zone settings.business_timezone),'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.bookings bk join public.booking_items bi on bi.booking_id=bk.id
        left join public.products bp on bp.id=bi.product_id join public.combo_items ci on ci.combo_id=coalesce(bi.combo_id,bp.combo_id)
        where zaya_private.booking_occupies_stock(bk.id,bk.status) and ci.inventory_item_id=any(item_resources)
        -- Unknown legacy booked interval fails closed, never invent a pickup/return.
        and (bk.start_at is null or tstzrange(bk.start_at,bk.end_at,'[)') && tstzrange(from_at,to_at,'[)'))) then status:='UNAVAILABLE';
    elsif p_action not in ('inspect','acknowledge') and (cart.prices ? item_id::text and (cart.prices->>item_id::text)::bigint is distinct from selected_price) then status:='PRICE_CHANGED';
    end if;
    if status<>'AVAILABLE' then valid:=false; end if;
    if selected_product.id is not null then new_prices:=new_prices||jsonb_build_object(item_id::text,selected_price); amount:=amount+coalesce(selected_price,0)*qty; end if;
    result:=result||jsonb_build_array(jsonb_build_object('product_id',item_id,'name',coalesce(selected_product.name,'Decoração indisponível'),'slug',selected_product.slug,
      'quantity',qty,'price_cents',selected_price,'status',status,'image_path',(select storage_path from public.product_images where product_id=selected_product.id and archived_at is null order by is_primary desc,sort_order limit 1)));
  end loop;
  -- A failed hold cannot acknowledge a changed price implicitly.
  if p_action='acknowledge' then
    update zaya_private.commerce_carts set prices=new_prices where id=cart.id;
  elsif p_action='validate' then
    update zaya_private.commerce_carts set prices=coalesce((
      select jsonb_object_agg(e.key,coalesce(cart.prices->e.key,e.value)) from jsonb_each(new_prices) e
    ),'{}'::jsonb) where id=cart.id;
  end if;
  if p_action='hold' and valid and jsonb_array_length(p_items)>0 then
    if cart.hold_deadline is not null and cart.hold_deadline<=zaya_private.checkout_clock() then return jsonb_build_object('status','HOLD_EXPIRED','items',result); end if;
    deadline:=coalesce(cart.hold_deadline,least(zaya_private.checkout_clock()+make_interval(mins=>settings.cart_hold_minutes),cart.expires_at));
    -- Repeat the same request without extending the deadline or allocating new identities.
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count<>cardinality(resources) or exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      update public.availability_holds set status='released' where session_reference=cart.id and status='active';
      attempt:=gen_random_uuid();
      insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,attempt_id,expires_at)
        select cart.id,r,p_event_date,from_at,to_at,attempt,deadline from unnest(resources) r;
    end if;
    update zaya_private.commerce_carts set hold_deadline=deadline,prices=new_prices where id=cart.id;
  end if;
  if valid and jsonb_array_length(p_items)>0 and p_action in ('validate','inspect','acknowledge') and cart.hold_deadline>zaya_private.checkout_clock() then
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count=cardinality(resources) and not exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      deadline:=cart.hold_deadline;
    end if;
  end if;
  if p_action='hold' and valid then
    for pool in select key as product_key,value as build from jsonb_each(builds) loop
      -- Reuse private draft/snapshot storage as a server-owned fixed contract.
      -- No customer-controlled layout/price is read or accepted.
      item_id:=pool.product_key::uuid;
      select * into selected_product from public.products where id=item_id;
      payload:=jsonb_build_object('schema_version',3,'model','fixed_kit','product_id',item_id,'product_name',selected_product.name,'price_cents',selected_product.price_cents,'event_date',p_event_date,'start_at',from_at,'end_at',to_at,'expires_at',deadline,
        'physical_units',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key like item_id::text||'_%')||coalesce(pool.build->'mandatory','[]'::jsonb),
        'components',(select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'title',c.title,'quantity_used',b.quantity_used,'physical_unit_ids',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key like item_id::text||'_'||c.id::text||'_%')) order by b.sort_order,b.id),'[]') from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=item_id and b.archived_at is null));
      insert into zaya_private.builder_drafts(cart_id,product_id,price_baseline,snapshot,event_date) values(cart.id,item_id,selected_product.price_cents,payload,p_event_date)
        on conflict(cart_id,product_id) do update set snapshot=excluded.snapshot,price_baseline=excluded.price_baseline,event_date=excluded.event_date,revision=zaya_private.builder_drafts.revision+1 where zaya_private.builder_drafts.snapshot is distinct from excluded.snapshot returning * into draft;
      if draft.id is null then select * into draft from zaya_private.builder_drafts where cart_id=cart.id and product_id=item_id;end if;
      insert into zaya_private.builder_snapshots(draft_id,revision,snapshot_hash,payload) values(draft.id,draft.revision,sha256(convert_to(payload::text,'UTF8')),payload) on conflict(draft_id,snapshot_hash) do nothing;
      -- Existing checkout consumes this internal ID without changing its provider
      -- or financial rules. The HTTP cart response strips this private field.
      select jsonb_agg(case when j->>'product_id'=item_id::text then j||jsonb_build_object('builder_draft_id',draft.id) else j end) into result from jsonb_array_elements(result) j;
    end loop;
  end if;
  return jsonb_build_object('status',case when not valid then 'NEEDS_REVIEW' when jsonb_array_length(p_items)=0 then 'EMPTY' when deadline is not null then 'HELD' else 'AVAILABLE' end,
    'items',result,'total_cents',amount,'deposit_percentage',settings.deposit_percentage,
    'deposit_cents',(amount*settings.deposit_percentage+50)/100,'balance_cents',amount-(amount*settings.deposit_percentage+50)/100,
    'start_at',from_at,'end_at',to_at,'expires_at',deadline);
end $function$;
CREATE OR REPLACE FUNCTION zaya_private.guard_published_inventory()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;issue jsonb;targets uuid[];
begin
 if tg_table_name='product_builder_layouts' or tg_table_name='product_builder_components' then targets:=array[new.product_id];
 elsif tg_table_name='builder_components' then select array_agg(product_id) into targets from public.product_builder_components where component_id=new.id and archived_at is null;
 elsif tg_table_name='component_inventory_resources' then select array_agg(product_id) into targets from public.product_builder_components where component_id=new.component_id and archived_at is null;
 elsif tg_table_name='combo_items' then select array_agg(id) into targets from public.products where combo_id=new.combo_id and deleted_at is null;
 else select array_agg(distinct p.id) into targets from public.products p where p.combo_id in(select combo_id from public.combo_items where inventory_item_id=new.id and archived_at is null) or p.id in(select b.product_id from public.product_builder_components b join public.component_inventory_resources r on r.component_id=b.component_id where r.inventory_item_id=new.id and r.archived_at is null and b.archived_at is null);end if;
 foreach target in array coalesce(targets,'{}') loop
  issue:=zaya_private.product_inventory_issues(target);
  -- A verified capacity operation can make a published decoration sold out;
  -- it cannot change publication, invalidate identities or bypass allocation.
  if exists(select 1 from zaya_private.component_stock_events e join public.product_builder_components b on b.component_id=e.component_id where e.transaction_id=txid_current() and e.actor_id=auth.uid() and b.product_id=target and b.archived_at is null) then
   select coalesce(jsonb_agg(j),'[]') into issue from jsonb_array_elements(issue) j where j->>'code' not in('MISSING_INVENTORY_RESOURCE','INSUFFICIENT_COMPONENT_STOCK');
  end if;
  if tg_table_name='builder_components' and tg_op='UPDATE' then
   if new.track_stock is not null and row(new.inventory_kind,new.track_stock,new.is_active,new.available_in_builder,new.archived_at) is not distinct from row(old.inventory_kind,old.track_stock,old.is_active,old.available_in_builder,old.archived_at) then
    -- Metadata edits do not turn a previously sold-out decoration into stock.
    -- Full availability/publication checks still reject an allocation/activation.
    select coalesce(jsonb_agg(j),'[]') into issue from jsonb_array_elements(issue) j where j->>'code' not in('MISSING_INVENTORY_RESOURCE','INSUFFICIENT_COMPONENT_STOCK');
   end if;
  end if;
  if exists(select 1 from jsonb_array_elements(issue) j where j->>'code'='DUPLICATE_INVENTORY_RESOURCE') then raise exception 'DUPLICATE_INVENTORY_RESOURCE' using errcode='22023';end if;
  if exists(select 1 from public.products where id=target and is_active and deleted_at is null) then
   if jsonb_array_length(issue)>0 then raise exception using message=issue->0->>'code',errcode='22023';end if;
  end if;
 end loop;
 return null;
end $function$;

commit;
