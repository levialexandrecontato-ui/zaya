begin;
-- Explicit physical identity. No inventory units or commercial classifications
-- are created by this schema migration; real-data remediation is separate.
alter table public.inventory_items add column resource_kind text not null default 'piece' check(resource_kind in ('piece','aggregate')),
 add constraint aggregate_not_rentable check(resource_kind<>'aggregate' or (not is_active and status='retired'));
alter table public.builder_components add column inventory_kind text not null default 'rental' check(inventory_kind in ('rental','consumable','visual')),
 add constraint visual_not_chargeable check(inventory_kind<>'visual' or price_cents=0);

create function zaya_private.product_inventory_issues(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare issues jsonb:='[]';base uuid[];pools jsonb:='{}';b record;ids jsonb;alternative record;groups jsonb:='{}';members jsonb;collapsed boolean;
begin
 select coalesce(array_agg(ci.inventory_item_id),'{}'::uuid[]) into base from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=p_product;
 if exists(select 1 from unnest(base) r join public.inventory_items i on i.id=r where i.resource_kind<>'piece' or not i.is_active) then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE'));end if;
 -- Included visual rental items explicitly represent their physical pool once.
 select coalesce(array_agg(r),'{}'::uuid[]) into base from unnest(base) r where not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and b.is_included and c.inventory_kind='rental' and m.inventory_item_id=r);
 for b in select b.*,c.inventory_kind,c.price_cents,c.can_remove from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null loop
  if b.is_included and not b.default_selected then issues:=issues||jsonb_build_array(jsonb_build_object('code','INCLUDED_NOT_SELECTED','component_id',b.component_id));end if;
  if b.is_included and coalesce(b.price_override_cents,0)>0 then issues:=issues||jsonb_build_array(jsonb_build_object('code','INCLUDED_ADDITIONAL_PRICE','component_id',b.component_id));end if;
  if b.inventory_kind='rental' then
   select coalesce(jsonb_agg(m.inventory_item_id::text order by m.inventory_item_id),'[]') into ids from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=b.component_id and m.archived_at is null and i.is_active and i.resource_kind='piece';
   if jsonb_array_length(ids)=0 then issues:=issues||jsonb_build_array(jsonb_build_object('code','MISSING_INVENTORY_RESOURCE','component_id',b.component_id));else
    collapsed:=false;
    -- Explicit mutually incompatible removable options, sharing an identical
    -- physical pool, represent a single alternative demand. No implicit alias.
    if not b.is_included and not b.is_required and b.can_customer_remove and b.can_remove then
     for alternative in select key,value from jsonb_each(pools) where value=ids loop
      members:=coalesce(groups->alternative.key,jsonb_build_array(alternative.key));
      if not exists(select 1 from jsonb_array_elements_text(members) member join public.product_builder_components other on other.product_id=p_product and other.component_id=member::uuid join public.builder_components c on c.id=other.component_id where other.is_included or other.is_required or not other.can_customer_remove or not c.can_remove or not(other.component_id=any(b.incompatible_with) or b.component_id=any(other.incompatible_with)) or (other.default_selected and b.default_selected)) then
       groups:=groups||jsonb_build_object(alternative.key,members||jsonb_build_array(b.component_id));collapsed:=true;exit;
      end if;
     end loop;
    end if;
    if not collapsed then pools:=pools||jsonb_build_object(b.component_id::text,ids);end if;
   end if;
   if exists(select 1 from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=b.component_id and m.archived_at is null and (not i.is_active or i.resource_kind<>'piece')) then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE','component_id',b.component_id));end if;
  else
   if exists(select 1 from public.component_inventory_resources where component_id=b.component_id and archived_at is null) then issues:=issues||jsonb_build_array(jsonb_build_object('code','NON_STOCK_RESOURCE','component_id',b.component_id));end if;
   if b.inventory_kind='visual' and (b.price_cents<>0 or coalesce(b.price_override_cents,0)<>0) then issues:=issues||jsonb_build_array(jsonb_build_object('code','VISUAL_PRICE_NOT_ZERO','component_id',b.component_id));end if;
  end if;
 end loop;
 -- Match physical alternatives, not their image/title. A pool with enough
 -- distinct units can be shared; an impossible double consumption is rejected.
 if zaya_private.builder_match(pools,base) is null then issues:=issues||jsonb_build_array(jsonb_build_object('code','DUPLICATE_INVENTORY_RESOURCE'));end if;
 if cardinality(base)=0 and pools='{}' and not exists(select 1 from public.product_builder_components where product_id=p_product and archived_at is null) then issues:=issues||jsonb_build_array(jsonb_build_object('code','MISSING_INVENTORY_RESOURCE'));end if;
 return issues;
end $$;
revoke all on function zaya_private.product_inventory_issues(uuid) from public,anon,authenticated,service_role;
create function zaya_private.admin_composition_check(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if not exists(select 1 from public.products where id=p_product and deleted_at is null) then raise exception 'Unknown product' using errcode='22023';end if;
 return zaya_private.product_inventory_issues(p_product);
end $$;
create function public.admin_composition_check(p_product uuid) returns jsonb language sql stable security invoker set search_path='' as $$select zaya_private.admin_composition_check(p_product);$$;
revoke all on function zaya_private.admin_composition_check(uuid),public.admin_composition_check(uuid) from public,anon,authenticated,service_role;
grant execute on function zaya_private.admin_composition_check(uuid),public.admin_composition_check(uuid) to authenticated;

create or replace function public.admin_builder_component(p_document jsonb,p_resources uuid[],p_id uuid default null) returns uuid
language plpgsql security invoker set search_path='' as $$
declare target uuid:=coalesce(p_id,gen_random_uuid());existing public.builder_components%rowtype; next_row public.builder_components%rowtype;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_id is not null then
 perform 1 from public.products where id in (select product_id from public.product_builder_components where component_id=p_id and archived_at is null) order by id for update;
 if ((p_document ? 'inventory_kind') and (p_document->>'inventory_kind') is distinct from (select inventory_kind from public.builder_components where id=p_id)) or (array(select r.inventory_item_id from public.component_inventory_resources r where r.component_id=p_id and r.archived_at is null order by r.inventory_item_id)) is distinct from (array(select distinct r from unnest(p_resources) r order by r)) then
  update public.product_builder_layouts set status='draft',version=version+1 where status='configured' and product_id in (select product_id from public.product_builder_components where component_id=p_id and archived_at is null);
 end if;
end if;
 if p_id is not null then select * into strict existing from public.builder_components where id=p_id and archived_at is null for update;end if;
 if jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('title','category','description','price_cents','width_cm','height_cm','default_x','default_y','default_scale','min_scale','max_scale','default_rotation','default_z_index','can_move','can_resize','can_remove','can_change_layer','available_in_builder','is_active','sort_order','component_type','dimension_source','depth_cm','preferred_slot','render_priority','inventory_kind')) then raise exception 'Invalid document' using errcode='22023';end if;
 if p_resources is null or cardinality(p_resources)>100 or exists(select 1 from unnest(p_resources) r where not exists(select 1 from public.inventory_items where id=r)) then raise exception 'Invalid physical resources' using errcode='22023';end if;
 select * into next_row from jsonb_populate_record(existing,p_document);
 if p_id is null then
  insert into public.builder_components(id,title,category,description,price_cents,width_cm,height_cm,default_x,default_y,default_scale,min_scale,max_scale,default_rotation,default_z_index,can_move,can_resize,can_remove,can_change_layer,available_in_builder,is_active,sort_order,component_type,dimension_source,depth_cm,preferred_slot,render_priority,inventory_kind)
  values(target,next_row.title,next_row.category,next_row.description,coalesce(next_row.price_cents,0),coalesce(next_row.width_cm,120),coalesce(next_row.height_cm,180),coalesce(next_row.default_x,.5),coalesce(next_row.default_y,.5),coalesce(next_row.default_scale,1),coalesce(next_row.min_scale,.5),coalesce(next_row.max_scale,1.5),coalesce(next_row.default_rotation,0),coalesce(next_row.default_z_index,zaya_private.builder_layer(next_row.category)),coalesce(next_row.can_move,true),coalesce(next_row.can_resize,true),coalesce(next_row.can_remove,true),coalesce(next_row.can_change_layer,true),coalesce(next_row.available_in_builder,false),coalesce(next_row.is_active,false),coalesce(next_row.sort_order,0),coalesce(next_row.component_type,'custom'),coalesce(next_row.dimension_source,'manual'),next_row.depth_cm,coalesce(next_row.preferred_slot,'center'),coalesce(next_row.render_priority,0),coalesce(next_row.inventory_kind,'rental'));
 else
  update public.builder_components set title=next_row.title,category=next_row.category,description=next_row.description,price_cents=next_row.price_cents,width_cm=next_row.width_cm,height_cm=next_row.height_cm,default_x=next_row.default_x,default_y=next_row.default_y,default_scale=next_row.default_scale,min_scale=next_row.min_scale,max_scale=next_row.max_scale,default_rotation=next_row.default_rotation,default_z_index=next_row.default_z_index,can_move=next_row.can_move,can_resize=next_row.can_resize,can_remove=next_row.can_remove,can_change_layer=next_row.can_change_layer,available_in_builder=next_row.available_in_builder,is_active=next_row.is_active,sort_order=next_row.sort_order,component_type=next_row.component_type,dimension_source=next_row.dimension_source,depth_cm=next_row.depth_cm,preferred_slot=next_row.preferred_slot,render_priority=next_row.render_priority,inventory_kind=next_row.inventory_kind where id=target;
 end if;
 if coalesce(next_row.inventory_kind,'rental')='rental' and (next_row.is_active and next_row.available_in_builder) and cardinality(p_resources)=0 then raise exception 'MISSING_INVENTORY_RESOURCE' using errcode='22023';end if;
 if p_resources is null or cardinality(p_resources)>100 or exists(select 1 from unnest(p_resources) r left join public.inventory_items i on i.id=r where i.id is null or not i.is_active or i.resource_kind<>'piece') then raise exception 'INVALID_INVENTORY_RESOURCE' using errcode='22023';end if;
 if coalesce(next_row.inventory_kind,'rental')<>'rental' and cardinality(p_resources)>0 then raise exception 'NON_STOCK_RESOURCE' using errcode='22023';end if;
 if next_row.inventory_kind='visual' and coalesce(next_row.price_cents,0)<>0 then raise exception 'VISUAL_PRICE_NOT_ZERO' using errcode='22023';end if;
 update public.component_inventory_resources set archived_at=now() where component_id=target and archived_at is null and not(inventory_item_id=any(p_resources));
 insert into public.component_inventory_resources(component_id,inventory_item_id) select target,r from (select distinct unnest(p_resources) r) q on conflict(component_id,inventory_item_id) do update set archived_at=null;
 return target;
end $$;
create or replace function public.admin_set_product_components(p_product uuid,p_resources uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare composition uuid; product_name text;
begin
  if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501'; end if;
  if p_resources is null or cardinality(p_resources) not between 0 and 50 or cardinality(p_resources)<>(select count(distinct r) from unnest(p_resources) r)
    or exists(select 1 from unnest(p_resources) r left join public.inventory_items i on i.id=r where i.id is null or not i.is_active or i.resource_kind<>'piece') then
    raise exception 'Invalid composition' using errcode='22023'; end if;
  select combo_id,name into strict composition,product_name from public.products where id=p_product for update;
  if cardinality(p_resources)=0 and exists(select 1 from public.products where id=p_product and is_active) and not exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and c.inventory_kind='rental') then raise exception 'Invalid composition' using errcode='22023';end if;
  if composition is null then
    insert into public.combos(name,slug,price_cents) values(product_name,'composicao-'||p_product::text,0) returning id into composition;
    update public.products set combo_id=composition where id=p_product;
  end if;
  perform 1 from public.combos where id=composition for update;
  update public.combo_items set archived_at=now() where combo_id=composition and not(inventory_item_id=any(p_resources)) and archived_at is null;
  insert into public.combo_items(combo_id,inventory_item_id) select composition,r from unnest(p_resources) r
    on conflict(combo_id,inventory_item_id) do update set archived_at=null;
end $$;
create or replace function public.admin_product_builder(p_product uuid,p_bindings jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare row_item jsonb;chosen uuid[]:=array[]::uuid[];
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 perform 1 from public.products where id=p_product and deleted_at is null for update;if not found then raise exception 'Unknown product' using errcode='22023';end if;
 if p_bindings is null or jsonb_typeof(p_bindings)<>'array' or jsonb_array_length(p_bindings)>30 then raise exception 'Invalid bindings' using errcode='22023';end if;
 for row_item in select value from jsonb_array_elements(p_bindings) loop
  if not exists(select 1 from public.builder_components where id=(row_item->>'component_id')::uuid and archived_at is null) or (row_item->>'component_id')::uuid=any(chosen) then raise exception 'Invalid component' using errcode='22023';end if;
  chosen:=array_append(chosen,(row_item->>'component_id')::uuid);
  insert into public.product_builder_components(product_id,component_id,is_included,is_required,default_selected,price_override_cents,sort_order,can_customer_remove,alternative_slot,incompatible_with)
  values(p_product,(row_item->>'component_id')::uuid,coalesce((row_item->>'is_included')::boolean,false),coalesce((row_item->>'is_required')::boolean,false),coalesce((row_item->>'default_selected')::boolean,false),(row_item->>'price_override_cents')::bigint,coalesce((row_item->>'sort_order')::integer,0),coalesce((row_item->>'can_customer_remove')::boolean,true),row_item->>'alternative_slot',coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(row_item->'incompatible_with','[]'::jsonb))),'{}'::uuid[]))
  on conflict(product_id,component_id) do update set is_included=excluded.is_included,is_required=excluded.is_required,default_selected=excluded.default_selected,price_override_cents=excluded.price_override_cents,sort_order=excluded.sort_order,can_customer_remove=excluded.can_customer_remove,alternative_slot=excluded.alternative_slot,incompatible_with=excluded.incompatible_with,archived_at=null;
 end loop;
 update public.product_builder_components set archived_at=now() where product_id=p_product and archived_at is null and not(component_id=any(chosen));
 if exists(select 1 from jsonb_array_elements(public.admin_composition_check(p_product)) j where j->>'code'='DUPLICATE_INVENTORY_RESOURCE') then raise exception 'DUPLICATE_INVENTORY_RESOURCE' using errcode='22023';end if;
end $$;
create or replace function zaya_private.commerce_cart(p_gateway_key text,p_cart_token text,p_items jsonb,p_event_date date,p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype; settings public.booking_settings%rowtype;
  from_at timestamptz; to_at timestamptz; row_item jsonb; item_id uuid; qty integer;
  selected_product public.products%rowtype; c_active boolean; co_active boolean; resources uuid[]:=array[]::uuid[]; item_resources uuid[];
  result jsonb:='[]'::jsonb; new_prices jsonb:='{}'::jsonb; status text; valid boolean:=true;
  amount bigint:=0; attempt uuid; held_count integer; deadline timestamptz;
  draft zaya_private.builder_drafts%rowtype;layout jsonb;selected_price bigint;builder_state text;node record;pool record;version uuid;payload jsonb; stock_issues jsonb; prefix text;
  builds jsonb:='{}';pools jsonb:='{}';assignment jsonb;reserved uuid[]:=array[]::uuid[];mandatory uuid[];all_reserved uuid[]:=array[]::uuid[];global_conflict boolean:=false;
begin
  if not exists(select 1 from jsonb_array_elements(p_items) j where j ? 'builder_draft_id' or exists(select 1 from public.product_builder_components b where b.product_id=(j->>'product_id')::uuid and b.archived_at is null)) then return zaya_private.commerce_cart_base(p_gateway_key,p_cart_token,p_items,p_event_date,p_action);end if;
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
  if cart.expires_at<=now() then return jsonb_build_object('status','SESSION_EXPIRED','items','[]'::jsonb); end if;
  if p_action='release' then
    perform 1 from public.inventory_items where id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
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
    if row_item ? 'builder_draft_id' and coalesce(row_item->>'builder_draft_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'Invalid draft' using errcode='22023';end if;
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
  perform 1 from zaya_private.builder_drafts where id in (select (j->>'builder_draft_id')::uuid from jsonb_array_elements(p_items) j where j ? 'builder_draft_id') and cart_id=cart.id order by id for update;
  perform 1 from public.product_builder_layouts where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by product_id for share;
  perform 1 from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by id for share;
  perform 1 from public.builder_components where id in (select component_id from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.component_inventory_resources where component_id in (select component_id from public.product_builder_components where product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  resources:=resources||coalesce((select array_agg(distinct r.inventory_item_id) from public.component_inventory_resources r join public.product_builder_components b on b.component_id=r.component_id and b.archived_at is null where r.archived_at is null and b.product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)),array[]::uuid[]);
  perform 1 from public.inventory_items where id=any(resources) or id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
  -- Expire on the same locks used to allocate; never update the original period or extend expiry.
  update public.availability_holds set status='expired',expired_at=clock_timestamp()
    where inventory_item_id=any(resources) and status='active' and expires_at<=now();
  -- Build candidate pools only after acquiring every possible unit lock.
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid;
    select coalesce(array_agg(ci.inventory_item_id),array[]::uuid[]) into mandatory from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=item_id;
    if row_item ? 'builder_draft_id' or exists(select 1 from public.product_builder_components where product_id=item_id and archived_at is null) then
      select * into draft from zaya_private.builder_drafts where id=(row_item->>'builder_draft_id')::uuid and cart_id=cart.id and product_id=item_id;
      if row_item ? 'builder_draft_id' and draft.id is null then raise exception 'Draft ownership denied' using errcode='42501';end if;
      prefix:=coalesce(draft.id,item_id)::text;builder_state:='AVAILABLE';layout:=draft.layout;
      stock_issues:=zaya_private.product_inventory_issues(item_id);
      if jsonb_array_length(stock_issues)>0 then builder_state:='COMPOSITION_INCOMPLETE';layout:='[]';else
      begin if draft.official_version is not null and draft.official_version is distinct from (select version from public.product_builder_layouts where product_id=item_id and status='configured') then raise exception 'Official demo changed' using errcode='22023';end if;layout:=zaya_private.builder_layout(item_id,layout);exception when invalid_parameter_value then builder_state:='COMPONENT_INACTIVE';end;end if;
      select coalesce(array_agg(r),array[]::uuid[]) into mandatory from unnest(mandatory) r where not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null where b.product_id=item_id and b.is_included and b.archived_at is null and m.inventory_item_id=r);
      for node in select j as placement from jsonb_array_elements(layout) j join public.builder_components c on c.id=(j->>'component_id')::uuid where c.inventory_kind='rental' loop
        select coalesce(jsonb_agg(m.inventory_item_id::text order by exists(select 1 from public.availability_holds h where h.inventory_item_id=m.inventory_item_id and h.session_reference=cart.id and h.status='active' and h.expires_at>now()) desc,m.inventory_item_id),'[]'::jsonb) into payload from public.component_inventory_resources m where m.component_id=(node.placement->>'component_id')::uuid and m.archived_at is null and zaya_private.builder_free(m.inventory_item_id,cart.id,from_at,to_at);
        pools:=pools||jsonb_build_object(prefix||'_'||(node.placement->>'component_id'),payload);
      end loop;
      builds:=builds||jsonb_build_object(item_id::text,jsonb_build_object('draft',draft.id,'prefix',prefix,'mandatory',to_jsonb(mandatory),'price',zaya_private.builder_total(zaya_private.builder_prices(item_id),layout),'status',builder_state));
    end if;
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
      select * into draft from zaya_private.builder_drafts where id=(row_item->>'builder_draft_id')::uuid and cart_id=cart.id and product_id=item_id;
      selected_price:=(builds->item_id::text->>'price')::bigint;builder_state:=builds->item_id::text->>'status';
      select coalesce(array_agg(value::uuid),array[]::uuid[]) into item_resources from jsonb_array_elements_text(builds->item_id::text->'mandatory');
      item_resources:=item_resources||coalesce((select array_agg(value::uuid) from jsonb_each_text(assignment) where key like (builds->item_id::text->>'prefix')||'_%'),array[]::uuid[]);
      if assignment is null and builder_state='AVAILABLE' then builder_state:='COMPONENT_UNAVAILABLE';end if;
    end if;
    status:='AVAILABLE';
    if selected_product.id is null or not selected_product.is_active or selected_product.deleted_at is not null or not coalesce(c_active,false) then status:='PRODUCT_INACTIVE';
    elsif p_event_date is null or not isfinite(p_event_date) or p_event_date<(now() at time zone settings.business_timezone)::date
      or p_event_date>(now() at time zone settings.business_timezone)::date+730 then status:='INVALID_DATE';
    elsif settings.pickup_day_offset is null then status:='PERIOD_NOT_CONFIGURED';
    elsif from_at<=now() then status:='INVALID_DATE';
    elsif builder_state<>'AVAILABLE' then status:=builder_state;
    elsif global_conflict then status:='INSUFFICIENT_AVAILABILITY';
    elsif not coalesce(co_active,false) or cardinality(item_resources)=0 then status:='UNAVAILABLE';
    elsif qty<>1 or exists(select 1 from public.inventory_items i where i.id=any(item_resources) and (not i.is_active or i.status<>'available'))
 then status:='INSUFFICIENT_AVAILABILITY';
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
    elsif p_action not in ('inspect','acknowledge') and ((draft.id is not null and draft.price_baseline is distinct from selected_price) or (draft.id is null and cart.prices ? item_id::text and (cart.prices->>item_id::text)::bigint<>selected_price)) then status:='PRICE_CHANGED';
    end if;
    if status<>'AVAILABLE' then valid:=false; end if;
    if draft.id is not null and p_action='acknowledge' then update zaya_private.builder_drafts set price_baseline=selected_price,quoted_prices=zaya_private.builder_prices(item_id) where id=draft.id;end if;
    if selected_product.id is not null then new_prices:=new_prices||jsonb_build_object(item_id::text,selected_price); amount:=amount+selected_price*qty; end if;
    result:=result||jsonb_build_array(jsonb_build_object('product_id',item_id,'name',coalesce(selected_product.name,'Decoração indisponível'),'slug',selected_product.slug,
      'quantity',qty,'builder_draft_id',draft.id,'components_count',case when draft.id is not null then jsonb_array_length(draft.layout) else null end,'component_prices',case when draft.id is not null then (select jsonb_object_agg(j->>'component_id',zaya_private.builder_prices(item_id)->(j->>'component_id')) from jsonb_array_elements(draft.layout) j) else null end,'price_cents',selected_price,'status',status,'image_path',(select storage_path from public.product_images where product_id=selected_product.id and archived_at is null order by is_primary desc,sort_order limit 1)));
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
    update zaya_private.commerce_carts set hold_deadline=deadline,prices=new_prices where id=cart.id;
  end if;
  if valid and jsonb_array_length(p_items)>0 and p_action in ('validate','inspect','acknowledge') and cart.hold_deadline>now() then
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count=cardinality(resources) and not exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      deadline:=cart.hold_deadline;
    end if;
  end if;
  if p_action='hold' and valid then
    for pool in select key as product_key,value as build from jsonb_each(builds) loop
      select * into draft from zaya_private.builder_drafts where id=(pool.build->>'draft')::uuid;if draft.id is null then continue;end if;
      payload:=jsonb_build_object('schema_version',2,'official_composition',(select to_jsonb(l) from public.product_builder_layouts l where product_id=draft.product_id),'selection_changes',jsonb_build_object('selected_component_ids',(select jsonb_agg(j->'component_id') from jsonb_array_elements(draft.layout) j),'removed_component_ids',(select coalesce(jsonb_agg(j->'component_id'),'[]') from public.product_builder_layouts l cross join lateral jsonb_array_elements(l.layout) j where l.product_id=draft.product_id and (j->>'visible')::boolean and not exists(select 1 from jsonb_array_elements(draft.layout) selected where selected->>'component_id'=j->>'component_id'))),'scene_asset',coalesce((select coalesce(scene_path,case when width_cm=600 and height_cm=400 then '/images/builder-scene-v1.svg' else '/images/builder-scene-v2.svg' end) from public.product_builder_layouts where product_id=draft.product_id),'/images/builder-scene-v1.svg'),'base_price_cents',(select price_cents from public.products where id=draft.product_id),'product_id',draft.product_id,'product_name',(select name from public.products where id=draft.product_id),'event_date',p_event_date,'start_at',from_at,'end_at',to_at,'expires_at',deadline,'price_cents',pool.build->'price','layout',zaya_private.builder_layout(draft.product_id,draft.layout),'physical_units',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key like draft.id::text||'_%')||coalesce(pool.build->'mandatory','[]'::jsonb),'components',(select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'title',c.title,'image_path',c.image_path,'width_cm',c.width_cm,'height_cm',c.height_cm,'depth_cm',c.depth_cm,'component_type',c.component_type,'dimension_source',c.dimension_source,'inventory_kind',c.inventory_kind,'effective_width_cm',c.width_cm*(j->>'scale')::numeric,'effective_height_cm',c.height_cm*(j->>'scale')::numeric,'is_included',b.is_included,'is_required',b.is_required,'physical_unit_id',assignment->>(draft.id::text||'_'||c.id::text),'price_cents',zaya_private.builder_prices(draft.product_id)->c.id::text,'placement',j)),'[]') from jsonb_array_elements(zaya_private.builder_layout(draft.product_id,draft.layout)) j join public.builder_components c on c.id=(j->>'component_id')::uuid join public.product_builder_components b on b.component_id=c.id and b.product_id=draft.product_id and b.archived_at is null));
      insert into zaya_private.builder_snapshots(draft_id,revision,snapshot_hash,payload) values(draft.id,draft.revision,sha256(convert_to(payload::text,'UTF8')),payload) on conflict(draft_id,snapshot_hash) do nothing;
      update zaya_private.builder_drafts set snapshot=payload where id=draft.id;
    end loop;
  end if;
  return jsonb_build_object('status',case when not valid then 'NEEDS_REVIEW' when jsonb_array_length(p_items)=0 then 'EMPTY' when deadline is not null then 'HELD' else 'AVAILABLE' end,
    'items',result,'total_cents',amount,'deposit_percentage',settings.deposit_percentage,
    'deposit_cents',(amount*settings.deposit_percentage+50)/100,'balance_cents',amount-(amount*settings.deposit_percentage+50)/100,
    'start_at',from_at,'end_at',to_at,'expires_at',deadline);
end $$;
-- Admin stock edits are atomic, keep visual geometry/assets and audit identities.
create function public.admin_product_composition(p_product uuid,p_document jsonb,p_draft boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare stock jsonb;issue jsonb;previous_version integer;configured boolean;config public.product_builder_layouts%rowtype;component uuid;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('bindings','component_resources','base_resources')) or jsonb_typeof(p_document->'bindings') is distinct from 'array' or jsonb_typeof(p_document->'component_resources') is distinct from 'array' or jsonb_array_length(p_document->'component_resources')>30 then raise exception 'Invalid composition document' using errcode='22023';end if;
 perform 1 from public.products where id=p_product or id in(select product_id from public.product_builder_components where component_id in(select (j->>'component_id')::uuid from jsonb_array_elements(p_document->'component_resources') j) and archived_at is null) order by id for update;
 if not exists(select 1 from public.products where id=p_product and deleted_at is null) then raise exception 'Unknown product' using errcode='22023';end if;
 if p_draft then update public.products set is_active=false where id=p_product;end if;
 select * into config from public.product_builder_layouts where product_id=p_product for update;previous_version:=config.version;configured:=config.status='configured';
 update public.product_builder_layouts set status='draft',version=version+1 where product_id=p_product and status='configured';
 for stock in select value from jsonb_array_elements(p_document->'component_resources') loop
  if exists(select 1 from jsonb_object_keys(stock) k where k not in ('component_id','inventory_kind','resources','available_in_builder')) or jsonb_typeof(stock->'resources') is distinct from 'array' then raise exception 'Invalid stock document' using errcode='22023';end if;
  component:=(stock->>'component_id')::uuid;
  if not exists(select 1 from jsonb_array_elements(p_document->'bindings') b where b->>'component_id'=component::text) then raise exception 'Unrelated component' using errcode='22023';end if;
  perform public.admin_builder_component(jsonb_build_object('inventory_kind',stock->>'inventory_kind','available_in_builder',coalesce((stock->>'available_in_builder')::boolean,false))||case when stock->>'inventory_kind'='visual' then '{"price_cents":0}'::jsonb else '{}'::jsonb end,array(select r::uuid from jsonb_array_elements_text(stock->'resources') r),component);
 end loop;
 if p_document ? 'base_resources' then
  if jsonb_typeof(p_document->'base_resources') is distinct from 'array' then raise exception 'Invalid base resources' using errcode='22023';end if;
  perform public.admin_set_product_components(p_product,array(select r::uuid from jsonb_array_elements_text(p_document->'base_resources') r));
 end if;
 perform public.admin_product_builder(p_product,p_document->'bindings');
 issue:=public.admin_composition_check(p_product);
 if exists(select 1 from jsonb_array_elements(issue) j where j->>'code'='DUPLICATE_INVENTORY_RESOURCE') then raise exception 'DUPLICATE_INVENTORY_RESOURCE' using errcode='22023';end if;
 if not p_draft and jsonb_array_length(issue)>0 then raise exception using message=issue->0->>'code',errcode='22023';end if;
 if config.id is not null then
  update public.product_builder_layouts l set version=l.version+1,status=case when configured and not p_draft and jsonb_array_length(issue)=0 then 'configured' else 'draft' end,
   layout=coalesce((select jsonb_agg(j||jsonb_build_object('visible',b.default_selected or b.is_required or not b.can_customer_remove or not c.can_remove)) from jsonb_array_elements(l.layout) j join public.product_builder_components b on b.product_id=p_product and b.component_id=(j->>'component_id')::uuid and b.archived_at is null join public.builder_components c on c.id=b.component_id),'[]')
   where l.product_id=p_product returning * into config;
 end if;
 if p_draft then update public.products set is_active=false where id=p_product;end if;
 return jsonb_build_object('status',case when jsonb_array_length(issue)=0 then 'VALID' else 'INCOMPLETE' end,'issues',issue,'configuration',case when config.id is null then null else to_jsonb(config) end,'previous_revision',previous_version);
end $$;
revoke all on function public.admin_product_composition(uuid,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.admin_product_composition(uuid,jsonb,boolean) to authenticated;

-- Protect direct Data API mutations too; validation observes the final state of
-- each transaction so a complete multi-row admin edit can be committed atomically.
create function zaya_private.guard_published_inventory() returns trigger language plpgsql security definer set search_path='' as $$
declare target uuid;issue jsonb;targets uuid[];
begin
 if tg_table_name='product_builder_layouts' or tg_table_name='product_builder_components' then targets:=array[new.product_id];
 elsif tg_table_name='builder_components' then select array_agg(product_id) into targets from public.product_builder_components where component_id=new.id and archived_at is null;
 elsif tg_table_name='component_inventory_resources' then select array_agg(product_id) into targets from public.product_builder_components where component_id=new.component_id and archived_at is null;
 elsif tg_table_name='combo_items' then select array_agg(id) into targets from public.products where combo_id=new.combo_id and deleted_at is null;
 else select array_agg(distinct p.id) into targets from public.products p where p.combo_id in(select combo_id from public.combo_items where inventory_item_id=new.id and archived_at is null) or p.id in(select b.product_id from public.product_builder_components b join public.component_inventory_resources r on r.component_id=b.component_id where r.inventory_item_id=new.id and r.archived_at is null and b.archived_at is null);end if;
 foreach target in array coalesce(targets,'{}') loop
  issue:=zaya_private.product_inventory_issues(target);
  if exists(select 1 from jsonb_array_elements(issue) j where j->>'code'='DUPLICATE_INVENTORY_RESOURCE') then raise exception 'DUPLICATE_INVENTORY_RESOURCE' using errcode='22023';end if;
  if exists(select 1 from public.product_builder_layouts where product_id=target and status='configured') then
   if jsonb_array_length(issue)>0 then raise exception using message=issue->0->>'code',errcode='22023';end if;
   if tg_table_name='product_builder_layouts' then perform zaya_private.official_builder_selection(target,null);end if;
  end if;
 end loop;
 return null;
end $$;
revoke all on function zaya_private.guard_published_inventory() from public,anon,authenticated,service_role;
create constraint trigger physical_composition_guard after insert or update on public.product_builder_layouts deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();
create constraint trigger physical_composition_guard after insert or update on public.product_builder_components deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();
create constraint trigger physical_composition_guard after insert or update on public.builder_components deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();
create constraint trigger physical_composition_guard after insert or update on public.component_inventory_resources deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();
create constraint trigger physical_composition_guard after insert or update on public.combo_items deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();
create constraint trigger physical_composition_guard after insert or update on public.inventory_items deferrable initially deferred for each row execute function zaya_private.guard_published_inventory();

create function zaya_private.guard_aggregate_identity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.resource_kind='aggregate' and new.resource_kind is distinct from old.resource_kind then raise exception 'Legacy identity cannot become a physical piece' using errcode='23514';end if;
 return new;
end $$;
revoke all on function zaya_private.guard_aggregate_identity() from public,anon,authenticated,service_role;
grant execute on function zaya_private.guard_aggregate_identity() to authenticated;
create trigger aggregate_identity before update on public.inventory_items for each row execute function zaya_private.guard_aggregate_identity();

create function zaya_private.guard_product_activation() returns trigger language plpgsql security definer set search_path='' as $$
declare issues jsonb;
begin
 if new.is_active and not old.is_active and exists(select 1 from public.product_builder_components where product_id=new.id and archived_at is null) then
  issues:=zaya_private.product_inventory_issues(new.id);
  if jsonb_array_length(issues)>0 or not exists(select 1 from public.product_builder_layouts where product_id=new.id and status='configured') then raise exception 'COMPOSITION_INCOMPLETE' using errcode='22023';end if;
 end if;return null;
end $$;
revoke all on function zaya_private.guard_product_activation() from public,anon,authenticated,service_role;
create constraint trigger composition_activation after update on public.products deferrable initially deferred for each row execute function zaya_private.guard_product_activation();

create or replace function zaya_private.builder_ready(p_product uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and c.is_active and c.available_in_builder and c.archived_at is null and c.image_path is not null)
 and not exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and (b.is_required or not c.can_remove) and (not c.is_active or not c.available_in_builder or c.archived_at is not null or c.image_path is null))
 and jsonb_array_length(zaya_private.product_inventory_issues(p_product))=0;
$$;

commit;
