import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';

// Explicit operational homologation only: remote DML probes are one transaction
// followed by ROLLBACK. No Auth identities, memberships or files are created.
await verifyOfficialProject({requireLink:true});
await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});
nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();
assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const checks=[];
for(const table of ['builder_components','product_builder_components']){
  assert.equal((await client.from(table).select('id').limit(1)).error,null);
  checks.push(`Anonymous real Data API reads published ${table}`);
}
assert.equal((await client.from('component_inventory_resources').select('id').limit(1)).error?.code,'42501');
for(const [fn,args]of [
  ['admin_builder_component',{p_document:{title:'Denied',category:'mesas'},p_resources:[]}],
  ['admin_builder_image',{p_component:crypto.randomUUID(),p_path:'../denied.webp'}],
  ['admin_product_builder',{p_product:crypto.randomUUID(),p_bindings:[]}],
])assert.equal((await client.rpc(fn,args)).error?.code,'42501');
assert.equal((await client.rpc('builder_ready',{p_product:crypto.randomUUID()})).data,false);
assert.equal((await client.rpc('builder_draft',{p_key:'0'.repeat(64),p_token:'1'.repeat(64),p_product:crypto.randomUUID(),p_action:'load'})).error?.code,'42501');
checks.push('Anonymous real Data API denies stock links/admin RPCs/gateway bypass');

const sql=`begin;
do $$
declare admin_uid uuid; live_session uuid; common_uid uuid; cat uuid; combo uuid; product uuid;
 units uuid[]:=array[]::uuid[]; included uuid; optional uuid; asset text; path_a text; path_b text;
 key text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 owner text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 visitor text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 draft jsonb; other jsonb; initial jsonb; extra jsonb; q jsonb; bad jsonb; snapshot jsonb;
 before_revision integer; held_until text; event date:=current_date+40; n integer;
begin
 select s.user_id,s.id into admin_uid,live_session from auth.sessions s
 join zaya_private.admin_memberships m on m.user_id=s.user_id join auth.users u on u.id=s.user_id
 where m.is_active and m.role='admin' and not coalesce(u.is_anonymous,false) and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if live_session is null then raise exception 'PHASE25_CHECK: existing live admin session required';end if;
 select u.id into common_uid from auth.users u where u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and not exists(select 1 from zaya_private.admin_memberships m where m.user_id=u.id and m.is_active and m.role='admin') limit 1;
 -- If every existing identity is an admin, use an existing identity without
 -- session_id: ordinary authenticated SQL context must still deny admin.
 common_uid:=coalesce(common_uid,admin_uid);
 update public.booking_settings set pickup_day_offset=-1,pickup_time='18:00',return_day_offset=1,return_time='18:00';
 -- A synthetic gateway capability is visible only to this transaction. MVCC
 -- keeps the official committed hash visible to other requests; ROLLBACK restores it.
 insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to(key,'UTF8')))
 on conflict(id) do update set key_hash=excluded.key_hash;
 insert into public.categories(name,slug) values('Homologação revertida','phase25-'||gen_random_uuid()) returning id into cat;
 for n in 1..3 loop
  insert into public.inventory_items(name,internal_code) values('Unidade revertida','PHASE25-'||gen_random_uuid()) returning id into combo;
  units:=array_append(units,combo);
 end loop;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'session_id',live_session)::text,true);
 execute 'set local role authenticated';
 if not public.current_admin_access() then raise exception 'PHASE25_CHECK: existing admin denied';end if;
 product:=public.admin_save_product(jsonb_build_object('name','Homologação revertida','slug','phase25-'||gen_random_uuid(),
 'category_id',cat,'description','Transação revertida, sem cadastro em produção','price_cents',10000,'is_active',true,'is_featured',false,'sort_order',0),array[units[1]]);
 included:=public.admin_builder_component(jsonb_build_object('title','Mesa incluída','category','mesas','default_z_index',30),array[units[1],units[2]]);
 optional:=public.admin_builder_component(jsonb_build_object('title','Extra','category','mesas','price_cents',3500,'default_z_index',30),array[units[2],units[3]]);
 execute 'reset role';
 path_a:='builder-components/'||included||'/'||gen_random_uuid()||'.webp';
 path_b:='builder-components/'||optional||'/'||gen_random_uuid()||'.webp';
 -- Metadata exists only inside this rollback transaction; no file is uploaded.
 insert into storage.objects(bucket_id,name) values('zaya-product-images',path_a),('zaya-product-images',path_b);
 execute 'set local role authenticated';
 perform public.admin_builder_image(included,path_a);perform public.admin_builder_image(optional,path_b);
 perform public.admin_builder_component('{"is_active":true,"available_in_builder":true}'::jsonb,array[units[1],units[2]],included);
 perform public.admin_builder_component('{"is_active":true,"available_in_builder":true}'::jsonb,array[units[2],units[3]],optional);
 perform public.admin_product_builder(product,jsonb_build_array(
 jsonb_build_object('component_id',included,'is_included',true,'is_required',true,'default_selected',true),
 jsonb_build_object('component_id',optional,'price_override_cents',3000)));
 if not exists(select 1 from public.audit_logs where entity_id=included and actor_id=admin_uid and actor_type='admin') then raise exception 'PHASE25_CHECK: admin audit missing';end if;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',common_uid,'role','admin','user_metadata',jsonb_build_object('role','admin'))::text,true);
 execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'PHASE25_CHECK: forged metadata grants admin';end if;
 if exists(select 1 from public.component_inventory_resources) then raise exception 'PHASE25_CHECK: common stock links exposed';end if;
 update public.builder_components set price_cents=1 where id=optional;get diagnostics n=row_count;
 if n<>0 then raise exception 'PHASE25_CHECK: common price write';end if;
 begin perform public.admin_builder_component('{"title":"Denied","category":"mesas"}',array[]::uuid[]);raise exception 'PHASE25_CHECK: common RPC accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claims','{}',true);execute 'set local role anon';
 if not public.builder_ready(product) then raise exception 'PHASE25_CHECK: configured builder unavailable';end if;
 begin perform public.builder_draft(repeat('0',64),owner,product,'load','{}');raise exception 'PHASE25_CHECK: gateway bypass';exception when insufficient_privilege then null;end;
 begin perform 1 from zaya_private.builder_drafts;raise exception 'PHASE25_CHECK: private draft exposure';exception when insufficient_privilege then null;end;
 draft:=public.builder_draft(key,owner,product,'load','{}');initial:=draft->'layout';
 if jsonb_array_length(initial)<>1 or initial->0->>'component_id'<>included::text then raise exception 'PHASE25_CHECK: required default';end if;
 extra:=(initial->0)||jsonb_build_object('component_id',optional,'x',.75,'z_index',31);
 for bad in select value from jsonb_array_elements(jsonb_build_array('[]'::jsonb,
 jsonb_build_array((initial->0)||jsonb_build_object('component_id',gen_random_uuid())),
 jsonb_build_array((initial->0)||jsonb_build_object('price',1)),
 jsonb_build_array((initial->0)||jsonb_build_object('scale',99)),
 jsonb_build_array((initial->0)||jsonb_build_object('x',-1)),
 jsonb_build_array((initial->0)||jsonb_build_object('z_index',99)))) loop
  begin perform public.builder_draft(key,owner,product,'save',jsonb_build_object('revision',(draft->>'revision')::integer,'layout',bad));raise exception 'PHASE25_CHECK: invalid layout accepted';exception when invalid_parameter_value then null;end;
 end loop;
 if public.builder_draft(key,owner,product,'save',jsonb_build_object('revision',99,'layout',initial))->>'status'<>'DRAFT_CONFLICT' then raise exception 'PHASE25_CHECK: draft revision overwrite';end if;
 draft:=public.builder_draft(key,owner,product,'save',jsonb_build_object('revision',(draft->>'revision')::integer,'layout',initial||jsonb_build_array(extra),'event_date',event));
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1)),event,'inspect');
 if q->>'status'<>'AVAILABLE' or (q->>'total_cents')::integer<>10000 or (q->>'deposit_cents')::integer<>5000 then raise exception 'PHASE25_CHECK: legacy cart regression';end if;
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'validate');
 if q->>'status'<>'AVAILABLE' or (q->>'total_cents')::integer<>13000 or (q->>'deposit_cents')::integer<>6500 then raise exception 'PHASE25_CHECK: server price/financials';end if;
 if public.builder_draft(key,owner,product,'load','{}')->'layout'<>draft->'layout' then raise exception 'PHASE25_CHECK: backend persistence';end if;
 begin perform public.commerce_cart(key,visitor,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'hold');raise exception 'PHASE25_CHECK: draft IDOR accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'session_id',live_session)::text,true);execute 'set local role authenticated';
 update public.product_builder_components set price_override_cents=4000 where component_id=optional;
 execute 'reset role';perform set_config('request.jwt.claims','{}',true);execute 'set local role anon';
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'hold');
 if q->'items'->0->>'status'<>'PRICE_CHANGED' then raise exception 'PHASE25_CHECK: price implicitly acknowledged';end if;
 draft:=public.builder_draft(key,owner,product,'save',jsonb_build_object('revision',(draft->>'revision')::integer,'layout',draft->'layout','event_date',event));
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'validate');
 if q->'items'->0->>'status'<>'PRICE_CHANGED' then raise exception 'PHASE25_CHECK: move clears price review';end if;
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'acknowledge');
 if (q->>'total_cents')::integer<>14000 then raise exception 'PHASE25_CHECK: current override';end if;
 q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'hold');held_until:=q->>'expires_at';
 if q->>'status'<>'HELD' then raise exception 'PHASE25_CHECK: valid hold';end if;
 if public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'hold')->>'expires_at'<>held_until then raise exception 'PHASE25_CHECK: hold extended';end if;
 other:=public.builder_draft(key,visitor,product,'load','{}');
 other:=public.builder_draft(key,visitor,product,'save',jsonb_build_object('revision',(other->>'revision')::integer,'layout',initial||jsonb_build_array(extra),'event_date',event));
 q:=public.commerce_cart(key,visitor,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',other->>'id')),event,'hold');
 if q->'items'->0->>'status'<>'COMPONENT_UNAVAILABLE' then raise exception 'PHASE25_CHECK: second visitor over-allocates';end if;
 execute 'reset role';
 if (select count(*) from public.availability_holds where inventory_item_id=any(units) and status='active')<>2 then raise exception 'PHASE25_CHECK: pool over-allocated';end if;
 select payload into snapshot from zaya_private.builder_snapshots where draft_id=(draft->>'id')::uuid limit 1;
 if snapshot->>'scene_asset'<>'/images/builder-scene-v1.svg' or (snapshot->>'base_price_cents')::integer<>10000 or (snapshot->>'price_cents')::integer<>14000 or jsonb_array_length(snapshot->'components')<>2 then raise exception 'PHASE25_CHECK: snapshot missing';end if;
 begin update zaya_private.builder_snapshots set payload='{}' where draft_id=(draft->>'id')::uuid;raise exception 'PHASE25_CHECK: mutable snapshot';exception when check_violation then null;end;
 execute 'set local role anon';perform public.commerce_cart(key,owner,'[]',null,'release');execute 'reset role';
 update public.builder_components set is_active=false where id=optional;
 execute 'set local role anon';q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'validate');
 if q->'items'->0->>'status'<>'COMPONENT_INACTIVE' then raise exception 'PHASE25_CHECK: inactive component';end if;
 if jsonb_array_length(public.builder_draft(key,owner,product,'load','{}')->'unavailable')<>1 then raise exception 'PHASE25_CHECK: unavailable owned metadata';end if;
 execute 'reset role';update public.builder_components set is_active=true where id=optional;
 for n in 1..3 loop insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values(units[n],event,event,'Transação revertida');end loop;
 execute 'set local role anon';q:=public.commerce_cart(key,owner,jsonb_build_array(jsonb_build_object('product_id',product,'quantity',1,'builder_draft_id',draft->>'id')),event,'hold');
 if q->'items'->0->>'status'<>'COMPONENT_UNAVAILABLE' then raise exception 'PHASE25_CHECK: physical blocks bypass';end if;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'session_id',live_session)::text,true);execute 'set local role authenticated';
 begin perform public.admin_builder_image(included,'../bad.webp');raise exception 'PHASE25_CHECK: path traversal';exception when invalid_parameter_value then null;end;
 begin perform public.admin_builder_component('{"title":"Missing image","category":"mesas","is_active":true,"available_in_builder":true}',array[units[1]]);raise exception 'PHASE25_CHECK: missing registered asset';exception when invalid_parameter_value then null;end;
 execute 'reset role';
end $$;
rollback;select true as passed;`;
await writeFile('.infra-temp/builder-rls-rollback.sql',sql);
const result=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/builder-rls-rollback.sql','--output','json']));
assert.equal(result.rows?.[0]?.passed,true);
checks.push('Existing admin membership/live session supports component, image, pool and binding RPCs with audit',
 'Authenticated identity without live admin session and forged metadata deny admin/price/stock operations',
 'Gateway bypass and private draft reads denied',
 'Required/foreign/price-injected/out-of-bounds layouts and stale revisions denied',
 'Legacy cart without draft delegates correctly; server prices/overrides and unchanged 50% financial split',
 'Backend persistence and cross-cart draft IDOR denial',
 'PRICE_CHANGED survives position save until explicit acknowledgement',
 'Single physical alternative per component; hold repeat preserves expiry',
 'Second cart cannot over-allocate occupied pools',
 'Immutable versioned server-derived snapshot',
 'Inactive components and physical blocks fail closed',
 'Owned unavailable metadata supports recovery; traversal/missing assets denied');
await writeFile('test-results/builder-remote.json',JSON.stringify({project:officialProject,status:'passed',checks,probes:'Actual anonymous HTTP Data API and PostgreSQL role/session contexts',transaction:'ROLLBACK',persistedFixtureRows:0,authUsersOrMembershipsChanged:0,storageFilesCreated:0,limitations:['Admin/common tests use existing Auth identities and sessions in SQL role contexts, not newly issued HTTP tokens','Browser/upload QA remains local; no deployment authorised']},null,2));
console.log('Montador remoto: '+checks.length+' grupos passaram; probes revertidos, sem usuários, memberships ou arquivos novos.');
