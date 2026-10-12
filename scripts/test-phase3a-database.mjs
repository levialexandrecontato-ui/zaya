import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
const db=await createTestDatabase(),results=[];
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
const one=async(sql,values=[]) => (await db.query(sql,values)).rows[0];
const id=async(sql,values=[]) => (await one(sql+' returning id',values)).id;
const rejected=async(fn,code)=>{try{await fn();assert.fail('unexpected authorization');}catch(e){assert.notEqual(e.code,'ERR_ASSERTION');if(code)assert.equal(e.code,code);}};
try {
 const admin=await id('insert into auth.users(id) values(gen_random_uuid())'),common=await id('insert into auth.users(id) values(gen_random_uuid())'),other=await id('insert into auth.users(id) values(gen_random_uuid())');
 const session=await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)',[admin]);await id('insert into zaya_private.admin_memberships(user_id) values($1)',[admin]);
 const adminClaims={sub:admin,session_id:session},commonClaims={sub:common};
 const profile=await id("insert into public.profiles(auth_user_id,full_name) values($1,'Fixture customer')",[common]);
 const foreign=await id("insert into public.profiles(auth_user_id,full_name) values($1,'Foreign fixture')",[other]);
 const booking=await id("insert into public.bookings(customer_id,source,event_date) values($1,'admin','2030-10-20')",[profile]);
 const foreignBooking=await id("insert into public.bookings(customer_id,source,event_date) values($1,'admin','2030-10-20')",[foreign]);
 const key=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 const command=(action,document,k=key)=>asRole(db,'anon',{},()=>one('select public.meta_notification_command($1,$2,$3::jsonb) as result',[k,action,JSON.stringify(document)]).then(r=>r.result));
 const ingest=(events,k=key)=>asRole(db,'anon',{},()=>one('select public.meta_whatsapp_ingest($1,$2::jsonb) as result',[k,JSON.stringify(events)]).then(r=>r.result));
 const template='fixture_admin_template',prepareDoc=(changes={})=>({booking_id:booking,recipient:'+5511998765432',template,language:'pt_BR',event:'BOOKING_CREATED',idempotency_key:randomBytes(32).toString('hex'),payload_hash:'a'.repeat(64),...changes});
 await check('All tables retain FORCE RLS; private receipts have no API grants',async()=>{
  const tables=(await db.query("select relname,relrowsecurity,relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and relkind='r'")).rows;assert.ok(tables.every(t=>t.relrowsecurity&&t.relforcerowsecurity));
  for(const role of ['anon','authenticated','service_role'])for(const operation of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'])assert.equal((await one('select has_table_privilege($1,$2,$3) as allowed',[role,'zaya_private.meta_webhook_events',operation])).allowed,false);
 });
 await check('Anon/common cannot read admin settings/notification recipients or write logs',async()=>{
  await rejected(()=>asRole(db,'anon',{},()=>db.query('select * from public.booking_settings')),'42501');
  assert.equal((await asRole(db,'authenticated',commonClaims,()=>db.query('select * from public.booking_settings'))).rows.length,0);
  await rejected(()=>asRole(db,'authenticated',commonClaims,()=>db.query("select public.admin_notification_settings(true,'+5511998765432',null)")),'42501');
  await rejected(()=>asRole(db,'anon',{},()=>db.query("select public.admin_notification_settings(true,'+5511998765432',null)")),'42501');
  await rejected(()=>asRole(db,'authenticated',adminClaims,()=>db.query("insert into public.notification_logs(customer_id,channel,template_key,destination_masked) values($1,'whatsapp','fixture','***')",[profile])),'42501');
 });
 await check('Admin saves one/two E164 recipients, audit records names only; financial rules unchanged',async()=>{
  const before=await one('select deposit_percentage,balance_due_days,cancellation_days from public.booking_settings');
  for(const second of [null,'+12025550123']){const result=await asRole(db,'authenticated',adminClaims,()=>one("select public.admin_notification_settings(true,'+5511998765432',$1) as result",[second]));assert.equal(result.result.phone2,second);}
  assert.deepEqual(await one('select deposit_percentage,balance_due_days,cancellation_days from public.booking_settings'),before);
  const audits=(await db.query("select metadata from public.audit_logs where entity_type='booking_settings'")).rows;assert.ok(audits.length>=2);assert.ok(!JSON.stringify(audits).includes('551199876'));
 });
 await check('DB rejects missing primary, duplicate recipients and malformed E164',async()=>{
  for(const [enabled,first,second]of [[true,null,null],[true,'+5511998765432','+5511998765432'],[false,null,'+12025550123'],[true,'bad',null]])await rejected(()=>asRole(db,'authenticated',adminClaims,()=>db.query('select public.admin_notification_settings($1,$2,$3)',[enabled,first,second])),'22023');
 });
 await check('Admin membership revocation is checked freshly, not email or claims',async()=>{
  await db.query('update zaya_private.admin_memberships set is_active=false where user_id=$1',[admin]);await rejected(()=>asRole(db,'authenticated',adminClaims,()=>db.query("select public.admin_notification_settings(false,null,null)")),'42501');await db.query('update zaya_private.admin_memberships set is_active=true where user_id=$1',[admin]);
 });
 await check('Booking IDOR ownership preserved; admin reads both, common only own',async()=>{
  const records=(await asRole(db,'authenticated',commonClaims,()=>db.query('select id from public.bookings'))).rows;assert.deepEqual(records.map(r=>r.id),[booking]);
  assert.equal((await asRole(db,'authenticated',adminClaims,()=>db.query('select id from public.bookings'))).rows.length,2);
  assert.equal((await asRole(db,'authenticated',commonClaims,()=>db.query('select id from public.bookings where id=$1',[foreignBooking]))).rows.length,0);
 });
 await check('Gateway commands/ingest reject missing or wrong capability before effects',async()=>{
  for(const k of [null,'bad','b'.repeat(64)]){await rejected(()=>command('prepare',prepareDoc(),k),'42501');await rejected(()=>ingest([],k),'42501');}
  assert.equal((await one('select count(*)::int as n from public.notification_logs')).n,0);
 });
 const document=prepareDoc(),prepared=await command('prepare',document);
 await check('Notification prepare is durable idempotent; changed recipient/hash cannot reuse identity',async()=>{
  assert.equal(prepared.prepared,true);const again=await command('prepare',document);assert.equal(again.id,prepared.id);assert.equal(again.prepared,false);
  for(const changes of [{recipient:'+12025550123'},{payload_hash:'b'.repeat(64)},{booking_id:foreignBooking}])await rejected(()=>command('prepare',{...document,...changes}),'22023');
  const row=await one('select * from public.notification_logs where id=$1',[prepared.id]);assert.equal(row.provider,'meta_whatsapp');assert.equal(row.booking_id,booking);assert.ok(row.destination_masked.includes('***'));assert.equal(row.recipient_e164,document.recipient);
 });
 await check('Customer-scoped booking does not expose administrative recipient logs',async()=>{
  assert.equal((await asRole(db,'authenticated',commonClaims,()=>db.query('select * from public.notification_logs'))).rows.length,0);assert.equal((await asRole(db,'authenticated',adminClaims,()=>db.query('select * from public.notification_logs'))).rows.length,1);
 });
 const timestamp=String(Math.floor(Date.now()/1000));
 await command('accept',{id:prepared.id,provider_message_id:'wamid.fixture-1'});
 const receipt=(status,extra={})=>({id:'wamid.fixture-1',kind:'status',status,timestamp,...extra});
 await check('Status sent/delivered/read, duplicate callbacks and out-of-order events cannot regress',async()=>{
  for(const status of ['sent','delivered','read']){assert.equal((await ingest([receipt(status)])).processed,1);assert.equal((await one('select status from public.notification_logs where id=$1',[prepared.id])).status,status);assert.equal((await ingest([receipt(status)])).duplicates,1);}
  await ingest([receipt('sent',{timestamp:String(Number(timestamp)+1)}),receipt('failed',{timestamp:String(Number(timestamp)+2),error_code:131000})]);assert.equal((await one('select status from public.notification_logs where id=$1',[prepared.id])).status,'read');
 });
 await check('Failed callback sanitizes errors; late delivery clears failure and cannot be undone',async()=>{
  const p=await command('prepare',prepareDoc());await command('accept',{id:p.id,provider_message_id:'wamid.failure'});
  await ingest([{...receipt('failed',{error_code:131000}),id:'wamid.failure'}]);let row=await one('select status,error_key,error_code from public.notification_logs where id=$1',[p.id]);assert.deepEqual(row,{status:'failed',error_key:'META_DELIVERY_FAILED',error_code:131000});
  await ingest([{...receipt('delivered'),id:'wamid.failure'}]);row=await one('select status,error_key,error_code from public.notification_logs where id=$1',[p.id]);assert.deepEqual(row,{status:'delivered',error_key:null,error_code:null});
 });
 await check('Callbacks received before provider ID assignment are reconciled exactly once',async()=>{
  const p=await command('prepare',prepareDoc());await ingest([{...receipt('read'),id:'wamid.early'}]);await command('accept',{id:p.id,provider_message_id:'wamid.early'});assert.equal((await one('select status from public.notification_logs where id=$1',[p.id])).status,'read');assert.equal((await one("select notification_id from zaya_private.meta_webhook_events where provider_message_id='wamid.early'")).notification_id,p.id);
 });
 await check('Inbound/unknown receipts have no commercial side effects; raw content rejected',async()=>{
  const before=await one('select (select count(*) from public.bookings)::int as bookings,(select count(*) from public.payments)::int as payments,(select count(*) from public.availability_holds)::int as holds');
  await ingest([{id:'wamid.inbound',kind:'inbound',timestamp}]);assert.deepEqual(await ingest([{id:'wamid.inbound',kind:'inbound',timestamp}]),{processed:0,duplicates:1});
  for(const event of [{...receipt('read'),body:'private'},receipt('unknown'),{kind:'status',status:'sent',timestamp},receipt('read',{timestamp:'1'})])await rejected(()=>ingest([event]),'22023');
  assert.deepEqual(await one('select (select count(*) from public.bookings)::int as bookings,(select count(*) from public.payments)::int as payments,(select count(*) from public.availability_holds)::int as holds'),before);
 });
 await check('Provider ID immutable/unique, no legacy NULL customer loophole, receipts cannot be deleted',async()=>{
  await rejected(()=>command('accept',{id:prepared.id,provider_message_id:'wamid.repoint'}),'23514');
  const p=await command('prepare',prepareDoc({booking_id:null}));await rejected(()=>command('accept',{id:p.id,provider_message_id:'wamid.fixture-1'}),'23505');
  await rejected(()=>db.query("insert into public.notification_logs(channel,template_key,destination_masked) values('whatsapp','fixture','***')"),'23514');
  await rejected(()=>db.query('delete from zaya_private.meta_webhook_events'),'23514');
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/phase3a-database.json',JSON.stringify({environment:'disposable PostgreSQL only; no remote migration',results},null,2));console.log(results.length+' Phase 3A database groups passed.');
} catch(error) {console.error('Phase 3A database test failed: '+(error.code||error.name));process.exitCode=1;} finally {await db.close();}
