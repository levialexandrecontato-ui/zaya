begin;
-- Existing physical dimensions are reused; no pixel dimensions enter pricing/stock.
alter table public.builder_components add column component_type text not null default 'custom' check(length(component_type) between 1 and 80),
 add column dimension_source text not null default 'manual' check(dimension_source in ('preset','manual')),
 add column depth_cm numeric check(depth_cm between 1 and 600),
 add column preferred_slot text not null default 'center' check(preferred_slot in ('back','left','right','center','front','table')),
 add column render_priority integer not null default 0 check(render_priority between 0 and 100000);
alter table public.product_builder_components add column can_customer_remove boolean not null default true,
 add column alternative_slot text check(alternative_slot in ('back','left','right','center','front','table')),
 add column incompatible_with uuid[] not null default '{}' check(cardinality(incompatible_with)<=29);
alter table zaya_private.builder_drafts add column official_version integer check(official_version>0);
create table public.product_builder_layouts (
 id uuid primary key default gen_random_uuid(),product_id uuid not null unique references public.products(id) on delete restrict,
 scene_path text, width_cm numeric not null default 300 check(width_cm between 100 and 1200),height_cm numeric not null default 240 check(height_cm between 100 and 800),
 version integer not null default 1 check(version>0), status text not null default 'draft' check(status in ('draft','configured')),
 layout jsonb not null default '[]' check(jsonb_typeof(layout)='array' and jsonb_array_length(layout)<=30),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(scene_path is null or scene_path ~ ('^product-scenes/'||product_id::text||'/[a-f0-9-]{36}[.]webp$'))
);
alter table public.product_builder_layouts enable row level security;
alter table public.product_builder_layouts force row level security;
revoke all on public.product_builder_layouts from public,anon,authenticated,service_role;
grant select on public.product_builder_layouts to anon;
grant select,insert,update on public.product_builder_layouts to authenticated;
create policy public_read on public.product_builder_layouts for select to anon using(status='configured' and exists(select 1 from public.products p where p.id=product_id));
create policy combined_read on public.product_builder_layouts for select to authenticated using((select zaya_private.is_admin()) or (status='configured' and exists(select 1 from public.products p where p.id=product_id)));
create policy admin_insert on public.product_builder_layouts for insert to authenticated with check((select zaya_private.is_admin()));
create policy admin_update on public.product_builder_layouts for update to authenticated using((select zaya_private.is_admin())) with check((select zaya_private.is_admin()));
create trigger protect_identity before update or delete on public.product_builder_layouts for each row execute function zaya_private.protect_identity();
create trigger prevent_truncate before truncate on public.product_builder_layouts for each statement execute function zaya_private.protect_identity();
create trigger touch_updated_at before update on public.product_builder_layouts for each row execute function zaya_private.touch_updated_at();
create trigger audit_changes after insert or update on public.product_builder_layouts for each row execute function zaya_private.record_audit();

create function zaya_private.guard_product_layout() returns trigger language plpgsql security invoker set search_path='' as $$
declare item jsonb; v jsonb; seen uuid[]:='{}'; target uuid;
begin
 if current_user in ('anon','authenticated') and not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if tg_op='UPDATE' and new.product_id<>old.product_id then raise exception 'Product immutable' using errcode='23514';end if;
 if tg_op='UPDATE' and new.version<>old.version+1 then raise exception 'Version must advance' using errcode='22023';end if;
 if not exists(select 1 from public.products where id=new.product_id and deleted_at is null) then raise exception 'Unknown product' using errcode='22023';end if;
 if new.scene_path is not null and (new.scene_path !~ ('^product-scenes/'||new.product_id::text||'/[a-f0-9-]{36}[.]webp$') or not exists(select 1 from storage.objects where bucket_id='zaya-product-images' and name=new.scene_path)) then raise exception 'Unknown scene' using errcode='22023';end if;
 for item in select value from jsonb_array_elements(new.layout) loop
  if jsonb_typeof(item)<>'object' or not(item ?& array['component_id','x','y','scale','rotation','z_index','visible','slot','layout_priority']) or exists(select 1 from jsonb_object_keys(item) k where k not in ('component_id','x','y','scale','rotation','z_index','visible','slot','layout_priority','variant')) then raise exception 'Invalid official layer' using errcode='22023';end if;
  target:=(item->>'component_id')::uuid;
  if target=any(seen) or not exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=new.product_id and b.component_id=target and b.archived_at is null and c.archived_at is null) then raise exception 'Unrelated component' using errcode='22023';end if;
  if ((item->>'x')::numeric between 0 and 1 and (item->>'y')::numeric between 0 and 1 and (item->>'scale')::numeric between .1 and 3 and (item->>'rotation')::numeric between -180 and 180 and (item->>'z_index')::integer between 0 and 99 and (item->>'layout_priority')::integer between 0 and 100000 and item->>'slot' in ('back','left','right','center','front','table') and jsonb_typeof(item->'visible')='boolean') is not true then raise exception 'Invalid official coordinates' using errcode='22023';end if;
  if new.status='configured' and not (item->>'visible')::boolean and exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=new.product_id and b.component_id=target and (b.is_required or not b.can_customer_remove or not c.can_remove)) then raise exception 'Mandatory item must be visible' using errcode='22023';end if;
  if item ? 'variant' then
   v:=item->'variant';
   if jsonb_typeof(v) is distinct from 'object' or not(v ?& array['when_with','x','y','scale','rotation','z_index','slot']) or exists(select 1 from jsonb_object_keys(v) k where k not in ('when_with','x','y','scale','rotation','z_index','slot')) then raise exception 'Invalid conditional layer' using errcode='22023';end if;
   if ((v->>'when_with')::uuid<>target and exists(select 1 from public.product_builder_components where product_id=new.product_id and component_id=(v->>'when_with')::uuid and archived_at is null) and (v->>'x')::numeric between 0 and 1 and (v->>'y')::numeric between 0 and 1 and (v->>'scale')::numeric between .1 and 3 and (v->>'rotation')::numeric between -180 and 180 and (v->>'z_index')::integer between 0 and 99 and v->>'slot' in ('back','left','right','center','front','table')) is not true then raise exception 'Unrelated or invalid conditional layer' using errcode='22023';end if;
  end if;
  seen:=array_append(seen,target);
 end loop;
 if new.status='configured' and (cardinality(seen)=0 or exists(select 1 from public.product_builder_components where product_id=new.product_id and archived_at is null and not(component_id=any(seen)))) then raise exception 'Incomplete composition' using errcode='22023';end if;
 return new;
end $$;
revoke all on function zaya_private.guard_product_layout() from public,anon,authenticated,service_role;
grant execute on function zaya_private.guard_product_layout() to authenticated;
create trigger layout_guard before insert or update on public.product_builder_layouts for each row execute function zaya_private.guard_product_layout();

create function zaya_private.guard_builder_conflicts() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.product_builder_components b cross join lateral unnest(b.incompatible_with) target where b.id=new.id and (target is null or target=b.component_id or not exists(select 1 from public.product_builder_components other where other.product_id=b.product_id and other.component_id=target))) then raise exception 'Unrelated conflict' using errcode='22023';end if;
 return null;
end $$;
revoke all on function zaya_private.guard_builder_conflicts() from public,anon,authenticated,service_role;
grant execute on function zaya_private.guard_builder_conflicts() to authenticated;
create constraint trigger binding_conflicts after insert or update on public.product_builder_components deferrable initially deferred for each row execute function zaya_private.guard_builder_conflicts();

-- Import existing relationships without modifying customer drafts or historical snapshots.
insert into public.product_builder_layouts(product_id,width_cm,height_cm,status,layout)
select b.product_id,600,400,'configured',jsonb_agg(jsonb_build_object('component_id',c.id,'x',c.default_x,'y',c.default_y,'scale',c.default_scale,'rotation',c.default_rotation,'z_index',c.default_z_index,'visible',b.default_selected or b.is_required or not c.can_remove,'slot','center','layout_priority',b.sort_order) order by b.sort_order,c.id)
from public.product_builder_components b join public.builder_components c on c.id=b.component_id join public.products p on p.id=b.product_id where b.archived_at is null and c.archived_at is null and p.deleted_at is null group by b.product_id;

create function public.admin_product_demo(p_product uuid,p_document jsonb,p_revision integer default 0) returns jsonb language plpgsql security invoker set search_path='' as $$
declare existing public.product_builder_layouts%rowtype;next_row public.product_builder_layouts%rowtype;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 perform 1 from public.products where id=p_product and deleted_at is null for update;if not found then raise exception 'Unknown product' using errcode='22023';end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('scene_path','width_cm','height_cm','status','layout')) then raise exception 'Invalid demo' using errcode='22023';end if;
 select * into existing from public.product_builder_layouts where product_id=p_product for update;
 if p_revision is distinct from coalesce(existing.version,0) then return jsonb_build_object('status','CONFLICT');end if;
 select * into next_row from jsonb_populate_record(existing,p_document);
 insert into public.product_builder_layouts(product_id,scene_path,width_cm,height_cm,status,layout,version)
 values(p_product,next_row.scene_path,coalesce(next_row.width_cm,300),coalesce(next_row.height_cm,240),coalesce(next_row.status,'draft'),coalesce(next_row.layout,'[]'),coalesce(existing.version,0)+1)
 on conflict(product_id) do update set scene_path=excluded.scene_path,width_cm=excluded.width_cm,height_cm=excluded.height_cm,status=excluded.status,layout=excluded.layout,version=excluded.version returning * into next_row;
 return jsonb_build_object('status','SAVED','configuration',to_jsonb(next_row));
end $$;
revoke all on function public.admin_product_demo(uuid,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function public.admin_product_demo(uuid,jsonb,integer) to authenticated;

create function zaya_private.official_builder_selection(p_product uuid,p_selection jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare config public.product_builder_layouts%rowtype; item jsonb;binding public.product_builder_components%rowtype;c public.builder_components%rowtype;seen uuid[]:='{}';target uuid;official jsonb;selected_ids uuid[];clean jsonb:='[]';
begin
 select * into strict config from public.product_builder_layouts where product_id=p_product and status='configured';
 if p_selection is null then select coalesce(jsonb_agg(j),'[]') into p_selection from jsonb_array_elements(config.layout) j join public.product_builder_components b on b.product_id=p_product and b.component_id=(j->>'component_id')::uuid join public.builder_components c on c.id=b.component_id where b.archived_at is null and ((j->>'visible')::boolean or b.is_required or not b.can_customer_remove or not c.can_remove);end if;
 if jsonb_typeof(p_selection)<>'array' or jsonb_array_length(p_selection)>30 then raise exception 'Invalid selection' using errcode='22023';end if;
 selected_ids:=array(select (j->>'component_id')::uuid from jsonb_array_elements(p_selection) j);
 for item in select value from jsonb_array_elements(p_selection) loop
  target:=(item->>'component_id')::uuid;
  select * into binding from public.product_builder_components where product_id=p_product and component_id=target and archived_at is null;
  select * into c from public.builder_components where id=target and is_active and available_in_builder and archived_at is null and image_path is not null;
  select j into official from jsonb_array_elements(config.layout) j where j->>'component_id'=target::text;
  if target=any(seen) or binding.id is null or c.id is null or official is null then raise exception 'Inactive/unrelated selection' using errcode='22023';end if;
  if official ? 'variant' and (official->'variant'->>'when_with')::uuid=any(selected_ids) then official:=official||((official->'variant')-'when_with');end if;
  clean:=clean||jsonb_build_array(official-'visible'-'slot'-'layout_priority'-'variant');seen:=array_append(seen,target);
 end loop;
 if exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and (b.is_required or not b.can_customer_remove or not c.can_remove) and not(c.id=any(seen))) or exists(select 1 from public.product_builder_components b where b.product_id=p_product and b.archived_at is null and b.component_id=any(seen) and b.incompatible_with && seen) then raise exception 'Required/incompatible selection' using errcode='22023';end if;
 return clean;
end $$;
revoke all on function zaya_private.official_builder_selection(uuid,jsonb) from public,anon,authenticated,service_role;

create function zaya_private.builder_selection(p_key text,p_token text,p_product uuid,p_action text,p_document jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb;selection jsonb;config public.product_builder_layouts%rowtype;
begin
 perform zaya_private.builder_owner(p_key,p_token);
 if p_document is null or jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('component_ids','revision','event_date')) then raise exception 'IDs only' using errcode='22023';end if;
 perform 1 from public.products where id=p_product for share;
 select * into config from public.product_builder_layouts where product_id=p_product and status='configured' for share;if config.id is null then return jsonb_build_object('status','PRODUCT_INACTIVE');end if;
 if p_action='save' then
  if jsonb_typeof(p_document->'component_ids') is distinct from 'array' or jsonb_array_length(p_document->'component_ids')>30 then raise exception 'Invalid IDs' using errcode='22023';end if;
  select coalesce(jsonb_agg(jsonb_build_object('component_id',id)),'[]') into selection from jsonb_array_elements_text(p_document->'component_ids') id;
 end if;
 result:=zaya_private.builder_draft(p_key,p_token,p_product,p_action,jsonb_build_object('revision',p_document->'revision','event_date',p_document->'event_date','layout',selection));
 if result->>'status'='SAVED' then
  update zaya_private.builder_drafts set official_version=config.version where id=(result->>'id')::uuid;
  -- Preserve existing selections/removed or inactive items, but never expose historical free-editor positions as current authority.
  result:=jsonb_set(result,'{layout}',coalesce((select jsonb_agg(coalesce((select (case when o ? 'variant' and exists(select 1 from jsonb_array_elements(result->'layout') companion where companion->>'component_id'=o->'variant'->>'when_with') then o||((o->'variant')-'when_with') else o end)-'visible'-'slot'-'layout_priority'-'variant' from jsonb_array_elements(config.layout) o where o->>'component_id'=j->>'component_id'),j)) from jsonb_array_elements(result->'layout') j),'[]'));
  result:=result||jsonb_build_object('composition_version',config.version);
 end if;
 return result;
end $$;
create function public.builder_selection(p_key text,p_token text,p_product uuid,p_action text,p_document jsonb default '{}') returns jsonb language sql volatile security invoker set search_path='' as $$select zaya_private.builder_selection(p_key,p_token,p_product,p_action,p_document);$$;
revoke all on function zaya_private.builder_selection(text,text,uuid,text,jsonb),public.builder_selection(text,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function zaya_private.builder_selection(text,text,uuid,text,jsonb),public.builder_selection(text,text,uuid,text,jsonb) to anon;
create or replace function public.builder_ready(p_product uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select zaya_private.builder_ready(p_product) and exists(select 1 from public.product_builder_layouts l where l.product_id=p_product and l.status='configured'
 and not exists(select 1 from public.product_builder_components b where b.product_id=p_product and b.archived_at is null and not exists(select 1 from jsonb_array_elements(l.layout) j where j->>'component_id'=b.component_id::text))
 and not exists(select 1 from jsonb_array_elements(l.layout) j left join public.product_builder_components b on b.product_id=p_product and b.component_id=(j->>'component_id')::uuid and b.archived_at is null left join public.builder_components c on c.id=b.component_id
 where b.id is not null and (((j->>'visible')::boolean and c.id is null) or (not (j->>'visible')::boolean and (b.is_required or not b.can_customer_remove or not c.can_remove)))));
$$;

create or replace function public.admin_builder_component(p_document jsonb,p_resources uuid[],p_id uuid default null) returns uuid
language plpgsql security invoker set search_path='' as $$
declare target uuid:=coalesce(p_id,gen_random_uuid());existing public.builder_components%rowtype; next_row public.builder_components%rowtype;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_id is not null then select * into strict existing from public.builder_components where id=p_id and archived_at is null for update;end if;
 if jsonb_typeof(p_document)<>'object' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('title','category','description','price_cents','width_cm','height_cm','default_x','default_y','default_scale','min_scale','max_scale','default_rotation','default_z_index','can_move','can_resize','can_remove','can_change_layer','available_in_builder','is_active','sort_order','component_type','dimension_source','depth_cm','preferred_slot','render_priority')) then raise exception 'Invalid document' using errcode='22023';end if;
 if p_resources is null or cardinality(p_resources)>100 or exists(select 1 from unnest(p_resources) r where not exists(select 1 from public.inventory_items where id=r)) then raise exception 'Invalid physical resources' using errcode='22023';end if;
 select * into next_row from jsonb_populate_record(existing,p_document);
 if p_id is null then
  insert into public.builder_components(id,title,category,description,price_cents,width_cm,height_cm,default_x,default_y,default_scale,min_scale,max_scale,default_rotation,default_z_index,can_move,can_resize,can_remove,can_change_layer,available_in_builder,is_active,sort_order,component_type,dimension_source,depth_cm,preferred_slot,render_priority)
  values(target,next_row.title,next_row.category,next_row.description,coalesce(next_row.price_cents,0),coalesce(next_row.width_cm,120),coalesce(next_row.height_cm,180),coalesce(next_row.default_x,.5),coalesce(next_row.default_y,.5),coalesce(next_row.default_scale,1),coalesce(next_row.min_scale,.5),coalesce(next_row.max_scale,1.5),coalesce(next_row.default_rotation,0),coalesce(next_row.default_z_index,zaya_private.builder_layer(next_row.category)),coalesce(next_row.can_move,true),coalesce(next_row.can_resize,true),coalesce(next_row.can_remove,true),coalesce(next_row.can_change_layer,true),coalesce(next_row.available_in_builder,false),coalesce(next_row.is_active,false),coalesce(next_row.sort_order,0),coalesce(next_row.component_type,'custom'),coalesce(next_row.dimension_source,'manual'),next_row.depth_cm,coalesce(next_row.preferred_slot,'center'),coalesce(next_row.render_priority,0));
 else
  update public.builder_components set title=next_row.title,category=next_row.category,description=next_row.description,price_cents=next_row.price_cents,width_cm=next_row.width_cm,height_cm=next_row.height_cm,default_x=next_row.default_x,default_y=next_row.default_y,default_scale=next_row.default_scale,min_scale=next_row.min_scale,max_scale=next_row.max_scale,default_rotation=next_row.default_rotation,default_z_index=next_row.default_z_index,can_move=next_row.can_move,can_resize=next_row.can_resize,can_remove=next_row.can_remove,can_change_layer=next_row.can_change_layer,available_in_builder=next_row.available_in_builder,is_active=next_row.is_active,sort_order=next_row.sort_order,component_type=next_row.component_type,dimension_source=next_row.dimension_source,depth_cm=next_row.depth_cm,preferred_slot=next_row.preferred_slot,render_priority=next_row.render_priority where id=target;
 end if;
 if (next_row.is_active and next_row.available_in_builder) and cardinality(p_resources)=0 then raise exception 'Stock pool required' using errcode='22023';end if;
 update public.component_inventory_resources set archived_at=now() where component_id=target and archived_at is null and not(inventory_item_id=any(p_resources));
 insert into public.component_inventory_resources(component_id,inventory_item_id) select target,r from (select distinct unnest(p_resources) r) q on conflict(component_id,inventory_item_id) do update set archived_at=null;
 return target;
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
end $$;

create or replace function zaya_private.builder_layout(p_product uuid,p_layout jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare row_item jsonb; c public.builder_components%rowtype;binding public.product_builder_components%rowtype;seen uuid[]:=array[]::uuid[];clean jsonb:='[]'::jsonb;component uuid; x numeric;y numeric;s numeric;r numeric;z integer;
begin
 if exists(select 1 from public.product_builder_layouts where product_id=p_product) then
 if not exists(select 1 from public.product_builder_layouts where product_id=p_product and status='configured') then raise exception 'Demo not published' using errcode='22023';end if;
 return zaya_private.official_builder_selection(p_product,p_layout);end if;
 if p_layout is null then
  select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'x',c.default_x,'y',c.default_y,'scale',c.default_scale,'rotation',c.default_rotation,'z_index',c.default_z_index) order by b.sort_order,c.id),'[]'::jsonb) into p_layout from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and (b.default_selected or b.is_required or not c.can_remove) and c.is_active and c.available_in_builder and c.archived_at is null;
 end if;
 if jsonb_typeof(p_layout)<>'array' or jsonb_array_length(p_layout)>30 then raise exception 'Invalid composition' using errcode='22023';end if;
 for row_item in select value from jsonb_array_elements(p_layout) loop
  if jsonb_typeof(row_item)<>'object' or exists(select 1 from jsonb_object_keys(row_item) k where k not in ('component_id','x','y','scale','rotation','z_index')) then raise exception 'Invalid coordinates' using errcode='22023';end if;
  component:=(row_item->>'component_id')::uuid;
  select * into c from public.builder_components where id=component;
  select * into binding from public.product_builder_components where product_id=p_product and component_id=component and archived_at is null;
  if c.id is null or binding.id is null or not c.is_active or not c.available_in_builder or c.archived_at is not null or c.image_path is null or component=any(seen) then raise exception 'Component inactive or unrelated' using errcode='22023';end if;
  x:=(row_item->>'x')::numeric;y:=(row_item->>'y')::numeric;s:=(row_item->>'scale')::numeric;r:=(row_item->>'rotation')::numeric;z:=(row_item->>'z_index')::integer;
  if x is null or y is null or s is null or r is null or z is null or x not between 0 and 1 or y not between 0 and 1 or s not between c.min_scale and c.max_scale or r<>c.default_rotation or z not between zaya_private.builder_layer(c.category) and zaya_private.builder_layer(c.category)+9 or (not c.can_move and (x<>c.default_x or y<>c.default_y)) or (not c.can_resize and s<>c.default_scale) or (not c.can_change_layer and z<>c.default_z_index) then raise exception 'Coordinates outside component rules' using errcode='22023';end if;
  clean:=clean||jsonb_build_array(jsonb_build_object('component_id',component,'x',round(x,5),'y',round(y,5),'scale',round(s,5),'rotation',r,'z_index',z));seen:=array_append(seen,component);
 end loop;
 if exists(select 1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=p_product and b.archived_at is null and (b.is_required or not c.can_remove) and not(c.id=any(seen))) then raise exception 'Required component missing' using errcode='22023';end if;
 return clean;
end $$;

create or replace function zaya_private.commerce_cart(p_gateway_key text,p_cart_token text,p_items jsonb,p_event_date date,p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype; settings public.booking_settings%rowtype;
  from_at timestamptz; to_at timestamptz; row_item jsonb; item_id uuid; qty integer;
  selected_product public.products%rowtype; c_active boolean; co_active boolean; resources uuid[]:=array[]::uuid[]; item_resources uuid[];
  result jsonb:='[]'::jsonb; new_prices jsonb:='{}'::jsonb; status text; valid boolean:=true;
  amount bigint:=0; attempt uuid; held_count integer; deadline timestamptz;
  draft zaya_private.builder_drafts%rowtype;layout jsonb;selected_price bigint;builder_state text;node record;pool record;version uuid;payload jsonb;
  builds jsonb:='{}';pools jsonb:='{}';assignment jsonb;reserved uuid[]:=array[]::uuid[];mandatory uuid[];all_reserved uuid[]:=array[]::uuid[];global_conflict boolean:=false;
begin
  if not exists(select 1 from jsonb_array_elements(p_items) j where j ? 'builder_draft_id') then return zaya_private.commerce_cart_base(p_gateway_key,p_cart_token,p_items,p_event_date,p_action);end if;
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
  resources:=resources||coalesce((select array_agg(distinct r.inventory_item_id) from public.component_inventory_resources r join public.product_builder_components b on b.component_id=r.component_id and b.archived_at is null where r.archived_at is null and b.product_id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j where j ? 'builder_draft_id')),array[]::uuid[]);
  perform 1 from public.inventory_items where id=any(resources) or id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
  -- Expire on the same locks used to allocate; never update the original period or extend expiry.
  update public.availability_holds set status='expired',expired_at=clock_timestamp()
    where inventory_item_id=any(resources) and status='active' and expires_at<=now();
  -- Build candidate pools only after acquiring every possible unit lock.
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid;
    select coalesce(array_agg(ci.inventory_item_id),array[]::uuid[]) into mandatory from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null where p.id=item_id;
    if row_item ? 'builder_draft_id' then
      select * into draft from zaya_private.builder_drafts where id=(row_item->>'builder_draft_id')::uuid and cart_id=cart.id and product_id=item_id;
      if draft.id is null then raise exception 'Draft ownership denied' using errcode='42501';end if;
      builder_state:='AVAILABLE';layout:=draft.layout;
      begin if draft.official_version is not null and draft.official_version is distinct from (select version from public.product_builder_layouts where product_id=item_id and status='configured') then raise exception 'Official demo changed' using errcode='22023';end if;layout:=zaya_private.builder_layout(item_id,layout);exception when invalid_parameter_value then builder_state:='COMPONENT_INACTIVE';end;
      select coalesce(array_agg(r),array[]::uuid[]) into mandatory from unnest(mandatory) r where not exists(select 1 from public.product_builder_components b join public.component_inventory_resources m on m.component_id=b.component_id and m.archived_at is null where b.product_id=item_id and b.is_included and b.archived_at is null and m.inventory_item_id=r);
      for node in select value as placement from jsonb_array_elements(layout) loop
        select coalesce(jsonb_agg(m.inventory_item_id::text order by exists(select 1 from public.availability_holds h where h.inventory_item_id=m.inventory_item_id and h.session_reference=cart.id and h.status='active' and h.expires_at>now()) desc,m.inventory_item_id),'[]'::jsonb) into payload from public.component_inventory_resources m where m.component_id=(node.placement->>'component_id')::uuid and m.archived_at is null and zaya_private.builder_free(m.inventory_item_id,cart.id,from_at,to_at);
        pools:=pools||jsonb_build_object(draft.id::text||'_'||(node.placement->>'component_id'),payload);
      end loop;
      builds:=builds||jsonb_build_object(item_id::text,jsonb_build_object('draft',draft.id,'mandatory',to_jsonb(mandatory),'price',zaya_private.builder_total(zaya_private.builder_prices(item_id),layout),'status',builder_state));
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
    if row_item ? 'builder_draft_id' then
      select * into draft from zaya_private.builder_drafts where id=(row_item->>'builder_draft_id')::uuid and cart_id=cart.id and product_id=item_id;
      selected_price:=(builds->item_id::text->>'price')::bigint;builder_state:=builds->item_id::text->>'status';
      select coalesce(array_agg(value::uuid),array[]::uuid[]) into item_resources from jsonb_array_elements_text(builds->item_id::text->'mandatory');
      item_resources:=item_resources||coalesce((select array_agg(value::uuid) from jsonb_each_text(assignment) where key like draft.id::text||'_%'),array[]::uuid[]);
      if assignment is null then builder_state:='COMPONENT_UNAVAILABLE';end if;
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
      select * into draft from zaya_private.builder_drafts where id=(pool.build->>'draft')::uuid;
      payload:=jsonb_build_object('schema_version',2,'official_composition',(select to_jsonb(l) from public.product_builder_layouts l where product_id=draft.product_id),'selection_changes',jsonb_build_object('selected_component_ids',(select jsonb_agg(j->'component_id') from jsonb_array_elements(draft.layout) j),'removed_component_ids',(select coalesce(jsonb_agg(j->'component_id'),'[]') from public.product_builder_layouts l cross join lateral jsonb_array_elements(l.layout) j where l.product_id=draft.product_id and (j->>'visible')::boolean and not exists(select 1 from jsonb_array_elements(draft.layout) selected where selected->>'component_id'=j->>'component_id'))),'scene_asset',coalesce((select coalesce(scene_path,case when width_cm=600 and height_cm=400 then '/images/builder-scene-v1.svg' else '/images/builder-scene-v2.svg' end) from public.product_builder_layouts where product_id=draft.product_id),'/images/builder-scene-v1.svg'),'base_price_cents',(select price_cents from public.products where id=draft.product_id),'product_id',draft.product_id,'product_name',(select name from public.products where id=draft.product_id),'event_date',p_event_date,'start_at',from_at,'end_at',to_at,'expires_at',deadline,'price_cents',pool.build->'price','layout',zaya_private.builder_layout(draft.product_id,draft.layout),'physical_units',(select coalesce(jsonb_agg(value),'[]') from jsonb_each_text(assignment) where key like draft.id::text||'_%')||coalesce(pool.build->'mandatory','[]'::jsonb),'components',(select coalesce(jsonb_agg(jsonb_build_object('component_id',c.id,'title',c.title,'image_path',c.image_path,'width_cm',c.width_cm,'height_cm',c.height_cm,'depth_cm',c.depth_cm,'component_type',c.component_type,'dimension_source',c.dimension_source,'effective_width_cm',c.width_cm*(j->>'scale')::numeric,'effective_height_cm',c.height_cm*(j->>'scale')::numeric,'is_included',b.is_included,'is_required',b.is_required,'physical_unit_id',assignment->>(draft.id::text||'_'||c.id::text),'price_cents',zaya_private.builder_prices(draft.product_id)->c.id::text,'placement',j)),'[]') from jsonb_array_elements(zaya_private.builder_layout(draft.product_id,draft.layout)) j join public.builder_components c on c.id=(j->>'component_id')::uuid join public.product_builder_components b on b.component_id=c.id and b.product_id=draft.product_id and b.archived_at is null));
      insert into zaya_private.builder_snapshots(draft_id,revision,snapshot_hash,payload) values(draft.id,draft.revision,sha256(convert_to(payload::text,'UTF8')),payload) on conflict(draft_id,snapshot_hash) do nothing;
      update zaya_private.builder_drafts set snapshot=payload where id=draft.id;
    end loop;
  end if;
  return jsonb_build_object('status',case when not valid then 'NEEDS_REVIEW' when jsonb_array_length(p_items)=0 then 'EMPTY' when deadline is not null then 'HELD' else 'AVAILABLE' end,
    'items',result,'total_cents',amount,'deposit_percentage',settings.deposit_percentage,
    'deposit_cents',(amount*settings.deposit_percentage+50)/100,'balance_cents',amount-(amount*settings.deposit_percentage+50)/100,
    'start_at',from_at,'end_at',to_at,'expires_at',deadline);
end $$;
commit;
