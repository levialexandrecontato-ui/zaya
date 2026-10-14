import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {assertReadOnlyRemoteProbe} from '../tests/backend/remote-probe-guard.mjs';
import {assertReadOnlySmokeRequest,installReadOnlyFinancialSmoke} from '../tests/backend/financial-smoke-guard.mjs';
const checks=[];
for(const file of ['tests/backend/phase3b-remote.sql','tests/backend/piece-composition-remote.sql'])assertReadOnlyRemoteProbe(await readFile(file,'utf8'));
for(const sql of [
 'begin; select 1; rollback;',
 'begin read only; update public.builder_components set inventory_kind=\'visual\'; rollback;',
 'begin read only; select public.admin_product_composition(gen_random_uuid(),\'{}\',true); rollback;',
 'begin read only; select public.admin_component_stock(gen_random_uuid(),2,true,0); rollback;',
 'begin read only; select public.admin_component_save(\'{}\',2,true,0); rollback;',
 'begin read only; create temporary table x(id int); rollback;',
 'begin read only; commit; rollback;',
 'begin read only; set transaction read write; rollback;',
 "begin read only; select set_config('transaction_read_only','off',true); rollback;",
 "begin read only; do $$begin execute 'update public.products set is_active=true';end$$;rollback;",
])assert.throws(()=>assertReadOnlyRemoteProbe(sql));
checks.push('Approved SQL accepted; ordinary rollback, DML, mutating RPC, temporary DDL, commit and weakening READ ONLY rejected before network');
const db=new PGlite();try {
 await db.exec('create table guarded(id int primary key,value int); insert into guarded values(1,40)');
 await db.exec('begin read only');await assert.rejects(()=>db.exec('update guarded set value=0'),e=>e.code==='25006');await db.exec('rollback');
 assert.equal((await db.query('select value from guarded')).rows[0].value,40);
 checks.push('PostgreSQL READ ONLY rejects a real mutation with SQLSTATE 25006; isolated fixture remains unchanged');
} finally {await db.close();}
const origin='https://www.zayafest.com.br';for(const path of ['/admin','/admin/reservas','/admin/api/builder?product_id=known','/api/cart/bookings/ZF-999999'])assertReadOnlySmokeRequest(origin,path,'GET');
for(const [path,method]of [['/admin/api/builder','POST'],['/admin/api/commerce','POST'],['/admin/api/builder-image','POST'],['/api/cart','POST'],['https://frprtjjqazxbtqdtjvkh.supabase.co/rest/v1/rpc/admin_product_composition','POST'],['https://api.mercadopago.com/v1/orders','GET'],['https://graph.facebook.com/v1/messages','POST']])assert.throws(()=>assertReadOnlySmokeRequest(origin,path,method));
assertReadOnlySmokeRequest(origin,'/admin/login','POST');assertReadOnlySmokeRequest(origin,'/admin','POST');checks.push('Commercial/stock uploads, cart writes, direct Supabase RPC and provider traffic denied; page reads/Auth actions preserved');
let calls=0,handler;const context={route:async(_,fn)=>handler=fn,request:Object.fromEntries(['fetch','get','head','post','put','patch','delete'].map(m=>[m,async()=>{calls++;return {ok:true};}]))};
const counts=await installReadOnlyFinancialSmoke(context,{origin});await assert.rejects(()=>context.request.post(origin+'/admin/api/builder',{data:{action:'composition'}}));await assert.rejects(()=>context.request.fetch(origin+'/admin/api/commerce',{method:'PATCH'}));assert.equal(calls,0);
let aborted=0,continued=0;await handler({request:()=>({url:()=>origin+'/admin/api/builder',method:()=>'POST'}),abort:async()=>aborted++,continue:async()=>continued++});assert.equal(aborted,1);assert.equal(continued,0);await context.request.get(origin+'/admin/reservas');assert.equal(calls,1);assert.deepEqual(counts,{blockedPageRequests:1,blockedApiRequests:2});checks.push('Page interception and APIRequestContext bypass both blocked before transport; read transport still works');
await writeFile('test-results/remote-probe-guard.json',JSON.stringify({status:'passed',checks,remoteWrites:0,providerCalls:0},null,2));for(const name of checks)console.log('PASS '+name);
