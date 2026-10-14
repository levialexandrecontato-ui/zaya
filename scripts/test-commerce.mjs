import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTestDatabase, asRole } from '../tests/backend/database.mjs';

const db=await createTestDatabase(); const results=[];
const key=randomBytes(32).toString('hex'); const token=()=>randomBytes(32).toString('hex');
const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
const id=async(sql,params=[]) => (await one(sql+' returning id',params)).id;
const check=async(name,action)=>{await action();results.push({name,status:'passed'});console.log('PASS '+name);};
const denied=async(action,code='42501')=>{await assert.rejects(action,error=>error.code===code);};
const date=new Date(Date.now()+40*86400000).toISOString().slice(0,10);
const call=async(items,event=date,action='validate',cart=token(),gateway=key)=>asRole(db,'anon',{},async()=>
  (await one('select public.commerce_cart($1,$2,$3::jsonb,$4::date,$5) as result',[gateway,cart,JSON.stringify(items),event,action])).result);
try {
  await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
  const category=await id("insert into public.categories(name,slug) values('Testes','testes')");
  const resource=await id("insert into public.inventory_items(name,internal_code) values('Mesa QA','QA-MESA')");
  const resource2=await id("insert into public.inventory_items(name,internal_code) values('Painel QA','QA-PAINEL')");
  const combo=await id("insert into public.combos(name,slug,price_cents) values('Composição QA','composicao-qa',0)");
  for(const r of [resource,resource2]) await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,r]);
  const product=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Kit QA','kit-qa',$1,$2,20000)",[category,combo]);
  const items=[{product_id:product,quantity:1}];
  await check('Unconfigured interval fails closed without inventing duration',async()=>assert.equal((await call(items)).items[0].status,'PERIOD_NOT_CONFIGURED'));
  await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
  await check('Free kit uses database price and server-calculated 50% deposit',async()=>{
    await denied(()=>call([{...items[0],price:1,available:true}]),'22023');
    const result=await call(items);assert.equal(result.status,'AVAILABLE');assert.equal(result.total_cents,20000);assert.equal(result.deposit_cents,10000);assert.equal(result.balance_cents,10000);
  });
  await check('Invalid date and quantity are rejected authoritatively',async()=>{
    assert.equal((await call(items,'2000-01-01')).items[0].status,'INVALID_DATE');
    assert.equal((await call([{product_id:product,quantity:2}])).items[0].status,'INSUFFICIENT_AVAILABILITY');
    await denied(()=>call([{product_id:'not-uuid',quantity:1}]),'22023');
    await denied(()=>call([{product_id:product,quantity:0}]),'22023');
  });
  await check('Missing/inactive product or category cannot advance',async()=>{
    assert.equal((await call([{product_id:crypto.randomUUID(),quantity:1}],date,'hold')).items[0].status,'PRODUCT_INACTIVE');
    await db.query('update public.products set is_active=false where id=$1',[product]);
    assert.equal((await call(items,date,'hold')).items[0].status,'PRODUCT_INACTIVE');
    await db.query('update public.products set is_active=true where id=$1',[product]);
    await db.query('update public.categories set is_active=false where id=$1',[category]);
    assert.equal((await call(items)).items[0].status,'PRODUCT_INACTIVE');
    await db.query('update public.categories set is_active=true where id=$1',[category]);
  });
  await check('PRICE_CHANGED compares with private server quote',async()=>{
    const cart=token();await call(items,date,'validate',cart);
    await db.query('update public.products set price_cents=21000 where id=$1',[product]);
    assert.equal((await call(items,date,'hold',cart)).items[0].status,'PRICE_CHANGED');
    assert.equal((await call(items,date,'validate',cart)).items[0].status,'PRICE_CHANGED');
    assert.equal((await call(items,date,'validate',cart)).items[0].status,'PRICE_CHANGED');
    assert.equal((await call(items,date,'acknowledge',cart)).status,'AVAILABLE');
  });
  await check('Product inspection preserves cart price baseline',async()=>{
    const cart=token();await call(items,date,'validate',cart);await db.query('update public.products set price_cents=22000 where id=$1',[product]);
    assert.equal((await call(items,date,'inspect',cart)).items[0].status,'AVAILABLE');
    assert.equal((await call(items,date,'hold',cart)).items[0].status,'PRICE_CHANGED');
  });
  const first=token();let period;
  await check('Active hold blocks all combo components and cannot be renewed',async()=>{
    period=await call(items,date,'hold',first);assert.equal(period.status,'HELD');
    const rows=(await db.query('select id,attempt_id,expires_at,start_at,end_at from public.availability_holds')).rows;
    assert.equal(rows.length,2);assert.equal(new Set(rows.map(r=>r.id)).size,2);assert.equal(new Set(rows.map(r=>r.attempt_id)).size,1);
    const second=await call(items,date,'hold',first);assert.equal(second.expires_at,period.expires_at);
    const restored=await call(items,date,'validate',first);assert.equal(restored.status,'HELD');assert.equal(restored.expires_at,period.expires_at);
    assert.equal((await call(items,date,'hold')).items[0].status,'UNAVAILABLE');
    assert.deepEqual((await db.query('select id from public.availability_holds order by id')).rows.map(r=>r.id),rows.map(r=>r.id).sort());
  });
  await check('Exact/partial/total overlaps denied; adjacent intervals permitted',async()=>{
    const start=new Date(period.start_at),end=new Date(period.end_at);
    const insert=async(a,b)=>id("insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,expires_at) values(gen_random_uuid(),$1,$2,$3,$4,now()+interval '1 minute')",[resource,date,a,b]);
    for(const [a,b] of [[start,end],[new Date(+start-3600000),new Date(+start+3600000)],[new Date(+end-3600000),new Date(+end+3600000)],[new Date(+start-3600000),new Date(+end+3600000)]]) await denied(()=>insert(a,b),'23P01');
    for(const [a,b] of [[new Date(+start-3600000),start],[end,new Date(+end+3600000)]]) {const h=await insert(a,b);await db.query("update public.availability_holds set status='released' where id=$1",[h]);}
  });
  await check('Admin block cannot race an occupied resource; hold periods immutable',async()=>{
    await denied(()=>db.query('insert into public.availability_blocks(inventory_item_id,start_date,end_date,start_at,end_at,reason) values($1,$2,$2,$3,$4,\'QA\')',[resource,date,period.start_at,period.end_at]),'23P01');
    await denied(()=>db.query("update public.availability_holds set end_at=end_at+interval '1 hour' where session_reference=(select id from zaya_private.commerce_carts where session_hash=sha256(convert_to($1,'UTF8')))",[first]),'23514');
    await denied(()=>db.query("update public.availability_holds set expires_at=expires_at+interval '1 hour'"),'23514');
  });
  await call([],date,'release',first);
  await check('Released hold retains history; manual block blocks a whole combo',async()=>{
    const block=await id("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Manutenção QA')",[resource2,date]);
    assert.equal((await call(items)).items[0].status,'UNAVAILABLE');
    await db.query('update public.availability_blocks set released_at=now() where id=$1',[block]);
    await denied(()=>db.query('update public.availability_blocks set released_at=null where id=$1',[block]),'23514');
    assert.equal((await call(items)).status,'AVAILABLE');
  });
  await check('Expired hold is released under resource lock',async()=>{
    const h=await id("insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,created_at,expires_at) values(gen_random_uuid(),$1,$2,$3,$4,now()-interval '2 hours',now()-interval '1 hour')",[resource,date,period.start_at,period.end_at]);
    assert.equal((await call(items)).status,'AVAILABLE');assert.equal((await one('select status from public.availability_holds where id=$1',[h])).status,'expired');
  });
  await check('Overlapping shared components in one cart cannot allocate twice',async()=>{
    const other=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Outro QA','outro-qa',$1,$2,1000)",[category,combo]);
    const result=await call([...items,{product_id:other,quantity:1}],date,'hold');assert.ok(result.items.every(i=>i.status==='INSUFFICIENT_AVAILABILITY'));
  });
  await check('Changing the event period creates new hold identities without extending deadline',async()=>{
    const cart=token();const initial=await call(items,date,'hold',cart);
    const before=(await db.query("select id,attempt_id from public.availability_holds where status='active'")).rows;
    const nextDate=new Date(Date.parse(date+'T12:00:00Z')+7*86400000).toISOString().slice(0,10);
    const changed=await call(items,nextDate,'hold',cart);assert.equal(changed.status,'HELD');assert.equal(changed.expires_at,initial.expires_at);
    const after=(await db.query("select id,attempt_id from public.availability_holds where status='active'")).rows;
    assert.ok(after.every(row=>before.every(old=>old.id!==row.id && old.attempt_id!==row.attempt_id)));
    for(const old of before) assert.equal((await one('select status from public.availability_holds where id=$1',[old.id])).status,'released');
    await call([],nextDate,'release',cart);
  });
  await check('Expired cart identity cannot extend its absolute session',async()=>{
    const cart=token();await db.query("insert into zaya_private.commerce_carts(session_hash,created_at,expires_at) values(sha256(convert_to($1,'UTF8')),now()-interval '3 hours',now()-interval '1 hour')",[cart]);
    assert.equal((await call(items,date,'hold',cart)).status,'SESSION_EXPIRED');
  });
  await check('Anonymous/nonadmin denied admin writes; gateway grants no table access',async()=>{
    await asRole(db,'anon',{},async()=>{
      await denied(()=>db.query("insert into public.products(name,slug,category_id,price_cents) values('Forjado','forjado',$1,1)",[category]));
      await denied(()=>db.query('update public.products set price_cents=1'));
      await denied(()=>db.query('select * from zaya_private.commerce_carts'));
      await denied(()=>db.query('select * from public.availability_holds'));
    });
    const user=await id('insert into auth.users(id) values(gen_random_uuid())');
    await asRole(db,'authenticated',{sub:user,user_metadata:{role:'admin'}},async()=>{
      assert.equal((await db.query('update public.products set price_cents=1 returning id')).rows.length,0);
      await denied(()=>db.query("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Ataque')",[resource,date]));
    });
    await denied(()=>call(items,date,'hold',token(),token()));
  });
  await check('Authorized real-session model supports CRUD and append-only audit',async()=>{
    const user=await id('insert into auth.users(id) values(gen_random_uuid())');const session=await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)',[user]);
    await db.query('insert into zaya_private.admin_memberships(user_id) values($1)',[user]);
    await asRole(db,'authenticated',{sub:user,session_id:session},async()=>{
      assert.equal((await db.query("update public.products set description='Descrição editada' where id=$1 returning id",[product])).rows.length,1);
      assert.ok((await db.query("select id from public.audit_logs where actor_id=$1 and entity_id=$2",[user,product])).rows.length);
      await denied(()=>db.query("update public.audit_logs set metadata='{}'"));
    });
  });
  await mkdir('test-results',{recursive:true});await writeFile('test-results/commerce-security.json',JSON.stringify({groups:results.length,results},null,2));
  console.log(`${results.length} grupos de comércio/RLS/intervalos passaram (PostgreSQL local descartável).`);
} catch(error) {console.error('Teste de comércio falhou:',error.code||error.name,error.message);process.exitCode=1;} finally {await db.close();}
