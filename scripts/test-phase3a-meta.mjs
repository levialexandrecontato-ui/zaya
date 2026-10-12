import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {normalizePhone,notificationRecipients,whatsappLink} from '../src/lib/notifications/phone.ts';
import {templateRegistry,buildTemplate} from '../src/lib/notifications/templates.ts';
import {sendWhatsAppTemplate} from '../src/lib/notifications/meta.ts';
import {verifyWebhook,receiveWebhook,extractReceipts} from '../src/lib/notifications/webhook.ts';

// Synthetic process-only secrets. Never read .env or call Meta/Supabase here.
process.env.META_WHATSAPP_VERIFY_TOKEN=randomBytes(32).toString('hex');
process.env.META_WHATSAPP_APP_SECRET=randomBytes(32).toString('hex');
process.env.META_WHATSAPP_ACCESS_TOKEN=randomBytes(32).toString('hex');
process.env.META_WHATSAPP_PHONE_NUMBER_ID='100000000001';
process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID='100000000002';
process.env.META_WHATSAPP_API_VERSION='v99.0';
const results=[],check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
let calls=0,receipts=[],failures=[],accepts=[];
const store={prepare:async()=>({id:'local-message',prepared:true,providerMessageId:null}),accept:async(...args)=>accepts.push(args),fail:async(...args)=>failures.push(args),ingest:async(events)=>{receipts.push(...events);return {processed:events.length,duplicates:0};}};
const input={recipient:'+5511998765432',template:Object.keys(templateRegistry)[0],body:['Cliente local','Kit local','20 de outubro de 2030','R$ 200,00','Rascunho','ZF-000001'],publicCode:'ZF-000001',idempotencyKey:randomBytes(32).toString('hex')};
const fakeFetch=async(url,options)=>{calls++;assert.equal(new URL(url).origin,'https://graph.facebook.com');assert.equal(new URL(url).search,'');assert.ok(options.headers.Authorization.startsWith('Bearer '));return Response.json({messages:[{id:'wamid.local-1'}]});};
const timestamp=String(Math.floor(Date.now()/1000));
const payload=(status,id='wamid.local-1')=>({object:'whatsapp_business_account',entry:[{id:process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID,changes:[{field:'messages',value:{metadata:{phone_number_id:process.env.META_WHATSAPP_PHONE_NUMBER_ID},statuses:[{id,status,timestamp}]}}]}]});
const signed=(body,signatureBody=body)=>new Request('http://127.0.0.1/api/webhooks/meta-whatsapp',{method:'POST',body,headers:{'x-hub-signature-256':'sha256='+createHmac('sha256',process.env.META_WHATSAPP_APP_SECRET).update(signatureBody).digest('hex')}});
await check('Phone BR/international normalizes; invalid, extensions and injected text rejected',async()=>{
 assert.equal(normalizePhone('(11) 99876-5432'),input.recipient);assert.equal(normalizePhone('+1 (202) 555-0123'),'+12025550123');assert.equal(whatsappLink(input.recipient),'https://wa.me/5511998765432');
 for(const v of ['garbage +5511998765432','123','+5511998765432 ext 1','https://attacker.invalid','+9999999999999',null])assert.equal(normalizePhone(v),null);
});
await check('One/two recipients, required primary, duplicate canonical numbers and invalid phones',async()=>{
 assert.deepEqual(notificationRecipients(true,'(11) 99876-5432',''),{enabled:true,phone1:input.recipient,phone2:null});assert.ok(notificationRecipients(true,input.recipient,'+12025550123'));
 for(const args of [[true,'',''],[true,input.recipient,'(11) 99876-5432'],[false,'','+12025550123'],[true,'123',''],[true,input.recipient,undefined]])assert.equal(notificationRecipients(...args),null);
});
await check('Registry approved language, body order, events and independent button parameter',async()=>{
 const definitions=Object.values(templateRegistry);assert.equal(definitions.length,2);assert.equal(definitions[0].body[4],'status');assert.equal(definitions[1].body[4],'deposit_brl');assert.equal(definitions[0].event,'BOOKING_CREATED');assert.equal(definitions[1].event,'DEPOSIT_CONFIRMED');
 for(const name of Object.keys(templateRegistry)){const result=buildTemplate(name,input.body,input.publicCode);assert.equal(result.language.code,'pt_BR');assert.equal(result.components[0].parameters.length,6);assert.deepEqual(result.components[1],{type:'button',sub_type:'url',index:'0',parameters:[{type:'text',text:input.publicCode}]});}
});
await check('Unknown template, too few/many body params, full URL, UUID and mismatching button rejected before network',async()=>{
 for(const change of [{template:'not_registered'},{body:input.body.slice(1)},{body:[...input.body,'extra']},{publicCode:'https://zayafest.com.br/admin/reservas/ZF-000001'},{publicCode:'00000000-0000-0000-0000-000000000000'},{publicCode:'ZF-000002'},{recipient:'123'},{recipient:'(11) 99876-5432'},{idempotencyKey:'bad'}])assert.equal((await sendWhatsAppTemplate({...input,...change},{store,fetch:fakeFetch})).ok,false);assert.equal(calls,0);
});
await check('Successful Graph payload, message ID and sanitized metadata persisted',async()=>{
 const result=await sendWhatsAppTemplate(input,{store,fetch:async(url,options)=>{const p=JSON.parse(options.body);assert.equal(p.to,'5511998765432');assert.equal(p.template.components[1].parameters[0].text,'ZF-000001');assert.equal(p.template.components[0].parameters[5].text,'ZF-000001');return fakeFetch(url,options);}});assert.deepEqual(result,{ok:true,providerMessageId:'wamid.local-1',reused:false});assert.equal(accepts.length,1);
});
await check('Persistent duplicate/ambiguous attempts never call Graph again',async()=>{
 const before=calls;for(const id of [null,'wamid.local-1']){const duplicate={...store,prepare:async()=>({id:'local-message',prepared:false,providerMessageId:id})};const result=await sendWhatsAppTemplate(input,{store:duplicate,fetch:fakeFetch});assert.equal(result.ok,!!id);if(!id)assert.equal(result.error,'ALREADY_ATTEMPTED');}assert.equal(calls,before);
});
await check('Graph errors sanitized; provider body, token and content never returned/stored',async()=>{
 const result=await sendWhatsAppTemplate(input,{store,fetch:async()=>Response.json({error:{code:131000,message:'sensitive provider error',error_data:{details:'private'}}},{status:400})});assert.deepEqual(result,{ok:false,error:'GRAPH_API_ERROR',code:131000});assert.deepEqual(failures.at(-1),['local-message','GRAPH_API_ERROR',131000]);assert.ok(!JSON.stringify(result).includes('sensitive'));
});
await check('Abort timeout, network, invalid response and persistence failure fail closed',async()=>{
 const result=await sendWhatsAppTemplate(input,{store,timeoutMs:5,fetch:async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('secret must not leak'))))});assert.equal(result.error,'TIMEOUT');
 assert.equal((await sendWhatsAppTemplate(input,{store,fetch:async()=>{throw new Error('private');}})).error,'NETWORK_ERROR');
 assert.equal((await sendWhatsAppTemplate(input,{store,fetch:async()=>Response.json({messages:[{id:'<invalid>'}]})})).error,'INVALID_PROVIDER_RESPONSE');
 assert.equal((await sendWhatsAppTemplate(input,{store,fetch:async()=>new Response('invalid json')})).error,'INVALID_PROVIDER_RESPONSE');
 assert.equal((await sendWhatsAppTemplate(input,{store:{...store,accept:async()=>{throw new Error('private');}},fetch:fakeFetch})).error,'RECONCILIATION_REQUIRED');
 assert.equal((await sendWhatsAppTemplate(input,{store:{...store,prepare:async()=>{throw new Error('private');}},fetch:fakeFetch})).error,'STORAGE_UNAVAILABLE');
});
await check('GET exact challenge 123456; wrong/absent token/mode denied',async()=>{
 const url=new URL('http://127.0.0.1/api/webhooks/meta-whatsapp');url.searchParams.set('hub.mode','subscribe');url.searchParams.set('hub.verify_token',process.env.META_WHATSAPP_VERIFY_TOKEN);url.searchParams.set('hub.challenge','123456');let response=verifyWebhook(new Request(url));assert.equal(response.status,200);assert.equal(await response.text(),'123456');
 for(const [name,value]of [['hub.verify_token','wrong'],['hub.mode','invalid'],['hub.verify_token',null]]){const bad=new URL(url);if(value===null)bad.searchParams.delete(name);else bad.searchParams.set(name,value);response=verifyWebhook(new Request(bad));assert.equal(response.status,403);}
});
await check('POST HMAC uses exact raw bytes; invalid/tampered signatures do not process',async()=>{
 const raw=JSON.stringify(payload('sent'),null,2);const before=receipts.length;assert.equal((await receiveWebhook(signed(raw),()=>store)).status,200);assert.equal(receipts.length,before+1);
 assert.equal((await receiveWebhook(signed(raw+' ',raw),()=>store)).status,401);assert.equal((await receiveWebhook(new Request('http://127.0.0.1',{method:'POST',body:raw}),()=>store)).status,401);assert.equal(receipts.length,before+1);
});
await check('Malformed JSON rejected after signature; unknown, missing ID and wrong provider ignored',async()=>{
 assert.equal((await receiveWebhook(signed('{not json'),()=>store)).status,400);const before=receipts.length;
 for(const p of [payload('unexpected'),payload('read',undefined),{}, {...payload('read'),object:'different'}, {object:'whatsapp_business_account',entry:[{id:'wrong',changes:[]}]}]){if(p.entry?.[0]?.changes?.[0]?.value?.statuses&&p.entry[0].changes[0].value.statuses[0].id==='wamid.local-1'&&p.entry[0].changes[0].value.statuses[0].status==='read'&&p.object==='whatsapp_business_account')delete p.entry[0].changes[0].value.statuses[0].id;assert.equal((await receiveWebhook(signed(JSON.stringify(p)),()=>store)).status,200);}assert.equal(receipts.length,before);
});
await check('All four statuses extracted, inbound content discarded, duplicates handed to durable store',async()=>{
 for(const status of ['sent','delivered','read','failed'])assert.equal(extractReceipts(payload(status))[0].status,status);
 const p=payload('failed');p.entry[0].changes[0].value.statuses[0].errors=[{code:131000,message:'discard me'}];p.entry[0].changes[0].value.messages=[{id:'wamid.inbound',timestamp,text:{body:'private message'},from:'private'}];const events=extractReceipts(p);assert.equal(events.length,2);assert.equal(events[0].error_code,131000);assert.equal(events[1].kind,'inbound');assert.ok(!JSON.stringify(events).includes('private'));assert.ok(!JSON.stringify(events).includes('discard'));
 const raw=JSON.stringify(payload('read'));for(let i=0;i<2;i++)assert.equal((await receiveWebhook(signed(raw),()=>store)).status,200);
});
await check('Bounded body and storage outage return retryable/controlled status',async()=>{
 assert.equal((await receiveWebhook(signed(' '.repeat(262145)),()=>store)).status,413);
 assert.equal((await receiveWebhook(signed(JSON.stringify(payload('read'))),()=>({...store,ingest:async()=>{throw new Error('private');}}))).status,503);
 const account=process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID;delete process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID;
 assert.equal((await receiveWebhook(signed('{}'),()=>store)).status,503);process.env.META_WHATSAPP_BUSINESS_ACCOUNT_ID=account;
});
await mkdir('test-results',{recursive:true});await writeFile('test-results/phase3a-meta.json',JSON.stringify({environment:'local synthetic provider only',results},null,2));console.log(results.length+' Meta/phone groups passed; no real sends.');
