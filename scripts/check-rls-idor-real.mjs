import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { chromium } from '@playwright/test';
import { getSupabaseConfig } from '../src/lib/supabase/config.ts';
import { officialProject,verifyOfficialProject,supabaseCli } from './supabase-project.mjs';

await verifyOfficialProject({requireLink:true});
nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();
assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
await mkdir('.infra-temp',{recursive:true}); await mkdir('test-results',{recursive:true});
// Privileged QA key is fetched directly and retained only in this Node process.
// No .env changes, no argv credential, no browser privileged client.
const keys=JSON.parse(supabaseCli(['projects','api-keys','--project-ref',officialProject.ref,'--reveal','--output','json']));
const secret=keys.find(k=>k.api_key?.startsWith('sb_secret_'))?.api_key;
assert.ok(secret,'Official server-side secret required for temporary QA accounts');
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(20000)})}};
const admin=createClient(url,secret,options);
const accounts=[]; let browser;
const results={project:officialProject,checkedAt:new Date().toISOString(),status:'running',transport:'Real Auth password login + Data API + Next server + PostgreSQL rollback RLS with claims from real signed Auth sessions',checks:[],cleanup:'pending'};
async function report(){await writeFile('test-results/rls-idor-real.json',JSON.stringify(results,null,2));}
await report();
let stage='create-temporary-auth-users';
try {
  for(const label of ['a','b']) {
    const email=`zaya-qa-${label}-${randomUUID()}@homologacao.invalid`;
    const password=`Qa!9${randomBytes(36).toString('base64url')}`;
    const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
    assert.equal(created.error,null,'Temporary real Auth user creation failed'); assert.ok(created.data.user);
    const account={id:created.data.user.id,email,password,client:createClient(url,publishableKey,options)}; accounts.push(account);
    // IDs only, recovery aid if interrupted; passwords/tokens/keys never written.
    await writeFile('.infra-temp/auth-test-accounts.json',JSON.stringify(accounts.map(a=>({id:a.id,email:a.email})),null,2));
    const login=await account.client.auth.signInWithPassword({email,password});
    assert.equal(login.error,null,'Real password login failed'); assert.equal(login.data.user.id,account.id);
    assert.equal((await account.client.auth.updateUser({data:{role:'admin',is_admin:true}})).error,null,'User-editable metadata test');
    const refreshed=await account.client.auth.refreshSession(); assert.equal(refreshed.error,null);
    account.session=refreshed.data.session;
    const claims=JSON.parse(Buffer.from(account.session.access_token.split('.')[1],'base64url').toString());
    assert.equal(claims.sub,account.id); assert.match(claims.session_id,/^[0-9a-f-]{36}$/i);
    account.claims={sub:account.id,session_id:claims.session_id,role:'authenticated',is_anonymous:false};
    assert.equal((await account.client.auth.getUser()).data.user.id,account.id);
    assert.equal((await account.client.rpc('current_admin_access')).data,false);
  }
  results.checks.push('Two temporary real confirmed Auth accounts, separate signed live sessions','Both authenticated users lack admin UUID membership, even with user_metadata role/admin and refreshed signed tokens');
  console.log('Duas contas Auth temporárias autenticadas no projeto oficial. Sem permissão administrativa.');
  stage='common-user-server-ui';
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext(); const page=await context.newPage(); const base=process.env.ZAYA_QA_BASE_URL || 'http://127.0.0.1:3000';
  assert.equal(new URL(base).hostname,'127.0.0.1','Real Auth homologation must target the local approved application');
  await page.goto(`${base}/admin/login`);
  await page.getByLabel('E-mail',{exact:true}).fill(accounts[0].email);
  await page.getByLabel('Senha',{exact:true}).fill(accounts[0].password);
  await page.getByRole('button',{name:'Entrar',exact:true}).click(); await page.getByRole('alert').waitFor();
  assert.equal(new URL(page.url()).pathname,'/admin/login');
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth')).length,0);
  const cookieMap=new Map();
  const ssr=createServerClient(url,publishableKey,{cookieOptions:{name:'zaya-admin-auth',path:'/admin',httpOnly:true,secure:true,sameSite:'lax'},cookies:{getAll:()=>[],setAll:values=>values.forEach(c=>cookieMap.set(c.name,c))}});
  assert.equal((await ssr.auth.setSession(accounts[0].session)).error,null);
  await context.addCookies([...cookieMap.values()].filter(c=>c.value).map(c=>({name:c.name,value:c.value,domain:'127.0.0.1',path:'/admin',httpOnly:true,secure:true,sameSite:'Lax'})));
  for(const path of ['/admin',...['reservas','calendario','clientes','catalogo','estoque','pagamentos','reembolsos','mensagens','configuracoes','auditoria'].map(s=>`/admin/${s}`)]) {
    const response=await page.goto(`${base}${path}`); assert.equal(new URL(page.url()).pathname,'/admin/acesso-negado'); assert.match(response.headers()['cache-control'],/no-store/);
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),0);
  }
  results.checks.push('Common real password login refused; administrative cookie cleared','Existing common real session denied by server on all 11 admin routes');
  await browser.close(); browser=undefined;
  stage='common-user-data-api';
  for(const account of accounts) {
    for(const [rpc,args] of [
      ['admin_product_demo',{p_product:randomUUID(),p_document:{}}],
      ['admin_builder_component',{p_document:{title:'Denied',category:'mesas'},p_resources:[]}],
      ['admin_product_builder',{p_product:randomUUID(),p_bindings:[]}],
    ]) {stage='common-user-data-api:'+rpc;assert.equal((await account.client.rpc(rpc,args)).error?.code,'42501','Non-admin signed session denied by official RPC');}
    stage='common-user-data-api:layout-insert';
    assert.equal((await account.client.from('product_builder_layouts').insert({product_id:randomUUID()})).error?.code,'42501');
    for(const table of ['inventory_items','combo_items','booking_settings','booking_status_history','availability_holds','availability_blocks','payment_attempts','notification_logs','audit_logs']) {
      stage='common-user-data-api:read-'+table;
      const read=await account.client.from(table).select('id'); assert.equal(read.error,null); assert.deepEqual(read.data,[],`Common user reads admin-only ${table}`);
    }
    stage='common-user-data-api:settings-rls';
    const deniedSettings=await account.client.from('booking_settings').update({deposit_percentage:1}).eq('singleton',true).select('id');
    assert.equal(deniedSettings.error,null);assert.deepEqual(deniedSettings.data,[],'Actual singleton configuration UPDATE must affect zero rows under non-admin RLS');
    for(const [table,value] of [['payments',{status:'paid'}],['refunds',{status:'completed'}],['profiles',{full_name:'not allowed'}]]) {
      stage='common-user-data-api:write-'+table;
      assert.equal((await account.client.from(table).update(value).eq('id',randomUUID())).error?.code,'42501',`Common mutation must be rejected: ${table}`);
    }
    stage='common-user-data-api:storage';
    const forbidden=await account.client.storage.from('zaya-product-images').upload(`forbidden-qa-${randomUUID()}.png`,new Uint8Array([1,2,3]),{contentType:'image/png'});
    assert.ok(forbidden.error,'Common Storage upload must be denied');
    assert.match(forbidden.error.message,/row.level security|unauthori[sz]ed|not authori[sz]ed/i,'Storage failure must be authorization denial');
  }
  results.checks.push('Real Data API denies admin-only reads and generic financial/profile/config writes','Both actual non-admin signed sessions denied new demo/component/bindings RPCs and layout INSERT','Real Storage API rejects both common account uploads');
  stage='remote-rls-idor-rollback';
  const a=accounts[0],b=accounts[1];
  const sql=`begin;
do $$
declare pa uuid; pb uuid; ca uuid; ci uuid; prod uuid; hidden uuid; combo uuid; inv uuid; ba uuid; bb uuid; ia uuid; ib uuid; paya uuid; payb uuid; ra uuid; rb uuid; codea text; codeb text; t text; actor jsonb; strict_found boolean; affected integer;
begin
  if not exists(select 1 from auth.users where id='${a.id}'::uuid and email_confirmed_at is not null and not is_anonymous) or not exists(select 1 from auth.users where id='${b.id}'::uuid and email_confirmed_at is not null and not is_anonymous) then raise exception 'Actual confirmed Auth accounts missing'; end if;
  if not exists(select 1 from auth.sessions where id='${a.claims.session_id}'::uuid and user_id='${a.id}'::uuid) or not exists(select 1 from auth.sessions where id='${b.claims.session_id}'::uuid and user_id='${b.id}'::uuid) then raise exception 'Actual Auth sessions missing'; end if;
  insert into public.profiles(auth_user_id,full_name) values('${a.id}','Temporary A') returning id into pa;
  insert into public.profiles(auth_user_id,full_name) values('${b.id}','Temporary B') returning id into pb;
  insert into public.customer_addresses(customer_id,recipient_name,postal_code,street,number,neighborhood,city,state) values(pa,'Temporary A','00000000','Temporary','1','Temporary','Temporary','SP'),(pb,'Temporary B','00000000','Temporary','2','Temporary','Temporary','SP');
  insert into public.categories(name,slug) values('QA active','qa-'||pa::text) returning id into ca;
  insert into public.categories(name,slug,is_active) values('QA hidden','qa-hidden-'||pa::text,false) returning id into ci;
  insert into public.products(category_id,name,slug,price_cents) values(ca,'QA active','qa-'||pa::text,10000) returning id into prod;
  insert into public.products(category_id,name,slug,price_cents) values(ci,'QA hidden','qa-hidden-'||pa::text,10000) returning id into hidden;
  insert into public.product_images(product_id,storage_path,alt_text) values(prod,'temporary-qa.png','QA'),(hidden,'temporary-qa-hidden.png','QA hidden');
  insert into public.combos(name,slug,price_cents) values('QA combo','qa-combo-'||pa::text,10000) returning id into combo;
  insert into public.inventory_items(name,internal_code) values('QA inventory','qa-'||pa::text) returning id into inv;
  insert into public.combo_items(combo_id,inventory_item_id) values(combo,inv);
  insert into public.bookings(customer_id,source,event_date) values(pa,'admin','2030-06-30') returning id,public_code into ba,codea;
  insert into public.bookings(customer_id,source,event_date) values(pb,'admin','2030-06-30') returning id,public_code into bb,codeb;
  insert into public.booking_items(booking_id,product_id,quantity) values(ba,prod,1) returning id into ia;
  insert into public.booking_items(booking_id,product_id,quantity) values(bb,prod,1) returning id into ib;
  insert into public.payments(booking_id,type,amount_cents,provider) values(ba,'deposit',5000,'qa') returning id into paya;
  insert into public.payments(booking_id,type,amount_cents,provider) values(bb,'deposit',5000,'qa') returning id into payb;
  insert into public.payment_attempts(payment_id,provider,idempotency_key) values(paya,'qa',pa::text),(payb,'qa',pb::text);
  insert into public.refunds(payment_id,booking_id,amount_cents,reason) values(paya,ba,100,'QA') returning id into ra;
  insert into public.refunds(payment_id,booking_id,amount_cents,reason) values(payb,bb,100,'QA') returning id into rb;
  insert into public.availability_holds(customer_id,inventory_item_id,booking_id,event_date,start_at,end_at,expires_at) values(pa,inv,ba,'2030-06-30','2030-06-30T09:00:00-03:00','2030-07-01T09:00:00-03:00',now()+interval '10 minutes');
  insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values(inv,'2030-07-03','2030-07-04','QA');
  insert into public.notification_logs(customer_id,booking_id,channel,template_key,destination_masked) values(pa,ba,'email','qa','***'),(pb,bb,'email','qa','***');
  foreach actor in array array['${JSON.stringify(a.claims)}'::jsonb,'${JSON.stringify(b.claims)}'::jsonb] loop
    perform set_config('request.jwt.claims',actor::text,true);
    execute 'set local role authenticated';
    if auth.uid()<>(actor->>'sub')::uuid or public.current_admin_access() then raise exception 'Identity/authorization mismatch'; end if;
    if (select count(*) from public.profiles where id in (pa,pb))<>1 then raise exception 'Profile cross-account read'; end if;
    if not exists(select 1 from public.profiles where auth_user_id=auth.uid()) then raise exception 'Own profile missing'; end if;
    if exists(select 1 from public.profiles where id=case when auth.uid()='${a.id}'::uuid then pb else pa end) then raise exception 'Direct foreign profile UUID IDOR'; end if;
    if (select count(*) from public.customer_addresses where customer_id in(pa,pb))<>1 then raise exception 'Address IDOR'; end if;
    if not exists(select 1 from public.customer_addresses where customer_id=case when auth.uid()='${a.id}'::uuid then pa else pb end) then raise exception 'Own address missing'; end if;
    if (select count(*) from public.bookings where id in(ba,bb))<>1 then raise exception 'Booking IDOR'; end if;
    if not exists(select 1 from public.bookings where id=case when auth.uid()='${a.id}'::uuid then ba else bb end) then raise exception 'Own booking missing'; end if;
    if exists(select 1 from public.bookings where public_code=case when auth.uid()='${a.id}'::uuid then codeb else codea end) then raise exception 'Foreign public code IDOR'; end if;
    if (select count(*) from public.booking_items where id in(ia,ib))<>1 then raise exception 'Booking item IDOR'; end if;
    if not exists(select 1 from public.booking_items where id=case when auth.uid()='${a.id}'::uuid then ia else ib end) then raise exception 'Own booking item missing'; end if;
    if (select count(*) from public.payments where id in(paya,payb))<>1 then raise exception 'Payment IDOR'; end if;
    if not exists(select 1 from public.payments where id=case when auth.uid()='${a.id}'::uuid then paya else payb end) then raise exception 'Own payment missing'; end if;
    if (select count(*) from public.refunds where id in(ra,rb))<>1 then raise exception 'Refund IDOR'; end if;
    if not exists(select 1 from public.refunds where id=case when auth.uid()='${a.id}'::uuid then ra else rb end) then raise exception 'Own refund missing'; end if;
    if exists(select 1 from public.products where id=hidden) or exists(select 1 from public.categories where id=ci) or exists(select 1 from public.product_images where product_id=hidden) then raise exception 'Hidden catalog disclosed'; end if;
    if not exists(select 1 from public.products where id=prod) or not exists(select 1 from public.combos where id=combo) or not exists(select 1 from public.product_images where product_id=prod) then raise exception 'Public active catalog missing'; end if;
    foreach t in array array['inventory_items','combo_items','booking_settings','booking_status_history','availability_holds','availability_blocks','payment_attempts','notification_logs','audit_logs'] loop
      execute format('select exists(select 1 from public.%I)',t) into strict_found;
      if strict_found then raise exception 'Admin-only table disclosed: %',t; end if;
    end loop;
    foreach t in array array['profiles','customer_addresses','categories','products','product_images','inventory_items','combos','combo_items','booking_settings','bookings','booking_items','booking_status_history','availability_holds','availability_blocks','payments','payment_attempts','refunds','notification_logs','audit_logs'] loop
      begin
       case t
        when 'categories' then insert into public.categories(name,slug) values('Denied','denied-'||gen_random_uuid());
        when 'products' then insert into public.products(category_id,name,slug,price_cents) values(ca,'Denied','denied-'||gen_random_uuid(),100);
        when 'product_images' then insert into public.product_images(product_id,storage_path,alt_text) values(prod,'products/'||prod||'/'||gen_random_uuid()||'.webp','Denied');
        when 'inventory_items' then insert into public.inventory_items(name,internal_code) values('Denied','denied-'||gen_random_uuid());
        when 'combos' then insert into public.combos(name,slug,price_cents) values('Denied','denied-'||gen_random_uuid(),100);
        when 'combo_items' then insert into public.combo_items(combo_id,inventory_item_id) values(combo,inv);
        when 'booking_settings' then insert into public.booking_settings(deposit_percentage,balance_due_days,cancellation_days,nonpayment_refund_percentage_of_deposit,nonpayment_retention_percentage_of_deposit,customer_self_cancellation_enabled) values(50,3,7,50,50,false);
        when 'availability_blocks' then insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values(inv,current_date+90,current_date+91,'Denied');
        else execute format('insert into public.%I default values',t);
       end case;
       raise exception 'Insert accepted: %',t;
      exception when insufficient_privilege then null; end;
      begin execute format('update public.%I set id=id',t);get diagnostics affected=row_count;if affected<>0 then raise exception 'Update accepted: %',t;end if; exception when insufficient_privilege then null; end;
      begin execute format('delete from public.%I',t); raise exception 'Delete accepted: %',t; exception when insufficient_privilege then null; end;
      begin execute format('truncate public.%I',t); raise exception 'Truncate accepted: %',t; exception when insufficient_privilege then null; end;
    end loop;
    begin perform user_id from zaya_private.admin_memberships; raise exception 'Membership disclosed'; exception when insufficient_privilege then null; end;
    begin insert into zaya_private.admin_memberships(user_id) values(auth.uid()); raise exception 'Self promotion accepted'; exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
end;
$$;
rollback;
select 'passed' as real_auth_idor_rollback;`;
  await writeFile('.infra-temp/real-auth-idor-probes.sql',sql);
  const probe=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/real-auth-idor-probes.sql','--output','json']));
  assert.equal(probe.rows?.[0]?.real_auth_idor_rollback,'passed');
  results.checks.push('Real PostgreSQL RLS with actual A/B Auth UUIDs and actual live session IDs','Positive own-data reads and negative foreign-ID reads: profiles, addresses, bookings, items, payments, refunds in both directions','Active catalog allowed; inactive category/product/image denied','Nine admin-only tables denied despite populated rollback fixtures','INSERT/DELETE/TRUNCATE denied; UPDATE denied by grants or zero affected rows under RLS on all 19 base tables for both accounts','Private membership reads and self-promotion denied','All business, snapshot, audit and catalog test fixtures rolled back; no business data persisted');
  results.status='passed'; console.log('RLS/IDOR remoto A/B aprovado. Todas as alterações comerciais revertidas por rollback.');
} catch(error) {
  results.status='failed'; results.failedStage=stage; process.exitCode=1;
  results.failureCode=error.databaseCode || (typeof error.actual?.code==='string'?error.actual.code:typeof error.actual==='string'?error.actual:typeof error.actual==='number'?error.actual:error.code||error.name);
  results.failureIdentifiers=error.databaseIdentifiers;
  console.error(`Homologação RLS/IDOR interrompida na etapa ${stage}. Nenhum erro bruto, senha ou token exibido.`);
} finally {
  if(browser) await browser.close();
  let removed=0;
  for(const account of accounts) {
    await account.client.auth.signOut({scope:'global'});
    const deletion=await admin.auth.admin.deleteUser(account.id);
    if(!deletion.error) removed++; else process.exitCode=1;
  }
  results.cleanup=removed===accounts.length?'All temporary Auth users/sessions removed':'Cleanup incomplete; inspect UUID-only recovery inventory';
  results.temporaryAccountsCreated=accounts.length; results.temporaryAccountsRemoved=removed;
  await report(); console.log(`Limpeza Auth: ${removed}/${accounts.length} contas temporárias removidas. Sem alteração na conta administrativa.`);
}
