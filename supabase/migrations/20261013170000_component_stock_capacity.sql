begin;
-- No classification, price, override, publication or geometry backfill.
-- NULL preserves the already established rental/non-stock behavior until an
-- authorized administrator explicitly configures the independent stock switch.
alter table public.builder_components add column track_stock boolean,
 add column stock_revision integer not null default 0 check(stock_revision>=0);
alter table public.product_builder_components add column quantity_used integer not null default 1 check(quantity_used between 1 and 100);
alter table public.inventory_items add column stock_component_id uuid references public.builder_components(id) on delete restrict;
create index inventory_stock_component on public.inventory_items(stock_component_id) where stock_component_id is not null;

create table zaya_private.component_stock_events (
 id uuid primary key default gen_random_uuid(),component_id uuid not null references public.builder_components(id) on delete restrict,
 actor_id uuid not null references auth.users(id) on delete restrict,
 transaction_id bigint not null default txid_current(),previous_revision integer not null,
 quantity_before integer not null check(quantity_before>=0),quantity_after integer not null check(quantity_after between 0 and 1000),
 controlled_before boolean not null,controlled_after boolean not null,
 created_units uuid[] not null default '{}',retired_units uuid[] not null default '{}',
 operation text not null check(operation in('increase','reduce','control','unchanged')),
 origin text not null default 'admin_components' check(origin='admin_components'),created_at timestamptz not null default now()
);
alter table zaya_private.component_stock_events enable row level security;
alter table zaya_private.component_stock_events force row level security;
revoke all on zaya_private.component_stock_events from public,anon,authenticated,service_role;
create index component_stock_events_component on zaya_private.component_stock_events(component_id,created_at);
create trigger immutable_history before update or delete on zaya_private.component_stock_events for each row execute function zaya_private.append_only();
create trigger prevent_truncate before truncate on zaya_private.component_stock_events for each statement execute function zaya_private.append_only();
create trigger audit_changes after insert on zaya_private.component_stock_events for each row execute function zaya_private.record_audit();

create function zaya_private.stock_committed(p_unit uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.availability_holds h left join public.bookings b on b.id=h.booking_id
  where h.inventory_item_id=p_unit and ((h.status='active' and (h.expires_at>now() or b.status in('held','awaiting_deposit','confirmed','balance_pending','fully_paid'))) or h.status='converted'))
 or exists(select 1 from public.availability_blocks b where b.inventory_item_id=p_unit and b.released_at is null and coalesce(b.end_at,(b.end_date+1)::timestamp at time zone 'America/Sao_Paulo')>now())
 or exists(select 1 from public.bookings b join public.booking_items bi on bi.booking_id=b.id left join public.products p on p.id=bi.product_id join public.combo_items ci on ci.combo_id=coalesce(bi.combo_id,p.combo_id) and ci.archived_at is null where ci.inventory_item_id=p_unit and b.status in('held','awaiting_deposit','confirmed','balance_pending','fully_paid'))
 or exists(select 1 from zaya_private.checkout_contracts c join public.bookings b on b.id=c.id where p_unit=any(c.resources) and b.status in('held','awaiting_deposit','confirmed','balance_pending','fully_paid') and exists(select 1 from public.availability_holds where booking_id=b.id and status in('active','converted')));
$$;
revoke all on function zaya_private.stock_committed(uuid) from public,anon,authenticated,service_role;

create function public.admin_component_stock_levels() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'controlled',coalesce(c.track_stock,c.inventory_kind='rental'),'quantity',s.total,'total',case when coalesce(c.track_stock,c.inventory_kind='rental') then s.total else null end,'available',case when coalesce(c.track_stock,c.inventory_kind='rental') then case when c.is_active and c.archived_at is null then s.free else 0 end else null end,'revision',c.stock_revision) order by c.id),'[]') into result
 from public.builder_components c cross join lateral(
  select count(*)::integer total,count(*) filter(where zaya_private.builder_free(i.id,null,now(),now()+interval '1 microsecond'))::integer free
  from public.component_inventory_resources r join public.inventory_items i on i.id=r.inventory_item_id where r.component_id=c.id and r.archived_at is null and i.is_active and i.status<>'retired' and i.resource_kind='piece'
 ) s;
 return result;
end $$;
revoke all on function public.admin_component_stock_levels() from public,anon,authenticated,service_role;
grant execute on function public.admin_component_stock_levels() to authenticated;

create function public.admin_component_stock(p_component uuid,p_quantity numeric,p_controlled boolean,p_revision integer) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare component public.builder_components%rowtype;current_units uuid[];retired uuid[]:='{}';created uuid[]:='{}';quantity integer;blocked integer;unit uuid;event uuid;controlled boolean;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_quantity is null or p_quantity not between 0 and 1000 or p_quantity<>trunc(p_quantity) or p_controlled is null or p_revision is null then raise exception 'INVALID_STOCK_QUANTITY' using errcode='22023';end if;
 -- Same hierarchy as allocation: products, component, bindings, physical units.
 perform 1 from public.products where id in(select product_id from public.product_builder_components where component_id=p_component and archived_at is null) order by id for update;
 select * into component from public.builder_components where id=p_component and archived_at is null for update;if not found then raise exception 'Unknown component' using errcode='22023';end if;
 if component.stock_revision<>p_revision then raise exception 'STOCK_REVISION_CONFLICT' using errcode='40001';end if;
 controlled:=coalesce(component.track_stock,component.inventory_kind='rental');
 perform 1 from public.component_inventory_resources where component_id=p_component order by id for update;
 perform 1 from public.inventory_items where id in(select inventory_item_id from public.component_inventory_resources where component_id=p_component and archived_at is null) order by id for update;
 select coalesce(array_agg(i.id order by i.id),'{}') into current_units from public.component_inventory_resources r join public.inventory_items i on i.id=r.inventory_item_id where r.component_id=p_component and r.archived_at is null and i.is_active and i.status<>'retired' and i.resource_kind='piece';quantity:=cardinality(current_units);
 if not p_controlled and p_quantity<>quantity then raise exception 'STOCK_CONTROL_REQUIRED' using errcode='22023';end if;
 if controlled and not p_controlled and exists(select 1 from unnest(current_units) u where zaya_private.stock_committed(u)) then raise exception 'STOCK_COMMITTED' using errcode='22023';end if;
 if p_quantity<quantity then
  select coalesce(array_agg(id order by id),'{}') into retired from(select i.id from public.inventory_items i where i.id=any(current_units) and not zaya_private.stock_committed(i.id) and not exists(select 1 from public.component_inventory_resources other where other.inventory_item_id=i.id and other.component_id<>p_component and other.archived_at is null) and not exists(select 1 from public.combo_items ci where ci.inventory_item_id=i.id and ci.archived_at is null) order by i.id limit (quantity-p_quantity)::integer) eligible;
  if cardinality(retired)<>quantity-p_quantity then blocked:=quantity-cardinality(retired);raise exception 'STOCK_REDUCTION_BLOCKED:%',blocked using errcode='22023';end if;
 elsif p_quantity>quantity then
  select array_agg(gen_random_uuid()) into created from generate_series(1,p_quantity-quantity);
 end if;
 if p_quantity=quantity and p_controlled=controlled then return (select j from jsonb_array_elements(public.admin_component_stock_levels()) j where j->>'component_id'=p_component::text);end if;
 insert into zaya_private.component_stock_events(component_id,actor_id,previous_revision,quantity_before,quantity_after,controlled_before,controlled_after,created_units,retired_units,operation)
 values(p_component,auth.uid(),p_revision,quantity,p_quantity,controlled,p_controlled,created,retired,case when p_quantity>quantity then 'increase' when p_quantity<quantity then 'reduce' else 'control' end) returning id into event;
 foreach unit in array created loop
  insert into public.inventory_items(id,name,internal_code,resource_kind,stock_component_id) values(unit,component.title,'CP-'||unit::text,'piece',p_component);
  insert into public.component_inventory_resources(component_id,inventory_item_id) values(p_component,unit);
 end loop;
 update public.inventory_items set is_active=false,status='retired' where id=any(retired);
 update public.component_inventory_resources set archived_at=now() where component_id=p_component and archived_at is null and inventory_item_id=any(retired);
 update public.builder_components set track_stock=p_controlled,stock_revision=stock_revision+1 where id=p_component;
 set constraints all immediate;
 return (select j||jsonb_build_object('created_count',cardinality(created),'retired_count',cardinality(retired),'event_id',event) from jsonb_array_elements(public.admin_component_stock_levels()) j where j->>'component_id'=p_component::text);
end $$;
revoke all on function public.admin_component_stock(uuid,numeric,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.admin_component_stock(uuid,numeric,boolean,integer) to authenticated;

create function zaya_private.guard_managed_stock() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='builder_components' then
  if tg_op='UPDATE' and ((new.track_stock is distinct from old.track_stock and coalesce(new.track_stock,new.inventory_kind='rental') is distinct from coalesce(old.track_stock,old.inventory_kind='rental')) or new.stock_revision<>old.stock_revision) then
   if new.stock_revision<>old.stock_revision+1 or not exists(select 1 from zaya_private.component_stock_events e where e.component_id=new.id and e.transaction_id=txid_current() and e.actor_id=auth.uid() and e.previous_revision=old.stock_revision and e.controlled_after=coalesce(new.track_stock,new.inventory_kind='rental')) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='42501';end if;
  end if;
 elsif tg_table_name='inventory_items' then
  if tg_op='UPDATE' then
   if old.status='retired' and (new.status<>'retired' or new.is_active) then raise exception 'RETIRED_UNIT_IMMUTABLE' using errcode='23514';end if;
   if new.stock_component_id is distinct from old.stock_component_id then raise exception 'Stock owner immutable' using errcode='23514';end if;
   if (old.is_active and not new.is_active) or (old.status<>'retired' and new.status='retired') then
    if zaya_private.stock_committed(old.id) then raise exception 'STOCK_COMMITTED' using errcode='22023';end if;
    if (old.stock_component_id is not null or exists(select 1 from public.component_inventory_resources r join public.builder_components c on c.id=r.component_id where r.inventory_item_id=old.id and r.archived_at is null and c.track_stock is not null)) and not exists(select 1 from zaya_private.component_stock_events e where (e.component_id=old.stock_component_id or exists(select 1 from public.component_inventory_resources r where r.component_id=e.component_id and r.inventory_item_id=old.id and r.archived_at is null)) and e.transaction_id=txid_current() and e.actor_id=auth.uid() and old.id=any(e.retired_units)) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='42501';end if;
   end if;
  elsif new.stock_component_id is not null and not exists(select 1 from zaya_private.component_stock_events e where e.component_id=new.stock_component_id and e.transaction_id=txid_current() and e.actor_id=auth.uid() and new.id=any(e.created_units)) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='42501';end if;
 else
  if (tg_op='INSERT' or new.archived_at is distinct from old.archived_at) and exists(select 1 from public.builder_components where id=new.component_id and track_stock is not null) and not exists(select 1 from zaya_private.component_stock_events e where e.component_id=new.component_id and e.transaction_id=txid_current() and e.actor_id=auth.uid() and (new.inventory_item_id=any(e.created_units) or new.inventory_item_id=any(e.retired_units))) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='42501';end if;
  if exists(select 1 from public.inventory_items i where i.id=new.inventory_item_id and i.stock_component_id is not null and i.stock_component_id<>new.component_id) then raise exception 'Stock belongs to another component' using errcode='23514';end if;
  if tg_op='UPDATE' and old.archived_at is not null and new.archived_at is null and exists(select 1 from public.inventory_items where id=new.inventory_item_id and status='retired') then raise exception 'RETIRED_UNIT_IMMUTABLE' using errcode='23514';end if;
  if tg_op='UPDATE' and old.archived_at is null and new.archived_at is not null and exists(select 1 from public.inventory_items where id=new.inventory_item_id and stock_component_id is not null) and not exists(select 1 from zaya_private.component_stock_events where component_id=new.component_id and transaction_id=txid_current() and actor_id=auth.uid() and new.inventory_item_id=any(retired_units)) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='42501';end if;
 end if;
 return new;
end $$;
revoke all on function zaya_private.guard_managed_stock() from public,anon,authenticated,service_role;
create trigger managed_stock_guard before update on public.builder_components for each row execute function zaya_private.guard_managed_stock();
create trigger managed_stock_guard before insert or update on public.inventory_items for each row execute function zaya_private.guard_managed_stock();
create trigger managed_stock_guard before insert or update on public.component_inventory_resources for each row execute function zaya_private.guard_managed_stock();

-- Metadata edits pass the existing physical pool unchanged. Stock is a separate
-- command, and inherited control is frozen before a classification-only edit.
create function public.admin_component_details(p_document jsonb,p_id uuid default null) returns uuid language plpgsql volatile security definer set search_path='' as $$
declare resources uuid[];target uuid;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_id is not null then
  perform 1 from public.products where id in(select product_id from public.product_builder_components where component_id=p_id and archived_at is null) order by id for update;
  perform 1 from public.builder_components where id=p_id and archived_at is null for update;
  if not found then raise exception 'Unknown component' using errcode='22023';end if;
  if p_document ? 'inventory_kind' then update public.builder_components set track_stock=(inventory_kind='rental') where id=p_id and track_stock is null;end if;
 end if;
 select coalesce(array_agg(inventory_item_id order by inventory_item_id),'{}') into resources from public.component_inventory_resources where component_id=p_id and archived_at is null;
 target:=public.admin_builder_component(p_document,resources,p_id);
 -- New operational components start with explicit control, even with zero
 -- capacity. Existing rows retain their inherited setting until edited.
 if p_id is null then update public.builder_components set track_stock=(inventory_kind='rental') where id=target;end if;
 return target;
end $$;
revoke all on function public.admin_component_details(jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_component_details(jsonb,uuid) to authenticated;

-- A form that explicitly changes both domains saves them atomically. A price
-- edit alone never enters the capacity command; a stock edit alone never
-- enters metadata. Upload/retry retains the saved component identity.
create function public.admin_component_save(p_document jsonb,p_quantity numeric,p_controlled boolean,p_revision integer,p_id uuid default null) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare target uuid;stock jsonb;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_id is null then target:=public.admin_component_details(p_document);stock:=public.admin_component_stock(target,p_quantity,p_controlled,p_revision);
 else stock:=public.admin_component_stock(p_id,p_quantity,p_controlled,p_revision);target:=public.admin_component_details(p_document,p_id);end if;
 return jsonb_build_object('id',target,'stock',stock);
end $$;
revoke all on function public.admin_component_save(jsonb,numeric,boolean,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_component_save(jsonb,numeric,boolean,integer,uuid) to authenticated;

-- Legacy base associations remain intact. A valid visual composition is not
-- required to contain a rental classification: stock control is independent.
create or replace function public.admin_set_product_components(p_product uuid,p_resources uuid[]) returns void language plpgsql security invoker set search_path='' as $$
declare composition uuid;product_name text;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_resources is null or cardinality(p_resources) not between 0 and 50 or cardinality(p_resources)<>(select count(distinct r) from unnest(p_resources) r)
  or exists(select 1 from unnest(p_resources) r left join public.inventory_items i on i.id=r where i.id is null or not i.is_active or i.resource_kind<>'piece') then raise exception 'Invalid composition' using errcode='22023';end if;
 select combo_id,name into strict composition,product_name from public.products where id=p_product for update;
 if cardinality(p_resources)=0 and exists(select 1 from public.products where id=p_product and is_active) and not exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and c.is_active and c.archived_at is null) then raise exception 'Invalid composition' using errcode='22023';end if;
 if composition is null then
  insert into public.combos(name,slug,price_cents) values(product_name,'composicao-'||p_product::text,0) returning id into composition;
  update public.products set combo_id=composition where id=p_product;
 end if;
 perform 1 from public.combos where id=composition for update;
 update public.combo_items set archived_at=now() where combo_id=composition and not(inventory_item_id=any(p_resources)) and archived_at is null;
 insert into public.combo_items(combo_id,inventory_item_id) select composition,r from unnest(p_resources) r on conflict(combo_id,inventory_item_id) do update set archived_at=null;
end $$;

-- Existing allocator/RPC definitions follow, with only controlled-stock demand
-- and quantity handling changed. Pricing, holds/deadlines and checkout are intact.
CREATE OR REPLACE FUNCTION public.admin_builder_component(p_document jsonb, p_resources uuid[], p_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 if p_resources is null or cardinality(p_resources)>1000 or exists(select 1 from unnest(p_resources) r where not exists(select 1 from public.inventory_items where id=r)) then raise exception 'Invalid physical resources' using errcode='22023';end if;
 select * into next_row from jsonb_populate_record(existing,p_document);
 if p_id is null then
  insert into public.builder_components(id,title,category,description,price_cents,width_cm,height_cm,default_x,default_y,default_scale,min_scale,max_scale,default_rotation,default_z_index,can_move,can_resize,can_remove,can_change_layer,available_in_builder,is_active,sort_order,component_type,dimension_source,depth_cm,preferred_slot,render_priority,inventory_kind)
  values(target,next_row.title,next_row.category,next_row.description,coalesce(next_row.price_cents,0),coalesce(next_row.width_cm,120),coalesce(next_row.height_cm,180),coalesce(next_row.default_x,.5),coalesce(next_row.default_y,.5),coalesce(next_row.default_scale,1),coalesce(next_row.min_scale,.5),coalesce(next_row.max_scale,1.5),coalesce(next_row.default_rotation,0),coalesce(next_row.default_z_index,zaya_private.builder_layer(next_row.category)),coalesce(next_row.can_move,true),coalesce(next_row.can_resize,true),coalesce(next_row.can_remove,true),coalesce(next_row.can_change_layer,true),coalesce(next_row.available_in_builder,false),coalesce(next_row.is_active,false),coalesce(next_row.sort_order,0),coalesce(next_row.component_type,'custom'),coalesce(next_row.dimension_source,'manual'),next_row.depth_cm,coalesce(next_row.preferred_slot,'center'),coalesce(next_row.render_priority,0),coalesce(next_row.inventory_kind,'rental'));
 else
  update public.builder_components set title=next_row.title,category=next_row.category,description=next_row.description,price_cents=next_row.price_cents,width_cm=next_row.width_cm,height_cm=next_row.height_cm,default_x=next_row.default_x,default_y=next_row.default_y,default_scale=next_row.default_scale,min_scale=next_row.min_scale,max_scale=next_row.max_scale,default_rotation=next_row.default_rotation,default_z_index=next_row.default_z_index,can_move=next_row.can_move,can_resize=next_row.can_resize,can_remove=next_row.can_remove,can_change_layer=next_row.can_change_layer,available_in_builder=next_row.available_in_builder,is_active=next_row.is_active,sort_order=next_row.sort_order,component_type=next_row.component_type,dimension_source=next_row.dimension_source,depth_cm=next_row.depth_cm,preferred_slot=next_row.preferred_slot,render_priority=next_row.render_priority,inventory_kind=next_row.inventory_kind where id=target;
 end if;
 if coalesce(next_row.track_stock,coalesce(next_row.inventory_kind,'rental')='rental') and next_row.track_stock is null and (next_row.is_active and next_row.available_in_builder) and cardinality(p_resources)=0 then raise exception 'MISSING_INVENTORY_RESOURCE' using errcode='22023';end if;
 if p_resources is null or cardinality(p_resources)>1000 or exists(select 1 from unnest(p_resources) r left join public.inventory_items i on i.id=r where i.id is null or not i.is_active or i.resource_kind<>'piece') then raise exception 'INVALID_INVENTORY_RESOURCE' using errcode='22023';end if;
 if not coalesce(next_row.track_stock,coalesce(next_row.inventory_kind,'rental')='rental') and next_row.track_stock is null and cardinality(p_resources)>0 then raise exception 'NON_STOCK_RESOURCE' using errcode='22023';end if;
 if next_row.inventory_kind='visual' and coalesce(next_row.price_cents,0)<>0 then raise exception 'VISUAL_PRICE_NOT_ZERO' using errcode='22023';end if;
 if (select coalesce(array_agg(inventory_item_id order by inventory_item_id),'{}'::uuid[]) from public.component_inventory_resources where component_id=target and archived_at is null) is distinct from (select coalesce(array_agg(distinct u order by u),'{}'::uuid[]) from unnest(p_resources) u) then
 if exists(select 1 from public.builder_components where id=target and track_stock is not null) or exists(select 1 from public.inventory_items i where i.stock_component_id=target) then raise exception 'STOCK_MANAGED_IN_COMPONENTS' using errcode='22023';end if;
 update public.component_inventory_resources set archived_at=now() where component_id=target and archived_at is null and not(inventory_item_id=any(p_resources));
 insert into public.component_inventory_resources(component_id,inventory_item_id) select target,r from (select distinct unnest(p_resources) r) q on conflict(component_id,inventory_item_id) do update set archived_at=null;
 end if;
 return target;
end $function$;
CREATE OR REPLACE FUNCTION public.admin_product_builder(p_product uuid, p_bindings jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare row_item jsonb;chosen uuid[]:=array[]::uuid[];
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 perform 1 from public.products where id=p_product and deleted_at is null for update;if not found then raise exception 'Unknown product' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(coalesce(p_bindings,'[]')) j where j ? 'quantity_used' and (jsonb_typeof(j->'quantity_used')<>'number' or (j->>'quantity_used') !~ '^[1-9][0-9]*$' or (j->>'quantity_used')::numeric>100)) then raise exception 'INVALID_COMPONENT_QUANTITY' using errcode='22023';end if;
 if p_bindings is null or jsonb_typeof(p_bindings)<>'array' or jsonb_array_length(p_bindings)>30 then raise exception 'Invalid bindings' using errcode='22023';end if;
 for row_item in select value from jsonb_array_elements(p_bindings) loop
  if not exists(select 1 from public.builder_components where id=(row_item->>'component_id')::uuid and archived_at is null) or (row_item->>'component_id')::uuid=any(chosen) then raise exception 'Invalid component' using errcode='22023';end if;
  chosen:=array_append(chosen,(row_item->>'component_id')::uuid);
  insert into public.product_builder_components(product_id,component_id,is_included,is_required,default_selected,price_override_cents,sort_order,can_customer_remove,alternative_slot,incompatible_with,quantity_used)
  values(p_product,(row_item->>'component_id')::uuid,coalesce((row_item->>'is_included')::boolean,false),coalesce((row_item->>'is_required')::boolean,false),coalesce((row_item->>'default_selected')::boolean,false),(row_item->>'price_override_cents')::bigint,coalesce((row_item->>'sort_order')::integer,0),coalesce((row_item->>'can_customer_remove')::boolean,true),row_item->>'alternative_slot',coalesce(array(select value::uuid from jsonb_array_elements_text(coalesce(row_item->'incompatible_with','[]'::jsonb))),'{}'::uuid[]),coalesce((row_item->>'quantity_used')::integer,(select quantity_used from public.product_builder_components where product_id=p_product and component_id=(row_item->>'component_id')::uuid),1))
  on conflict(product_id,component_id) do update set is_included=excluded.is_included,is_required=excluded.is_required,default_selected=excluded.default_selected,price_override_cents=excluded.price_override_cents,sort_order=excluded.sort_order,can_customer_remove=excluded.can_customer_remove,alternative_slot=excluded.alternative_slot,incompatible_with=excluded.incompatible_with,quantity_used=excluded.quantity_used,archived_at=null;
 end loop;
 update public.product_builder_components set archived_at=now() where product_id=p_product and archived_at is null and not(component_id=any(chosen));
 if exists(select 1 from jsonb_array_elements(public.admin_composition_check(p_product)) j where j->>'code'='DUPLICATE_INVENTORY_RESOURCE') then raise exception 'DUPLICATE_INVENTORY_RESOURCE' using errcode='22023';end if;
end $function$;
CREATE OR REPLACE FUNCTION zaya_private.product_inventory_issues(p_product uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare issues jsonb:='[]';base uuid[];pools jsonb:='{}';b record;ids jsonb;alternative record;groups jsonb:='{}';members jsonb;collapsed boolean;demand integer;
begin
 select coalesce(array_agg(ci.inventory_item_id),'{}'::uuid[]) into base from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=p_product;
 if exists(select 1 from unnest(base) r join public.inventory_items i on i.id=r where i.resource_kind<>'piece' or not i.is_active) then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE'));end if;
 -- Included visual rental items explicitly represent their physical pool once.
 select coalesce(array_agg(r),'{}'::uuid[]) into base from unnest(base) r where not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and b.is_included and coalesce(c.track_stock,c.inventory_kind='rental') and m.inventory_item_id=r);
 for b in select b.*,c.inventory_kind,coalesce(c.track_stock,c.inventory_kind='rental') as controlled,c.track_stock,c.price_cents,c.can_remove from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null loop
  if b.is_included and not b.default_selected then issues:=issues||jsonb_build_array(jsonb_build_object('code','INCLUDED_NOT_SELECTED','component_id',b.component_id));end if;
  if b.is_included and coalesce(b.price_override_cents,0)>0 then issues:=issues||jsonb_build_array(jsonb_build_object('code','INCLUDED_ADDITIONAL_PRICE','component_id',b.component_id));end if;
  if b.controlled then
   select coalesce(jsonb_agg(m.inventory_item_id::text order by m.inventory_item_id),'[]') into ids from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=b.component_id and m.archived_at is null and i.is_active and i.resource_kind='piece';
   if jsonb_array_length(ids)<b.quantity_used then issues:=issues||jsonb_build_array(jsonb_build_object('code',case when jsonb_array_length(ids)=0 then 'MISSING_INVENTORY_RESOURCE' else 'INSUFFICIENT_COMPONENT_STOCK' end,'component_id',b.component_id));else
    collapsed:=false;
    -- Explicit mutually incompatible removable options, sharing an identical
    -- physical pool, represent a single alternative demand. No implicit alias.
    if b.quantity_used=1 and not b.is_included and not b.is_required and b.can_customer_remove and b.can_remove then
     for alternative in select key,value from jsonb_each(pools) where value=ids and key ~ '^[a-f0-9-]{36}$' loop
      members:=coalesce(groups->alternative.key,jsonb_build_array(alternative.key));
      if not exists(select 1 from jsonb_array_elements_text(members) member join public.product_builder_components other on other.product_id=p_product and other.component_id=member::uuid join public.builder_components c on c.id=other.component_id where other.is_included or other.is_required or not other.can_customer_remove or not c.can_remove or not(other.component_id=any(b.incompatible_with) or b.component_id=any(other.incompatible_with)) or (other.default_selected and b.default_selected)) then
       groups:=groups||jsonb_build_object(alternative.key,members||jsonb_build_array(b.component_id));collapsed:=true;exit;
      end if;
     end loop;
    end if;
    if not collapsed then for demand in 1..b.quantity_used loop pools:=pools||jsonb_build_object(b.component_id::text||case when b.quantity_used=1 then '' else '_'||demand end,ids);end loop;end if;
   end if;
   if exists(select 1 from public.component_inventory_resources m join public.inventory_items i on i.id=m.inventory_item_id where m.component_id=b.component_id and m.archived_at is null and (not i.is_active or i.resource_kind<>'piece')) then issues:=issues||jsonb_build_array(jsonb_build_object('code','INVALID_INVENTORY_RESOURCE','component_id',b.component_id));end if;
  else
   if b.track_stock is null and exists(select 1 from public.component_inventory_resources where component_id=b.component_id and archived_at is null) then issues:=issues||jsonb_build_array(jsonb_build_object('code','NON_STOCK_RESOURCE','component_id',b.component_id));end if;
   if b.inventory_kind='visual' and (b.price_cents<>0 or coalesce(b.price_override_cents,0)<>0) then issues:=issues||jsonb_build_array(jsonb_build_object('code','VISUAL_PRICE_NOT_ZERO','component_id',b.component_id));end if;
  end if;
 end loop;
 -- Match physical alternatives, not their image/title. A pool with enough
 -- distinct units can be shared; an impossible double consumption is rejected.
 if not exists(select 1 from jsonb_array_elements(issues) j where j->>'code' in('MISSING_INVENTORY_RESOURCE','INSUFFICIENT_COMPONENT_STOCK')) and zaya_private.builder_match(pools,base) is null then issues:=issues||jsonb_build_array(jsonb_build_object('code','DUPLICATE_INVENTORY_RESOURCE'));end if;
 if cardinality(base)=0 and pools='{}' and not exists(select 1 from public.product_builder_components where product_id=p_product and archived_at is null) then issues:=issues||jsonb_build_array(jsonb_build_object('code','MISSING_INVENTORY_RESOURCE'));end if;
 return issues;
end $function$;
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
  draft zaya_private.builder_drafts%rowtype;layout jsonb;selected_price bigint;builder_state text;node record;pool record;version uuid;payload jsonb; stock_issues jsonb; prefix text;demand integer;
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
    where inventory_item_id=any(resources) and status='active' and expires_at<=zaya_private.checkout_clock();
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
      for node in select j as placement,b.quantity_used from jsonb_array_elements(layout) j join public.builder_components c on c.id=(j->>'component_id')::uuid join public.product_builder_components b on b.product_id=item_id and b.component_id=c.id and b.archived_at is null where coalesce(c.track_stock,c.inventory_kind='rental') loop
        select coalesce(jsonb_agg(m.inventory_item_id::text order by exists(select 1 from public.availability_holds h where h.inventory_item_id=m.inventory_item_id and h.session_reference=cart.id and h.status='active' and h.expires_at>zaya_private.checkout_clock()) desc,m.inventory_item_id),'[]'::jsonb) into payload from public.component_inventory_resources m where m.component_id=(node.placement->>'component_id')::uuid and m.archived_at is null and zaya_private.builder_free(m.inventory_item_id,cart.id,from_at,to_at);
        for demand in 1..node.quantity_used loop pools:=pools||jsonb_build_object(prefix||'_'||(node.placement->>'component_id')||case when node.quantity_used=1 then '' else '_'||demand end,payload);end loop;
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
    elsif p_event_date is null or not isfinite(p_event_date) or p_event_date<(zaya_private.checkout_clock() at time zone settings.business_timezone)::date
      or p_event_date>(zaya_private.checkout_clock() at time zone settings.business_timezone)::date+730 then status:='INVALID_DATE';
    elsif settings.pickup_day_offset is null then status:='PERIOD_NOT_CONFIGURED';
    elsif from_at<=zaya_private.checkout_clock() then status:='INVALID_DATE';
    elsif builder_state<>'AVAILABLE' then status:=builder_state;
    elsif global_conflict then status:='INSUFFICIENT_AVAILABILITY';
    elsif not coalesce(co_active,false) or (cardinality(item_resources)=0 and not(builds ? item_id::text)) then status:='UNAVAILABLE';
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
      select * into draft from zaya_private.builder_drafts where id=(pool.build->>'draft')::uuid;if draft.id is null then continue;end if;
      payload:=jsonb_build_object('schema_version',2,'official_composition',(select to_jsonb(l) from public.product_builder_layouts l where product_id=draft.product_id),'selection_changes',jsonb_build_object('selected_component_ids',(select jsonb_agg(j->'component_id') from jsonb_array_elements(draft.layout) j),'removed_component_ids',(select coalesce(jsonb_agg(j->'component_id'),'[]') from public.product_builder_layouts l cross join lateral jsonb_array_elements(l.layout) j where l.product_id=draft.product_id and (j->>'visible')::boolean and not exists(select 1 from jsonb_array_elements(draft.layout) selected where selected->>'component_id'=j->>'component_id'))),'scene_asset',coalesce((select coalesce(scene_path,case when width_cm=600 and height_cm=400 then '/images/builder-scene-v1.svg' else '/images/builder-scene-v2.svg' end) from public.product_builder_layouts where product_id=draft.product_id),'/images/builder-scene-v1.svg'),'base_price_cents',(select price_cents from public.products where id=draft.product_id),'product_id',draft.product_id,'product_name',(select name from public.products where id=draft.product_id),'event_date',p_event_date,'start_at',from_at,'end_at',to_at,'expires_at',deadline,'price_cents',pool.build->'price','layout',zaya_private.builder_layout(draft.product_id,draft.layout),'physical_units',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key like draft.id::text||'_%')||coalesce(pool.build->'mandatory','[]'::jsonb),'components',(select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'title',c.title,'image_path',c.image_path,'width_cm',c.width_cm,'height_cm',c.height_cm,'depth_cm',c.depth_cm,'component_type',c.component_type,'dimension_source',c.dimension_source,'inventory_kind',c.inventory_kind,'effective_width_cm',c.width_cm*(j->>'scale')::numeric,'effective_height_cm',c.height_cm*(j->>'scale')::numeric,'is_included',b.is_included,'is_required',b.is_required,'quantity_used',b.quantity_used,'physical_unit_ids',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key=draft.id::text||'_'||c.id::text or key like draft.id::text||'_'||c.id::text||'_%'),'physical_unit_id',coalesce(assignment->>(draft.id::text||'_'||c.id::text),assignment->>(draft.id::text||'_'||c.id::text||'_1')),'price_cents',zaya_private.builder_prices(draft.product_id)->c.id::text,'placement',j)),'[]') from jsonb_array_elements(zaya_private.builder_layout(draft.product_id,draft.layout)) j join public.builder_components c on c.id=(j->>'component_id')::uuid join public.product_builder_components b on b.component_id=c.id and b.product_id=draft.product_id and b.archived_at is null));
      insert into zaya_private.builder_snapshots(draft_id,revision,snapshot_hash,payload) values(draft.id,draft.revision,sha256(convert_to(payload::text,'UTF8')),payload) on conflict(draft_id,snapshot_hash) do nothing;
      update zaya_private.builder_drafts set snapshot=payload where id=draft.id;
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
  if exists(select 1 from public.product_builder_layouts where product_id=target and status='configured') then
   if jsonb_array_length(issue)>0 then raise exception using message=issue->0->>'code',errcode='22023';end if;
   if tg_table_name='product_builder_layouts' and not exists(select 1 from zaya_private.component_stock_events where transaction_id=txid_current() and actor_id=auth.uid()) then perform zaya_private.official_builder_selection(target,null);end if;
  end if;
 end loop;
 return null;
end $function$;
commit;
