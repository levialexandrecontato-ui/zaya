import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir,readFile,writeFile,symlink,readdir,realpath } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServerClient } from '@supabase/ssr';
import { startProviderFixture } from '../tests/backend/provider-fixture.mjs';
import { sourceFingerprint,copyIsolatedSource } from '../tests/backend/isolated-build.mjs';
const root=process.cwd(),sharedBuild=resolve(root,'.infra-temp','builder-qa');
// Both suites use the same isolated provider origin; reuse only an identical
// source/config build, never a build containing production credentials.
const sharedHash=await readFile(join(sharedBuild,'source-hash'),'utf8').catch(()=>null);
const phase3aBuild=resolve(root,'.infra-temp','phase3a-qa'),phase3aHash=await readFile(join(phase3aBuild,'source-hash'),'utf8').catch(()=>null),currentHash=await sourceFingerprint(root);
const phase3bBuild=resolve(root,'.infra-temp','phase3b-qa'),phase3bHash=await readFile(join(phase3bBuild,'source-hash'),'utf8').catch(()=>null),phase3bOrigin=await readFile(join(phase3bBuild,'public-fixture-origin'),'utf8').catch(()=>null);
const directory=phase3bHash===currentHash&&phase3bOrigin==='http://127.0.0.1:3131'?phase3bBuild:sharedHash===currentHash?sharedBuild:phase3aHash===currentHash?phase3aBuild:resolve(root,'.infra-temp','commerce-qa');
assert.ok(directory.startsWith(resolve(root,'.infra-temp')));
await mkdir(directory,{recursive:true});await mkdir('test-results',{recursive:true});
const fixture=await startProviderFixture({port:3131});const key=randomBytes(32).toString('hex');
await fixture.db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
const id=async(sql,params=[]) => (await fixture.db.query(sql+' returning id',params)).rows[0].id;
const category=(await fixture.db.query("select id from public.categories where slug='kids'")).rows[0].id;
const resource=await id("insert into public.inventory_items(name,internal_code) values('Mesa de teste','QA-01')");
const combo=await id("insert into public.combos(name,slug,price_cents) values('Composição de teste','composicao-teste',0)");
await fixture.db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,resource]);
const product=await id("insert into public.products(category_id,combo_id,name,slug,description,price_cents,is_featured) values($1,$2,'Kit Homologação','kit-homologacao','Uma decoração somente para os testes locais.',20000,true)",[category,combo]);
await fixture.db.query("insert into public.product_images(product_id,storage_path,alt_text,is_primary) values($1,'qa/image.webp','Fotografia de teste',true)",[product]);
await fixture.db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
const date=new Date(Date.now()+40*86400000).toISOString().slice(0,10);
const environment={...process.env,NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:fixture.base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_fixture_only',ZAYA_COMMERCE_GATEWAY_KEY:key};
const bin=resolve('node_modules/next/dist/bin/next');let server,browser,page,stage='copy',log='';
const checks=[];let pageErrors=0;
try {
  const sourceHash=await sourceFingerprint(root);const recordedHash=await readFile(join(directory,'source-hash'),'utf8').catch(()=>null);
  const reuse=recordedHash===sourceHash && await readFile(join(directory,'.next/BUILD_ID'),'utf8').then(()=>true).catch(()=>false);
  if(!reuse) {
  await copyIsolatedSource(root,directory,['src','public','package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts','postcss.config.mjs']);
  await symlink(resolve('node_modules'),join(directory,'node_modules'),'junction').catch(async error=>{if(error.code!=='EEXIST') throw error;assert.equal(await realpath(join(directory,'node_modules')),await realpath(resolve('node_modules')));});
  await writeFile(join(directory,'next.config.ts'),await readFile('next.config.ts','utf8'));
  stage='build';console.log('Comércio QA: build isolado, sem credenciais reais.');
  const build=spawn(process.execPath,[bin,'build','--webpack'],{cwd:directory,env:environment,stdio:['ignore','pipe','pipe'],windowsHide:true});
  build.stdout.on('data',c=>{log+=c;if(String(c).includes('Compiled successfully')) console.log('Comércio QA: compilação isolada concluída.');});build.stderr.on('data',c=>{log+=c;});
  const buildCode=await new Promise((resolve,reject)=>{build.once('error',reject);build.once('exit',resolve);});
  if (buildCode !== 0) {
    const diagnostic=log.split(/\r?\n/).filter(line=>/Type error:|Cannot find module|Cannot resolve|Failed to compile|Property .* does not exist|Error occurred prerendering|Error:/.test(line) && !line.includes(key) && !/eyJ[A-Za-z0-9_.-]+/.test(line));
    console.error(diagnostic.slice(0,6).join('\n'));
    await writeFile('test-results/catalog-build-failure.json',JSON.stringify({buildCode,diagnostic:diagnostic.slice(0,6)},null,2));
  }
  assert.equal(buildCode,0,'Isolated build');
  await writeFile(join(directory,'source-hash'),sourceHash);
  } else console.log('Comércio QA: reutilizando build isolado do mesmo código.');
  async function guard(dir) {for(const entry of await readdir(dir,{withFileTypes:true})) {const file=join(dir,entry.name);if(entry.isDirectory()) await guard(file);else if(entry.name.endsWith('.js')) assert.ok(!/[a-z]{20}\.supabase\.co/.test(await readFile(file,'utf8')),'Refuse real provider in QA build');}}
  await guard(join(directory,'.next/server'));
  const base='http://127.0.0.1:3130';server=spawn(process.execPath,[bin,'start','--hostname','127.0.0.1','--port','3130'],{cwd:directory,env:environment,stdio:['ignore','pipe','pipe'],windowsHide:true});
  server.stdout.on('data',c=>{log+=c;});server.stderr.on('data',c=>{log+=c;});
  for(let i=0;i<120;i++) {if(await fetch(base).then(r=>r.ok).catch(()=>false)) break;await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch({headless:true});const context=await browser.newContext();page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',()=>pageErrors++);
  stage='public-mobile';
  for(const width of [320,375,390,430,768,1024,1440]) {
    stage=`public-${width}-load`;await page.setViewportSize({width,height:900});await page.goto(base);
    await page.getByRole('heading',{name:'Sua festa começa aqui.',exact:true}).waitFor();
    stage=`public-${width}-overflow`;assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    stage=`public-${width}-catalog`;assert.equal(await page.locator('.product-card').count(),1);
    stage=`public-${width}-images`;await page.evaluate(async()=>{const images=[...document.images].filter(i=>!i.closest('dialog'));images.forEach(i=>{i.loading='eager';});await Promise.all(images.map(i=>i.decode()));});
    stage=`public-${width}-cart`;await page.getByRole('button',{name:'Abrir carrinho',exact:true}).click();await page.getByRole('dialog',{name:'Sua festa, no carrinho'}).waitFor();await page.getByRole('dialog',{name:'Sua festa, no carrinho'}).getByRole('button',{name:'Fechar',exact:true}).click();
    await page.getByRole('dialog',{name:'Sua festa, no carrinho'}).waitFor({state:'hidden'});
  }
  checks.push('Home design, loaded catalog/images and empty cart at seven widths');
  stage='product';await page.setViewportSize({width:390,height:844});await page.goto(`${base}/decoracoes/kit-homologacao`);
  await page.getByRole('button',{name:'Para quando é sua festa?',exact:true}).click();const picker=page.getByRole('dialog',{name:'Quando vamos comemorar?'});await picker.getByLabel('Data da festa',{exact:true}).fill(date);await picker.getByRole('button',{name:'Explorar decorações'}).click();
  await page.getByRole('button',{name:'Ver disponibilidade',exact:true}).click();await page.getByText('Disponível para a sua festa.',{exact:true}).waitFor();await page.getByRole('button',{name:'Adicionar ao carrinho'}).click();
  const cart=page.getByRole('dialog',{name:'Sua festa, no carrinho'});await cart.getByRole('button',{name:'Continuar locação'}).waitFor();await cart.getByText('R$ 200,00',{exact:true}).first().waitFor();
  const storage=await page.evaluate(()=>JSON.parse(localStorage.getItem('zaya-cart-items')));assert.deepEqual(storage,[{product_id:product,quantity:1}]);
  await cart.getByRole('button',{name:'Aumentar quantidade'}).click();await cart.getByText(/Não há recursos suficientes/).waitFor();assert.ok(await cart.getByRole('button',{name:'Continuar locação'}).isDisabled());await cart.getByRole('button',{name:'Diminuir quantidade'}).click();await cart.getByRole('button',{name:'Continuar locação'}).click();await cart.getByText('Disponibilidade guardada por alguns minutos.',{exact:true}).waitFor();
  checks.push('Date selection, backend availability, add, quantity validation, 50% summary, server hold');
  stage='cart-refresh';await cart.getByRole('button',{name:'Fechar',exact:true}).click();await page.reload();await page.getByRole('button',{name:'Abrir carrinho, 1 itens'}).click();await cart.getByText('Disponibilidade guardada por alguns minutos.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('zaya-party-date'))),date);
  await cart.getByRole('button',{name:'Liberar disponibilidade'}).click();await cart.getByRole('button',{name:'Continuar locação'}).waitFor();
  stage='cart-new-conflict';const laterBlock=(await fixture.db.query("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Conflito posterior ao carrinho') returning id",[resource,date])).rows[0].id;
  await cart.getByRole('button',{name:'Atualizar disponibilidade e valores'}).click();await cart.getByText('Esta decoração não está mais disponível para a data escolhida.',{exact:true}).waitFor();assert.ok(await cart.getByRole('button',{name:'Continuar locação'}).isDisabled());
  await fixture.db.query('update public.availability_blocks set released_at=now() where id=$1',[laterBlock]);await cart.getByRole('button',{name:'Atualizar disponibilidade e valores'}).click();await cart.getByText('Disponível para a sua festa.',{exact:true}).waitFor();
  stage='cart-price';await fixture.db.query('update public.products set price_cents=25000 where id=$1',[product]);await cart.getByRole('button',{name:'Atualizar disponibilidade e valores'}).click();await cart.getByText(/O preço foi atualizado/).waitFor();assert.ok(await cart.getByRole('button',{name:'Continuar locação'}).isDisabled());
  await cart.getByRole('button',{name:'Confirmar valores atualizados'}).click();await cart.getByRole('button',{name:'Atualizar disponibilidade e valores'}).waitFor();assert.ok(await cart.getByRole('button',{name:'Continuar locação'}).isEnabled());
  await fixture.db.query('update public.products set is_active=false where id=$1',[product]);await cart.getByRole('button',{name:'Atualizar disponibilidade e valores'}).click();await cart.getByText('Esta decoração não está mais disponível para locação.',{exact:true}).waitFor();await cart.getByRole('button',{name:'Remover decoração'}).click();await cart.getByText('Escolha uma decoração para começar a sua festa.',{exact:true}).waitFor();
  await cart.getByRole('button',{name:'Fechar',exact:true}).click();checks.push('Refresh/date persistence, explicit price change, deactivation, removal, empty state');
  stage='admin';await page.goto(`${base}/admin/catalogo`);assert.equal(new URL(page.url()).pathname,'/admin/login');const customer=fixture.users.get('customer');await page.getByLabel('E-mail',{exact:true}).fill(customer.email);await page.getByLabel('Senha',{exact:true}).fill(customer.password);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.getByRole('alert').getByText(/Não foi possível autorizar o acesso/).waitFor();
  stage='admin-login';const admin=fixture.users.get('admin');await page.getByLabel('E-mail',{exact:true}).fill(admin.email);await page.getByLabel('Senha',{exact:true}).fill(admin.password);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(url=>url.pathname==='/admin');
  stage='admin-category-open';await page.goto(`${base}/admin/catalogo`);await page.getByRole('button',{name:'Nova categoria'}).click();const categoryDialog=page.getByRole('dialog',{name:'Categoria',exact:true});stage='admin-category-fields';await categoryDialog.getByLabel('Nome',{exact:true}).fill('Categoria QA');await categoryDialog.getByLabel('Slug',{exact:true}).fill('categoria-qa');stage='admin-category-save';await categoryDialog.getByRole('button',{name:'Salvar',exact:true}).click();await page.getByRole('heading',{name:'Categoria QA',exact:true}).waitFor();
  stage='admin-inventory';await page.goto(`${base}/admin/estoque`);await page.getByRole('button',{name:'Novo recurso físico'}).click();const resourceDialog=page.getByRole('dialog',{name:'Recurso físico'});await resourceDialog.getByLabel('Nome',{exact:true}).fill('Painel novo QA');await resourceDialog.getByLabel('Código interno',{exact:true}).fill('QA-02');await resourceDialog.getByRole('button',{name:'Salvar',exact:true}).click();await page.getByRole('heading',{name:'Painel novo QA'}).waitFor();
  stage='admin-product-open';await page.goto(`${base}/admin/catalogo`);await page.getByRole('button',{name:'Nova decoração'}).click();const productDialog=page.getByRole('dialog',{name:'Decoração',exact:true});stage='admin-product-name';await productDialog.getByLabel('Nome',{exact:true}).fill('Decoração nova QA');stage='admin-product-slug';await productDialog.getByLabel('Slug',{exact:true}).fill('decoracao-nova-qa');stage='admin-product-category';await productDialog.getByLabel('Categoria',{exact:true}).selectOption(category);stage='admin-product-price';await productDialog.getByLabel('Preço total da locação (R$)').fill('149,90');stage='admin-product-resource';await productDialog.locator('summary').getByText('Disponibilidade',{exact:true}).click();await productDialog.getByLabel('Painel novo QA · QA-02',{exact:true}).check();
  stage='photos-before-first-save';const photo=productDialog.getByLabel('Selecionar fotos da decoração');
  await photo.setInputFiles([resolve('public/images/marie.webp'),resolve('public/images/stitch.webp')]);
  await productDialog.getByLabel('Descrição da nova foto 1',{exact:true}).fill('Painel rosa e mesa');await productDialog.getByLabel('Descrição da nova foto 2',{exact:true}).fill('Painel azul e balões');
  await productDialog.getByRole('button',{name:'Mover nova foto 2 para antes',exact:true}).click();
  await productDialog.getByRole('button',{name:'Usar como principal'}).last().click();
  assert.equal(await productDialog.locator('img[src^="blob:"]').count(),2);
  await productDialog.locator('summary').getByText('Adicionais disponíveis',{exact:true}).click();await productDialog.getByRole('button',{name:'Adicionar opção extra'}).click();await productDialog.getByLabel('Adicional 1',{exact:true}).selectOption(product);await productDialog.getByLabel('Preço específico do adicional (R$)').fill('19,90');
  stage='admin-product-save';await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await productDialog.waitFor({state:'hidden'});await page.getByRole('heading',{name:'Decoração nova QA'}).waitFor();
  checks.push('Common user denied; UUID-membership admin creates category, resource, product and composition');
  const newProductCard=page.locator('article').filter({has:page.getByRole('heading',{name:'Decoração nova QA',exact:true})});
  stage='admin-edit-images';await newProductCard.getByRole('button',{name:'Editar decoração'}).click();
  await productDialog.getByLabel('Preço total da locação (R$)').fill('159,90');await productDialog.locator('summary').getByText('Exibição',{exact:true}).click();await productDialog.getByLabel('Ordem',{exact:true}).fill('7');await productDialog.getByLabel('Em destaque',{exact:true}).check();await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await productDialog.waitFor({state:'hidden'});
  await newProductCard.getByRole('button',{name:'Editar decoração'}).click();
  await photo.setInputFiles({name:'imagem.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});await productDialog.getByRole('alert').waitFor();
  await productDialog.getByRole('button',{name:'Tornar principal',exact:true}).click();await productDialog.getByRole('button',{name:'Foto principal',exact:true}).waitFor();
  await productDialog.getByLabel('Descrição da foto 1',{exact:true}).fill('Foto comercial principal revisada');await productDialog.getByRole('button',{name:'Salvar descrição',exact:true}).first().click();
  await productDialog.getByRole('button',{name:'Mover foto 2 para antes',exact:true}).click();
  const created=(await fixture.db.query("select id,price_cents,sort_order,is_featured from public.products where slug='decoracao-nova-qa'")).rows[0];assert.equal(created.price_cents,15990);assert.equal(created.sort_order,7);assert.equal(created.is_featured,true);
  const images=(await fixture.db.query('select storage_path,is_primary,sort_order,alt_text from public.product_images where product_id=$1 order by sort_order',[created.id])).rows;
  assert.equal(images.length,2);assert.equal(images.filter(i=>i.is_primary).length,1);assert.match(images[0].storage_path,new RegExp(`^product/${created.id}/[a-f0-9-]+\\.webp$`));assert.ok(images.some(i=>i.alt_text==='Foto comercial principal revisada'));
  await productDialog.getByRole('button',{name:'Fechar',exact:true}).last().click();await productDialog.waitFor({state:'hidden'});
  stage='public-gallery';await page.goto(`${base}/decoracoes/decoracao-nova-qa`);await page.getByRole('button',{name:'Ver foto 2',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.rental-thumbnails button:nth-child(2)')?.getAttribute('aria-pressed')==='true');
  for(const width of [320,375,390,430,768,1024,1440]) {await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('.gallery-track').evaluate(node=>{node.scrollLeft=0;});await page.waitForFunction(()=>document.querySelector('.rental-thumbnails button')?.getAttribute('aria-pressed')==='true');await page.locator('.gallery-track').evaluate(node=>{node.scrollLeft=node.scrollWidth;});await page.waitForFunction(()=>document.querySelector('.rental-thumbnails button:nth-child(2)')?.getAttribute('aria-pressed')==='true');}
  await page.locator('.gallery-track img').evaluateAll(async nodes=>{await Promise.all(nodes.map(i=>i.decode()));});assert.ok((await page.locator('.gallery-track img').first().getAttribute('src')).startsWith('/_next/image?'));
  checks.push('Multi-photo preview before initial save, real MIME processing, alt/main/order and optimized swipe gallery at seven widths');
  stage='admin-remove-principal';await page.goto(`${base}/admin/catalogo`);await newProductCard.getByRole('button',{name:'Editar decoração'}).click();
  const mainCard=productDialog.locator('article').filter({has:page.getByRole('button',{name:'Foto principal',exact:true})});await mainCard.getByRole('button',{name:/Remover foto/}).click();await productDialog.getByRole('button',{name:'Remover foto 2',exact:true}).waitFor({state:'hidden'});
  assert.equal((await fixture.db.query('select count(*)::int n from public.product_images where product_id=$1 and archived_at is null and is_primary',[created.id])).rows[0].n,1);
  await productDialog.getByRole('button',{name:'Remover foto 1',exact:true}).click();await productDialog.getByText('Esta decoração ainda não tem fotos.',{exact:true}).waitFor();
  await productDialog.getByLabel('Adicional ativo',{exact:true}).uncheck();await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await productDialog.waitFor({state:'hidden'});
  const addon=(await fixture.db.query('select price_override_cents,is_active from public.product_addons where product_id=$1',[created.id])).rows[0];assert.equal(addon.price_override_cents,1990);assert.equal(addon.is_active,false);
  await newProductCard.getByRole('button',{name:'Editar decoração'}).click();await productDialog.getByRole('button',{name:'Remover adicional 1',exact:true}).click();await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await productDialog.waitFor({state:'hidden'});assert.ok((await fixture.db.query('select archived_at from public.product_addons where product_id=$1',[created.id])).rows[0].archived_at);
  checks.push('Deterministic principal promotion, empty gallery and separate addon price/activation/archive');
  stage='upload-api-validation';
  const anonymous=await browser.newContext();
  assert.equal((await anonymous.request.get(`${base}/admin/api/catalog-image?product_id=${created.id}`)).status(),401);
  assert.equal((await anonymous.request.post(`${base}/admin/api/catalog-image`,{headers:{Origin:base},multipart:{id:created.id,target:'product',alt:'Photo',file:{name:'a.webp',mimeType:'image/webp',buffer:await readFile('public/images/marie.webp')}}})).status(),401);
  const customerSession=await fixture.issueRecovery('customer',{method:'password'});
  const cookieMap=new Map();
  const customerClient=createServerClient(fixture.base,'sb_publishable_test_fixture_only',{cookieOptions:{name:'zaya-admin-auth',path:'/admin',httpOnly:true,secure:true,sameSite:'lax'},cookies:{getAll:()=>[],setAll:values=>values.forEach(cookie=>cookieMap.set(cookie.name,cookie))}});
  assert.equal((await customerClient.auth.setSession(customerSession)).error,null);
  await anonymous.addCookies([...cookieMap.values()].filter(c=>c.value).map(c=>({name:c.name,value:c.value,domain:'127.0.0.1',path:'/admin',httpOnly:true,secure:true,sameSite:'Lax'})));
  const customerPage=await anonymous.newPage();await customerPage.goto(`${base}/admin/login`);
  // Browser fetch respects Secure cookies on trusted loopback; Node request jars do not.
  assert.equal(await customerPage.evaluate(async id=>(await fetch(`/admin/api/catalog-image?product_id=${id}`)).status,created.id),403);
  assert.equal(await customerPage.evaluate(async args=>{const body=new FormData();body.set('id',args.id);body.set('target','product');body.set('alt','Common user denied');body.set('file',new File([Uint8Array.from(atob(args.content),c=>c.charCodeAt(0))],'image.webp',{type:'image/webp'}));return (await fetch('/admin/api/catalog-image',{method:'POST',body})).status;},{id:created.id,content:(await readFile('public/images/marie.webp')).toString('base64')}),403);
  assert.equal(await customerPage.evaluate(async body=>(await fetch('/admin/api/commerce',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status,{action:'addon',product_id:created.id,addon_product_id:product,price_override_cents:null,is_active:true,sort_order:0}),403);await anonymous.close();
  const upload=async(name,mimeType,buffer,identifier=created.id)=>{
    const status=await page.evaluate(async args=>{
      const bytes=args.size ? new Uint8Array(args.size) : Uint8Array.from(atob(args.content),c=>c.charCodeAt(0));
      const body=new FormData();body.set('id',args.identifier);body.set('target','product');body.set('alt','Actual API photograph');body.set('file',new File([bytes],args.name,{type:args.mimeType}));
      return (await fetch('/admin/api/catalog-image',{method:'POST',body})).status;
    },{name,mimeType,identifier,content:buffer.length>5*1024*1024?'':buffer.toString('base64'),size:buffer.length>5*1024*1024?buffer.length:0});
    return {status:()=>status};
  };
  assert.equal((await upload('renamed.png','image/png',await readFile('public/images/marie.webp'))).status(),400);
  assert.equal((await upload('corrupt.png','image/png',Buffer.from([137,80,78,71,13,10,26,10,0]))).status(),400);
  assert.equal((await upload('huge.png','image/png',Buffer.alloc(5*1024*1024+1))).status(),413);
  assert.equal((await upload('photo.webp','image/webp',await readFile('public/images/marie.webp'),'bad-uuid')).status(),400);
  for(const [format,mimeType,extension] of [['jpeg','image/jpeg','jpg'],['png','image/png','png'],['webp','image/webp','webp']]) {
    const bytes=await sharp({create:{width:200,height:160,channels:3,background:'#b5341c'}}).toFormat(format).toBuffer();
    const response=await upload('valid.'+extension,mimeType,bytes);assert.equal(response.status(),200);
  }
  assert.equal((await fixture.db.query('select count(*)::int n from public.product_images where product_id=$1 and archived_at is null',[created.id])).rows[0].n,3);
  checks.push('API anon/common-user refusal; actual JPG/PNG/WebP uploads; corrupt MIME, oversized files and invalid UUID refusal');
  await page.locator('article').filter({has:page.getByRole('heading',{name:'Categoria QA',exact:true})}).getByRole('button',{name:'Editar categoria'}).click();await categoryDialog.getByLabel('Nome',{exact:true}).fill('Categoria QA editada');await categoryDialog.getByLabel('Slug',{exact:true}).fill('categoria-qa-editada');await categoryDialog.getByLabel('Ordem',{exact:true}).fill('9');await categoryDialog.getByLabel('Ativo no catálogo',{exact:true}).uncheck();await categoryDialog.getByRole('button',{name:'Salvar',exact:true}).click();await categoryDialog.waitFor({state:'hidden'});
  const editedCategory=(await fixture.db.query("select name,is_active,sort_order from public.categories where slug='categoria-qa-editada'")).rows[0];assert.equal(editedCategory.name,'Categoria QA editada');assert.equal(editedCategory.is_active,false);assert.equal(editedCategory.sort_order,9);
  checks.push('Real CRUD price/order/feature/category status; validated Storage upload, primary image and archived removal');
  stage='admin-responsive';for(const width of [320,375,390,430,768,1024,1440]) {
    const height=width<=430?667:900;await page.setViewportSize({width,height});await page.goto(`${base}/admin/catalogo`);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.getByRole('button',{name:'Editar decoração'}).last().click();assert.ok(await productDialog.isVisible());await productDialog.getByText('Carregando fotos…',{exact:true}).waitFor({state:'hidden'});
    await productDialog.evaluate(async node=>{node.getBoundingClientRect();await Promise.all(node.getAnimations().map(animation=>animation.finished));});
    assert.ok(await productDialog.evaluate(node=>node.scrollWidth<=node.clientWidth));
    const small=await productDialog.locator('button:visible,summary:visible').evaluateAll(nodes=>nodes.filter(node=>{const r=node.getBoundingClientRect();return r.height<44||r.width<44;}).length);assert.equal(small,0);
    const footer=await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).boundingBox();assert.ok(footer.y>=0&&footer.y+footer.height<=height);
    await page.screenshot({path:`test-results/catalog-editor-${width}.png`});
    if(width<=430) {await productDialog.locator('summary').getByText('Informações',{exact:true}).click();await productDialog.evaluate(node=>{node.scrollTop=0;});await page.screenshot({path:`test-results/catalog-photos-${width}.png`});await productDialog.locator('summary').getByText('Informações',{exact:true}).click();}
    if(width<=430) {await page.setViewportSize({width,height:420});await productDialog.getByLabel('Nome',{exact:true}).focus();const reduced=await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).boundingBox();assert.ok(reduced.y>=0&&reduced.y+reduced.height<=420);await page.setViewportSize({width,height});}
    await productDialog.getByRole('button',{name:'Fechar',exact:true}).last().click();
  }
  stage='global-save-alt';await newProductCard.getByRole('button',{name:'Editar decoração'}).click();await productDialog.getByText('Carregando fotos…',{exact:true}).waitFor({state:'hidden'});await productDialog.getByLabel('Descrição da foto 1',{exact:true}).fill('Descrição salva junto da decoração');await productDialog.getByRole('button',{name:'Salvar decoração',exact:true}).click();await productDialog.waitFor({state:'hidden'});assert.ok((await fixture.db.query('select id from public.product_images where product_id=$1 and alt_text=$2',[created.id,'Descrição salva junto da decoração'])).rows.length);
  await page.goto(`${base}/admin/calendario`);await page.getByRole('button',{name:'Bloquear período'}).click();const blockDialog=page.getByRole('dialog',{name:'Bloquear período'});const second=(await fixture.db.query("select id from public.inventory_items where internal_code='QA-02'")).rows[0].id;await blockDialog.getByLabel('Recurso',{exact:true}).selectOption(second);await blockDialog.getByLabel('Início (horário de Jacareí)').fill(`${date}T09:00`);await blockDialog.getByLabel('Fim (horário de Jacareí)').fill(`${date}T18:00`);await blockDialog.getByLabel('Motivo',{exact:true}).fill('Manutenção teste');await blockDialog.getByRole('button',{name:'Salvar',exact:true}).click();await page.getByRole('button',{name:'Liberar período'}).click();await page.getByText('Nenhum bloqueio ativo.',{exact:true}).waitFor();
  stage='admin-settings';await page.goto(`${base}/admin/configuracoes`);await page.getByLabel('Dia da retirada',{exact:true}).fill('-1');await page.getByLabel('Horário da retirada',{exact:true}).fill('18:00');await page.getByRole('button',{name:'Salvar período operacional'}).click();await page.getByRole('status').filter({hasText:'Período operacional salvo.'}).waitFor();await page.reload();assert.equal(await page.getByLabel('Dia da retirada',{exact:true}).inputValue(),'-1');
  await page.getByRole('button',{name:'Sair',exact:true}).click();await page.waitForURL(`${base}/admin/login`);await page.goto(`${base}/admin/catalogo`);assert.equal(new URL(page.url()).pathname,'/admin/login');checks.push('Responsive admin editors, audited manual block/release, settings persistence, logout/protection');
  assert.equal(pageErrors,0);assert.ok(!log.includes(key));assert.ok(!log.includes(admin.password));checks.push('No browser exceptions or credentials in server output');
  await writeFile('test-results/commerce-ui.json',JSON.stringify({status:'passed',environment:'Isolated production Next + local Auth/REST protocol + actual PostgreSQL migrations/RLS',checks},null,2));console.log(`Comércio UI QA passou: ${checks.length} grupos completos.`);
} catch(error) {
  const alerts=page && new URL(page.url()).pathname.startsWith('/admin/') ? await page.getByRole('alert').allTextContents() : [];
  const fields=page ? await page.locator('dialog[open] input,dialog[open] select').evaluateAll(nodes=>nodes.map(node=>({name:node.name,type:node.type,valid:node.validity.valid,missing:node.validity.valueMissing,pattern:node.validity.patternMismatch}))) : [];
  await writeFile('test-results/commerce-ui.json',JSON.stringify({status:'failed',stage,type:error.name,checks,line:error.stack?.match(/check-commerce-ui\.mjs:(\d+)/)?.[1],path:page ? new URL(page.url()).pathname : null,providerErrors:fixture.diagnostics,alerts,fields},null,2));console.error(`Comércio UI QA falhou na etapa ${stage}. Ver relatório sem credenciais.`);process.exitCode=1;
} finally {if(browser) await browser.close();if(server) server.kill();await fixture.close();}
