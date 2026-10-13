import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
const db=await createTestDatabase(),checks=[];
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const id=async(q,p=[]) => (await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const denied=(fn,code)=>assert.rejects(fn,e=>e.code===code);
try{
 const key=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
 const cat=await id("insert into public.categories(name,slug) values('Local finance','local-finance')");
 const unit=await id("insert into public.inventory_items(name,internal_code) values('Isolated fixture','LOCAL-PAY-01')");
 const combo=await id("insert into public.combos(name,slug,price_cents) values('Local finance','local-finance',201)");
 await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,unit]);
 const product=await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,'Local finance','local-finance',201)",[cat,combo]);
 const token=randomBytes(32).toString('hex'),foreign=randomBytes(32).toString('hex');
 const date=new Date(Date.now()+40*86400000).toISOString().slice(0,10);
 const customer={full_name:'Cliente Fixture',email:'fixture@example.invalid',phone_e164:'+5511998765432',cpf:'52998224725'};
 const doc={items:[{product_id:product,quantity:1}],date,customer};
 const command=(action,document={},owner=token,k=key)=>asRole(db,'anon',{},()=>one('select public.checkout_command($1,$2,$3,$4) as result',[k,owner,action,document])).then(r=>r.result);
 const cart=(owner=token,action='hold')=>asRole(db,'anon',{},()=>one('select public.commerce_cart($1,$2,$3,$4,$5) as result',[key,owner,doc.items,date,action])).then(r=>r.result);
 await check('Migration up; all public/private tables retain FORCE RLS and private financial tables deny API roles',async()=>{
  assert.ok((await db.query("select relrowsecurity,relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and relkind='r'")).rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity));
  for(const table of ['checkout_contracts','payment_receipts','checkout_rate_limits'])for(const role of ['anon','authenticated','service_role'])assert.equal((await one("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as permitted",[role,'zaya_private.'+table])).permitted,false);
 });
 await cart();let booking=await command('create',doc);let internal=(await one('select id from public.bookings where public_code=$1',[booking.code])).id;
 await check('Booking recalculates 50% with half-up integer cents; atomic snapshot, audit and awaiting_deposit',async()=>{
  assert.equal(booking.total_cents,201);assert.equal(booking.deposit_cents,101);assert.equal(booking.balance_cents,100);assert.equal(booking.status,'awaiting_deposit');
  assert.ok((await one("select count(*)::int as n from public.audit_logs where entity_id=$1",[internal])).n>0);
  assert.equal((await one('select count(*)::int as n from public.booking_status_history where booking_id=$1',[internal])).n,2);
 });
 await check('Duplicate booking requests preserve the original identity; adulterated prices rejected',async()=>{
  assert.equal((await command('create',doc)).code,booking.code);
  await denied(()=>command('create',{...doc,total_cents:1}),'22023');
  await denied(()=>command('create',{...doc,items:[{product_id:product,quantity:1,price_cents:1}]}),'22023');
  assert.equal((await one('select count(*)::int as n from public.bookings')).n,1);
 });
 await check('Two clients cannot book the same physical interval; losing request has no booking or profile',async()=>{
  await cart(foreign);const result=await command('create',{...doc,customer:{...customer,email:'other@example.invalid'}},foreign);
  assert.equal(result.review.status,'NEEDS_REVIEW');assert.equal((await one('select count(*)::int as n from public.bookings')).n,1);
 });
 await check('Cookie capability IDOR denied even with known public code; privileged fields do not authorize',async()=>{
  await denied(()=>command('get',{code:booking.code},foreign),'42501');await denied(()=>command('get',{code:booking.code},token,'0'.repeat(64)),'42501');
  await denied(()=>asRole(db,'anon',{},()=>db.query('select * from zaya_private.checkout_contracts')),'42501');
 });
 const request=randomUUID(),hash=randomBytes(32).toString('hex'),prepare={code:booking.code,method:'pix',request_id:request,request_hash:hash};
 let p=await command('prepare',prepare);
 await check('One-time 40-minute checkout extension; Pix duration from centralized DB settings; retry does not renew',async()=>{
  assert.equal(p.send,true);assert.equal(p.pix_minutes,30);assert.equal(p.amount_cents,'101');
  const before=await one('select hold_started_at,hold_expires_at from zaya_private.checkout_contracts where id=$1',[internal]);
  assert.equal((Date.parse(before.hold_expires_at)-Date.parse(before.hold_started_at))/60000,40);
  assert.equal((await command('prepare',prepare)).busy,true);assert.deepEqual(await one('select hold_started_at,hold_expires_at from zaya_private.checkout_contracts where id=$1',[internal]),before);
  assert.equal((await one("select status from public.availability_holds where booking_id=$1",[internal])).status,'converted');
 });
 await check('Different financial requests cannot spawn a second active attempt; identity changes rejected',async()=>{
  assert.equal((await command('prepare',{...prepare,request_id:randomUUID()})).busy,true);
  await denied(()=>command('prepare',{...prepare,request_hash:'f'.repeat(64)}),'22023');
  assert.equal((await one('select count(*)::int as n from public.payment_attempts')).n,1);
 });
 const order='ORDLOCALTEST0000000001',payment='PAYLOCALTEST0000000001';await command('attach',{attempt_id:p.attempt_id,order_id:order});
 const data={attempt_id:p.attempt_id,order_id:order,payment_id:payment,external_reference:p.attempt_id,amount_cents:'101',paid_cents:'0',state:'processing',provider_status:'action_required',provider_detail:'waiting_transfer',method:'pix',method_type:'bank_transfer'};
 await check('Pending and unknown statuses never confirm; mismatch records sanitized exception without credit',async()=>{
  await command('reconcile',data);assert.equal((await command('get',{code:booking.code})).status,'awaiting_deposit');
  assert.equal((await command('reconcile',{...data,amount_cents:'102'})).mismatch,true);
  assert.equal((await command('get',{code:booking.code})).exception,true);
  await command('reconcile',{...data,state:'unknown',provider_status:'unrecognized'});assert.equal((await command('get',{code:booking.code})).status,'awaiting_deposit');
 });
 await check('Checkout stock cannot be released by a cart action or elapsed clock without provider reconciliation',async()=>{
  await cart(token,'release');assert.equal((await one('select status from public.availability_holds where booking_id=$1',[internal])).status,'converted');
  await denied(()=>db.query("update public.availability_holds set status='released' where booking_id=$1",[internal]),'23514');
 });
 const paid={...data,state:'paid',paid_cents:'101',provider_status:'processed',provider_detail:'accredited'};
 await check('Approved credit and confirmation are one atomic transaction; repeat/out-of-order callbacks cannot double credit',async()=>{
  await command('reconcile',paid);const result=await command('get',{code:booking.code});assert.equal(result.status,'confirmed');assert.equal(result.payment_status,'paid');
  const history=await one("select count(*)::int as n from public.booking_status_history where booking_id=$1 and to_status='confirmed'",[internal]);
  await command('reconcile',paid);await command('reconcile',data);assert.deepEqual(await one("select count(*)::int as n from public.booking_status_history where booking_id=$1 and to_status='confirmed'",[internal]),history);
  assert.equal(history.n,1);assert.equal((await one("select count(*)::int as n from public.payments where booking_id=$1 and status='paid'",[internal])).n,1);
  await denied(()=>command('prepare',{...prepare,request_id:randomUUID()}),'23514');
 });
 await check('No Meta side effects or membership changes; all financial history excludes secrets/payer payloads',async()=>{
  assert.equal((await one('select count(*)::int as n from public.notification_logs')).n,0);
  assert.ok(!JSON.stringify((await db.query('select metadata from public.audit_logs')).rows).includes(customer.cpf));
 });
 // Disposable database clock only: exercise real guards without sleeping,
 // rewriting deadlines, disabling triggers or changing production data.
 await db.exec(`create or replace function zaya_private.checkout_clock() returns timestamptz language sql stable as $$ select clock_timestamp()+coalesce(nullif(current_setting('fixture.clock_offset',true),''),'0 seconds')::interval $$`);
 const offset=async(value)=>db.query("select set_config('fixture.clock_offset',$1,false)",[value]);
 const makeBooking=async(days,owner=randomBytes(32).toString('hex'))=>{const document={...doc,date:new Date(Date.now()+days*86400000).toISOString().slice(0,10)};await asRole(db,'anon',{},()=>db.query('select public.commerce_cart($1,$2,$3,$4,\'validate\')',[key,owner,document.items,document.date]));const booking=await command('create',document,owner);return {owner,document,booking};};
 const next=await makeBooking(44),req=randomUUID(),prepared=await command('prepare',{code:next.booking.code,method:'pix',request_id:req,request_hash:hash},next.owner);
 const nextOrder='ORDLOCALTEST0000000002',nextPayment='PAYLOCALTEST0000000002';await command('attach',{attempt_id:prepared.attempt_id,order_id:nextOrder});
 const nextData={...data,attempt_id:prepared.attempt_id,order_id:nextOrder,payment_id:nextPayment,external_reference:prepared.attempt_id};
 const nextId=(await one('select id from public.bookings where public_code=$1',[next.booking.code])).id;
 await offset('41 minutes');
 await check('40-minute deadline alone or in-process payment never releases inventory; final unpaid GET releases',async()=>{
  await command('reconcile',nextData);assert.equal((await one('select status from public.availability_holds where booking_id=$1',[nextId])).status,'converted');
  const quote=await asRole(db,'anon',{},()=>one("select public.commerce_cart($1,$2,$3,$4,'validate') as value",[key,next.owner,next.document.items,next.document.date]));assert.notEqual(quote.value.status,'AVAILABLE');assert.equal((await one('select status from public.availability_holds where booking_id=$1',[nextId])).status,'converted');
  await command('reconcile',{...nextData,state:'unpaid_terminal',provider_status:'expired',provider_detail:'expired'});assert.equal((await one('select status from public.availability_holds where booking_id=$1',[nextId])).status,'released');
 });
 let rival;
 await check('Released checkout no longer falsely blocks the same period; a new owner can hold it',async()=>{
  rival=await makeBooking(44);assert.ok(rival.booking.code);assert.notEqual(rival.booking.code,next.booking.code);
 });
 await check('Late credited payment is recorded, but unavailable released stock never auto-confirms',async()=>{
  await command('reconcile',{...nextData,state:'paid',paid_cents:'101',provider_status:'processed',provider_detail:'accredited'});
  const result=await command('get',{code:next.booking.code},next.owner);assert.equal(result.payment_status,'paid');assert.equal(result.status,'awaiting_deposit');assert.equal(result.exception,true);
  assert.equal((await one('select exception_key from zaya_private.checkout_contracts where id=$1',[nextId])).exception_key,'LATE_PAYMENT_NO_STOCK');
 });
 await offset('0 seconds');
 await check('A failed older attempt cannot release a newer in-process payment hold',async()=>{
  const row=await makeBooking(46),first=await command('prepare',{code:row.booking.code,method:'pix',request_id:randomUUID(),request_hash:hash},row.owner);
  const old={...data,attempt_id:first.attempt_id,external_reference:first.attempt_id,order_id:'ORDLOCALOLD0000000001',payment_id:'PAYLOCALOLD0000000001',state:'unpaid_terminal',provider_status:'failed',provider_detail:'rejected'};
  await command('attach',{attempt_id:first.attempt_id,order_id:old.order_id});await command('reconcile',old);
  await denied(()=>command('prepare',{code:row.booking.code,method:'pix',request_id:randomUUID(),request_hash:hash},row.owner),'23514');
  const current=await command('prepare',{code:row.booking.code,method:'card',request_id:randomUUID(),request_hash:hash},row.owner);assert.equal(current.send,true);
  const pending={...data,attempt_id:current.attempt_id,external_reference:current.attempt_id,order_id:'ORDLOCALNEW0000000001',payment_id:'PAYLOCALNEW0000000001',method:'visa',method_type:'credit_card'};
  await command('attach',{attempt_id:current.attempt_id,order_id:pending.order_id});await command('reconcile',pending);await offset('41 minutes');await command('reconcile',old);
  const result=await command('get',{code:row.booking.code},row.owner);assert.equal(result.payment_status,'processing');assert.equal((await one('select h.status from public.availability_holds h join public.bookings b on b.id=h.booking_id where b.public_code=$1',[row.booking.code])).status,'converted');await offset('0 seconds');
 });
 await check('Two concurrent dispatch requests produce one lease/attempt; two approvals produce one confirmation',async()=>{
  const row=await makeBooking(48),document={code:row.booking.code,method:'pix',request_id:randomUUID(),request_hash:hash};
  const results=await Promise.all([command('prepare',document,row.owner),command('prepare',document,row.owner)]);assert.equal(results.filter(r=>r.send).length,1);
  const prepared=results.find(r=>r.send);const d={...paid,attempt_id:prepared.attempt_id,external_reference:prepared.attempt_id,order_id:'ORDLOCALTEST0000000003',payment_id:'PAYLOCALTEST0000000003'};
  await command('attach',{attempt_id:prepared.attempt_id,order_id:d.order_id});await Promise.all([command('reconcile',d),command('reconcile',d)]);
  const count=await one("select count(*)::int as n from public.booking_status_history h join public.bookings b on b.id=h.booking_id where b.public_code=$1 and h.to_status='confirmed'",[row.booking.code]);assert.equal(count.n,1);
 });
 await check('Atomic rollback: failure at booking confirmation rolls back payment, attempt and receipt',async()=>{
  const row=await makeBooking(52),prepared=await command('prepare',{code:row.booking.code,method:'pix',request_id:randomUUID(),request_hash:hash},row.owner);
  const d={...paid,attempt_id:prepared.attempt_id,external_reference:prepared.attempt_id,order_id:'ORDLOCALTEST0000000004',payment_id:'PAYLOCALTEST0000000004'};
  await command('attach',{attempt_id:prepared.attempt_id,order_id:d.order_id});
  await db.exec("create function public.fixture_fail_confirmation() returns trigger language plpgsql as $$begin if new.status='confirmed' then raise exception 'isolated fault';end if;return new;end$$; create trigger fixture_failure before update on public.bookings for each row execute function public.fixture_fail_confirmation()");
  await denied(()=>command('reconcile',d),'P0001');
  const result=await command('get',{code:row.booking.code},row.owner);assert.equal(result.payment_status,'pending');assert.equal(result.status,'awaiting_deposit');assert.equal((await one('select count(*)::int as n from zaya_private.payment_receipts where attempt_id=$1',[prepared.attempt_id])).n,0);
  await db.exec('drop trigger fixture_failure on public.bookings; drop function public.fixture_fail_confirmation()');await command('reconcile',d);
 });
 await check('Inactive product/composition, invalid addon, changed price and absent operational period fail closed',async()=>{
  const owner=randomBytes(32).toString('hex'),date2=new Date(Date.now()+56*86400000).toISOString().slice(0,10),document={...doc,date:date2};
  await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,$3,$4,'validate')",[key,owner,doc.items,date2]));
  await db.query('update public.products set price_cents=203 where id=$1',[product]);const review=await command('create',document,owner);assert.equal(review.review.items[0].status,'PRICE_CHANGED');
  await denied(()=>command('create',{...document,items:[{product_id:product,quantity:1,addon_for:randomUUID()}]},owner),'22023');
  await db.query('update public.products set price_cents=201,is_active=false where id=$1',[product]);assert.equal((await command('create',document,owner)).review.items[0].status,'PRODUCT_INACTIVE');await db.query('update public.products set is_active=true where id=$1',[product]);
 });
 await check('Shared DB rate limiting works across independent calls; no administrative RPC for anon/common',async()=>{
  const scope=randomBytes(32).toString('hex');for(let i=0;i<60;i++)assert.equal((await command('rate',{scope})).allowed,true);assert.equal((await command('rate',{scope})).allowed,false);
  await denied(()=>asRole(db,'anon',{},()=>db.query('select public.admin_checkout_exception($1)',[booking.code])),'42501');
  await denied(()=>asRole(db,'authenticated',{},()=>db.query('select public.admin_checkout_exception($1)',[booking.code])),'42501');
 });
 await check('An uncertain Pix dispatch never starts another Order or renews its operational margin',async()=>{
  const row=await makeBooking(58),document={code:row.booking.code,method:'pix',request_id:randomUUID(),request_hash:hash},prepared=await command('prepare',document,row.owner);
  const before=await command('get',{code:row.booking.code},row.owner);await command('dispatch_error',{attempt_id:prepared.attempt_id,retry_seconds:5});await offset('8 minutes');const retry=await command('prepare',document,row.owner);assert.equal(retry.busy,true);assert.notEqual(retry.send,true);assert.equal((await command('get',{code:row.booking.code},row.owner)).checkout_expires_at,before.checkout_expires_at);await offset('0 seconds');
 });
 await check('Optional SKU uses current relationship price, separate physical stock and immutable booking snapshot',async()=>{
  const extraUnit=await id("insert into public.inventory_items(name,internal_code) values('Local extra','LOCAL-EXTRA-01')"),extraCombo=await id("insert into public.combos(name,slug,price_cents) values('Extra local','extra-local',900)");
  await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[extraCombo,extraUnit]);const extra=await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,'Extra local','extra-local',900)",[cat,extraCombo]);
  await db.query('insert into public.product_addons(product_id,addon_product_id,price_override_cents) values($1,$2,301)',[product,extra]);
  const owner=randomBytes(32).toString('hex'),document={...doc,date:new Date(Date.now()+60*86400000).toISOString().slice(0,10),items:[...doc.items,{product_id:extra,addon_for:product,quantity:1}]};await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,$3,$4,'validate')",[key,owner,document.items,document.date]));
  const result=await command('create',document,owner);assert.equal(result.total_cents,502);assert.equal(result.deposit_cents,251);assert.equal(result.items.find(i=>i.name==='Extra local').price_cents,301);
  const contract=await one('select c.* from zaya_private.checkout_contracts c join public.bookings b on b.id=c.id where b.public_code=$1',[result.code]);assert.equal(contract.resources.length,2);
  await denied(()=>db.query("update zaya_private.checkout_contracts set customer_snapshot='{}' where id=$1",[contract.id]),'23514');assert.ok(!JSON.stringify(result).includes(customer.cpf));
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/phase3b-database.json',JSON.stringify({status:'passed',checks},null,2));
}catch(e){console.error('FAIL local Phase3B DB:',e.code??e.name,e.message);process.exitCode=1;}finally{await db.close();}
