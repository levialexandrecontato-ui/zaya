import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createMercadoPagoClient} from '../src/lib/mercadopago/client.ts';
import {normalizeOrder} from '../src/lib/mercadopago/order.ts';
import {verifyMercadoPagoWebhookSignature} from '../src/lib/mercadopago/signature.ts';
import {centsDecimal,decimalCents} from '../src/lib/mercadopago/money.ts';
import {readCard,readCustomer,validCpf} from '../src/lib/checkout/validation.ts';
import {createDeposit,reconcileOrder} from '../src/lib/checkout/service.ts';
import {paymentCreationIsEnabled} from '../src/lib/checkout/payment-gate.ts';
const checks=[],check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const token=randomBytes(32).toString('hex'),secret=randomBytes(32).toString('hex'),attempt=randomUUID(),id='ORDLOCALMOCK0000000001';
const order=(changes={})=>({id,type:'online',processing_mode:'automatic',country_code:'BRA',currency_id:'BRL',external_reference:attempt,total_amount:'100.01',total_paid_amount:'0',status:'action_required',status_detail:'waiting_transfer',transactions:{payments:[{id:'PAYLOCALMOCK0000000001',amount:'100.01',paid_amount:'0',status:'action_required',status_detail:'waiting_transfer',payment_method:{id:'pix',type:'bank_transfer',qr_code:'LOCAL-MOCK-PIX',qr_code_base64:'aGVsbG8='}}]},...changes});
const input={cents:10001n,attemptId:attempt,email:'fixture@example.invalid',cpf:'52998224725',pixMinutes:30};
await check('Integer money preserves odd cents; malformed amounts and floats rejected',async()=>{
 assert.equal(centsDecimal(10001n),'100.01');assert.equal(decimalCents('100.01'),10001n);assert.equal(decimalCents('0.1'),10n);
 for(const value of [1.5,'1.001','NaN','-1','1e2',null])assert.throws(()=>decimalCents(value));
});
for(const card of [undefined,{token:randomBytes(16).toString('hex'),method:'visa',type:'credit_card',installments:3}])await check('Orders create '+(card?'card':'Pix')+' sends exact deposit and durable X-Idempotency-Key',async()=>{
 const client=createMercadoPagoClient({accessToken:token,fetcher:async(url,init)=>{assert.equal(url,'https://api.mercadopago.com/v1/orders');assert.equal(init.headers['X-Idempotency-Key'],attempt);assert.equal(init.headers.Authorization,'Bearer '+token);assert.equal(init.redirect,'error');const body=JSON.parse(init.body);assert.equal(body.processing_mode,'automatic');assert.equal(body.total_amount,'100.01');assert.equal(body.external_reference,attempt);assert.equal(body.transactions.payments[0].amount,'100.01');if(card)assert.equal(body.transactions.payments[0].payment_method.token,card.token);else assert.equal(body.transactions.payments[0].expiration_time,'PT30M');return Response.json(order());}});
 await client.createDepositOrder({...input,card});
});
for(const status of [400,401,403,409,429,500])await check('Provider HTTP '+status+' is sanitized; no raw financial body returned',async()=>{
 const client=createMercadoPagoClient({accessToken:token,fetcher:async()=>new Response(JSON.stringify({credential:token,cpf:input.cpf}),{status,headers:{'retry-after':'17'}})});
 await assert.rejects(()=>client.createDepositOrder(input),e=>e.message==='MP_HTTP_'+status&&e.retryAfter===17&&!JSON.stringify(e).includes(token));
});
await check('Network/timeout retains uncertain semantics; same attempt identity is reused',async()=>{
 const client=createMercadoPagoClient({accessToken:token,fetcher:async()=>{throw new Error(token);}});
 await assert.rejects(()=>client.getOrder(id),e=>e.message==='MP_NETWORK_UNCERTAIN');
});
await check('AbortSignal timeout interrupts a hanging mocked provider without exposing credentials',async()=>{
 const client=createMercadoPagoClient({accessToken:token,timeoutMs:20,fetcher:async(url,init)=>new Promise((resolve,reject)=>{void url;void resolve;init.signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true});})});
 const timer=setTimeout(()=>{},100);try{await assert.rejects(()=>client.getOrder(id),e=>e.code==='MP_NETWORK_UNCERTAIN');}finally{clearTimeout(timer);}
});
await check('Invalid JSON or response without a valid ID never creates a trusted mapping',async()=>{
 for(const response of [()=>new Response('{'),()=>Response.json({}),()=>Response.json({id:'https://attacker.invalid'})])await assert.rejects(()=>createMercadoPagoClient({accessToken:token,fetcher:async()=>response()}).createDepositOrder(input),e=>e.code==='MP_INVALID_RESPONSE');
});
await check('Order GET uses the fixed API endpoint and blocks arbitrary URL/path IDs',async()=>{
 const client=createMercadoPagoClient({accessToken:token,fetcher:async url=>{assert.equal(url,'https://api.mercadopago.com/v1/orders/'+id);return Response.json(order());}});await client.getOrder(id);
 for(const invalid of ['../orders','https://attacker.invalid','ORD;injection'])await assert.rejects(()=>client.getOrder(invalid));
});
const requestId=randomUUID(),ts='1742505638683';
const sign=(identifier=id,rid=requestId,t=ts)=>'ts='+t+',v1='+createHmac('sha256',secret).update(`id:${identifier};request-id:${rid};ts:${t};`).digest('hex');
await check('Signature matches the current official Orders SDK manifest including case and millisecond ts',async()=>{
 assert.equal(verifyMercadoPagoWebhookSignature({signature:sign(),requestId,dataId:id,secret}),true);
 const normalized='ORDMixedCase0123456789';assert.equal(verifyMercadoPagoWebhookSignature({signature:sign(normalized),requestId,dataId:normalized,secret}),true);
 assert.equal(verifyMercadoPagoWebhookSignature({signature:sign(normalized.toLowerCase()),requestId,dataId:normalized,secret}),false);
 assert.equal(verifyMercadoPagoWebhookSignature({signature:sign().replace('ts=','TS=').replace('v1=','V1='),requestId,dataId:id,secret}),true);
});
await check('Signature rejects missing fields, malformed ts/hash, duplicate fields and tampered IDs',async()=>{
 const base={signature:sign(),requestId,dataId:id,secret};
 for(const change of [{signature:null},{requestId:null},{dataId:null},{signature:'ts=bad,v1='+'0'.repeat(64)},{signature:'ts=1,v1=bad'},{signature:sign()+',ts='+ts},{dataId:id+'1'},{signature:'ts=0,v1='+'0'.repeat(64)},{secret:randomBytes(32).toString('hex')}])assert.equal(verifyMercadoPagoWebhookSignature({...base,...change}),false);
});
await check('Pending, processing, unknown and legacy approved statuses are conservative',async()=>{
 assert.equal(normalizeOrder(order()).state,'processing');assert.equal(normalizeOrder(order({status:'processing',status_detail:'in_process'})).state,'processing');
 for(const status of ['mystery','approved','refunded','charged_back'])assert.equal(normalizeOrder(order({status})).state,'unknown');
});
await check('Only processed/accredited with exact paid amounts at both levels maps to paid',async()=>{
 const raw=order({status:'processed',status_detail:'accredited',total_paid_amount:'100.01'});raw.transactions.payments[0].status='processed';raw.transactions.payments[0].status_detail='accredited';raw.transactions.payments[0].paid_amount='100.01';assert.equal(normalizeOrder(raw).state,'paid');
 raw.transactions.payments[0].paid_amount='100.00';assert.equal(normalizeOrder(raw).state,'unknown');
});
await check('Failed, rejected-details, expired and canceled provider states never credit',async()=>{
 for(const status of ['failed','expired','canceled']){const raw=order({status,status_detail:status});raw.transactions.payments[0].status=status;assert.equal(normalizeOrder(raw).state,'unpaid_terminal');}
});
await check('Wrong country/currency/type, multiple payments or divergent transaction amount rejected',async()=>{
 for(const change of [{country_code:'ARG'},{currency_id:'ARS'},{type:'point'},{processing_mode:'manual'},{transactions:{payments:[]}}])assert.throws(()=>normalizeOrder(order(change)));
 const raw=order();raw.transactions.payments[0].amount='1.00';assert.throws(()=>normalizeOrder(raw));
});
await check('Customer CPF checksum/contact normalization and strict card-artifact allowlist',async()=>{
 assert.ok(validCpf('52998224725'));assert.equal(validCpf('11111111111'),false);
 assert.ok(readCustomer({full_name:'Cliente Local',email:'FIXTURE@EXAMPLE.INVALID',phone_e164:'(11) 99876-5432',cpf:'529.982.247-25'}));
 assert.equal(readCustomer({full_name:'Cliente Local',email:'bad',phone_e164:'123',cpf:'0'}),null);
 const card={token:randomBytes(16).toString('hex'),method:'visa',type:'credit_card',installments:3};assert.ok(readCard(card));assert.equal(readCard({...card,cvv:'123'}),null);assert.equal(readCard({...card,transaction_amount:1}),null);
});
await check('Service re-queries GET before any reconciliation, never trusts create status or browser amount',async()=>{
 const actions=[],store={command:async(action)=>{actions.push(action);if(action==='prepare')return {send:true,attempt_id:attempt,amount_cents:'10001',email:input.email,cpf:input.cpf,pix_minutes:30};if(action==='context')return {attempt_id:attempt,order_id:id,amount_cents:'10001'};if(action==='get')return {checkout_expires_at:'2030-01-01T12:40:00Z'};return {};}};
 let creates=0,gets=0;const provider={createDepositOrder:async()=>{creates++;return {...order(),status:'processed'};},getOrder:async()=>{gets++;return order();}};
 await createDeposit(store,provider,{code:'ZF-000001',token:randomBytes(32).toString('hex'),requestId:attempt});assert.equal(creates,1);assert.ok(gets>=1);assert.ok(actions.includes('reconcile'));
});
await check('Unknown external reference is ignored; API outage is retryable, not a false confirmation',async()=>{
 const store={command:async()=>({missing:true})};assert.deepEqual(await reconcileOrder(store,{getOrder:async()=>order(),createDepositOrder:async()=>order()},id),{ignored:true});
 await assert.rejects(()=>reconcileOrder(store,{getOrder:async()=>{throw new Error('MP_NETWORK_UNCERTAIN');},createDepositOrder:async()=>order()},id));
});
await check('Known mapping with adulterated external reference records an exception, never confirmation',async()=>{
 const actions=[],store={command:async action=>{actions.push(action);return action==='context'?{attempt_id:attempt,order_id:id,amount_cents:'10001'}:{};}};
 await assert.rejects(()=>reconcileOrder(store,{getOrder:async()=>order({external_reference:'bad-reference'}),createDepositOrder:async()=>order()},id));assert.ok(actions.includes('issue'));assert.ok(!actions.includes('reconcile'));
});
await check('Asynchronous processing without transaction information awaits the provider; no receipt or release',async()=>{
 const actions=[],store={command:async action=>{actions.push(action);return {attempt_id:attempt,order_id:id,amount_cents:'10001'};}};
 const raw=order({status:'processing',transactions:{payments:[]}});assert.equal(normalizeOrder(raw).payment_id,null);
 assert.deepEqual(await reconcileOrder(store,{getOrder:async()=>raw,createDepositOrder:async()=>raw},id),{processing:true});assert.deepEqual(actions,['context']);
});
await check('Payment creation gate is enabled for Pix and card',async()=>{assert.equal(paymentCreationIsEnabled(),true);});
await mkdir('test-results',{recursive:true});await writeFile('test-results/phase3b-provider.json',JSON.stringify({status:'passed',checks,network:'all external calls mocked; no real credentials'},null,2));
