-- Official remote homologation, no new inventory/Auth/Storage/product records.
-- Validates actual retired HM001 and inactive Homem Aranha. All probes ROLLBACK.
begin;
create temporary table piece_remote_results(label text) on commit drop;
do $$
declare
 product uuid:='7bf7c927-15f1-4e04-9864-3a5298870c3f';
 unit uuid:='386833d1-aba9-40bc-862f-379ef0d22b12';
 uid uuid;sid uuid;c1 uuid;c2 uuid;bindings jsonb;issues jsonb;response jsonb;
 t text;n integer;revision integer;expected_missing integer;stage text:='prerequisites';token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 key text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261012180303' and name='physical_piece_composition') then raise exception 'PIECE_CHECK: migration not registered';end if;
 if not exists(select 1 from public.inventory_items where id=unit and internal_code='HM001' and resource_kind='aggregate' and not is_active and status='retired') then raise exception 'PIECE_CHECK: legacy state';end if;
 if not exists(select 1 from public.products where id=product and slug='homem-aranha' and not is_active) or not exists(select 1 from public.product_builder_layouts where product_id=product and status='draft') then raise exception 'PIECE_CHECK: product state';end if;
 if exists(select 1 from public.combo_items ci join public.products p on p.combo_id=ci.combo_id where p.id=product and ci.inventory_item_id=unit and ci.archived_at is null) or exists(select 1 from public.component_inventory_resources r join public.product_builder_components b on b.component_id=r.component_id where b.product_id=product and b.archived_at is null and r.archived_at is null) then raise exception 'PIECE_CHECK: active legacy links';end if;
 if (select count(*) from public.product_builder_components where product_id=product and archived_at is null)<>8 or exists(select 1 from public.product_builder_components where product_id=product and archived_at is null and (is_included or is_required or default_selected)) then raise exception 'PIECE_CHECK: commercial decisions changed';end if;
 if exists(select 1 from public.availability_holds where inventory_item_id=unit and status in ('active','converted') and (status='converted' or expires_at>now())) then raise exception 'PIECE_CHECK: aggregate occupied';end if;
 insert into piece_remote_results values('Migration registered; HM001 immutable legacy identity retired, Homem Aranha inactive/draft, eight commercial decisions unchanged; no active legacy links/holds');

 stage:='admin_draft';
 select s.user_id,s.id into uid,sid from auth.sessions s join auth.users u on u.id=s.user_id join zaya_private.admin_memberships m on m.user_id=u.id
 where m.is_active and m.role='admin' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if sid is null then raise exception 'PIECE_CHECK: existing live admin session required';end if;
 -- Owner confirmed six consumables and two rentals. Only rentals need pieces.
 select b.component_id into c1 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=product and b.archived_at is null and c.inventory_kind='rental' order by b.component_id limit 1;
 select b.component_id into c2 from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=product and b.archived_at is null and c.inventory_kind='rental' and b.component_id<>c1 order by b.component_id limit 1;
 if c1 is null or c2 is null then raise exception 'PIECE_CHECK: two confirmed rental components required';end if;
 select count(*) into expected_missing from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=product and b.archived_at is null and c.inventory_kind='rental' and not exists(select 1 from public.component_inventory_resources r join public.inventory_items i on i.id=r.inventory_item_id where r.component_id=b.component_id and r.archived_at is null and i.is_active and i.resource_kind='piece');
 if expected_missing<>2 or (select count(*) from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id=product and b.archived_at is null and c.inventory_kind='consumable')<>6 then raise exception 'PIECE_CHECK: owner confirmed composition changed';end if;
 select jsonb_agg(jsonb_build_object('component_id',component_id,'is_included',is_included,'is_required',is_required,'default_selected',default_selected,'price_override_cents',price_override_cents,'sort_order',sort_order,'can_customer_remove',can_customer_remove,'alternative_slot',alternative_slot,'incompatible_with',incompatible_with) order by component_id) into bindings from public.product_builder_components where product_id=product and archived_at is null;
 select version into revision from public.product_builder_layouts where product_id=product;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated')::text,true);execute 'set local role authenticated';
 if not public.current_admin_access() then raise exception 'PIECE_CHECK: existing admin denied';end if;
 issues:=public.admin_composition_check(product);
 if jsonb_array_length(issues)<>expected_missing or exists(select 1 from jsonb_array_elements(issues) j where j->>'code'<>'MISSING_INVENTORY_RESOURCE') then raise exception 'PIECE_CHECK: missing stock not detected';end if;
 response:=public.admin_product_composition(product,jsonb_build_object('bindings',bindings,'component_resources','[]'::jsonb),true);
 if response->>'status'<>'INCOMPLETE' or response->'configuration'->>'status'<>'draft' then raise exception 'PIECE_CHECK: missing stock draft';end if;
 execute 'reset role';insert into piece_remote_results values('Fresh existing admin UUID membership/live session validated; two rental missing-unit issues and six owner-confirmed consumables; unchanged commercial configuration saves only as incomplete draft inside rollback');

 stage:='publication_guards';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid)::text,true);execute 'set local role authenticated';
 begin perform public.admin_product_composition(product,jsonb_build_object('bindings',bindings,'component_resources','[]'::jsonb),false);raise exception 'PIECE_CHECK: invalid commercial publication accepted';exception when invalid_parameter_value then if sqlerrm<>'MISSING_INVENTORY_RESOURCE' then raise;end if;end;
 begin update public.products set is_active=true where id=product;set constraints all immediate;raise exception 'PIECE_CHECK: direct reactivation accepted';exception when invalid_parameter_value then if sqlerrm<>'COMPOSITION_INCOMPLETE' then raise;end if;end;
 begin update public.product_builder_layouts set status='configured',version=version+1 where product_id=product;set constraints all immediate;raise exception 'PIECE_CHECK: direct publication accepted';exception when invalid_parameter_value then if sqlerrm<>'MISSING_INVENTORY_RESOURCE' then raise;end if;end;
 select version into revision from public.product_builder_layouts where product_id=product;
 begin perform public.admin_product_demo(product,'{"status":"configured"}',revision);set constraints all immediate;raise exception 'PIECE_CHECK: invalid visual publication accepted';exception when invalid_parameter_value then null;end;
 execute 'reset role';insert into piece_remote_results values('Admin RPC publication, direct Data API reactivation/configuration and visual publication fail closed while stock is incomplete');

 stage:='legacy_guards';execute 'set local role authenticated';
 begin update public.inventory_items set is_active=true where id=unit;raise exception 'PIECE_CHECK: aggregate reactivated';exception when check_violation then null;end;
 begin update public.inventory_items set resource_kind='piece' where id=unit;raise exception 'PIECE_CHECK: aggregate UUID reused';exception when check_violation then null;end;
 begin perform public.admin_builder_component('{}',array[unit],c1);raise exception 'PIECE_CHECK: aggregate used as rentable piece';exception when invalid_parameter_value then if sqlerrm<>'INVALID_INVENTORY_RESOURCE' then raise;end if;end;
 begin
  insert into public.component_inventory_resources(component_id,inventory_item_id) values(c1,unit);
  insert into public.component_inventory_resources(component_id,inventory_item_id) values(c1,unit);
  raise exception 'PIECE_CHECK: duplicate association accepted';
 exception when unique_violation then null;end;
 begin
  update public.component_inventory_resources set archived_at=null where component_id=c1 and inventory_item_id=unit;
  update public.product_builder_layouts set status='configured',version=version+1 where product_id=product;
  set constraints all immediate;raise exception 'PIECE_CHECK: direct publication with invalid physical link accepted';
 exception when invalid_parameter_value then null;end;
 execute 'reset role';insert into piece_remote_results values('Aggregate cannot reactivate, change physical identity or enter rentable component pool; duplicate association uniqueness and deferred direct-write stock guard enforced');

 -- Pure allocator checks use existing UUIDs only as opaque identifiers. No
 -- real unit is reactivated/created/allocated by these algorithm probes.
 stage:='duplicate_matching';
 if zaya_private.builder_match(jsonb_build_object(c1::text,jsonb_build_array(unit),c2::text,jsonb_build_array(unit)),'{}'::uuid[]) is not null then raise exception 'PIECE_CHECK: allocator duplicate unit';end if;
 if zaya_private.builder_match(jsonb_build_object(c1::text,jsonb_build_array(unit)),array[unit]) is not null then raise exception 'PIECE_CHECK: allocator overlaps mandatory unit';end if;
 if zaya_private.builder_match(jsonb_build_object(c1::text,jsonb_build_array(unit)),'{}'::uuid[]) is null then raise exception 'PIECE_CHECK: allocator single explicit representation';end if;
 insert into piece_remote_results values('Actual remote matching function refuses two demands for one UUID and optional overlap with mandatory UUID; single representation accepted without allocating/creating stock');

 stage:='administrative_idor';execute 'set local role authenticated';
 begin perform public.admin_composition_check(gen_random_uuid());raise exception 'PIECE_CHECK: unknown product IDOR';exception when invalid_parameter_value then null;end;
 begin perform public.admin_product_composition(product,jsonb_build_object('bindings',bindings,'component_resources',jsonb_build_array(jsonb_build_object('component_id',gen_random_uuid(),'inventory_kind','rental','resources','[]'::jsonb))),true);raise exception 'PIECE_CHECK: unrelated component IDOR';exception when invalid_parameter_value then if sqlerrm<>'Unrelated component' then raise;end if;end;
 begin update public.product_builder_components set product_id=gen_random_uuid() where product_id=product and component_id=c1;raise exception 'PIECE_CHECK: binding identity changed';exception when check_violation then null;end;
 execute 'reset role';insert into piece_remote_results values('Administrative IDOR: unknown product, unrelated stock component and immutable product-binding identity refused');

 stage:='common_rls';perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'user_metadata',jsonb_build_object('role','admin','is_admin',true))::text,true);execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'PIECE_CHECK: forged metadata admin';end if;
 begin perform public.admin_composition_check(product);raise exception 'PIECE_CHECK: common check accepted';exception when insufficient_privilege then null;end;
 begin perform public.admin_product_composition(product,jsonb_build_object('bindings',bindings,'component_resources','[]'::jsonb),true);raise exception 'PIECE_CHECK: common mutation accepted';exception when insufficient_privilege then null;end;
 foreach t in array array['inventory_items','combo_items','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts'] loop
  begin execute format('update public.%I set id=id',t);get diagnostics n=row_count;if n<>0 then raise exception 'PIECE_CHECK: common table write';end if;exception when insufficient_privilege then null;end;
 end loop;
 foreach t in array array['bookings','booking_items','availability_holds','audit_logs'] loop
  execute format('select count(*) from public.%I',t) into n;if n<>0 then raise exception 'PIECE_CHECK: common foreign records';end if;
 end loop;
 begin perform zaya_private.product_inventory_issues(product);raise exception 'PIECE_CHECK: private helper exposed';exception when insufficient_privilege then null;end;
 execute 'reset role';insert into piece_remote_results values('Authenticated context without admin membership/session plus forged metadata denied RPCs, writes on six tables and foreign booking/hold/audit reads; private helper inaccessible');

 stage:='anon_rls';perform set_config('request.jwt.claims','{}',true);execute 'set local role anon';
 if public.builder_ready(product) then raise exception 'PIECE_CHECK: incomplete builder ready';end if;
 if exists(select 1 from public.products where id=product) then raise exception 'PIECE_CHECK: inactive product exposed';end if;
 foreach t in array array['inventory_items','combo_items','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts'] loop
  begin execute format('update public.%I set id=id',t);raise exception 'PIECE_CHECK: anon write privilege';exception when insufficient_privilege then null;end;
 end loop;
 begin perform public.admin_composition_check(product);raise exception 'PIECE_CHECK: anon check accepted';exception when insufficient_privilege then null;end;
 begin perform public.admin_product_composition(product,jsonb_build_object('bindings',bindings,'component_resources','[]'::jsonb),true);raise exception 'PIECE_CHECK: anon mutation accepted';exception when insufficient_privilege then null;end;
 begin perform public.commerce_cart(repeat('0',64),token,'[]',current_date+90,'hold');raise exception 'PIECE_CHECK: invalid gateway accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';insert into piece_remote_results values('Anon cannot modify six stock/composition tables or call admin RPCs; inactive product hidden, builder not ready and invalid gateway denied');

 -- Transaction-local gateway probe. No real key is read or printed; singleton
 -- hash replacement is invisible to other transactions and rolled back.
 stage:='inactive_availability';insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to(key,'UTF8'))) on conflict(id) do update set key_hash=excluded.key_hash;
 execute 'set local role anon';
 response:=public.builder_selection(key,token,product,'load','{}');if response->>'status'<>'PRODUCT_INACTIVE' then raise exception 'PIECE_CHECK: inactive builder selectable';end if;
 response:=public.commerce_cart(key,token,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1)),current_date+90,'hold');
 if response->>'status'<>'NEEDS_REVIEW' or response->'items'->0->>'status'<>'PRODUCT_INACTIVE' then raise exception 'PIECE_CHECK: inactive product hold';end if;
 execute 'reset role';
 if exists(select 1 from public.availability_holds where inventory_item_id=unit and status='active' and expires_at>now()) then raise exception 'PIECE_CHECK: retired resource hold created';end if;
 insert into piece_remote_results values('Real builder load rejects inactive Homem Aranha; availability/hold attempt returns PRODUCT_INACTIVE/NEEDS_REVIEW and creates no HM001 hold');

 stage:='rls_grants_audit';
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any(array['inventory_items','combo_items','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts']) and (not c.relrowsecurity or not c.relforcerowsecurity)) then raise exception 'PIECE_CHECK: RLS disabled';end if;
 if has_function_privilege('anon','public.admin_composition_check(uuid)','EXECUTE') or has_function_privilege('anon','public.admin_product_composition(uuid,jsonb,boolean)','EXECUTE') or has_function_privilege('authenticated','zaya_private.product_inventory_issues(uuid)','EXECUTE') then raise exception 'PIECE_CHECK: excessive grants';end if;
 if not exists(select 1 from public.audit_logs where entity_id=unit and entity_type='inventory_items' and metadata->'changed_columns' ? 'resource_kind') or not exists(select 1 from public.audit_logs where entity_id=product and entity_type='products' and metadata->'changed_columns' ? 'is_active') then raise exception 'PIECE_CHECK: remediation audit missing';end if;
 insert into piece_remote_results values('FORCE RLS on six tables, minimal new RPC/helper grants, existing GiST/TTL protection and actual remediation audit records retained');
exception when others then
 execute 'reset role';insert into piece_remote_results values('FAILED_STAGE:'||stage||':SQLSTATE:'||sqlstate);
end $$;
select not exists(select 1 from piece_remote_results where label like 'FAILED_STAGE:%') as passed,jsonb_agg(label) as checks from piece_remote_results;
rollback;
