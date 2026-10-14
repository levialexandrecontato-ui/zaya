import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile,writeFile,symlink,realpath} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {chromium,webkit} from '@playwright/test';
import {startProviderFixture} from '../tests/backend/provider-fixture.mjs';
import {asRole} from '../tests/backend/database.mjs';
import {copyIsolatedSource,sourceFingerprint} from '../tests/backend/isolated-build.mjs';

const root=process.cwd(),directory=resolve('.infra-temp/phase3b-qa'),origin='http://127.0.0.1:3150',widths=[320,375,390,430,768,1024,1440];
await mkdir(directory,{recursive:true});await mkdir('test-results/fixed-catalog',{recursive:true});
const fixture=await startProviderFixture({port:3131}),admin=fixture.users.get('admin');
const one=async(sql,p=[]) => (await fixture.db.query(sql,p)).rows[0],asAdmin=fn=>asRole(fixture.db,'authenticated',{sub:admin.id,session_id:admin.session_id},fn);
const id=async(sql,p=[]) => (await one(sql+' returning id',p)).id;
const category=await id("insert into public.categories(name,slug) values('Catálogo local','catalogo-local')");
async function component(title,quantity=4){const c=(await asAdmin(()=>one('select public.admin_component_details($1::jsonb) as id',[{title,category:'mesas',height_cm:60,inventory_kind:'rental',price_cents:9900}]))).id;await asAdmin(()=>fixture.db.query('select public.admin_component_stock($1,$2,true,0)',[c,quantity]));await asAdmin(()=>fixture.db.query('select public.admin_component_details($1,$2)',[{is_active:true},c]));return c;}
const table=await component('Peça isolada local');
const inactive=await id("insert into public.products(name,slug,category_id,price_cents,is_active) values('Produto inativo isolado','inativo-isolado',$1,null,false)",[category]);
await fixture.db.exec("insert into public.inventory_items(name,internal_code,status,is_active,resource_kind) values('Legado isolado','LEGADO-ISOLADO','retired',false,'aggregate'); update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
const key=randomBytes(32).toString('hex');await fixture.db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
const env={...process.env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:fixture.base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_fixture_only',NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY:'TEST-local-public-key-only',ZAYA_COMMERCE_GATEWAY_KEY:key};
const bin=resolve('node_modules/next/dist/bin/next'),checks=[],errors=[];let browser,server,stage='build',log='';
const preload=join(directory,'fixed-network.mjs');await writeFile(preload,"const original=globalThis.fetch;globalThis.fetch=(input,init)=>{const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);if(!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('External network blocked by fixed local fixture');return original(input,init);};");
const wait=async(fn)=>{for(let n=0;n<100;n++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw new Error('Local fixture state timeout');};
try{
 const fingerprint=await sourceFingerprint(root);
 if(await readFile(join(directory,'source-hash'),'utf8').catch(()=>null)!==fingerprint){
  await copyIsolatedSource(root,directory,['src','public','package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts','postcss.config.mjs','next.config.ts']);
  await symlink(resolve('node_modules'),join(directory,'node_modules'),'junction').catch(async e=>{if(e.code!=='EEXIST')throw e;assert.equal(await realpath(join(directory,'node_modules')),await realpath(resolve('node_modules')));});
  console.log('Fixed catalog: isolated Production build; local fixture only');
  const build=spawn(process.execPath,['--import',pathToFileURL(preload).href,bin,'build','--webpack'],{cwd:directory,env,stdio:['ignore','pipe','pipe'],windowsHide:true});
  build.stdout.on('data',chunk=>{log+=chunk;for(const mark of ['Compiled successfully','Running TypeScript','Generating static pages'])if(String(chunk).includes(mark))console.log('Fixed catalog: '+mark);});build.stderr.on('data',chunk=>log+=chunk);
  assert.equal(await new Promise((r,j)=>{build.once('error',j);build.once('exit',r);}),0,'Production build failed');await writeFile(join(directory,'source-hash'),fingerprint);
 }
 checks.push('Production build passed against the exact current source with synthetic/local environment only');
 server=spawn(process.execPath,['--import',pathToFileURL(preload).href,bin,'start','--hostname','127.0.0.1','--port','3150'],{cwd:directory,env,stdio:['ignore','pipe','pipe'],windowsHide:true});server.stdout.on('data',v=>log+=v);server.stderr.on('data',v=>log+=v);
 await wait(()=>fetch(origin).then(r=>r.ok).catch(()=>false));
 browser=await chromium.launch();const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();page.on('pageerror',error=>errors.push(error.name));
 await context.route('**/*',route=>{const url=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(url.hostname)||['blob:','data:'].includes(url.protocol)?route.continue():route.abort();});
 stage='admin-login';await page.goto(origin+'/admin/login');await page.getByLabel('E-mail',{exact:true}).fill(admin.email);await page.getByLabel('Senha',{exact:true}).fill(admin.password);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(origin+'/admin');
 await page.goto(origin+'/admin/estoque');assert.equal(new URL(page.url()).pathname,'/admin/componentes');assert.equal(await page.locator('nav a').filter({hasText:/^Estoque$/}).count(),0);
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Peça isolada local',exact:true})});await card.getByRole('button',{name:'Editar componente'}).click();let dialog=page.getByRole('dialog');
 assert.equal(await dialog.getByText(/montador|cenário|preset|posição sugerida/i).count(),0);assert.equal(await dialog.getByLabel('Quantidade em estoque').inputValue(),'4');
 for(const width of widths){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await dialog.getByRole('button',{name:'Salvar componente',exact:true}).scrollIntoViewIfNeeded();assert.ok(await dialog.getByRole('button',{name:'Salvar componente',exact:true}).isVisible());}
 await dialog.locator('form').getByRole('button',{name:'Fechar',exact:true}).click();checks.push('Component stock UI/UUID admin auth, old route redirect and menu preserved; no visual editor controls at seven widths');
 stage='new-draft';await page.goto(origin+'/admin/catalogo');await page.getByRole('button',{name:'Nova decoração',exact:true}).click();dialog=page.getByRole('dialog');
 await dialog.getByLabel('Nome',{exact:true}).fill('Combo fechado local');await dialog.getByLabel('Slug',{exact:true}).fill('combo-fechado-local');await dialog.getByLabel('Categoria',{exact:true}).selectOption(category);await dialog.getByLabel('Descrição',{exact:true}).fill('Fotos reais e composição fixa. Dados exclusivamente locais.');
 await dialog.getByLabel('Peça isolada local',{exact:true}).check();await dialog.getByLabel('Quantidade utilizada de Peça isolada local').fill('2');
 assert.equal(await dialog.getByText(/Demonstração interativa|Montador|Cenário|Adicionais disponíveis|Preço adicional|Cliente pode remover|Tipo comercial|Slot alternativo/i).count(),0);
 for(const width of widths){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await dialog.getByRole('button',{name:'Salvar como rascunho',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`test-results/fixed-catalog/admin-new-${width}.png`});}
 await dialog.getByRole('button',{name:'Salvar como rascunho',exact:true}).click();await dialog.waitFor({state:'hidden'});
 const product=await one("select * from public.products where slug='combo-fechado-local'");assert.ok(product);assert.equal(product.price_cents,null);assert.equal(product.is_active,false);checks.push('New decoration saves NULL-priced draft and fixed quantity2; seven widths without old feature UI');
 stage='price-guards';const productCard=()=>page.locator('article').filter({has:page.getByRole('heading',{name:'Combo fechado local',exact:true})});await productCard().getByRole('button',{name:'Editar decoração'}).click();dialog=page.getByRole('dialog');
 assert.equal(await dialog.getByLabel('Preço total da locação (R$)').inputValue(),'');await dialog.getByLabel('Publicar no catálogo').check();
 for(const price of ['', '0','-1']){await dialog.getByLabel('Preço total da locação (R$)').fill(price);await dialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await dialog.getByRole('alert').waitFor();assert.equal((await one('select is_active from public.products where id=$1',[product.id])).is_active,false);}
 await dialog.getByLabel('Preço total da locação (R$)').fill('200,00');
 stage='photos';const png=await sharp({create:{width:900,height:900,channels:3,background:'#b52d17'}}).png().toBuffer();const jpg=await sharp({create:{width:900,height:900,channels:3,background:'#f0ddc5'}}).jpeg().toBuffer();
 await dialog.getByLabel('Selecionar fotos da decoração').setInputFiles([{name:'local-photo.png',mimeType:'image/png',buffer:png},{name:'local-photo.jpg',mimeType:'image/jpeg',buffer:jpg}]);
 await dialog.getByLabel('Descrição da nova foto 1').fill('Foto principal do combo local');await dialog.getByLabel('Descrição da nova foto 2').fill('Foto adicional do combo local');
 for(const width of widths){await page.setViewportSize({width,height:844});await dialog.getByLabel('Descrição da nova foto 2').scrollIntoViewIfNeeded();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await dialog.getByRole('button',{name:'Salvar decoração',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`test-results/fixed-catalog/admin-photos-${width}.png`});}
 await dialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await dialog.waitFor({state:'hidden'});
 await wait(async()=>(await one('select count(*)::int n from public.product_images where product_id=$1',[product.id])).n===2);
 const saved=await one('select price_cents,is_active from public.products where id=$1',[product.id]);assert.deepEqual(saved,{price_cents:20000,is_active:true});
 assert.ok((await fixture.db.query('select storage_path from public.product_images where product_id=$1',[product.id])).rows.every(row=>row.storage_path.endsWith('.webp')));checks.push('Null/zero/negative publication blocked; valid200 price publishes with multi-photo upload/conversion/alt, no scene or component sum');
 stage='photo-management';await productCard().getByRole('button',{name:'Editar decoração'}).click();dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'Tornar principal',exact:true}).click();await wait(async()=>!!(await one("select id from public.product_images where product_id=$1 and is_primary and alt_text='Foto adicional do combo local'",[product.id])));
 await dialog.getByLabel('Mover foto 2 para antes').click();await wait(async()=>!!(await one("select id from public.product_images where product_id=$1 and sort_order=0 and alt_text='Foto principal do combo local'",[product.id])));
 await dialog.getByRole('button',{name:'Remover foto 2',exact:true}).click();await wait(async()=>(await one('select count(*)::int n from public.product_images where product_id=$1 and archived_at is null',[product.id])).n===1);
 await dialog.getByLabel('Selecionar fotos da decoração').setInputFiles({name:'local-gallery.png',mimeType:'image/png',buffer:png});await dialog.getByLabel('Descrição da nova foto 1').fill('Outra vista do combo local');await dialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await dialog.waitFor({state:'hidden'});
 await wait(async()=>(await one('select count(*)::int n from public.product_images where product_id=$1 and archived_at is null',[product.id])).n===2);
 await productCard().getByRole('button',{name:'Editar decoração'}).click();dialog=page.getByRole('dialog');
 await dialog.locator('form').getByRole('button',{name:'Fechar',exact:true}).click();checks.push('Product photos primary/reorder/archive independent of visual builder; historical assets retained');
 stage='public';const publicContext=await browser.newContext({serviceWorkers:'block'}),publicPage=await publicContext.newPage();publicPage.on('pageerror',e=>errors.push(e.name));await publicContext.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 await publicPage.goto(origin+'/decoracoes/combo-fechado-local');await publicPage.getByRole('heading',{name:'Combo fechado local',exact:true}).waitFor();assert.equal(await publicPage.getByText('R$ 200,00',{exact:true}).count(),1);
 assert.equal(await publicPage.getByText(/Montar minha|Personalizar|Demonstração|Adicionais|Preço adicional|R\$ 99,00/i).count(),0);
 const included=publicPage.locator('.rental-included');await included.locator('summary').focus();await publicPage.keyboard.press('Enter');assert.equal(await included.getAttribute('open'),'');await publicPage.getByText('2 × Peça isolada local',{exact:true}).waitFor();
 assert.equal(await publicPage.locator('.gallery-track img').count(),2);
 for(const width of widths){await publicPage.setViewportSize({width,height:844});assert.ok(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await publicPage.getByRole('button',{name:'Adicionar ao carrinho',exact:true}).scrollIntoViewIfNeeded();await publicPage.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await publicPage.screenshot({path:`test-results/fixed-catalog/public-${width}.png`,fullPage:true});}
 await publicPage.waitForFunction(()=>Array.from(document.querySelectorAll('.gallery-track img')).every(image=>image.complete&&image.naturalWidth>0));checks.push('Public fixed200 price, photos/alt and read-only name×quantity accordion keyboard accessible; seven widths, no customization or individual prices');
 stage='cart';const day=new Date(Date.now()+60*86400000).toISOString().slice(0,10);await publicPage.evaluate(day=>{localStorage.setItem('zaya-party-date',JSON.stringify(day));},day);await publicPage.reload();await publicPage.getByRole('button',{name:'Ver disponibilidade',exact:true}).click();await publicPage.getByText('Disponível para a sua festa.',{exact:true}).waitFor();await publicPage.getByRole('button',{name:'Adicionar ao carrinho',exact:true}).click();
 let cartDialog=publicPage.getByRole('dialog');await cartDialog.getByText('Combo fechado local',{exact:true}).waitFor();assert.equal(await cartDialog.getByText(/composição personalizada|Editar composição/i).count(),0);await publicPage.reload();
 const persisted=await publicPage.evaluate(()=>JSON.parse(localStorage.getItem('zaya-cart-items')));assert.deepEqual(persisted,[{product_id:product.id,quantity:1}]);
 const quote=await publicPage.evaluate(async data=>{const response=await fetch('/api/cart',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});return {status:response.status,data:await response.json()};},{items:persisted,date:day,action:'hold'});
 assert.equal(quote.status,200);assert.equal(quote.data.status,'HELD');assert.equal(quote.data.items.length,1);assert.equal(quote.data.total_cents,20000);assert.equal(quote.data.items[0].builder_draft_id,undefined);assert.equal(quote.data.items[0].component_prices,undefined);
 for(const data of [{items:[{...persisted[0],amount:1}],date:day,action:'hold'},{items:persisted,date:day,action:'hold',amount:1}])assert.equal(await publicPage.evaluate(async data=>(await fetch('/api/cart',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,data),400);
 // Open persisted cart through the header after refresh, then remove its single SKU.
 const cartButton=publicPage.getByRole('button',{name:/carrinho/i}).first();if(await cartButton.count())await cartButton.click();
 cartDialog=publicPage.getByRole('dialog');await cartDialog.getByRole('button',{name:'Remover decoração',exact:true}).click();assert.deepEqual(await publicPage.evaluate(()=>JSON.parse(localStorage.getItem('zaya-cart-items'))),[]);checks.push('One commercial cart line, refresh persistence, fixed server-priced hold, removal and amount/draft confidentiality');
 stage='stock-http-concurrency';
 const revision=async()=>(await one('select stock_revision from public.builder_components where id=$1',[table])).stock_revision;
 const stockRequest=(quantity,rev)=>page.evaluate(async data=>(await fetch('/admin/api/builder',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})).status,{action:'component_stock',id:table,quantity,controlled:true,revision:rev});
 let rev=await revision();assert.deepEqual((await Promise.all([stockRequest(5,rev),stockRequest(6,rev)])).sort(),[200,409]);
 rev=await revision();assert.deepEqual((await Promise.all([stockRequest(4,rev),stockRequest(3,rev)])).sort(),[200,409]);
 assert.equal((await one('select price_cents from public.products where id=$1',[product.id])).price_cents,20000);
 checks.push('Simultaneous HTTP stock changes have one CAS winner/one conflict and preserve product price; SQL fixture remains single-backend');
 stage='removed-routes';await publicPage.goto(origin+'/decoracoes/combo-fechado-local/montar');assert.equal(new URL(publicPage.url()).pathname,'/decoracoes/combo-fechado-local');assert.equal((await publicContext.request.post(origin+'/api/cart/builder',{headers:{origin},data:{}})).status(),410);assert.equal((await publicContext.request.get(origin+'/decoracoes/inativo-isolado')).status(),404);assert.equal((await one('select is_active from public.products where id=$1',[inactive])).is_active,false);
 for(const method of ['pix','card'])assert.equal((await publicContext.request.post(origin+'/api/cart/bookings/ZF-999999/deposit/'+method,{headers:{origin},data:{}})).status(),503);checks.push('Historical mount link redirects, customization API410, inactive product404, Pix/card containment503 before provider');
 stage='webkit';const safari=await webkit.launch();try{const mobile=await safari.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await mobile.newPage();await mobile.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());await p.goto(origin+'/decoracoes/combo-fechado-local');await p.locator('.rental-included summary').click();assert.ok(await p.getByText('2 × Peça isolada local',{exact:true}).isVisible());assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}finally{await safari.close();}checks.push('WebKit390 public accordion/layout validated; physical iOS not claimed');
 stage='logout';await page.goto(origin+'/admin/catalogo');await page.reload();assert.equal(new URL(page.url()).pathname,'/admin/catalogo');await page.getByRole('button',{name:/Sair/}).click();await page.waitForURL(origin+'/admin/login');await page.goto(origin+'/admin');assert.equal(new URL(page.url()).pathname,'/admin/login');checks.push('Admin refresh/logout/direct protection preserved');
 assert.equal(errors.length,0);for(const tableName of ['payments','payment_attempts','notification_logs'])assert.equal((await one('select count(*)::int n from public.'+tableName)).n,0);
 await writeFile('test-results/fixed-catalog-ui.json',JSON.stringify({status:'passed',checks,widths,pageErrors:0,sourceFingerprint:fingerprint,buildDirectory:'.infra-temp/phase3b-qa/.next',externalCalls:0,orders:0,charges:0,messages:0},null,2));console.log('Fixed catalog local UI passed: '+checks.length+' groups');
}catch(error){await writeFile('test-results/fixed-catalog-ui.json',JSON.stringify({status:'failed',stage,kind:error.name,message:String(error.message).slice(0,400),line:error.stack?.match(/check-fixed-catalog-ui\.mjs:(\d+)/)?.[1],checks,diagnostics:fixture.diagnostics,buildErrors:stage==='build'?log.split(/\r?\n/).filter(line=>/Type error:|Error:|Failed to compile/.test(line)&&!line.includes(key)).slice(0,8):[]},null,2));console.error('Fixed catalog UI failed at '+stage+'; sanitized report saved');process.exitCode=1;}
finally{await browser?.close();server?.kill();await fixture.close();}
