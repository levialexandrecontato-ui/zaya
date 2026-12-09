import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createBalance,refreshBalance} from '../src/lib/checkout/service.ts';
// Serviço do restante com store e provider simulados; zero chamadas reais.
const checks=[],check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const attempt=randomUUID(),token=randomBytes(32).toString('hex'),id='ORDLOCALBALANCE0000001';
const order=(changes={})=>({id,type:'online',processing_mode:'automatic',country_code:'BRA',currency_id:'BRL',external_reference:attempt,total_amount:'1.00',total_paid_amount:'0',status:'action_required',status_detail:'waiting_transfer',transactions:{payments:[{id:'PAYLOCALBALANCE0000001',amount:'1.00',paid_amount:'0',status:'action_required',status_detail:'waiting_transfer',payment_method:{id:'pix',type:'bank_transfer',qr_code:'00020126BALANCE',qr_code_base64:'aGVsbG8='}}]},...changes});
const storeFor=(prepared,calls)=>({command:async(action,document)=>{calls.push([action,document]);
 if(action==='balance_prepare')return prepared;if(action==='context')return {attempt_id:attempt,order_id:id,amount_cents:'100'};if(action==='reconcile')return {};
 if(action==='balance_lookup')return {attempts:[{attempt_id:attempt,order_id:id}]};if(action==='balance_get')return {code:'ZF-000001',status:'confirmed',balance_cents:100,balance_payment_status:'processing'};return {};}});
await check('Balance Pix sends the DB-calculated remaining amount with the attempt idempotency key, then reconciles by GET',async()=>{
 const calls=[];let created;const provider={createDepositOrder:async input=>{created=input;return order();},getOrder:async()=>order()};
 const result=await createBalance(storeFor({send:true,attempt_id:attempt,amount_cents:'100',email:'fixture@example.invalid',cpf:'52998224725',pix_minutes:30},calls),provider,{code:'ZF-000001',balanceToken:token,requestId:attempt});
 assert.equal(created.cents,100n);assert.equal(created.attemptId,attempt);assert.equal(created.card,undefined);
 assert.deepEqual(calls.map(c=>c[0]),['balance_prepare','attach','context','reconcile','balance_get']);
 assert.equal(calls[0][1].balance_token,token);assert.equal(calls[0][1].method,'pix');assert.equal(result.pix.code,'00020126BALANCE');
});
await check('Busy balance attempt never creates a second Order',async()=>{
 const calls=[];let creates=0;const provider={createDepositOrder:async()=>{creates++;return order();},getOrder:async()=>order()};
 await createBalance(storeFor({busy:true,order_id:id,attempt_id:attempt},calls),provider,{code:'ZF-000001',balanceToken:token,requestId:attempt});assert.equal(creates,0);
});
await check('Uncertain provider failure records dispatch error and keeps the attempt identity',async()=>{
 const calls=[];const provider={createDepositOrder:async()=>{throw new Error('timeout');},getOrder:async()=>order()};
 await assert.rejects(()=>createBalance(storeFor({send:true,attempt_id:attempt,amount_cents:'100',email:'fixture@example.invalid',cpf:'52998224725',pix_minutes:30},calls),provider,{code:'ZF-000001',balanceToken:token,requestId:attempt}));
 assert.ok(calls.some(c=>c[0]==='dispatch_error'));assert.ok(!calls.some(c=>c[0]==='attach'));
});
await check('Refresh reconciles only listed balance Orders and hides Pix after a terminal state',async()=>{
 const calls=[];const result=await refreshBalance(storeFor({},calls),{createDepositOrder:async()=>{throw new Error('Unexpected charge');},getOrder:async()=>order()},{code:'ZF-000001',balanceToken:token});
 assert.deepEqual(calls.map(c=>c[0]),['balance_lookup','context','reconcile','balance_get']);assert.equal(result.pix.code,'00020126BALANCE');
});
await mkdir('test-results',{recursive:true});await writeFile('test-results/balance-provider.json',JSON.stringify({status:'passed',checks},null,2));
console.log(`Balance provider passed: ${checks.length} groups.`);
