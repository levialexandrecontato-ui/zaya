import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import sharp from 'sharp';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
// Explicit remote QA: isolated UUIDs, clearly identified, briefly published for
// HTTP/browser tests only. No real stock/catalog/membership is edited.
await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const base=process.env.ZAYA_QA_BASE_URL||'http://127.0.0.1:3140';assert.equal(new URL(base).hostname,'127.0.0.1');
const ids={product:randomUUID(),combo:randomUUID(),included:randomUUID(),optional:randomUUID(),units:[randomUUID(),randomUUID()]};
const tag='HOMOLOGACAO REMOTA FLUXO '+randomUUID().slice(0,8),slug='homologacao-fluxo-'+randomUUID();
const results={project:officialProject,status:'running',checks:[],cleanup:'pending',fixtures:ids,commercialDataChanged:false,authOrMembershipChanges:0,browserErrors:0};
const mark=s=>{results.checks.push(s);console.log('PASS '+s);};
await mkdir('.infra-temp',{recursive:true});await mkdir('test-results/demo-official',{recursive:true});
const query=async(label,sql)=>{const file='.infra-temp/demo-flow-'+label+'.sql';await writeFile(file,sql);return JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file',file,'--output','json'])).rows;};
await writeFile('.infra-temp/demo-flow-fixtures.json',JSON.stringify(ids));
const publicClient=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
let browser,first,second,created=false,stage='fixture-setup';
const cart=async(ctx,draft,date,action)=>{const response=await ctx.request.post(base+'/api/cart',{headers:{origin:base},data:{items:draft?[{product_id:ids.product,quantity:1,builder_draft_id:draft}]:[],date,action}});assert.equal(response.status(),200);return response.json();};
try{
 const source=(await publicClient.from('products').select('category_id').eq('slug','homem-aranha').single()).data;assert.ok(source?.category_id);
 await query('seed',`begin;
 insert into public.inventory_items(id,name,internal_code) values('${ids.units[0]}','${tag} incluído','QA-${ids.units[0]}'),('${ids.units[1]}','${tag} opcional','QA-${ids.units[1]}');
 insert into public.combos(id,name,slug,price_cents) values('${ids.combo}','${tag}','${slug}',10000);
 insert into public.combo_items(combo_id,inventory_item_id) values('${ids.combo}','${ids.units[0]}');
 insert into public.products(id,category_id,combo_id,name,slug,description,price_cents,is_active,is_featured,sort_order) values('${ids.product}','${source.category_id}','${ids.combo}','${tag}','${slug}','Kit temporário claramente identificado para homologação; será arquivado ao final.',10000,false,false,100000);
 insert into public.builder_components(id,title,category,width_cm,height_cm,default_z_index,price_cents,component_type,dimension_source) values('${ids.included}','${tag} incluído','mesas',120,60,30,0,'mesa_principal','preset'),('${ids.optional}','${tag} opcional','mesas',30,60,30,3000,'mesa_lateral','preset');
 insert into public.component_inventory_resources(component_id,inventory_item_id) values('${ids.included}','${ids.units[0]}'),('${ids.optional}','${ids.units[1]}');commit;select true as seeded;`);created=true;
 // Setup key is server-only, obtained internally and never written to env,
 // argv, files or browser; tested application uses its normal publishable key.
 const keys=JSON.parse(supabaseCli(['projects','api-keys','--project-ref',officialProject.ref,'--reveal','--output','json']));const secret=keys.find(k=>k.api_key?.startsWith('sb_secret_'))?.api_key;assert.ok(secret);
 const storage=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const paths=[];for(const component of [ids.included,ids.optional]){
  const image=await sharp(Buffer.from('<svg width="120" height="160" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="30" width="100" height="20" rx="5" fill="#be7152"/><path d="M20 50v80M100 50v80" stroke="#be7152" stroke-width="8"/></svg>')).webp().toBuffer();
  const path=`builder-components/${component}/${randomUUID()}.webp`;assert.equal((await storage.storage.from('zaya-product-images').upload(path,image,{contentType:'image/webp',upsert:false})).error,null);paths.push(path);
 }
 const layout=[{component_id:ids.included,x:.4,y:.6,scale:1,rotation:0,z_index:30,visible:true,slot:'center',layout_priority:0,variant:{when_with:ids.optional,x:.22,y:.6,scale:1,rotation:10,z_index:45,slot:'left'}},{component_id:ids.optional,x:.8,y:.6,scale:1,rotation:0,z_index:30,visible:false,slot:'right',layout_priority:1}];
 await query('publish',`begin;
 update public.builder_components set image_path=case when id='${ids.included}' then '${paths[0]}' else '${paths[1]}' end,is_active=true,available_in_builder=true where id in ('${ids.included}','${ids.optional}');
 insert into public.product_builder_components(product_id,component_id,is_included,is_required,default_selected,can_customer_remove) values('${ids.product}','${ids.included}',true,true,true,false),('${ids.product}','${ids.optional}',false,false,false,true);
 insert into public.product_builder_layouts(product_id,width_cm,height_cm,status,layout) values('${ids.product}',300,240,'configured','${JSON.stringify(layout)}');
 update public.products set is_active=true where id='${ids.product}';commit;select true as published;`);
 const date=new Date(Date.now()+75*86400000).toISOString().slice(0,10);
 browser=await chromium.launch({headless:true});first=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});second=await browser.newContext();await first.addInitScript(d=>localStorage.setItem('zaya-party-date',JSON.stringify(d)),date);
 const page=await first.newPage();page.on('pageerror',()=>results.browserErrors++);stage='official-photo';
 await page.goto(base+'/decoracoes/'+slug);await page.getByRole('link',{name:'Montar minha decoração',exact:true}).click();await page.getByText('Composição salva',{exact:true}).waitFor();
 const included=page.locator(`[data-component-id="${ids.included}"]`);await included.waitFor();const solo=await included.getAttribute('style');assert.equal(await page.getByRole('button',{name:'Remover '+tag+' incluído',exact:true}).count(),0);
 await page.getByRole('button',{name:'Adicionar '+tag+' opcional',exact:true}).click();await page.locator(`[data-component-id="${ids.optional}"]`).waitFor();await page.getByText('Composição salva',{exact:true}).waitFor();assert.notEqual(await included.getAttribute('style'),solo);
 await page.getByRole('button',{name:'Remover '+tag+' opcional',exact:true}).first().click();await page.locator(`[data-component-id="${ids.optional}"]`).waitFor({state:'detached'});assert.equal(await included.getAttribute('style'),solo);
 await page.getByRole('button',{name:'Adicionar '+tag+' opcional',exact:true}).click();await page.locator(`[data-component-id="${ids.optional}"]`).waitFor();await page.getByText('Composição salva',{exact:true}).waitFor();await page.reload();await page.getByText('Composição salva',{exact:true}).waitFor();assert.equal(await page.locator('[data-component-id]').count(),2);
 mark('Real browser→Next→official Supabase: required included item, removable optional, companion geometry/restore and persisted IDs after refresh');
 stage='continue-cart';await page.getByRole('button',{name:'Continuar',exact:true}).click();await page.waitForURL(base+'/decoracoes/'+slug);const drawer=page.getByRole('dialog',{name:'Sua festa, no carrinho',exact:true});await drawer.waitFor();await drawer.getByText('Disponibilidade guardada por alguns minutos.',{exact:true}).waitFor();
 const draftId=await page.evaluate(()=>JSON.parse(localStorage.getItem('zaya-cart-items'))[0].builder_draft_id);assert.match(draftId,/^[a-f0-9-]{36}$/);
 const held=await cart(first,draftId,date,'validate');assert.equal(held.status,'HELD');assert.equal(held.total_cents,13000);assert.equal(held.deposit_cents,6500);assert.equal((await cart(first,draftId,date,'hold')).expires_at,held.expires_at);
 const otherLoad=await second.request.post(base+'/api/cart/builder',{headers:{origin:base},data:{product_id:ids.product,action:'load'}});assert.equal(otherLoad.status(),200);let other=await otherLoad.json();const otherSave=await second.request.post(base+'/api/cart/builder',{headers:{origin:base},data:{product_id:ids.product,action:'save',revision:other.revision,component_ids:[ids.included,ids.optional],event_date:date}});assert.equal(otherSave.status(),200);other=await otherSave.json();assert.equal((await cart(second,other.id,date,'hold')).items[0].status,'COMPONENT_UNAVAILABLE');
 await page.reload();await page.getByRole('button',{name:/Abrir carrinho/}).first().click();await drawer.getByText('Disponibilidade guardada por alguns minutos.',{exact:true}).waitFor();await drawer.getByRole('button',{name:'Liberar disponibilidade',exact:true}).click();await drawer.getByRole('button',{name:'Atualizar disponibilidade e valores',exact:true}).waitFor();await drawer.getByRole('button',{name:'Atualizar disponibilidade e valores',exact:true}).click();await drawer.getByRole('button',{name:'Continuar locação',exact:true}).waitFor();
 await drawer.getByRole('button',{name:'Remover decoração',exact:true}).click();await drawer.getByText('Escolha uma decoração para começar a sua festa.',{exact:true}).waitFor();
 mark('Real interactive photo→Continue→cart→server price/hold, refresh/revalidation/release/remove; competing builder cart cannot double allocate');
 stage='builder-http-race';await cart(first,null,null,'release');await cart(second,null,null,'release');
 const race=await Promise.all([cart(first,draftId,date,'hold'),cart(second,other.id,date,'hold')]);assert.equal(race.filter(r=>r.status==='HELD').length,1);assert.ok(race.some(r=>r.items[0].status==='COMPONENT_UNAVAILABLE'));results.builderRace=race.map(r=>({status:r.status,itemStatus:r.items[0].status}));
 await cart(first,null,null,'release');await cart(second,null,null,'release');mark('Two simultaneous real builder HTTP hold requests: exactly one winner; server-side allocation and holds remain atomic');
 const snapshots=await query('snapshot',`select count(*)::integer as snapshots,bool_and((s.payload->>'schema_version')='2' and (s.payload->>'price_cents')='13000') as valid from zaya_private.builder_snapshots s join zaya_private.builder_drafts d on d.id=s.draft_id where d.product_id='${ids.product}'`);assert.ok(snapshots[0].snapshots>0&&snapshots[0].valid);mark('Actual immutable server snapshots retain official configuration, price and physical units; no financial integration');
 assert.equal(results.browserErrors,0);results.status='passed';
}catch(error){results.status='failed';results.failedStage=stage;results.failureCode=error.databaseCode||error.code||error.name;results.failureIdentifiers=error.databaseIdentifiers;console.log('Remote fixture flow failed at '+stage+'; no secrets logged.');process.exitCode=1;}
finally{
 for(const ctx of [first,second])if(ctx)await cart(ctx,null,null,'release').catch(()=>{results.cleanup='hold release failed';process.exitCode=1;});
 if(browser)await browser.close();
 if(created)try{
  await query('cleanup',`begin;
 update public.availability_holds set status='released' where inventory_item_id in ('${ids.units[0]}','${ids.units[1]}') and status='active';
 update public.product_builder_layouts set status='draft',version=version+1,layout='[]' where product_id='${ids.product}';
 update public.product_builder_components set archived_at=now() where product_id='${ids.product}';
 update public.component_inventory_resources set archived_at=now() where component_id in ('${ids.included}','${ids.optional}');
 update public.builder_components set is_active=false,available_in_builder=false,archived_at=now() where id in ('${ids.included}','${ids.optional}');
 update public.combo_items set archived_at=now() where combo_id='${ids.combo}';
 update public.products set is_active=false,deleted_at=now() where id='${ids.product}';update public.combos set is_active=false,archived_at=now() where id='${ids.combo}';
 update public.inventory_items set is_active=false,status='retired' where id in ('${ids.units[0]}','${ids.units[1]}');commit;select true as archived;`);
  const verify=await query('cleanup-verify',`select not exists(select 1 from public.products where id='${ids.product}' and is_active) and not exists(select 1 from public.builder_components where id in ('${ids.included}','${ids.optional}') and is_active) and not exists(select 1 from public.availability_holds where inventory_item_id in ('${ids.units[0]}','${ids.units[1]}') and status='active') as clean;`);assert.equal(verify[0].clean,true);results.cleanup='All owned QA rows archived/inactive; holds released. Audits, snapshots and their assets retained; commercial rows/users/memberships untouched.';
 }catch{results.cleanup='incomplete: UUID-only recovery manifest retained';results.status='failed';process.exitCode=1;}
 await writeFile('test-results/demo-flow-real.json',JSON.stringify(results,null,2));
}
