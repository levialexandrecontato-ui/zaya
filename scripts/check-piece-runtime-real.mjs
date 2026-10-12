// Read-only runtime smoke: local production Next build + official Supabase.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import nextEnv from '@next/env';
import {chromium} from '@playwright/test';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,verifyOfficialProject} from './supabase-project.mjs';
await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
assert.equal(new URL(getSupabaseConfig().url).hostname,`${officialProject.ref}.supabase.co`);
const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
const base='http://127.0.0.1:'+port,checks=[];let server,browser,page,errors=0,stage='start';
try {
 server=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{env:process.env,stdio:'ignore',windowsHide:true});
 server.on('error',()=>{errors++;});
 let ready=false;for(let n=0;n<60;n++){if(server.exitCode!==null)throw new Error('Local server exited');try{const response=await fetch(base+'/admin/login',{signal:AbortSignal.timeout(1000)});if(response.ok&&response.headers.get('content-type')?.startsWith('text/html')){ready=true;break;}}catch{/* bounded startup polling */}await new Promise(r=>setTimeout(r,500));}
 assert.ok(ready);browser=await chromium.launch({headless:true});page=await browser.newPage();page.on('pageerror',()=>errors++);
 stage='home';for(const width of [320,375,390,430,768,1024,1440]){
  stage='home-'+width;await page.setViewportSize({width,height:width<=430?844:1024});const response=await page.goto(base+'/');assert.equal(response.status(),200);await page.waitForLoadState('networkidle');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.waitForFunction(()=>[...document.images].filter(i=>getComputedStyle(i).display!=='none').every(i=>i.complete&&i.naturalWidth>0));
 }
 checks.push('Read-only Home SSR/images/layout with official Supabase at seven widths');
 stage='inactive-product';for(const path of ['/decoracoes/homem-aranha','/decoracoes/homem-aranha/montar'])assert.equal((await page.goto(base+path)).status(),404);
 checks.push('Inactive Homem Aranha product and builder routes return 404 without reactivation');
 stage='admin';for(const path of ['/admin','/admin/catalogo','/admin/estoque','/admin/componentes']){await page.goto(base+path);assert.equal(new URL(page.url()).pathname,'/admin/login');}
 assert.equal((await page.goto(base+'/admin/login')).status(),200);assert.equal((await page.goto(base+'/admin/reset-password')).status(),200);
 const reset=await page.request.get(base+'/admin/reset-password/session');assert.deepEqual(await reset.json(),{status:'invalid'});
 const denied=await page.request.post(base+'/admin/api/builder',{headers:{origin:base},data:{action:'composition',product_id:'7bf7c927-15f1-4e04-9864-3a5298870c3f',draft:true,document:{bindings:[],component_resources:[]}}});assert.equal(denied.status(),401);
 checks.push('Local production runtime connected to official Supabase: admin routes redirect anon; login/recovery render; no recovery session; composition API denies anon');
 assert.equal(errors,0);await mkdir('test-results',{recursive:true});await writeFile('test-results/piece-runtime-real.json',JSON.stringify({project:officialProject,status:'passed',checks,browserErrors:errors,inventoryCreated:0,authChanges:0,applicationBase:base,vercelDeployment:false},null,2));checks.forEach(c=>console.log('PASS '+c));
}catch(error){if(page&&stage.startsWith('home'))await page.screenshot({path:'test-results/piece-home-failure.png'}).catch(()=>{});await writeFile('test-results/piece-runtime-real.json',JSON.stringify({project:officialProject,status:'failed',stage,errorType:error.name,actualStatus:typeof error.actual==='number'?error.actual:undefined,expectedStatus:typeof error.expected==='number'?error.expected:undefined,layout:page&&stage.startsWith('home')?await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})).catch(()=>null):undefined,browserErrors:errors},null,2));console.error('Read-only runtime smoke failed at '+stage+'; raw output suppressed.');process.exitCode=1;}
finally{if(browser)await browser.close();if(server&&server.exitCode===null)server.kill();}
