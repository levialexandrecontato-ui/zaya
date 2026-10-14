import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTestDatabase, asRole } from '../tests/backend/database.mjs';

const db = await createTestDatabase();
const results = [];
async function check(name, action) {
  await action(); results.push({ name, status: 'passed' }); console.log(`PASS ${name}`);
}
async function rejects(sql, params = [], code) {
  try { await db.query(sql, params); assert.fail('Database accepted an invalid operation'); }
  catch (error) {
    assert.notEqual(error.code, 'ERR_ASSERTION', 'Database accepted an invalid operation');
    if (code) assert.equal(error.code, code);
  }
}
async function one(sql, params = []) { return (await db.query(sql, params)).rows[0]; }
async function id(sql, params = []) { return (await one(`${sql} returning id`, params)).id; }
try {
  await check('Future public/private functions deny API roles by default', async () => {
    for (const schema of ['public','zaya_private']) {
      await db.exec(`create function ${schema}.future_privilege_probe() returns integer language sql as 'select 1'`);
      for (const role of ['anon','authenticated','service_role']) {
        assert.equal((await one('select has_function_privilege($1,$2,\'EXECUTE\') as allowed',[role,`${schema}.future_privilege_probe()`])).allowed,false);
      }
      await db.exec(`drop function ${schema}.future_privilege_probe()`);
    }
  });
  const a = await id('insert into auth.users(id) values(gen_random_uuid())');
  const b = await id('insert into auth.users(id) values(gen_random_uuid())');
  const admin = await id('insert into auth.users(id) values(gen_random_uuid())');
  const session = await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)', [admin]);
  const membership = await id('insert into zaya_private.admin_memberships(user_id) values($1)', [admin]);
  const pa = await id('insert into public.profiles(auth_user_id,full_name) values($1,$2)', [a, 'Fixture A']);
  const pb = await id('insert into public.profiles(auth_user_id,full_name) values($1,$2)', [b, 'Fixture B']);
  const addressB = await id("insert into public.customer_addresses(customer_id,recipient_name,postal_code,street,number,neighborhood,city,state) values($1,'Fixture B','12345678','Rua teste','1','Centro','Jacareí','SP')",[pb]);
  const category = await id("insert into public.categories(name,slug) values('Fixture','fixture')");
  const product = await id("insert into public.products(category_id,name,slug,price_cents,is_active) values($1,'Original','original',20000,false)",[category]);
  const inactive = await id("insert into public.products(category_id,name,slug,price_cents,is_active) values($1,'Hidden','hidden',20000,false)",[category]);
  const inventory = await id("insert into public.inventory_items(name,internal_code) values('Unit','UNIT-1')");
  const combo = await id("insert into public.combos(name,slug,price_cents) values('Combo','combo',20000)");
  await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,inventory]);
  await db.query('update public.products set combo_id=$2,is_active=true where id=$1',[product,combo]);
  const booking = customer => id("insert into public.bookings(customer_id,source,event_date) values($1,'admin','2030-06-30')",[customer]);
  const ba = await booking(pa); const bb = await booking(pb);
  const itemB = await id("insert into public.booking_items(booking_id,product_id,quantity,name_snapshot,unit_price_cents) values($1,$2,1,'forged',1)",[bb,product]);
  await id("insert into public.booking_items(booking_id,product_id,quantity) values($1,$2,1)",[ba,product]);
  const payB = await id("insert into public.payments(booking_id,type,amount_cents,provider,provider_payment_id) values($1,'deposit',10000,'fixture','external-1')",[bb]);
  const refundB = await id("insert into public.refunds(payment_id,booking_id,amount_cents,reason) values($1,$2,5000,'Fixture')",[payB,bb]);
  await id("insert into public.payment_attempts(payment_id,provider,idempotency_key) values($1,'fixture','idempotency-1')",[payB]);

  await check('All 24 public tables have RLS and FORCE RLS', async () => {
    const { rows } = await db.query("select relname,relrowsecurity,relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'");
    assert.equal(rows.length,24); assert.ok(rows.every(r=>r.relrowsecurity && r.relforcerowsecurity));
  });
  await check('Anonymous cannot read any sensitive table or alter settings', () => asRole(db,'anon',{},async()=>{
    for (const table of ['profiles','customer_addresses','inventory_items','combo_items','booking_settings','bookings','booking_items','booking_status_history','availability_holds','availability_blocks','payments','payment_attempts','refunds','notification_logs','audit_logs']) {
      await rejects(`select * from public.${table}`, [], '42501');
    }
    await rejects('update public.booking_settings set deposit_percentage=1',[],'42501');
    await rejects('select public.current_admin_access()',[],'42501');
    assert.deepEqual((await db.query('select id from public.products')).rows.map(r=>r.id),[product]);
  }));
  await check('Customer A cannot access valid UUIDs belonging to B', () => asRole(db,'authenticated',{sub:a},async()=>{
    for (const [table,foreignId] of [['profiles',pb],['customer_addresses',addressB],['bookings',bb],['booking_items',itemB],['payments',payB],['refunds',refundB]]) {
      assert.equal((await db.query(`select id from public.${table} where id=$1`,[foreignId])).rows.length,0,table);
    }
    assert.equal((await db.query('select id from public.profiles')).rows.length,1);
    assert.equal((await db.query('select id from public.bookings')).rows.length,1);
    assert.equal((await db.query('update public.booking_settings set deposit_percentage=1 returning id')).rows.length,0);
    await rejects('insert into public.booking_settings default values',[],'42501');
    for (const table of ['bookings','payments','refunds','profiles']) {
      await rejects(`update public.${table} set id=id`,[],'42501');
      await rejects(`delete from public.${table}`,[],'42501');
      await rejects(`insert into public.${table} default values`,[],'42501');
    }
  }));
  await check('Customer B sees their own records only',()=>asRole(db,'authenticated',{sub:b},async()=>{
    assert.deepEqual((await db.query('select id from public.payments')).rows.map(r=>r.id),[payB]);
    assert.deepEqual((await db.query('select id from public.refunds')).rows.map(r=>r.id),[refundB]);
  }));
  await check('User metadata / forged role claims cannot grant admin',()=>asRole(db,'authenticated',{sub:a,role:'admin',user_metadata:{role:'admin'},app_metadata:{role:'admin'}},async()=>{
    assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false);
    assert.equal((await db.query('select * from public.audit_logs')).rows.length,0);
    await rejects("insert into zaya_private.admin_memberships(user_id) values(auth.uid())",[],'42501');
    await rejects('select * from zaya_private.admin_memberships',[],'42501');
  }));
  await check('Admin requires DB membership and live Auth session; financial writes denied',()=>asRole(db,'authenticated',{sub:admin,session_id:session},async()=>{
    assert.equal((await one('select public.current_admin_access() as allowed')).allowed,true);
    assert.equal((await db.query('select id from public.bookings')).rows.length,2);
    assert.ok((await db.query('select id from public.audit_logs')).rows.length>0);
    for(const table of ['bookings','payments','refunds','audit_logs']) await rejects(`update public.${table} set id=id`,[],'42501');
    await rejects('delete from public.audit_logs',[],'42501');
  }));
  await check('Revoked membership takes effect immediately',async()=>{
    await db.query('update zaya_private.admin_memberships set is_active=false where id=$1',[membership]);
    await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
    await db.query('update zaya_private.admin_memberships set is_active=true where id=$1',[membership]);
  });
  await check('Missing/revoked session cannot access admin',async()=>{
    await asRole(db,'authenticated',{sub:admin},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
    await db.query('delete from auth.sessions where id=$1',[session]);
    await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,admin]);
  });
  await check('Banned/deleted/anonymous admins and expired or mismatched sessions are rejected',async()=>{
    for(const field of ['banned_until','deleted_at']) {
      await db.query(`update auth.users set ${field}=now()+interval '1 hour' where id=$1`,[admin]);
      await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
      await db.query(`update auth.users set ${field}=null where id=$1`,[admin]);
    }
    await db.query('update auth.users set is_anonymous=true where id=$1',[admin]);
    await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
    await db.query('update auth.users set is_anonymous=false where id=$1',[admin]);
    await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[session]);
    await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
    await db.query('update auth.sessions set not_after=null where id=$1',[session]);
    await asRole(db,'authenticated',{sub:a,session_id:session},async()=>assert.equal((await one('select public.current_admin_access() as allowed')).allowed,false));
  });
  await check('Database derives item prices, booking total, deposit, balance and deadlines',async()=>{
    const item = await one('select * from public.booking_items where id=$1',[itemB]);
    assert.equal(item.name_snapshot,'Original'); assert.equal(item.unit_price_cents,20000);
    const row = await one('select * from public.bookings where id=$1',[bb]);
    assert.equal(row.total_cents,20000); assert.equal(row.deposit_cents,10000); assert.equal(row.balance_cents,10000);
    const dates = await one('select balance_due_date::text,cancellation_deadline::text from public.bookings where id=$1',[bb]);
    assert.equal(dates.balance_due_date,'2030-06-20'); assert.equal(dates.cancellation_deadline,'2030-06-20');
    const eligibility = await one("select date '2030-06-20' <= cancellation_deadline as day20, date '2030-06-21' <= cancellation_deadline as day21 from public.bookings where id=$1",[bb]);
    assert.deepEqual(eligibility,{day20:true,day21:false});
    assert.equal(row.deposit_cents * row.nonpayment_refund_percentage_snapshot / 100,5000);
  });
  await check('Historical snapshots survive catalog/settings changes',async()=>{
    await db.query('update public.products set price_cents=17900,name=$1 where id=$2',['Changed',product]);
    await db.exec('update public.booking_settings set deposit_percentage=30');
    assert.equal((await one('select deposit_percentage_snapshot from public.bookings where id=$1',[bb])).deposit_percentage_snapshot,50);
    assert.equal((await one('select unit_price_cents from public.booking_items where id=$1',[itemB])).unit_price_cents,20000);
    const newer = await booking(pa);
    assert.equal((await one('select deposit_percentage_snapshot from public.bookings where id=$1',[newer])).deposit_percentage_snapshot,30);
  });
  await check('Duplicate public code rejected; sequence crosses six digits without truncation',async()=>{
    const code = (await one('select public_code from public.bookings where id=$1',[bb])).public_code;
    await rejects("insert into public.bookings(customer_id,source,event_date,public_code) values($1,'admin','2030-06-30',$2)",[pa,code],'23505');
    await db.exec("select setval('zaya_private.booking_public_code_seq',999999)");
    const row = await one("insert into public.bookings(customer_id,source,event_date) values($1,'admin','2030-06-30') returning public_code",[pa]);
    assert.equal(row.public_code,'ZF-1000000');
  });
  await check('Duplicate provider payment / refund references and idempotency keys rejected',async()=>{
    await rejects("insert into public.payments(booking_id,type,amount_cents,provider,provider_payment_id) values($1,'deposit',100,'fixture','external-1')",[bb],'23505');
    await rejects("insert into public.payment_attempts(payment_id,provider,idempotency_key) values($1,'fixture','idempotency-1')",[payB],'23505');
    await db.query("update public.refunds set provider_refund_id='refund-1' where id=$1",[refundB]);
    await rejects("insert into public.refunds(payment_id,booking_id,amount_cents,reason,provider_refund_id) values($1,$2,100,'Fixture','refund-1')",[payB,bb],'23505');
  });
  await check('Negative money, percentages >100, invalid sum, zero quantity, invalid dates and missing FK rejected',async()=>{
    await rejects('update public.products set price_cents=-1 where id=$1',[product],'23514');
    await rejects('update public.booking_settings set deposit_percentage=101',[],'23514');
    await rejects('update public.booking_settings set nonpayment_refund_percentage_of_deposit=49',[],'23514');
    await rejects('insert into public.booking_items(booking_id,product_id,quantity) values($1,$2,0)',[ba,product],'23514');
    await rejects("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,'2030-06-30','2030-06-20','Fixture')",[inventory],'23514');
    await rejects("insert into public.bookings(customer_id,source,event_date) values($1,'admin','2030-02-30')",[pa],'22008');
    await rejects("insert into public.products(category_id,name,slug,price_cents) values(gen_random_uuid(),'Orphan','orphan',100)",[],'23503');
    await rejects('insert into public.combo_items(combo_id,inventory_item_id,quantity) values($1,$2,2)',[combo,inventory],'23514');
    await rejects("insert into public.refunds(payment_id,booking_id,amount_cents,reason) values($1,$2,100,'Mismatch')",[payB,ba],'23503');
  });
  await check('UUIDs/creation dates immutable; DELETE/TRUNCATE and historical rewrites rejected',async()=>{
    await rejects('update public.profiles set id=gen_random_uuid() where id=$1',[pa],'23514');
    await rejects('update public.profiles set created_at=now()+interval \'1 day\' where id=$1',[pa],'23514');
    await rejects('delete from public.products where id=$1',[inactive],'23514');
    await rejects('truncate public.audit_logs',[],'23514');
    await rejects('update public.booking_items set unit_price_cents=1 where id=$1',[itemB],'23514');
    await rejects('update public.audit_logs set metadata=\'{}\'',[],'23514');
    await rejects('update public.payments set amount_cents=1 where id=$1',[payB],'23514');
    await rejects('update public.bookings set total_cents=1 where id=$1',[bb],'23514');
    await rejects('update public.bookings set deposit_percentage_snapshot=1 where id=$1',[bb],'23514');
  });
  await check('Status history and audit are generated atomically; contracted items frozen',async()=>{
    await db.query("update public.bookings set status='confirmed' where id=$1",[bb]);
    const history = (await db.query('select from_status,to_status from public.booking_status_history where booking_id=$1 order by created_at,id',[bb])).rows;
    assert.equal(history.length,2); assert.ok(history.some(h=>h.from_status==='draft' && h.to_status==='confirmed'));
    assert.ok((await one('select confirmed_at from public.bookings where id=$1',[bb])).confirmed_at);
    await rejects('insert into public.booking_items(booking_id,product_id,quantity) values($1,$2,1)',[bb,product],'23514');
    await db.query("update public.bookings set status='cancelled_by_admin' where id=$1",[bb]);
    await rejects("update public.bookings set status='confirmed' where id=$1",[bb],'23514');
    const audit = (await db.query('select metadata from public.audit_logs')).rows;
    assert.ok(audit.every(r=>Object.keys(r.metadata).length===1 && r.metadata.changed_columns.every(c=>typeof c==='string')));
    assert.ok(!JSON.stringify(audit).includes('Fixture B'));
  });
  await check('Active/converted holds exclude duplicate physical item/date',async()=>{
    const hold = await id("insert into public.availability_holds(customer_id,inventory_item_id,event_date,start_at,end_at,expires_at) values($1,$2,'2030-06-30','2030-06-30T12:00:00Z','2030-07-01T12:00:00Z',now()+interval '1 hour')",[pa,inventory]);
    await rejects("insert into public.availability_holds(customer_id,inventory_item_id,event_date,start_at,end_at,expires_at) values($1,$2,'2030-06-30','2030-06-30T12:00:00Z','2030-07-01T12:00:00Z',now()+interval '1 hour')",[pb,inventory],'23P01');
    await db.query("update public.availability_holds set status='released' where id=$1",[hold]);
    await id("insert into public.availability_holds(customer_id,inventory_item_id,event_date,start_at,end_at,expires_at) values($1,$2,'2030-06-30','2030-06-30T12:00:00Z','2030-07-01T12:00:00Z',now()+interval '1 hour')",[pb,inventory]);
    assert.equal((await one('select count(*)::integer as n from public.availability_holds')).n,2);
  });
  await check('Storage public read, customer writes denied, authorized admin writes only to product bucket',async()=>{
    await db.exec("insert into storage.buckets(id,name,public) values('other-private','other-private',false)");
    await asRole(db,'anon',{},async()=>{
      await rejects("insert into storage.objects(bucket_id,name) values('zaya-product-images','anon.png')",[],'42501');
    });
    await asRole(db,'authenticated',{sub:a},async()=>await rejects("insert into storage.objects(bucket_id,name) values('zaya-product-images','a.png')",[],'42501'));
    await asRole(db,'authenticated',{sub:admin,session_id:session},async()=>{
      await db.exec("insert into storage.objects(bucket_id,name) values('zaya-product-images','admin.png')");
      await rejects("insert into storage.objects(bucket_id,name) values('other-private','admin.png')",[],'42501');
    });
    await asRole(db,'anon',{},async()=>{
      assert.equal((await db.query('select * from storage.objects')).rows.length,1);
      assert.equal((await db.query("update storage.objects set name='forged.png' returning id")).rows.length,0);
      assert.equal((await db.query('delete from storage.objects returning id')).rows.length,0);
    });
  });
  await check('Server role can run derived draft inserts but cannot change audit or promote users',()=>asRole(db,'service_role',{role:'service_role'},async()=>{
    const serverBooking=await booking(pa);
    await id('insert into public.booking_items(booking_id,product_id,quantity) values($1,$2,1)',[serverBooking,product]);
    const values=await one('select total_cents,deposit_cents from public.bookings where id=$1',[serverBooking]);
    assert.deepEqual(values,{total_cents:17900,deposit_cents:5370});
    await rejects("insert into zaya_private.admin_memberships(user_id) values($1)",[a],'42501');
    await rejects('update public.audit_logs set id=id',[],'42501');
    await rejects('insert into public.booking_status_history default values',[],'42501');
    await rejects('delete from public.bookings where id=$1',[serverBooking],'42501');
  }));
  await check('Finished attempts/refunds cannot be repurposed; retries preserve the old UUID',async()=>{
    const attempt=await id("insert into public.payment_attempts(payment_id,provider,idempotency_key) values($1,'fixture','retry-first')",[payB]);
    await db.query("update public.payment_attempts set status='failed' where id=$1",[attempt]);
    await rejects("update public.payment_attempts set status='pending' where id=$1",[attempt],'23514');
    const retry=await id("insert into public.payment_attempts(payment_id,provider,idempotency_key) values($1,'fixture','retry-next')",[payB]);
    assert.notEqual(attempt,retry);
    assert.equal((await one('select status from public.payment_attempts where id=$1',[attempt])).status,'failed');
    const refund=await id("insert into public.refunds(payment_id,booking_id,amount_cents,reason) values($1,$2,100,'Fixture failure')",[payB,bb]);
    await db.query("update public.refunds set status='failed' where id=$1",[refund]);
    await rejects("update public.refunds set status='pending' where id=$1",[refund],'23514');
    await rejects('update public.payments set amount_cents=-1 where id=$1',[payB],'23514');
  });
  const inventoryReport = {
    postgresVersion: (await db.query('select version() as version')).rows[0].version,
    tables: (await db.query("select n.nspname as schema,c.relname as table,c.relrowsecurity as rls,c.relforcerowsecurity as force_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and c.relkind='r' order by 1,2")).rows,
    policies: (await db.query("select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname in ('public','zaya_private','storage') order by 1,2,3")).rows,
    grants: (await db.query("select table_schema,table_name,grantee,privilege_type from information_schema.role_table_grants where table_schema in ('public','zaya_private') and grantee in ('anon','authenticated','service_role','PUBLIC') order by 1,2,3,4")).rows,
    constraints: (await db.query("select n.nspname as schema,c.relname as table,con.conname,pg_get_constraintdef(con.oid) as definition from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') order by 1,2,3")).rows,
    indexes: (await db.query("select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname in ('public','zaya_private') order by 1,2,3")).rows,
    functions: (await db.query("select n.nspname as schema,p.proname,p.prosecdef as security_definer,p.proconfig,p.proacl::text as grants from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='zaya_private' or (n.nspname='public' and p.proname='current_admin_access') order by 1,2")).rows,
    triggers: (await db.query("select event_object_schema,event_object_table,trigger_name,action_statement from information_schema.triggers where event_object_schema in ('public','zaya_private') order by 1,2,3")).rows,
  };
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/backend-security.json',JSON.stringify({environment:'Local PostgreSQL WASM; Auth/Storage fixture schemas, no remote project',results,inventory:inventoryReport},null,2));
  console.log(`${results.length} security/integrity groups passed. Inventory: test-results/backend-security.json`);
} finally { await db.close(); }
