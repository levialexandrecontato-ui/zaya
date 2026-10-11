import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { dirname,join } from 'node:path';
import { officialProject,supabaseCli,verifyOfficialProject } from './supabase-project.mjs';
const run=promisify(execFile),require=createRequire(import.meta.url);
const cli=join(dirname(require.resolve('supabase/package.json')),'dist','supabase.js');
await verifyOfficialProject({requireLink:true});await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});
const sql=`begin;
do $$ declare users uuid[]; session uuid; admin_uid uuid; category uuid; product uuid; resource uuid; composition uuid; profile_a uuid; profile_b uuid; booking_b uuid; n integer;
begin
 select array_agg(id order by id) into users from auth.users where not coalesce(is_anonymous,false) and deleted_at is null;
 if cardinality(users)<2 then raise exception 'Two existing identities required; no user created'; end if;
 insert into public.profiles(auth_user_id,full_name) values(users[1],'QA transacional A') returning id into profile_a;
 insert into public.profiles(auth_user_id,full_name) values(users[2],'QA transacional B') returning id into profile_b;
 insert into public.bookings(customer_id,source,event_date) values(profile_b,'admin',current_date+40) returning id into booking_b;
 insert into public.categories(name,slug) values('QA transacional','qa-'||gen_random_uuid()) returning id into category;
 insert into public.inventory_items(name,internal_code) values('QA transacional','QA-'||gen_random_uuid()) returning id into resource;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',users[1])::text,true);
 execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'Missing live admin session accepted'; end if;
 if not exists(select 1 from public.profiles where id=profile_a) or exists(select 1 from public.profiles where id=profile_b) or exists(select 1 from public.bookings where id=booking_b) then raise exception 'Ownership/IDOR failed'; end if;
 update public.products set price_cents=1;get diagnostics n=row_count;if n<>0 then raise exception 'Unauthorised price mutation';end if;
 begin insert into public.categories(name,slug) values('Ataque','ataque');raise exception 'Unauthorised insert';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',users[2])::text,true);
 execute 'set local role authenticated';
 if exists(select 1 from public.profiles where id=profile_a) or not exists(select 1 from public.profiles where id=profile_b) or not exists(select 1 from public.bookings where id=booking_b) then raise exception 'Reverse IDOR failed';end if;
 execute 'reset role';
 select s.id,s.user_id into session,admin_uid from auth.sessions s join zaya_private.admin_memberships m on m.user_id=s.user_id join auth.users u on u.id=s.user_id
 where m.is_active and m.role='admin' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if session is null then raise exception 'Existing live admin session required';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_uid,'session_id',session)::text,true);
 execute 'set local role authenticated';
 if not public.current_admin_access() then raise exception 'Real membership/session denied';end if;
 product:=public.admin_save_product(jsonb_build_object('name','QA transacional','slug','qa-'||gen_random_uuid(),'description','Teste revertido','category_id',category,'price_cents',20000,'is_active',true,'is_featured',false,'sort_order',0),array[resource]);
 if not exists(select 1 from public.products where id=product and combo_id is not null and price_cents=20000) then raise exception 'Admin catalog/composition failed';end if;
 if not exists(select 1 from public.audit_logs where entity_id=product and actor_type='admin' and actor_id=admin_uid) then raise exception 'Admin audit missing';end if;
 begin update public.audit_logs set action='UPDATE';raise exception 'Audit mutable';exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claims','{}',true);execute 'set local role anon';
 begin perform public.commerce_cart(repeat('a',64),repeat('b',64),'[]',null,'hold');raise exception 'Gateway bypass';exception when insufficient_privilege then null;end;
 begin insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values(resource,current_date,current_date,'Ataque');raise exception 'Anon block accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';
end $$;
rollback;select true as passed;`;
await writeFile('.infra-temp/commerce-rls-rollback.sql',sql);
const probe=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/commerce-rls-rollback.sql','--output','json']));
assert.equal(probe.rows?.[0]?.passed,true);console.log('Remote RLS/IDOR/admin SQL contexts passed; all fixture rows rolled back. Existing Auth users/memberships unchanged.');

// Two genuine database connections exercise the cross-table resource lock and
// GiST exclusion. Only an inactive internal QA unit is retained with its history.
const resource=randomUUID(),references=[randomUUID(),randomUUID()];
const setup=`insert into public.inventory_items(id,name,internal_code,is_active,status,notes) values('${resource}','Verificação técnica de concorrência','QA-${resource}',false,'retired','Fixture isolada: nunca publicada no catálogo. Histórico preservado.');`;
await writeFile('.infra-temp/commerce-race-setup.sql',setup);
supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/commerce-race-setup.sql','--output','json']);
try {
  for(let i=0;i<2;i++) await writeFile(`.infra-temp/commerce-race-${i}.sql`,`begin;select set_config('qa.outcome','accepted',true);do $$begin insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,expires_at) values('${references[i]}','${resource}',current_date+40,((current_date+40)::timestamp at time zone 'UTC'),((current_date+41)::timestamp at time zone 'UTC'),now()+interval '1 minute');exception when exclusion_violation then perform set_config('qa.outcome','blocked',true);end $$;select pg_sleep(1);select current_setting('qa.outcome') as outcome;commit;`);
  const responses=await Promise.all([0,1].map(async i=>{
    try {const {stdout}=await run(process.execPath,[cli,'db','query','--linked','--project-ref',officialProject.ref,'--file',`.infra-temp/commerce-race-${i}.sql`,'--output','json'],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,windowsHide:true});return JSON.parse(stdout).rows?.[0]?.outcome;} catch {throw new Error('Remote race command failed; raw CLI output suppressed.');}
  }));
  assert.deepEqual(responses.sort(),['accepted','blocked']);console.log('Remote concurrency passed: two database connections, one accepted, one blocked.');
  await writeFile('test-results/commerce-remote.json',JSON.stringify({status:'passed',project:officialProject,checks:['Remote anon management denied','Ownership/IDOR with two existing user UUIDs in SQL role contexts','Admin CRUD/composition and audit using existing live membership/session in SQL context','No financial or membership writes','Two independent DB connections: overlapping allocation accepted once'],limitations:['SQL claims exercise real database policies; they are not an Auth login or signed HTTP token test','One retired, inactive internal QA resource and released hold remain for immutable audit history','Public hold flow and all interval cases also exercised in isolated browser/PostgreSQL tests']},null,2));
} finally {
  await writeFile('.infra-temp/commerce-race-cleanup.sql',`update public.availability_holds set status='released' where inventory_item_id='${resource}' and session_reference in ('${references[0]}','${references[1]}') and status='active';`);
  supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/commerce-race-cleanup.sql','--output','json']);
}
