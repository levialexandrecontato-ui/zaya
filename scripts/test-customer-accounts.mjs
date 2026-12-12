import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
// Conta do cliente com código no WhatsApp: banco descartável PGlite.
const db=await createTestDatabase(),checks=[];
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const id=async(q,p=[]) => (await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const denied=(fn,code)=>assert.rejects(fn,e=>e.code===code);
try{
 const key=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
 const cat=await id("insert into public.categories(name,slug) values('Conta','conta')");
 const unit=await id("insert into public.inventory_items(name,internal_code) values('Conta fixture','LOCAL-ACC-01')");
 const combo=await id("insert into public.combos(name,slug,price_cents) values('Conta','conta',201)");
 await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,unit]);
 const product=await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,'Kit Conta','conta',201)",[cat,combo]);
 const customer={full_name:'Maria Fixture',email:'maria@example.invalid',phone_e164:'+5512991112222',cpf:'52998224725'};
 const owner=randomBytes(32).toString('hex'),date=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
 const checkout=(action,document,tok=owner)=>asRole(db,'anon',{},()=>one('select public.checkout_command($1,$2,$3,$4) as r',[key,tok,action,document])).then(r=>r.r);
 const auth=(action,document,k=key)=>asRole(db,'anon',{},()=>one('select public.customer_auth_command($1,$2,$3) as r',[k,action,document])).then(r=>r.r);
 await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,$3,$4,'hold')",[key,owner,[{product_id:product,quantity:1}],date]));
 const booking=await checkout('create',{items:[{product_id:product,quantity:1}],date,customer});
 await check('Private login tables deny API roles; helper functions not callable directly',async()=>{
  for(const table of ['customer_login_codes','customer_sessions'])for(const role of ['anon','authenticated','service_role'])assert.equal((await one("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') as p",[role,'zaya_private.'+table])).p,false);
  await denied(()=>asRole(db,'anon',{},()=>db.query("select zaya_private.customer_profile_by_identifier('cpf','52998224725')")),'42501');
  await denied(()=>auth('request',{kind:'cpf',value:customer.cpf,code:'123456'},'0'.repeat(64)),'42501');
 });
 await check('CPF, e-mail and WhatsApp all resolve to the profile phone; unknown identifiers reveal nothing',async()=>{
  for(const [kind,value] of [['cpf',customer.cpf],['email','MARIA@example.invalid'],['phone',customer.phone_e164]]){const r=await auth('request',{kind,value,code:'111111'});assert.equal(r.found,true);assert.equal(r.phone,customer.phone_e164);}
  assert.deepEqual(await auth('request',{kind:'cpf',value:'11144477735',code:'111111'}),{found:false});
 });
 await check('At most 3 codes per 15 minutes per account',async()=>{
  const r=await auth('request',{kind:'cpf',value:customer.cpf,code:'222222'});assert.equal(r.limited,true);
  await db.exec("update zaya_private.customer_login_codes set created_at=created_at-interval '20 minutes'");
 });
 const session=randomBytes(32).toString('hex');
 await check('Only the latest code works; wrong codes count attempts and 5 failures lock the code',async()=>{
  await auth('request',{kind:'cpf',value:customer.cpf,code:'333333'});await auth('request',{kind:'cpf',value:customer.cpf,code:'444444'});
  assert.equal((await auth('verify',{kind:'cpf',value:customer.cpf,code:'333333',session_token:session})).ok,false);
  for(let i=0;i<4;i++)assert.equal((await auth('verify',{kind:'email',value:customer.email,code:'000000',session_token:session})).ok,false);
  assert.equal((await auth('verify',{kind:'cpf',value:customer.cpf,code:'444444',session_token:session})).ok,false);
  await db.exec("update zaya_private.customer_login_codes set created_at=created_at-interval '20 minutes'");
 });
 await check('Correct code creates a 30-day session once; reused code is refused; expired code refused',async()=>{
  await auth('request',{kind:'phone',value:customer.phone_e164,code:'555555'});
  assert.equal((await auth('verify',{kind:'phone',value:customer.phone_e164,code:'555555',session_token:session})).ok,true);
  assert.equal((await auth('verify',{kind:'phone',value:customer.phone_e164,code:'555555',session_token:randomBytes(32).toString('hex')})).ok,false);
  assert.equal((await one("select count(*)::int n from zaya_private.customer_sessions where expires_at>now()+interval '29 days'")).n,1);
  await auth('request',{kind:'cpf',value:customer.cpf,code:'666666'});await db.exec("update zaya_private.customer_login_codes set expires_at=now()-interval '1 second' where consumed_at is null");
  assert.equal((await auth('verify',{kind:'cpf',value:customer.cpf,code:'666666',session_token:randomBytes(32).toString('hex')})).ok,false);
 });
 await check('Session lists only the customer bookings; no CPF or tokens of other customers; balance token after confirmation only',async()=>{
  const view=await auth('session',{session_token:session});assert.equal(view.name,'Maria');assert.equal(view.bookings.length,1);assert.equal(view.bookings[0].code,booking.code);assert.equal(view.bookings[0].balance_token,undefined);
  assert.ok(!JSON.stringify(view).includes(customer.cpf));
  await denied(()=>auth('session',{session_token:randomBytes(32).toString('hex')}),'42501');
 });
 await check('WhatsApp reminders start on for every customer and can be turned off and on only by her own session',async()=>{
  assert.equal((await auth('session',{session_token:session})).reminders,true);
  await denied(()=>auth('reminders',{session_token:session,enabled:'talvez'}),'22023');
  await denied(()=>auth('reminders',{session_token:randomBytes(32).toString('hex'),enabled:'false'}),'42501');
  assert.deepEqual(await auth('reminders',{session_token:session,enabled:'false'}),{ok:true,reminders:false});
  assert.equal((await auth('session',{session_token:session})).reminders,false);
  assert.equal((await one('select whatsapp_reminders from public.profiles where cpf=$1',[customer.cpf])).whatsapp_reminders,false);
  assert.deepEqual(await auth('reminders',{session_token:session,enabled:'true'}),{ok:true,reminders:true});
 });
 await check('Logout revokes the session',async()=>{
  assert.equal((await auth('logout',{session_token:session})).ok,true);await denied(()=>auth('session',{session_token:session}),'42501');
 });
 await check('Codes and sessions are stored only as hashes',async()=>{
  const rows=JSON.stringify((await db.query('select * from zaya_private.customer_login_codes')).rows)+JSON.stringify((await db.query('select * from zaya_private.customer_sessions')).rows);
  assert.ok(!rows.includes('555555'));assert.ok(!rows.includes(session));
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/customer-accounts.json',JSON.stringify({status:'passed',checks},null,2));
 console.log(`Customer accounts passed: ${checks.length} groups.`);
 void randomUUID;
}finally{await db.close();}
