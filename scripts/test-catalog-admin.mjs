import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTestDatabase, asRole } from '../tests/backend/database.mjs';
const db=await createTestDatabase(),results=[];
const one=async(sql,p=[]) => (await db.query(sql,p)).rows[0];
const id=async(sql,p=[]) => (await one(sql+' returning id',p)).id;
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
const denied=async(fn,code)=>assert.rejects(fn,e=>{assert.equal(e.code,code,'Expected database denial code');return true;});
try {
 const admin=await id('insert into auth.users(id) values(gen_random_uuid())');
 const session=await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)',[admin]);
 await db.query('insert into zaya_private.admin_memberships(user_id) values($1)',[admin]);
 const claims={sub:admin,session_id:session};
 const authorized=fn=>asRole(db,'authenticated',claims,fn);
 const cat=await id("insert into public.categories(name,slug) values('Local','local')");
 const create=async(slug)=>{
  const stock=await id('insert into public.inventory_items(name,internal_code) values($1,$1)',[slug]);
  const combo=await id('insert into public.combos(name,slug,price_cents) values($1,$1,1000)',[slug]);
  await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,stock]);
  return {stock,combo,product:await id('insert into public.products(name,slug,category_id,combo_id,price_cents) values($1,$1,$2,$3,1000)',[slug,cat,combo])};
 };
 const base=await create('base'),extra=await create('extra'),third=await create('third');
 await check('Mandatory stock add/remove uses existing composition RPC and audits history',async()=>{
  const change=resources=>authorized(()=>db.query('select public.admin_set_product_components($1,$2::uuid[])',[base.product,resources]));
  await change([base.stock,third.stock]);
  assert.equal((await one('select count(*)::int n from public.combo_items where combo_id=$1 and archived_at is null',[base.combo])).n,2);
  await change([base.stock]);
  const archived=await one('select id,archived_at from public.combo_items where combo_id=$1 and inventory_item_id=$2',[base.combo,third.stock]);assert.ok(archived.archived_at);
  assert.ok((await db.query('select id from public.audit_logs where entity_id=$1 and actor_id=$2',[archived.id,admin])).rows.length);
  await denied(()=>change([]),'22023');await denied(()=>change([randomUUID()]),'22023');
 });
 const photo=(p,action,image=null,document={})=>authorized(()=>one('select public.admin_product_photo($1,$2,$3,$4::jsonb) as id',[p,action,image,JSON.stringify(document)]));
 const register=p=>photo(p,'register',null,{storage_path:`product/${p}/${randomUUID()}.webp`,alt_text:'Foto real de teste local'});
 const first=(await register(base.product)).id,second=(await register(base.product)).id;
 await check('First photo becomes the only principal',async()=>assert.deepEqual((await db.query('select id from public.product_images where is_primary')).rows.map(r=>r.id),[first]));
 await check('Main switch and alt update audited under admin UUID',async()=>{
  await photo(base.product,'primary',second);await photo(base.product,'alt',second,{alt_text:'Painel e mesa'});
  assert.equal((await one('select alt_text from public.product_images where id=$1',[second])).alt_text,'Painel e mesa');
  assert.ok((await db.query("select actor_id from public.audit_logs where entity_id=$1 and actor_id=$2",[second,admin])).rows.length);
 });
 await check('Exact reorder persists and principal archive promotes first active',async()=>{
  await photo(base.product,'reorder',null,{order:[second,first]});
  assert.equal((await one('select sort_order from public.product_images where id=$1',[first])).sort_order,1);
  await photo(base.product,'archive',second);
  assert.equal((await one('select is_primary from public.product_images where id=$1',[first])).is_primary,true);
 });
 const foreign=(await register(extra.product)).id;
 await check('UUID IDOR, duplicate, missing and foreign order denied',async()=>{
  await denied(()=>photo(base.product,'primary',foreign),'22023');
  for(const order of [[foreign],[first,first],[],['invalid']]) await denied(()=>photo(base.product,'reorder',null,{order}),'22023');
  await denied(()=>photo(randomUUID(),'primary',first),'22023');
 });
 await check('Invalid paths, traversal, URLs and empty alt rejected',async()=>{
  for(const path of [`product/${extra.product}/${randomUUID()}.webp`,'../private.webp','https://example.com/a.webp']) await denied(()=>photo(base.product,'register',null,{storage_path:path,alt_text:'Photo'}),'22023');
  await denied(()=>photo(base.product,'alt',first,{alt_text:' '}),'22023');
 });
 await check('Limit is twenty active photos; archived photo cannot be reused',async()=>{
  for(let n=1;n<20;n++) await register(base.product);
  await denied(()=>register(base.product),'23514');
  await denied(()=>authorized(()=>db.query('update public.product_images set archived_at=null where id=$1',[second])),'23514');
 });
 await check('Empty gallery is valid; public hides archived photos',async()=>{
  await photo(extra.product,'archive',foreign);
  assert.equal((await asRole(db,'anon',{},()=>one('select count(*)::int as n from public.product_images where product_id=$1',[extra.product]))).n,0);
 });
 let association;
 await check('Admin creates, reprices, orders, disables and archives independent addon',async()=>{
  association=await authorized(()=>id('insert into public.product_addons(product_id,addon_product_id,price_override_cents) values($1,$2,500)',[base.product,extra.product]));
  await authorized(()=>db.query('update public.product_addons set price_override_cents=750,sort_order=2,is_active=false where id=$1',[association]));
  assert.equal(Number((await one('select price_override_cents from public.product_addons where id=$1',[association])).price_override_cents),750);
  await authorized(()=>db.query('update public.product_addons set is_active=true where id=$1',[association]));
  const secondOffer=await authorized(()=>id('insert into public.product_addons(product_id,addon_product_id,sort_order) values($1,$2,1)',[base.product,third.product]));
  assert.deepEqual((await authorized(()=>db.query('select id from public.product_addons where product_id=$1 and archived_at is null order by sort_order,id',[base.product]))).rows.map(row=>row.id),[secondOffer,association]);
  await authorized(()=>db.query('update public.product_addons set sort_order=0 where id=$1',[association]));
  assert.deepEqual((await authorized(()=>db.query('select id from public.product_addons where product_id=$1 and archived_at is null order by sort_order,id',[base.product]))).rows.map(row=>row.id),[association,secondOffer]);
  await denied(()=>authorized(()=>db.query('update public.product_addons set price_override_cents=-1 where id=$1',[association])),'23514');
  await authorized(()=>db.query('update public.product_addons set is_active=false,archived_at=now() where id=$1',[secondOffer]));
  assert.equal((await one('select count(*)::int n from public.combo_items where combo_id=$1 and archived_at is null',[base.combo])).n,1);
 });
 await check('Addon needs own composition, forbids cycles/self and identity changes',async()=>{
  const bare=await id("insert into public.products(name,slug,category_id,price_cents,is_active) values('Bare','bare',$1,500,false)",[cat]);
  await denied(()=>authorized(()=>db.query('insert into public.product_addons(product_id,addon_product_id) values($1,$2)',[base.product,bare])),'22023');
  await denied(()=>authorized(()=>db.query('insert into public.product_addons(product_id,addon_product_id) values($1,$2)',[extra.product,base.product])),'23514');
  await denied(()=>authorized(()=>db.query('insert into public.product_addons(product_id,addon_product_id) values($1,$1)',[base.product])),'23514');
  await denied(()=>authorized(()=>db.query('update public.product_addons set addon_product_id=$1 where id=$2',[third.product,association])),'23514');
 });
 await check('Anon, common user and forged admin cannot mutate/read addon administration',async()=>{
  await asRole(db,'anon',{},async()=>{await denied(()=>db.query('select * from public.product_addons'),'42501');await denied(()=>db.query('select public.admin_product_photo($1,\'archive\',$2)',[base.product,first]),'42501');});
  await asRole(db,'authenticated',{sub:randomUUID(),role:'admin',user_metadata:{role:'admin'}},async()=>{
   assert.equal((await one('select count(*)::int n from public.product_addons')).n,0);
   await denied(()=>db.query('insert into public.product_addons(product_id,addon_product_id) values($1,$2)',[base.product,third.product]),'42501');
   await denied(()=>db.query('select public.admin_product_photo($1,\'archive\',$2)',[base.product,first]),'42501');
   assert.equal((await db.query('update public.product_addons set is_active=false where id=$1 returning id',[association])).rows.length,0);
  });
 });
 await check('Busy extra denied by unchanged server availability; base remains free',async()=>{
  const key=randomBytes(32).toString('hex'),date=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
  await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
  await db.query("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Local test')",[extra.stock,date]);
  const call=items=>asRole(db,'anon',{},async()=> (await one('select public.commerce_cart($1,$2,$3::jsonb,$4::date,\'validate\') result',[key,randomBytes(32).toString('hex'),JSON.stringify(items),date])).result);
  const row=p=>({product_id:p,quantity:1});
  assert.equal((await call([row(base.product)])).status,'AVAILABLE');
  assert.equal((await call([row(base.product),row(extra.product)])).items[1].status,'UNAVAILABLE');
  await authorized(()=>db.query('update public.product_addons set is_active=false,archived_at=now() where id=$1',[association]));
 });
 await check('Addon grants/RLS preserve archive history and prohibit privileged frontend roles',async()=>{
  await denied(()=>authorized(()=>db.query('delete from public.product_addons where id=$1',[association])),'42501');
  const row=await one("select relrowsecurity,relforcerowsecurity from pg_class where oid='public.product_addons'::regclass");assert.ok(row.relrowsecurity&&row.relforcerowsecurity);
  assert.equal((await one("select has_table_privilege('service_role','public.product_addons','INSERT') ok")).ok,false);
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/catalog-admin.json',JSON.stringify({environment:'isolated PostgreSQL, no production data',results},null,2));
} catch(error) {console.error('Catalog database test failed: '+(error.code||error.name)+': '+(error.code ? 'database rejection' : error.message));process.exitCode=1;} finally {await db.close();}
