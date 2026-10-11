import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from '../src/lib/supabase/config.ts';
import { officialProject, supabaseCli, verifyOfficialProject } from './supabase-project.mjs';

await verifyOfficialProject({requireLink:true});
nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();
assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false}});
const results=[];
for(const table of ['profiles','customer_addresses','inventory_items','combo_items','booking_settings','bookings','booking_items','booking_status_history','availability_holds','availability_blocks','payments','payment_attempts','refunds','notification_logs','audit_logs']) {
  const {error}=await client.from(table).select('id').limit(1);
  assert.equal(error?.code,'42501',`Anonymous SELECT must be denied: ${table}`);
  results.push({test:`anon SELECT ${table}`,status:'passed'});
}
for(const table of ['categories','products','product_images','combos']) {
  const {error}=await client.from(table).select('id').limit(1);
  assert.equal(error,null,`Public catalog must be accessible: ${table}`);
  results.push({test:`anon catalog ${table}`,status:'passed'});
}
assert.equal((await client.from('booking_settings').update({deposit_percentage:1}).eq('singleton',true)).error?.code,'42501');
assert.equal((await client.rpc('current_admin_access')).error?.code,'42501');
const settingsResponse=await fetch(`${url}/auth/v1/settings`,{headers:{apikey:publishableKey},signal:AbortSignal.timeout(15000)});
assert.ok(settingsResponse.ok);
const authSettings=await settingsResponse.json();
assert.equal(authSettings.disable_signup,true,'Public signup must remain disabled');
await mkdir('test-results',{recursive:true});
await writeFile('test-results/remote-anon.json',JSON.stringify({project:officialProject,results,settingsWrite:'denied',adminRpc:'denied',publicSignup:'disabled',authenticatedUsers:'Not tested by this anonymous script; requires real accounts/sessions'},null,2));
console.log('Real Data API: anonymous sensitive reads/settings writes/admin RPC denied; public catalog accessible; public signup disabled. No credentials or response bodies printed.');

// Structural probes use the real PostgreSQL engine in one rolled-back transaction.
// No Auth accounts, external payments, persisted products or reservations created.
// nextval is non-transactional: successful probes leave harmless code gaps, never reset.
const sql=`begin;
do $$
declare p uuid; c uuid; prod uuid; b uuid; pay uuid; attempt uuid; refund uuid; code text; settings_id uuid; audit_before bigint; object_id uuid; touched integer;
begin
  insert into public.profiles(full_name) values ('Homologacao transitoria') returning id into p;
  begin insert into public.profiles(id,full_name) values (p,'Colisao transitoria'); raise exception 'Duplicate UUID accepted'; exception when unique_violation then null; end;
  insert into public.categories(name,slug) values ('Homologacao transitoria','homologacao-'||p::text) returning id into c;
  insert into public.products(category_id,name,slug,price_cents) values (c,'Homologacao transitoria','homologacao-'||p::text,10000) returning id into prod;
  begin insert into public.products(category_id,name,slug,price_cents) values(c,'Invalid','invalid-'||p::text,-1); raise exception 'Negative money accepted'; exception when check_violation then null; end;
  insert into public.bookings(customer_id,source,event_date) values (p,'admin','2030-06-30') returning id,public_code into b,code;
  if not exists(select 1 from public.bookings where id=b and status='draft' and total_cents=0 and deposit_percentage_snapshot=50 and balance_due_days_snapshot=10 and cancellation_days_snapshot=10 and default_retention_percentage_snapshot=50 and nonpayment_refund_percentage_snapshot=50 and customer_self_cancellation_enabled_snapshot) then raise exception 'Snapshot structure differs'; end if;
  begin insert into public.bookings(customer_id,source,event_date,public_code) values(p,'admin','2030-06-30',code); raise exception 'Duplicate public code accepted'; exception when unique_violation then null; end;
  insert into public.payments(booking_id,type,amount_cents,provider,provider_payment_id) values (b,'deposit',100,'homologacao',p::text) returning id into pay;
  begin insert into public.payments(booking_id,type,amount_cents,provider,provider_payment_id) values(b,'deposit',100,'homologacao',p::text); raise exception 'Duplicate payment reference accepted'; exception when unique_violation then null; end;
  insert into public.payment_attempts(payment_id,provider,idempotency_key) values (pay,'homologacao',p::text) returning id into attempt;
  begin insert into public.payment_attempts(payment_id,provider,idempotency_key) values(pay,'homologacao',p::text); raise exception 'Duplicate attempt key accepted'; exception when unique_violation then null; end;
  insert into public.refunds(payment_id,booking_id,amount_cents,reason,provider_refund_id) values (pay,b,10,'Homologacao transitoria',p::text) returning id into refund;
  begin insert into public.refunds(payment_id,booking_id,amount_cents,reason,provider_refund_id) values(pay,b,10,'Homologacao transitoria',p::text); raise exception 'Duplicate refund reference accepted'; exception when unique_violation then null; end;
  if pay=attempt or pay=refund or attempt=refund or pay=b then raise exception 'Financial UUIDs not independent'; end if;
  begin update public.payments set id=gen_random_uuid() where id=pay; raise exception 'UUID mutable'; exception when check_violation then null; end;
  select id into strict settings_id from public.booking_settings where singleton;
  begin update public.booking_settings set deposit_percentage=101 where id=settings_id; raise exception 'Invalid percentage accepted'; exception when check_violation then null; end;
  begin update public.booking_settings set nonpayment_refund_percentage_of_deposit=90 where id=settings_id; raise exception 'Invalid sum accepted'; exception when check_violation then null; end;
  select count(*) into audit_before from public.audit_logs;
  update public.booking_settings set deposit_percentage=60 where id=settings_id;
  if (select count(*) from public.audit_logs)<=audit_before then raise exception 'Configuration audit missing'; end if;
  if not exists(select 1 from public.audit_logs where entity_id=settings_id and action='UPDATE' and metadata->'changed_columns' ? 'deposit_percentage') then raise exception 'Audit columns missing'; end if;
  if not exists(select 1 from public.bookings where id=b and deposit_percentage_snapshot=50) then raise exception 'Historic snapshot changed'; end if;
  insert into storage.objects(bucket_id,name) values ('zaya-product-images','homologacao-transitoria-'||p::text||'.png') returning id into object_id;
  execute 'set local role anon';
  if not exists(select 1 from storage.objects where id=object_id) then raise exception 'Commercial metadata is not publicly readable'; end if;
  begin insert into storage.objects(bucket_id,name) values('zaya-product-images','forbidden-'||p::text||'.png'); raise exception 'Anonymous Storage write accepted'; exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claims','{}',true);
  execute 'set local role authenticated';
  if exists(select 1 from public.profiles where id=p) or exists(select 1 from public.bookings where id=b) or exists(select 1 from public.payments where id=pay) or exists(select 1 from public.refunds where id=refund) then raise exception 'Authenticated role without identity can read sensitive rows'; end if;
  if public.current_admin_access() then raise exception 'Auth role alone grants admin'; end if;
  update public.booking_settings set deposit_percentage=1; get diagnostics touched=row_count;
  if touched<>0 then raise exception 'Unauthorised settings write accepted'; end if;
  begin update public.payments set status='paid' where id=pay; raise exception 'Authenticated financial write accepted'; exception when insufficient_privilege then null; end;
  begin insert into public.audit_logs default values; raise exception 'Arbitrary audit insert accepted'; exception when insufficient_privilege then null; end;
  begin update public.audit_logs set action='UPDATE'; raise exception 'Audit update accepted'; exception when insufficient_privilege then null; end;
  begin delete from public.audit_logs; raise exception 'Audit delete accepted'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects(bucket_id,name) values('zaya-product-images','forbidden-auth-'||p::text||'.png'); raise exception 'Unauthorised Storage write accepted'; exception when insufficient_privilege then null; end;
  execute 'reset role';
end;
$$;
rollback;
select 'passed' as structural_rollback;
`;
await mkdir('.infra-temp',{recursive:true});
await writeFile('.infra-temp/remote-structural-probes.sql',sql);
const probe=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/remote-structural-probes.sql','--output','json']));
assert.equal(probe.rows?.[0]?.structural_rollback,'passed');
await writeFile('test-results/remote-structural.json',JSON.stringify({project:officialProject,status:'passed',transaction:'rolled back',checks:['UUID/public_code/provider/idempotency uniqueness','money/percentage/sum constraints','snapshots preserved','configuration audit generated as system actor','anonymous Storage reads/writes','authenticated role without identity denied sensitive data/writes/admin/audit/storage'],limitations:['Does not prove real Auth login or two-account IDOR','Does not prove admin-attributed audit or authorised Storage mutation'],sequence:'Code gaps expected; sequence not reset'},null,2));
console.log('Real PostgreSQL structural probes passed and rolled back. No persisted test records. Real Auth/admin/two-account IDOR still require actual accounts and sessions.');
