import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import {mkdir,readFile,writeFile,symlink,realpath,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '@playwright/test';
import {startProviderFixture} from '../tests/backend/provider-fixture.mjs';
import {copyIsolatedSource,sourceFingerprint} from '../tests/backend/isolated-build.mjs';

// No production services: actual Next handlers + SQL/RLS, local Data API,
// mock Orders HTTP and a tokenization-only Brick double. Never real card data.
const root=process.cwd(),directory=resolve('.infra-temp/phase3b-qa'),base='http://127.0.0.1:3150';
await mkdir(directory,{recursive:true});await mkdir('test-results',{recursive:true});
const fixture=await startProviderFixture({port:3131}),key=randomBytes(32).toString('hex'),secret=randomBytes(32).toString('hex'),access=randomBytes(32).toString('hex');
const id=async(sql,params=[]) => (await fixture.db.query(sql+' returning id',params)).rows[0].id;
await fixture.db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
await fixture.db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
const category=await id("insert into public.categories(name,slug) values('Checkout local','checkout-local')"),unit=await id("insert into public.inventory_items(name,internal_code) values('Unidade isolada','LOCAL-HTTP-01')");
const combo=await id("insert into public.combos(name,slug,price_cents) values('Composição local','checkout-local',20001)");
await fixture.db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,unit]);
const product=await id("insert into public.products(category_id,combo_id,name,slug,price_cents) values($1,$2,'Decoração local','checkout-local',20001)",[category,combo]);
const orders=new Map(),identities=new Map();let creates=0,gets=0;
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=';
const mock=createServer(async(req,res)=>{
 res.setHeader('content-type','application/json');
 if(req.headers.authorization!=='Bearer '+access){res.statusCode=401;res.end('{}');return;}
 if(req.method==='POST'&&req.url==='/v1/orders'){
  let raw='';for await(const chunk of req)raw+=chunk;const payload=JSON.parse(raw),identity=req.headers['x-idempotency-key'];assert.equal(identity,payload.external_reference);
  let order=identities.get(identity);if(!order){creates++;const suffix=String(creates).padStart(16,'0'),method=payload.transactions.payments[0].payment_method,card=method.type!=='bank_transfer';
   order={id:'ORDLOCALHTTP'+suffix,type:'online',country_code:'BRA',currency_id:'BRL',processing_mode:'automatic',external_reference:identity,total_amount:payload.total_amount,total_paid_amount:card?payload.total_amount:'0',status:card?'processed':'action_required',status_detail:card?'accredited':'waiting_transfer',transactions:{payments:[{id:'PAYLOCALHTTP'+suffix,amount:payload.total_amount,paid_amount:card?payload.total_amount:'0',status:card?'processed':'action_required',status_detail:card?'accredited':'waiting_transfer',payment_method:{id:method.id,type:method.type,...(!card?{qr_code:'LOCAL-HTTP-PIX',qr_code_base64:png}:{})}}]}};
   if(!card)assert.equal(payload.transactions.payments[0].expiration_time,'PT30M');assert.equal(payload.total_amount,'100.01');identities.set(identity,order);orders.set(order.id,order);
  }res.end(JSON.stringify(order));return;
 }
 const privateValues=[key,secret,access,env.META_WHATSAPP_APP_SECRET,env.META_WHATSAPP_ACCESS_TOKEN,env.META_WHATSAPP_VERIFY_TOKEN];
 async function auditPublic(directory,htmlOnly=false){for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())await auditPublic(path,htmlOnly);else if(htmlOnly?entry.name.endsWith('.html'):/\.(js|json|map|html)$/.test(entry.name)){const content=await readFile(path,'utf8');assert.ok(!privateValues.some(value=>content.includes(value)),'Private synthetic environment leaked into public artifact');}}}
 await auditPublic(join(directory,'.next/static'));await auditPublic(join(directory,'.next/server/app'),true);
 if(req.method==='GET'&&req.url.startsWith('/v1/orders/')){gets++;const order=orders.get(req.url.split('/').at(-1));res.statusCode=order?200:404;res.end(JSON.stringify(order??{}));return;}
 res.statusCode=404;res.end('{}');
});await new Promise(r=>mock.listen(3152,'127.0.0.1',r));
const env={...process.env,NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:fixture.base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_fixture_only',ZAYA_COMMERCE_GATEWAY_KEY:key,MERCADO_PAGO_ACCESS_TOKEN:access,MERCADO_PAGO_WEBHOOK_SECRET:secret,NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY:'TEST-local-public-key-only',META_WHATSAPP_APP_SECRET:randomBytes(32).toString('hex'),META_WHATSAPP_ACCESS_TOKEN:randomBytes(32).toString('hex'),META_WHATSAPP_VERIFY_TOKEN:randomBytes(32).toString('hex')};
const bin=resolve('node_modules/next/dist/bin/next'),checks=[];let server,browser,page,stage='build',log='',pageErrors=0,localCode;
const headers={'content-type':'application/json',origin:base};
const webhook=async(orderId,body={type:'order',data:{id:orderId}},change={})=>{
 const ts=String(Date.now()),rid=randomUUID(),signature='ts='+ts+',v1='+createHmac('sha256',secret).update(`id:${orderId};request-id:${rid};ts:${ts};`).digest('hex');
 return fetch(base+'/api/webhooks/mercadopago?type=order&data.id='+orderId,{method:'POST',headers:{...headers,'x-request-id':rid,'x-signature':signature,...change},body:typeof body==='string'?body:JSON.stringify(body)});
};
try{
 const hash=await sourceFingerprint(root),old=await readFile(join(directory,'source-hash'),'utf8').catch(()=>null);
 if(old!==hash||!await readFile(join(directory,'.next/BUILD_ID'),'utf8').then(()=>true).catch(()=>false)){
  await copyIsolatedSource(root,directory,['src','public','package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts','postcss.config.mjs','next.config.ts']);
  await symlink(resolve('node_modules'),join(directory,'node_modules'),'junction').catch(async e=>{if(e.code!=='EEXIST')throw e;assert.equal(await realpath(join(directory,'node_modules')),await realpath(resolve('node_modules')));});
  console.log('Phase 3B: isolated production build with synthetic environment.');
  const build=spawn(process.execPath,[bin,'build','--webpack'],{cwd:directory,env,stdio:['ignore','pipe','pipe'],windowsHide:true});build.stdout.on('data',v=>{log+=v;for(const text of ['Compiled successfully','Running TypeScript','Generating static pages'])if(String(v).includes(text))console.log('Phase 3B: '+text);});build.stderr.on('data',v=>log+=v);
  assert.equal(await new Promise((r,j)=>{build.once('error',j);build.once('exit',r);}),0,'isolated build');await writeFile(join(directory,'source-hash'),hash);await writeFile(join(directory,'public-fixture-origin'),fixture.base);
 }
 // Test-only preload redirects the fixed official host to the local HTTP double.
 // Every other non-loopback server fetch is denied. The app source is unchanged.
 const preload=join(directory,'fixture-network.mjs');await writeFile(preload,`const real=globalThis.fetch;globalThis.fetch=(input,init)=>{const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);if(url.origin==='https://api.mercadopago.com')return real('http://127.0.0.1:3152'+url.pathname+url.search,init);if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('External network denied by local fixture');return real(input,init);};`);
 server=spawn(process.execPath,['--import',pathToFileURL(preload).href,bin,'start','--hostname','127.0.0.1','--port','3150'],{cwd:directory,env,stdio:['ignore','pipe','pipe'],windowsHide:true});server.stdout.on('data',v=>log+=v);server.stderr.on('data',v=>log+=v);
 let ready=false;for(let i=0;i<120;i++){if(await fetch(base).then(r=>r.ok).catch(()=>false)){ready=true;break;}await new Promise(r=>setTimeout(r,250));}assert.ok(ready);checks.push('Production Next build/start from isolated source; financial/Auth/DB network strictly local');
 stage='webhook-validation';const unknown='ORDLOCALUNKNOWN000001';
 assert.equal((await webhook(unknown,'{')).status,400);assert.equal((await webhook(unknown,undefined,{'x-signature':'ts=1,v1='+'0'.repeat(64)})).status,401);
 assert.equal((await webhook(unknown,{type:'payment',data:{id:unknown}})).status,200);assert.equal(gets,0);
 assert.equal((await webhook(unknown,{type:'order',data:{id:'ORDLOCALWRONG0000001'}})).status,400);
 assert.equal((await webhook(unknown)).status,503);checks.push('HTTP webhook: malformed body, wrong type/ID, invalid signature and nonexistent Order; no credit');
 stage='checkout';browser=await chromium.launch({headless:true});const context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',()=>pageErrors++);
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.href==='https://sdk.mercadopago.com/js/v2')return route.fulfill({contentType:'application/javascript',body:`window.MercadoPago=class{bricks(){return {create:async(kind,id,options)=>{const node=document.getElementById(id),button=document.createElement('button');button.textContent='Pagar sinal com cartão simulado';button.onclick=()=>options.callbacks.onSubmit({token:'fixture_card_artifact_only_123456',payment_method_id:'visa',installments:2},{paymentTypeId:'credit_card'}).catch(()=>{});node.append(button);options.callbacks.onReady();return {unmount:async()=>{node.innerHTML='';}};}};}};`});
  if([new URL(base).origin,fixture.base].includes(u.origin)||['data:','blob:'].includes(u.protocol))return route.continue();return route.abort();
 });
 const widths=[[320,568],[375,667],[390,844],[430,932],[768,1024],[1024,768],[1440,900]];
 for(let index=0;index<widths.length;index++){
  const [width,height]=widths[index],date=new Date(Date.now()+(40+index*3)*86400000).toISOString().slice(0,10);
  stage='viewport-'+width;await page.setViewportSize({width,height});await page.goto(base+'/checkout');await page.getByRole('heading',{name:'Reserve sua decoração'}).waitFor();
  if(index>0){await context.clearCookies();await page.evaluate(()=>sessionStorage.clear());}
  await page.evaluate(({product,date})=>{localStorage.setItem('zaya-cart-items',JSON.stringify([{product_id:product,quantity:1}]));localStorage.setItem('zaya-party-date',JSON.stringify(date));},{product,date});await page.reload();
  await page.getByRole('button',{name:'Continuar para meus dados'}).click();await page.getByLabel('Nome completo',{exact:true}).fill('Cliente Fixture');await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.invalid');await page.getByLabel('WhatsApp',{exact:true}).fill('(11) 99876-5432');await page.getByLabel('CPF',{exact:true}).fill('52998224725');
  await page.getByRole('button',{name:'Continuar para pagamento'}).click();await page.waitForURL(/\/reserva\/ZF-/);localCode=new URL(page.url()).pathname.split('/').at(-1);
  const denied=page.waitForResponse(r=>r.url().endsWith('/deposit/pix')&&r.request().method()==='POST');await page.getByRole('button',{name:'Gerar Pix de R$ 100,01'}).click();assert.equal((await denied).status(),503);
  await page.getByRole('alert').filter({hasText:'Os pagamentos estão temporariamente indisponíveis.'}).waitFor();assert.equal(await page.getByRole('img',{name:'QR Code Pix para pagamento do sinal'}).count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(creates,0);
  await page.reload();await page.getByRole('heading',{name:'Pague o sinal para reservar',exact:true}).waitFor();assert.equal(creates,0);
  if(width===390||width===1440)await page.screenshot({path:'test-results/phase3b-checkout-'+width+'.png',fullPage:true});
  if(index===0){
   stage='http-payment';const results=await page.evaluate(async code=>Promise.all(['pix','card'].flatMap(method=>[0,1].map(()=>fetch('/api/cart/bookings/'+code+'/deposit/'+method,{method:'POST',headers:{'content-type':'application/json','x-idempotency-key':crypto.randomUUID()},body:JSON.stringify(method==='pix'?{}:{token:'fixture_card_artifact_only_123456',method:'visa',type:'credit_card',installments:2})}).then(r=>r.status)))),localCode);assert.ok(results.every(status=>status===503));assert.equal(creates,0);
   await page.getByRole('button',{name:'Verificar estado do pagamento'}).click();await page.getByRole('heading',{name:'Pague o sinal para reservar',exact:true}).waitFor();
   await page.reload();await page.getByRole('heading',{name:'Pague o sinal para reservar',exact:true}).waitFor();const confirms=(await fixture.db.query("select count(*)::int n from public.booking_status_history h join public.bookings b on b.id=h.booking_id where b.public_code=$1 and h.to_status='confirmed'",[localCode])).rows[0].n;assert.equal(confirms,0);
   const alien=await browser.newContext(),p=await alien.newPage();assert.equal((await p.request.get(base+'/api/cart/bookings/'+localCode)).status(),404);await alien.close();
   for(const method of ['pix','card'])assert.equal((await fetch(base+'/api/cart/bookings/'+localCode+'/deposit/'+method,{method:'POST',headers:{'content-type':'application/json','x-payment-enabled':'true'},body:JSON.stringify({payment_creation_enabled:true,amount_cents:1})})).status,503);
   checks.push('Suspended HTTP Pix/card: valid capabilities, parallel requests, forged enable flags and anonymous calls denied; no confirmation or Order; refresh/IDOR preserved');
  }
 }
 checks.push('Checkout data/Pix: 320,375,390,430,768,1024,1440px; no overflow; suspension message, no QR or Order after refresh');
 stage='card';await context.clearCookies();const date=new Date(Date.now()+70*86400000).toISOString().slice(0,10);await page.goto(base+'/checkout');await page.evaluate(date=>localStorage.setItem('zaya-party-date',JSON.stringify(date)),date);await page.reload();await page.getByRole('button',{name:'Continuar para meus dados'}).click();
 await page.getByLabel('Nome completo',{exact:true}).fill('Cliente Fixture');await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.invalid');await page.getByLabel('WhatsApp',{exact:true}).fill('(11) 99876-5432');await page.getByLabel('CPF',{exact:true}).fill('52998224725');await page.getByRole('button',{name:'Continuar para pagamento'}).click();await page.waitForURL(/\/reserva\/ZF-/);await page.getByRole('button',{name:'Cartão',exact:true}).click();const cardDenied=page.waitForResponse(r=>r.url().endsWith('/deposit/card')&&r.request().method()==='POST');await page.getByRole('button',{name:'Pagar sinal com cartão simulado'}).click();assert.equal((await cardDenied).status(),503);await page.getByRole('alert').filter({hasText:'Os pagamentos estão temporariamente indisponíveis.'}).waitFor();assert.equal(creates,0);checks.push('Card Brick double submits synthetic artifact; server refuses without preparing or dispatching an Order');
 stage='regression';await page.goto(base+'/admin/login');await page.getByLabel('E-mail',{exact:true}).fill(fixture.users.get('admin').email);await page.getByLabel('Senha',{exact:true}).fill(fixture.users.get('admin').password);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(base+'/admin');await page.goto(base+'/admin/reservas');await page.locator('main h1').waitFor();await page.reload();await page.locator('main h1').waitFor();await page.getByRole('button',{name:'Sair',exact:true}).click();await page.waitForURL(base+'/admin/login');await page.goto(base+'/admin');assert.equal(new URL(page.url()).pathname,'/admin/login');await page.goto(base);await page.getByRole('heading',{name:'Sua festa começa aqui.',exact:true}).waitFor();checks.push('Home and admin login/session refresh/reservations/logout protection preserved');
 assert.equal(pageErrors,0);for(const value of [key,secret,access,fixture.users.get('admin').password,'fixture_card_artifact_only_123456','52998224725'])assert.ok(!log.includes(value));assert.equal((await fixture.db.query('select count(*)::int n from public.notification_logs')).rows[0].n,0);checks.push('No browser errors, private fixture secrets in public artifacts, credentials/card artifact/CPF in logs or WhatsApp side effects');
 for(const table of ['public.payments','public.payment_attempts','zaya_private.payment_receipts'])assert.equal((await fixture.db.query('select count(*)::int n from '+table)).rows[0].n,0);assert.equal(creates,0);checks.push('Zero mock Order POSTs, payments, attempts or receipts after blocked Pix/card retries; local fixtures only');
 await writeFile('test-results/phase3b-ui.json',JSON.stringify({status:'passed',build:directory+'/.next',checks,orders:{mockCreates:creates,mockGets:gets},limits:'Creation suspended; successful charge/QR/confirmation scenarios intentionally not exercised. Brick double; no real Mercado Pago, physical device or parallel PostgreSQL connections'},null,2));console.log('Phase 3B HTTP/UI passed: '+checks.length+' groups.');
}catch(error){await writeFile('test-results/phase3b-ui.json',JSON.stringify({status:'failed',stage,type:error.name,line:error.stack?.match(/check-phase3b-ui\.mjs:(\d+)/)?.[1],checks,diagnostics:fixture.diagnostics,headings:page?await page.locator('main h1,main h2').allTextContents():[],alerts:page?await page.getByRole('alert').allTextContents():[],buildDiagnostics:stage==='build'?log.split(/\r?\n/).filter(l=>/Type error:|Error:|Failed to compile/.test(l)&&![key,secret,access].some(v=>l.includes(v))).slice(0,6):[]},null,2));console.error('Phase 3B HTTP/UI failed at '+stage+' ('+error.name+'). See sanitized test-results/phase3b-ui.json.');process.exitCode=1;}
finally{if(browser)await browser.close();if(server)server.kill();await new Promise(r=>mock.close(r));await fixture.close();}
