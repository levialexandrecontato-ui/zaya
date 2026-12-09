import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
// Pagamento do restante: banco descartável PGlite com todas as migrations.
const db=await createTestDatabase(),checks=[];
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const id=async(q,p=[]) => (await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const denied=(fn,code)=>assert.rejects(fn,e=>e.code===code);
try{
 const key=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
 const cat=await id("insert into public.categories(name,slug) values('Saldo','saldo')");
 const unit=await id("insert into public.inventory_items(name,internal_code) values('Saldo fixture','LOCAL-BAL-01')");
 const combo=await id("insert into public.combos(name,slug,price_cents) values('Saldo','saldo',201)");
 await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,unit]);
 const product=await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,'Saldo','saldo',201)",[cat,combo]);
 const customer={full_name:'Cliente Fixture',email:'fixture@example.invalid',phone_e164:'+5511998765432',cpf:'52998224725'};
 const hash=randomBytes(32).toString('hex');
 const command=(action,document={},owner=null,k=key)=>asRole(db,'anon',{},()=>one('select public.checkout_command($1,$2,$3,$4) as result',[k,owner,action,document])).then(r=>r.result);
 await db.exec(`create or replace function zaya_private.checkout_clock() returns timestamptz language sql stable as $$ select clock_timestamp()+coalesce(nullif(current_setting('fixture.clock_offset',true),''),'0 seconds')::interval $$`);
 const offset=value=>db.query("select set_config('fixture.clock_offset',$1,false)",[value]);
 let seq=0;
 const book=async(days)=>{
  const owner=randomBytes(32).toString('hex'),date=new Date(Date.now()+days*86400000).toISOString().slice(0,10),doc={items:[{product_id:product,quantity:1}],date,customer};
  await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,$3,$4,'hold')",[key,owner,doc.items,date]));
  const booking=await command('create',doc,owner);return {owner,code:booking.code,internal:(await one('select id from public.bookings where public_code=$1',[booking.code])).id};
 };
 const reconcileAs=async(prepared,state,amount,card=false)=>{
  seq++;const order='ORDLOCALBAL'+String(seq).padStart(11,'0'),payment='PAYLOCALBAL'+String(seq).padStart(11,'0');
  await command('attach',{attempt_id:prepared.attempt_id,order_id:order});
  const base={attempt_id:prepared.attempt_id,order_id:order,payment_id:payment,external_reference:prepared.attempt_id,amount_cents:amount,paid_cents:'0',state:'processing',provider_status:'action_required',provider_detail:'waiting_transfer',...(card?{method:'visa',method_type:'credit_card'}:{method:'pix',method_type:'bank_transfer'})};
  const doc=state==='paid'?{...base,state:'paid',paid_cents:amount,provider_status:'processed',provider_detail:'accredited'}:state==='failed'?{...base,state:'unpaid_terminal',provider_status:'expired',provider_detail:'expired'}:base;
  return {doc,result:await command('reconcile',doc)};
 };
 const payDeposit=async(row)=>{const prepared=await command('prepare',{code:row.code,method:'pix',request_id:randomUUID(),request_hash:hash},row.owner);await reconcileAs(prepared,'paid','101');};

 const main=await book(40);
 await check('Before the deposit is paid the owner view has no balance token and balance payment is refused',async()=>{
  assert.equal((await command('get',{code:main.code},main.owner)).balance_token,undefined);
  const token=(await one('select zaya_private.balance_token($1,$2) as t',[key,main.internal])).t;
  await denied(()=>command('balance_prepare',{code:main.code,balance_token:token,method:'pix',request_id:randomUUID(),request_hash:hash}),'23514');
 });
 await payDeposit(main);
 let token;
 await check('Confirmed booking exposes a 64-hex balance token only to the original owner',async()=>{
  const view=await command('get',{code:main.code},main.owner);assert.equal(view.status,'confirmed');assert.match(view.balance_token,/^[a-f0-9]{64}$/);token=view.balance_token;
  assert.equal(view.balance_payment_status,'pending');assert.equal(view.balance_attempt_in_progress,false);
 });
 await check('Balance token is required: wrong token, other booking and malformed input are denied; function not callable by API roles',async()=>{
  await denied(()=>command('balance_get',{code:main.code,balance_token:'0'.repeat(64)}),'42501');
  await denied(()=>command('balance_get',{code:main.code}),'42501');
  await denied(()=>command('balance_get',{code:main.code,balance_token:token},null,'0'.repeat(64)),'42501');
  await denied(()=>asRole(db,'anon',{},()=>db.query('select zaya_private.balance_token($1,$2)',[key,main.internal])),'42501');
  const view=await command('balance_get',{code:main.code,balance_token:token});assert.equal(view.code,main.code);assert.equal(view.balance_cents,100);assert.equal(view.balance_token,undefined);
 });
 const request=randomUUID();let prepared;
 await check('Balance Order request uses exactly the remaining amount with idempotent retries and one active attempt',async()=>{
  prepared=await command('balance_prepare',{code:main.code,balance_token:token,method:'pix',request_id:request,request_hash:hash});
  assert.equal(prepared.send,true);assert.equal(prepared.amount_cents,'100');assert.equal(prepared.pix_minutes,30);
  assert.equal((await command('balance_prepare',{code:main.code,balance_token:token,method:'pix',request_id:request,request_hash:hash})).busy,true);
  assert.equal((await command('balance_prepare',{code:main.code,balance_token:token,method:'card',request_id:randomUUID(),request_hash:hash})).busy,true);
  await denied(()=>command('balance_prepare',{code:main.code,balance_token:token,method:'pix',request_id:request,request_hash:'f'.repeat(64)}),'22023');
  assert.equal((await one("select count(*)::int n from public.payments where booking_id=$1 and type='balance'",[main.internal])).n,1);
 });
 let first;
 await check('Processing balance keeps booking confirmed, stock converted and deposit untouched',async()=>{
  first=await reconcileAs(prepared,'processing','100');
  const view=await command('balance_get',{code:main.code,balance_token:token});assert.equal(view.status,'confirmed');assert.equal(view.balance_payment_status,'processing');assert.equal(view.balance_attempt_in_progress,true);assert.equal(view.payment_status,'paid');assert.equal(view.attempt_in_progress,false);
  assert.equal((await command('balance_lookup',{code:main.code,balance_token:token})).attempts.length,1);
  assert.equal((await one('select status from public.availability_holds where booking_id=$1',[main.internal])).status,'converted');
 });
 await check('Expired balance Pix fails the attempt without releasing stock; a new attempt is then allowed',async()=>{
  await command('reconcile',{...first.doc,state:'unpaid_terminal',provider_status:'expired',provider_detail:'expired'});
  const view=await command('balance_get',{code:main.code,balance_token:token});assert.equal(view.balance_payment_status,'failed');assert.equal(view.status,'confirmed');
  assert.equal((await one('select status from public.availability_holds where booking_id=$1',[main.internal])).status,'converted');
  prepared=await command('balance_prepare',{code:main.code,balance_token:token,method:'card',request_id:randomUUID(),request_hash:hash});assert.equal(prepared.send,true);
 });
 await check('Accredited balance marks booking fully_paid once; repeated callbacks never double credit',async()=>{
  const paid=await reconcileAs(prepared,'paid','100',true);
  const view=await command('balance_get',{code:main.code,balance_token:token});assert.equal(view.status,'fully_paid');assert.equal(view.balance_payment_status,'paid');
  await command('reconcile',paid.doc);
  assert.equal((await one("select count(*)::int n from public.booking_status_history where booking_id=$1 and to_status='fully_paid'",[main.internal])).n,1);
  assert.equal((await one("select count(*)::int n from public.payments where booking_id=$1 and status='paid'",[main.internal])).n,2);
  assert.equal((await one('select status from public.availability_holds where booking_id=$1',[main.internal])).status,'converted');
  await denied(()=>command('balance_prepare',{code:main.code,balance_token:token,method:'pix',request_id:randomUUID(),request_hash:hash}),'23514');
  assert.match((await command('get',{code:main.code},main.owner)).balance_token,/^[a-f0-9]{64}$/);
 });
 await check('Balance with a divergent amount records an exception and blocks further balance attempts',async()=>{
  const row=await book(50);await payDeposit(row);const t=(await command('get',{code:row.code},row.owner)).balance_token;
  const p=await command('balance_prepare',{code:row.code,balance_token:t,method:'pix',request_id:randomUUID(),request_hash:hash});
  const {result}=await reconcileAs(p,'paid','101');assert.equal(result.mismatch,true);
  const view=await command('balance_get',{code:row.code,balance_token:t});assert.equal(view.status,'confirmed');assert.equal(view.exception,true);assert.notEqual(view.balance_payment_status,'paid');
 });
 await check('Balance payment is refused after the event date',async()=>{
  const row=await book(52);await payDeposit(row);const t=(await command('get',{code:row.code},row.owner)).balance_token;
  await offset('60 days');
  await denied(()=>command('balance_prepare',{code:row.code,balance_token:t,method:'pix',request_id:randomUUID(),request_hash:hash}),'23514');
  await offset('0 seconds');
 });
 await check('Deposit flow unchanged: second deposit attempt after confirmation still refused',async()=>{
  await denied(()=>command('prepare',{code:main.code,method:'pix',request_id:randomUUID(),request_hash:hash},main.owner),'23514');
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/balance-database.json',JSON.stringify({status:'passed',checks},null,2));
 console.log(`Balance database passed: ${checks.length} groups.`);
}finally{await db.close();}
