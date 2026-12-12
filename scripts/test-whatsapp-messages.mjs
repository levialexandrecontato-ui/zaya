import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
import {customerMessage,notifyBooking,brl,dateBR} from '../src/lib/notifications/customer.ts';
// Mensagens automáticas: banco descartável PGlite + montagem dos modelos sem rede.
const db=await createTestDatabase(),checks=[];
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
const id=async(q,p=[]) => (await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const denied=(fn,code)=>assert.rejects(fn,e=>e.code===code);
const spToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const plusDays=(n)=>{const d=new Date(spToday()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
try{
 const key=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
 const cat=await id("insert into public.categories(name,slug) values('Avisos','avisos')");
 const products=[];
 for(let i=0;i<5;i++){
  const unit=await id("insert into public.inventory_items(name,internal_code) values($1,$2)",['Aviso '+i,'LOCAL-MSG-0'+i]);
  const combo=await id("insert into public.combos(name,slug,price_cents) values($1,$2,201)",['Aviso '+i,'aviso-'+i]);
  await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,unit]);
  products.push(await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,$3,$4,201)",[cat,combo,'Kit Aviso '+i,'kit-aviso-'+i]));
 }
 const customer={full_name:'Maria Fixture Silva',email:'aviso@example.invalid',phone_e164:'+5511998765432',cpf:'52998224725'};
 const hash=randomBytes(32).toString('hex');
 const command=(action,document={},owner=null)=>asRole(db,'anon',{},()=>one('select public.checkout_command($1,$2,$3,$4) as result',[key,owner,action,document])).then(r=>r.result);
 const rpc=(name,...args)=>asRole(db,'anon',{},()=>one(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as result`,args)).then(r=>r.result);
 let seq=0;
 const book=async(product,date)=>{
  const owner=randomBytes(32).toString('hex'),doc={items:[{product_id:product,quantity:1}],date,customer};
  await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,$3,$4,'hold')",[key,owner,doc.items,date]));
  const booking=await command('create',doc,owner);return {owner,code:booking.code};
 };
 const pay=async(row,type='deposit')=>{
  const prepared=type==='deposit'?await command('prepare',{code:row.code,method:'pix',request_id:randomUUID(),request_hash:hash},row.owner)
   :await command('balance_prepare',{code:row.code,balance_token:(await rpc('notification_context',key,row.code)).balance_token,method:'pix',request_id:randomUUID(),request_hash:hash});
  seq++;const order='ORDLOCALMSG'+String(seq).padStart(11,'0');
  await command('attach',{attempt_id:prepared.attempt_id,order_id:order});
  await command('reconcile',{attempt_id:prepared.attempt_id,order_id:order,payment_id:'PAYLOCALMSG'+String(seq).padStart(11,'0'),external_reference:prepared.attempt_id,amount_cents:prepared.amount_cents,paid_cents:prepared.amount_cents,state:'paid',provider_status:'processed',provider_detail:'accredited',method:'pix',method_type:'bank_transfer'});
 };
 const reminder=await book(products[0],plusDays(13)),dueToday=await book(products[1],plusDays(10)),unpaid=await book(products[2],plusDays(13)),settled=await book(products[3],plusDays(13));
 const tomorrow=await book(products[4],plusDays(1));
 for(const row of [reminder,dueToday,settled,tomorrow])await pay(row);
 await pay(settled,'balance');

 await check('notification_context needs the gateway key and returns only what the messages need',async()=>{
  await denied(()=>rpc('notification_context','0'.repeat(64),reminder.code),'42501');
  await denied(()=>rpc('notification_context',key,'nope'),'22023');
  await denied(()=>asRole(db,'authenticated',{},()=>db.query('select public.notification_context($1,$2)',[key,reminder.code])),'42501');
  const ctx=await rpc('notification_context',key,reminder.code);
  assert.equal(ctx.code,reminder.code);assert.equal(ctx.customer_name,'Maria');assert.equal(ctx.customer_full_name,'Maria Fixture Silva');assert.equal(ctx.customer_phone,customer.phone_e164);
  assert.equal(ctx.payment_status,'paid');assert.equal(ctx.status,'confirmed');assert.match(ctx.balance_token,/^[a-f0-9]{64}$/);assert.equal(ctx.items,'Kit Aviso 0');
  assert.equal(ctx.balance_due_date,plusDays(3));assert.equal(ctx.cpf,undefined);assert.equal(ctx.email,undefined);
 });
 await check('notification_due lists 3-days-before and due-today balances only for paid deposits with open balance',async()=>{
  await denied(()=>rpc('notification_due','0'.repeat(64)),'42501');
  const due=await rpc('notification_due',key);
  assert.deepEqual(due.filter(r=>r.event!=='PICKUP_REMINDER'&&r.code!==tomorrow.code).map(r=>r.code+':'+r.event).sort(),[reminder.code+':BALANCE_REMINDER',dueToday.code+':BALANCE_DUE_TODAY'].sort());
  assert.deepEqual(due.filter(r=>r.event==='PICKUP_REMINDER').map(r=>r.code),[tomorrow.code]);
  assert.ok(!due.some(r=>r.code===unpaid.code||r.code===settled.code));
 });
 await check('booking_personalization_set saves theme/name only through the gateway and only while the booking is open',async()=>{
  await denied(()=>rpc('booking_personalization_set','0'.repeat(64),unpaid.code,'Stitch','Helena',5,'anos',true),'42501');
  await denied(()=>asRole(db,'authenticated',{},()=>db.query('select public.booking_personalization_set($1,$2,$3,$4,$5,$6,$7)',[key,unpaid.code,'Stitch',null,null,null,false])),'42501');
  await denied(()=>rpc('booking_personalization_set',key,unpaid.code,' ','x',null,null,false),'22023');
  await denied(()=>rpc('booking_personalization_set',key,unpaid.code,'Stitch','Helena',5,null,false),'22023');
  await denied(()=>rpc('booking_personalization_set',key,unpaid.code,'Stitch','Helena',12,'meses',false),'22023');
  await denied(()=>rpc('booking_personalization_set',key,unpaid.code,'Stitch','Helena',5,'dias',false),'22023');
  assert.deepEqual(await rpc('booking_personalization_set',key,unpaid.code,'  Stitch  ','Helena',5,'anos',true),{saved:true});
  const row=await one('select p.theme,p.honoree,p.honoree_age,p.honoree_age_unit,p.reminders_opt_in from public.booking_personalizations p join public.bookings b on b.id=p.booking_id where b.public_code=$1',[unpaid.code]);
  assert.deepEqual(row,{theme:'Stitch',honoree:'Helena',honoree_age:5,honoree_age_unit:'anos',reminders_opt_in:true});
  const ctx=await rpc('notification_context',key,unpaid.code);assert.equal(ctx.theme,'Stitch');assert.equal(ctx.honoree_age,5);assert.equal(ctx.reminders_opt_in,true);
  await denied(()=>rpc('booking_personalization_set',key,reminder.code,'Safari',null,null,null,false),'22023');
  await denied(()=>asRole(db,'anon',{},()=>db.query('select * from public.booking_personalizations')),'42501');
 });
 await check('Notification log accepts the new customer events and still rejects unknown ones',async()=>{
  const ctx=await rpc('notification_context',key,reminder.code);
  for(const event of ['CUSTOMER_DEPOSIT_CONFIRMED','BALANCE_PAID','PAYMENT_FAILED','BALANCE_REMINDER','BALANCE_DUE_TODAY','DEPOSIT_CONFIRMED','PICKUP_REMINDER','BIRTHDAY_REMINDER','MONTHSARY_REMINDER']){
   const result=await rpc('meta_notification_command',key,'prepare',{booking_id:ctx.booking_id,recipient:'+5511998765432',template:'zaya_reserva_confirmada',language:'pt_BR',event,idempotency_key:randomBytes(32).toString('hex'),payload_hash:randomBytes(32).toString('hex')});
   assert.equal(result.prepared,true);
  }
  await denied(()=>rpc('meta_notification_command',key,'prepare',{booking_id:ctx.booking_id,recipient:'+5511998765432',template:'x',language:'pt_BR',event:'SOMETHING_ELSE',idempotency_key:randomBytes(32).toString('hex'),payload_hash:randomBytes(32).toString('hex')}),'22023');
 });

 await check('notification_due lists birthday (45 days) and monthsary (10 days) reminders when enabled, for every customer unless she turned them off',async()=>{
  const back=(n,months=0,years=0)=>{const d=new Date(plusDays(n)+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-months);d.setUTCFullYear(d.getUTCFullYear()-years);return d.toISOString().slice(0,10);};
  await db.query('insert into public.booking_personalizations(booking_id,theme,honoree,honoree_age,honoree_age_unit,reminders_opt_in) select id,$2,$3,$4,$5,false from public.bookings where public_code=$1',[settled.code,'Safari','Helena',5,'anos']);
  await db.query('insert into public.booking_personalizations(booking_id,theme,honoree,honoree_age,honoree_age_unit,reminders_opt_in) select id,$2,$3,$4,$5,false from public.bookings where public_code=$1',[tomorrow.code,'Fazendinha','Theo',3,'meses']);
  await db.query("alter table public.bookings disable trigger user");
  await db.query('update public.bookings set event_date=$2 where public_code=$1',[settled.code,back(45,0,1)]);
  await db.query('update public.bookings set event_date=$2 where public_code=$1',[tomorrow.code,back(10,2)]);
  await db.query("alter table public.bookings enable trigger user");
  let due=await rpc('notification_due',key);assert.ok(!due.some(r=>r.event==='BIRTHDAY_REMINDER'||r.event==='MONTHSARY_REMINDER'));
  await db.query('update public.booking_settings set marketing_reminders_enabled=true');
  due=await rpc('notification_due',key);
  const b=due.find(r=>r.event==='BIRTHDAY_REMINDER'),m=due.find(r=>r.event==='MONTHSARY_REMINDER');
  assert.deepEqual({code:b.code,turning:b.turning,unit:b.unit,when:b.when},{code:settled.code,turning:6,unit:'anos',when:plusDays(45)});
  assert.deepEqual({code:m.code,turning:m.turning,unit:m.unit,when:m.when},{code:tomorrow.code,turning:5,unit:'meses',when:plusDays(10)});
  await db.query('update public.profiles set whatsapp_reminders=false where id in (select customer_id from public.bookings where public_code in ($1,$2))',[settled.code,tomorrow.code]);
  due=await rpc('notification_due',key);assert.ok(!due.some(r=>r.event==='BIRTHDAY_REMINDER'||r.event==='MONTHSARY_REMINDER'));
  assert.equal((await rpc('notification_context',key,settled.code)).reminders_opt_in,false);
  await db.query('update public.profiles set whatsapp_reminders=true');
  await db.query('update public.booking_settings set marketing_reminders_enabled=false');
 });

 const base={booking_id:randomUUID(),code:'ZF-000123',status:'confirmed',event_date:'2026-12-20',balance_due_date:'2026-12-10',total_cents:'40000',deposit_cents:'20000',balance_cents:'20000',items:'Kit Prata',customer_name:'Maria',customer_full_name:'Maria Silva',customer_phone:'+5511998765432',payment_status:'paid',balance_payment_status:'pending',balance_token:'a'.repeat(64),admin_enabled:true,admin_phone_1:'+5512991665911',admin_phone_2:null};
 const ref='ZF-000123-'+'a'.repeat(64);
 const params=t=>t.components.map(c=>c.type+(c.index??'')+'='+c.parameters.map(p=>p.text).join('|'));
 await check('Templates match the approved Meta variables and button links',async()=>{
  assert.equal(brl('20000'),'R$ 200,00');assert.equal(dateBR('2026-12-20'),'20/12/2026');
  assert.deepEqual(params(customerMessage('DEPOSIT_CONFIRMED',base).template),['header=Maria','body=Kit Prata|20/12/2026|R$ 400,00|R$ 200,00|R$ 200,00|10/12/2026|ZF-000123','button0='+ref,'button1='+ref]);
  assert.equal(customerMessage('DEPOSIT_CONFIRMED',base).template.name,'zaya_reserva_confirmada');
  assert.deepEqual(params(customerMessage('BALANCE_PAID',{...base,status:'fully_paid',balance_payment_status:'paid'}).template),['header=Maria','body=Kit Prata|20/12/2026','button0='+ref]);
  const attempt=randomUUID();
  assert.deepEqual(params(customerMessage('PAYMENT_FAILED',base,{attemptId:attempt,amountCents:'20000'}).template),['header=Maria','body=ZF-000123|R$ 200,00','button0='+ref]);
  assert.deepEqual(params(customerMessage('BALANCE_REMINDER',base).template),['header=Maria','body=R$ 200,00|ZF-000123|10/12/2026','button0='+ref]);
  assert.deepEqual(params(customerMessage('BALANCE_DUE_TODAY',base).template),['header=Maria','body=R$ 200,00|ZF-000123','button0='+ref]);
  assert.equal(customerMessage('BALANCE_DUE_TODAY',base).template.name,'zaya_saldo_vence_hoje');
  assert.equal(customerMessage('PICKUP_REMINDER',base).template.name,'zaya_retirada_vespera');
  assert.deepEqual(params(customerMessage('PICKUP_REMINDER',base).template),['header=Maria','body=Kit Prata|20/12/2026|Rua Maria Osório Nogueira, 638 - Jacareí/SP, CEP 12312-310|ZF-000123','button0='+ref]);
  assert.equal(customerMessage('PICKUP_REMINDER',{...base,payment_status:'pending'}),null);
  const kid={...base,honoree:'Helena',honoree_age:5,honoree_age_unit:'anos',reminders_opt_in:true};
  const bday=customerMessage('BIRTHDAY_REMINDER',kid,{turning:6,unit:'anos',when:'2027-02-03'});
  assert.equal(bday.template.name,'zaya_lembrete_aniversario');assert.deepEqual(params(bday.template),['header=Maria','body=Helena|6 anos|03/02']);
  const month=customerMessage('MONTHSARY_REMINDER',{...kid,honoree_age:3,honoree_age_unit:'meses'},{turning:4,unit:'meses',when:'2027-01-05'});
  assert.equal(month.template.name,'zaya_lembrete_mesversario');assert.deepEqual(params(month.template),['header=Maria','body=Helena|4 meses|05/01']);
  assert.equal(customerMessage('BIRTHDAY_REMINDER',{...kid,reminders_opt_in:false},{turning:6,unit:'anos',when:'2027-02-03'}),null);
  assert.equal(customerMessage('MONTHSARY_REMINDER',kid,{turning:1,unit:'meses',when:'2027-02-03'}).template.components[1].parameters[1].text,'1 mês');
 });
 await check('Messages are skipped when the booking state no longer fits the event',async()=>{
  assert.equal(customerMessage('DEPOSIT_CONFIRMED',{...base,payment_status:'pending',status:'pending_payment'}),null);
  assert.equal(customerMessage('BALANCE_PAID',base),null);
  assert.equal(customerMessage('BALANCE_REMINDER',{...base,balance_payment_status:'paid',status:'fully_paid'}),null);
  assert.equal(customerMessage('BALANCE_REMINDER',{...base,balance_payment_status:'processing'}),null);
  assert.equal(customerMessage('PAYMENT_FAILED',base,{}),null);
 });
 await check('notifyBooking sends customer + admin with stable idempotency keys and never calls the network in tests',async()=>{
  const s0=arr=>({built:async i=>{arr.push(i);return {ok:true};},admin:async i=>{arr.push(i);return {ok:true};}});
  const sent=[];const send={built:async input=>{sent.push(['customer',input]);return {ok:true};},admin:async input=>{sent.push(['admin',input]);return {ok:true};}};
  const result=await notifyBooking('ZF-000123','DEPOSIT_CONFIRMED',{},{context:async()=>base,send});
  assert.equal(result.sent,2);assert.equal(sent[0][1].event,'CUSTOMER_DEPOSIT_CONFIRMED');assert.equal(sent[1][1].template,'zaya_locacao_confirmada_admin');
  assert.deepEqual(sent[1][1].body,['Maria Silva','Kit Prata · Tema: a combinar','20/12/2026','R$ 400,00','R$ 200,00','ZF-000123']);assert.equal(sent[1][1].publicCode,'ZF-000123');
  const again=[];await notifyBooking('ZF-000123','DEPOSIT_CONFIRMED',{},{context:async()=>base,send:{built:async i=>{again.push(i);return {ok:true};},admin:async i=>{again.push(i);return {ok:true};}}});
  assert.deepEqual(again.map(i=>i.idempotencyKey),sent.map(s=>s[1].idempotencyKey));
  const created=[];await notifyBooking('ZF-000123','BOOKING_CREATED',{},{context:async()=>({...base,payment_status:'pending',status:'pending_payment'}),send:{built:async i=>{created.push(['c',i]);return {ok:true};},admin:async i=>{created.push(['a',i]);return {ok:true};}}});
  assert.deepEqual(created.map(c=>c[0]),['a']);assert.equal(created[0][1].body[4],'Aguardando sinal');
  const off=[];await notifyBooking('ZF-000123','BOOKING_CREATED',{},{context:async()=>({...base,admin_enabled:false}),send:{built:async i=>{off.push(i);return {ok:true};},admin:async i=>{off.push(i);return {ok:true};}}});
  assert.equal(off.length,0);
  const themed=[];await notifyBooking('ZF-000123','BOOKING_CREATED',{},{context:async()=>({...base,payment_status:'pending',status:'pending_payment',theme:'Safari',honoree:'Helena',honoree_age:5,honoree_age_unit:'anos'}),send:s0(themed)});
  assert.equal(themed[0].template,'zaya_nova_locacao_admin_v2');assert.equal(themed[0].body[1],'Kit Prata · Tema: Safari · Helena, 5 anos');
  const day1=[],day2=[];const s=arr=>({built:async i=>{arr.push(i);return {ok:true};},admin:async i=>{arr.push(i);return {ok:true};}});
  await notifyBooking('ZF-000123','BALANCE_REMINDER',{today:'2026-12-07'},{context:async()=>base,send:s(day1)});
  await notifyBooking('ZF-000123','BALANCE_DUE_TODAY',{today:'2026-12-10'},{context:async()=>base,send:s(day2)});
  assert.notEqual(day1[0].idempotencyKey,day2[0].idempotencyKey);
  assert.deepEqual(await notifyBooking('ZF-000123','BALANCE_PAID'),{sent:0,skipped:'UNCONFIGURED'});
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/whatsapp-messages.json',JSON.stringify({status:'passed',checks},null,2));
 console.log(`WhatsApp messages passed: ${checks.length} groups.`);
}finally{await db.close();}
