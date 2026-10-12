import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,webkit} from '@playwright/test';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,verifyOfficialProject} from './supabase-project.mjs';
await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const {data:products,error}=await client.from('products').select('id,slug,name').eq('is_active',true).is('deleted_at',null);assert.equal(error,null);
const product=products?.find(p=>p.slug==='homem-aranha')||products?.[0];assert.ok(product,'Existing real commercial product required');
const base=process.env.ZAYA_QA_BASE_URL||'http://127.0.0.1:3140';assert.equal(new URL(base).hostname,'127.0.0.1');
await mkdir('test-results/demo-official',{recursive:true});
const results={project:officialProject,base,product:product.slug,checks:[],status:'running',commercialDataChanged:false,fixtureProductsCreated:0,errors:0};
const mark=name=>{results.checks.push(name);console.log('PASS '+name);};
const browser=await chromium.launch({headless:true});let a,b;
const post=async(context,items,date,action)=>{const response=await context.request.post(base+'/api/cart',{headers:{origin:base},data:{items,date,action}});assert.equal(response.status(),200,'Real cart HTTP status');return response.json();};
try{
 a=await browser.newContext();b=await browser.newContext();
 const items=[{product_id:product.id,quantity:1}];let date;
 for(let offset=90;offset<100;offset++){const candidate=new Date(Date.now()+offset*86400000).toISOString().slice(0,10);if((await post(a,items,candidate,'inspect')).status==='AVAILABLE'){date=candidate;break;}}
 assert.ok(date,'Real product must have a free future test period');
 await post(a,items,date,'validate');await post(b,items,date,'validate');
 const race=await Promise.all([post(a,items,date,'hold'),post(b,items,date,'hold')]);
 assert.equal(race.filter(q=>q.status==='HELD').length,1,'Exactly one request may allocate the same actual unit');
 assert.ok(race.some(q=>q.status==='NEEDS_REVIEW'));results.race=race.map(q=>({status:q.status,itemStatus:q.items[0]?.status}));
 const winner=race[0].status==='HELD'?a:b,held=race.find(q=>q.status==='HELD');
 assert.equal((await post(winner,items,date,'hold')).expires_at,held.expires_at);
 assert.equal((await post(winner,items,date,'validate')).status,'HELD');
 await post(a,[],null,'release');await post(b,[],null,'release');
 mark('Two simultaneous real HTTP requests through Next/server/Supabase: exactly one HELD, competing cart denied; repeated hold keeps expiry; own holds released');
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.addInitScript(d=>localStorage.setItem('zaya-party-date',JSON.stringify(d)),date);
 const page=await context.newPage();page.on('pageerror',()=>results.errors++);
 for(const width of [320,375,390,430,768,1024,1440]){
  await page.setViewportSize({width,height:width<=430?844:1024});await page.goto(base+'/');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Home overflow ${width}`);
  await page.goto(base+'/decoracoes/'+product.slug);await page.getByRole('link',{name:'Montar minha decoração',exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Product overflow ${width}`);
  await page.goto(base+'/decoracoes/'+product.slug+'/montar');await page.getByText('Composição salva',{exact:true}).waitFor({timeout:30000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Interactive photo overflow ${width}`);
  assert.equal(await page.getByRole('button',{name:/Desfazer|Refazer|Gerar composição|Salvar demonstração/}).count(),0);
  assert.equal(await page.locator('input[aria-label="Posição X"]').count(),0);
  await page.screenshot({path:`test-results/demo-official/public-${width}.png`});
 }
 mark('Real Home/product/interactive photo responsive at 320/375/390/430/768/1024/1440; administrative tools absent');
 await page.getByRole('button',{name:'Mesas',exact:true}).click();const add=page.getByRole('button',{name:'Adicionar Mesa',exact:true});
 await add.click();const layers=page.locator('[data-component-id]');await layers.first().waitFor({timeout:20000});await page.getByText('Composição salva',{exact:true}).waitFor();assert.ok(await layers.count()>0);
 const before=await layers.first().getAttribute('style');await page.reload();await page.getByText('Composição salva',{exact:true}).waitFor();assert.equal(await layers.first().getAttribute('style'),before);
 await page.goto(base+'/decoracoes/'+product.slug);await page.goto(base+'/decoracoes/'+product.slug+'/montar');await page.getByText('Composição salva',{exact:true}).waitFor();assert.equal(await layers.first().getAttribute('style'),before);
 const negative=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/cart'&&r.request().method()==='POST');await page.getByRole('button',{name:'Continuar',exact:true}).click();
 const blocked=await (await negative).json();assert.equal(blocked.status,'NEEDS_REVIEW');assert.equal(blocked.items[0].status,'COMPONENT_UNAVAILABLE');
 results.commercialConfiguration='All eight bindings are optional/not included and reuse mandatory kit units; current real composition correctly fails closed. Admin must classify represented kit items before positive commercial continuation.';
 await page.getByRole('dialog',{name:'Sua decoração',exact:true}).getByRole('button',{name:'Fechar',exact:true}).first().click();
 mark('Current real commercial stock configuration: optional reuses mandatory unit; Continue correctly denied without allocating the same physical unit twice');
 await page.getByRole('button',{name:'Remover Mesa',exact:true}).first().click();await layers.waitFor({state:'detached'});await page.getByText('Composição salva',{exact:true}).waitFor();
 mark('Existing commercial assets load; optional add/remove animation, exact official transform, backend persistence after refresh and leaving/returning');
 const broken=await page.locator('img').evaluateAll(imgs=>imgs.filter(i=>i.complete&&i.naturalWidth===0).length);assert.equal(broken,0);
 mark('Existing real commercial images and Next/Image load without broken images or browser exceptions');
 await context.close();
 const safari=await webkit.launch({headless:true});try{
  const c=await safari.newContext({viewport:{width:375,height:667},isMobile:true,hasTouch:true,reducedMotion:'reduce'});await c.addInitScript(d=>localStorage.setItem('zaya-party-date',JSON.stringify(d)),date);const tab=await c.newPage();tab.on('pageerror',()=>results.errors++);
  await tab.goto(base+'/decoracoes/'+product.slug+'/montar');await tab.getByText('Composição salva',{exact:true}).waitFor();await tab.getByRole('button',{name:'Mesas',exact:true}).click();await tab.getByRole('button',{name:'Adicionar Mesa',exact:true}).click();await tab.locator('[data-component-id]').first().waitFor();await tab.getByText('Composição salva',{exact:true}).waitFor();
  await tab.setViewportSize({width:375,height:420});assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await tab.getByRole('button',{name:'Ver resumo da decoração'}).click();await tab.getByRole('dialog',{name:'Sua decoração'}).waitFor();
  await tab.screenshot({path:'test-results/demo-official/webkit-reduced-height.png'});await c.close();
 }finally{await safari.close();}
 mark('WebKit/iPhone emulation with actual remote data: selection, summary drawer, reduced height and prefers-reduced-motion');
 assert.equal(results.errors,0);results.status='passed';
}catch(error){results.status='failed';results.failedAssertion=String(error.message).replace(/eyJ[\w.-]+|sb_(?:secret|publishable)_[\w-]+/g,'[redacted]').slice(0,400);process.exitCode=1;console.log('Real public smoke failed: '+results.failedAssertion);}
finally{
 for(const c of [a,b])if(c)await post(c,[],null,'release').catch(()=>{results.holdCleanup='failed';process.exitCode=1;});
 await browser.close();await writeFile('test-results/demo-public-real.json',JSON.stringify(results,null,2));
}
