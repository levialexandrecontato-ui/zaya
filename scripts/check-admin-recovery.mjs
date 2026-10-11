import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp,mkdir,readFile,writeFile,symlink,readdir,realpath } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { chromium } from '@playwright/test';
import { startProviderFixture } from '../tests/backend/provider-fixture.mjs';
import { sourceFingerprint } from '../tests/backend/isolated-build.mjs';

// Entirely isolated local protocol fixture + production Next + real PostgreSQL RLS.
// Never sends test passwords/tokens to the official Supabase or touches .env.local.
const root=process.cwd();
const candidate=resolve(root,'.infra-temp','commerce-qa');
const reuse=await readFile(join(candidate,'source-hash'),'utf8').then(async hash=>hash===await sourceFingerprint(root)).catch(()=>false)
  && await readFile(join(candidate,'.next/BUILD_ID'),'utf8').then(()=>true).catch(()=>false);
const directory=reuse ? candidate : resolve(root,'.infra-temp','recovery-qa');
assert.ok(directory.startsWith(resolve(root,'.infra-temp')+'\\') || directory.startsWith(resolve(root,'.infra-temp')+'/'));
await mkdir(directory,{recursive:true}); await mkdir('test-results',{recursive:true});
const fixture=await startProviderFixture({port:3131});
const environment={...process.env,NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:fixture.base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_fixture_only'};
const bin=resolve('node_modules/next/dist/bin/next');
let server,browser,page,stage='isolated-copy',log='';
const results={status:'running',environment:'Isolated Next production + local Auth protocol simulator + real PostgreSQL RLS; not remote Supabase Auth',checks:[]};
async function report(){await writeFile('test-results/admin-recovery.json',JSON.stringify({...results,checkedAt:new Date().toISOString()},null,2));}
try {
  if(!reuse) {
  await Promise.all(['src','public','package.json','pnpm-lock.yaml','tsconfig.json','next-env.d.ts','postcss.config.mjs'].map(file=>cp(resolve(file),join(directory,file),{recursive:true})));
  await symlink(resolve('node_modules'),join(directory,'node_modules'),'junction').catch(async error=>{if(error.code!=='EEXIST') throw error; assert.equal(await realpath(join(directory,'node_modules')),await realpath(resolve('node_modules')));});
  const config=await readFile('next.config.ts','utf8');
  await writeFile(join(directory,'next.config.ts'),config.replace('const nextConfig: NextConfig = {',`const nextConfig: NextConfig = {\n  turbopack: {root: ${JSON.stringify(root)}},`));
  stage='isolated-production-build'; console.log('Recovery QA: build isolado, sem arquivos .env reais.');
  // Webpack resolves the dependency junction without traversing the outer app.
  const build=spawn(process.execPath,[bin,'build','--webpack'],{cwd:directory,env:environment,stdio:['ignore','pipe','pipe'],windowsHide:true});
  build.stdout.on('data',chunk=>{log+=chunk; if(String(chunk).includes('Compiled successfully')) console.log('Recovery QA: compilação isolada concluída.');}); build.stderr.on('data',chunk=>{log+=chunk;});
  const buildCode=await new Promise((resolve,reject)=>{build.once('error',reject);build.once('exit',resolve);});
  if(buildCode!==0) {
    const lines=log.split(/\r?\n/).filter(line=>/Type error:|Cannot find module|Cannot resolve|Failed to compile|Property .* does not exist/.test(line));
    console.error(lines.slice(0,4).map(line=>line.replace(/eyJ[A-Za-z0-9_.-]+/g,'[redacted]')).join('\n'));
  }
  assert.equal(buildCode,0,'Isolated build failed');
  } else console.log('Recovery QA: build isolado verificado do mesmo código.');
  async function guard(dir) {for(const entry of await readdir(dir,{withFileTypes:true})) {const file=join(dir,entry.name); if(entry.isDirectory()) await guard(file); else if(entry.name.endsWith('.js')) assert.ok(!/[a-z]{20}\.supabase\.co/.test(await readFile(file,'utf8')),'QA build contains remote provider: refuse test credentials');}}
  await guard(join(directory,'.next/server'));
  const port=3130,base=`http://127.0.0.1:${port}`,path='/admin/reset-password';
  server=spawn(process.execPath,[bin,'start','--hostname','127.0.0.1','--port',String(port)],{cwd:directory,env:environment,stdio:['ignore','pipe','pipe'],windowsHide:true});
  server.stdout.on('data',chunk=>{log+=chunk;}); server.stderr.on('data',chunk=>{log+=chunk;});
  for(let attempt=0;attempt<120;attempt++) {if(await fetch(`${base}${path}`).then(r=>r.ok).catch(()=>false)) break; await new Promise(r=>setTimeout(r,250));}
  stage='browser-cases'; browser=await chromium.launch({headless:true});
  const context=await browser.newContext(); page=await context.newPage();
  let pageErrors=0; page.on('pageerror',()=>pageErrors++);
  page.on('response',response=>{const endpoint=new URL(response.url()).pathname; if(endpoint.startsWith('/admin/reset-password/')) results.lastRecoveryResponse={endpoint,status:response.status()};});
  const admin=fixture.users.get('admin');
  const membershipBefore=(await fixture.db.query('select * from zaya_private.admin_memberships order by id')).rows;
  const tokens=[]; // In-memory leak comparison only; never recorded or returned.
  function hash(session,type='recovery') {tokens.push(session.access_token,session.refresh_token); return new URLSearchParams({access_token:session.access_token,refresh_token:session.refresh_token,type}).toString();}
  async function invalid(fragment='') {await context.clearCookies(); await page.goto(`${base}${path}${fragment?'#'+fragment:''}`); await page.waitForFunction(()=>!location.hash && !location.search); await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor(); assert.equal(await page.getByLabel('Nova senha',{exact:true}).count(),0); if(fragment) assert.equal(results.lastRecoveryResponse.status,401);}
  async function importRecovery() {await context.clearCookies(); const session=await fixture.issueRecovery('admin'); await page.goto(`${base}${path}#${hash(session)}`); await page.waitForFunction(()=>!location.hash && !location.search); await page.getByLabel('Nova senha',{exact:true}).waitFor(); return session;}
  async function bodyPost(endpoint,body,origin=base) {return context.request.post(`${base}${path}/${endpoint}`,{headers:{Origin:origin,'Content-Type':'application/json'},data:body});}
  await invalid(); results.checks.push('No session: friendly invalid/expired/used state and new-link form');
  await invalid('access_token=invalid-local-test&refresh_token=invalid-local-test&type=recovery'); results.checks.push('Invalid fragment cleared and refused');
  const expired=await fixture.issueRecovery('admin',{expired:true}); await invalid(hash(expired)); results.checks.push('Expired recovery token refused before any refresh');
  const passwordSession=await fixture.issueRecovery('admin',{method:'password'}); await invalid(hash(passwordSession)); results.checks.push('Ordinary password AMR cannot be imported as recovery');
  const customerSession=await fixture.issueRecovery('customer'); await invalid(hash(customerSession)); results.checks.push('Valid common-user recovery session denied by existing UUID membership/RLS');
  const valid=await importRecovery();
  const cookies=(await context.cookies()).filter(c=>c.name.startsWith('zaya-recovery-auth'));
  assert.ok(cookies.length); assert.ok(cookies.every(c=>c.httpOnly && c.secure && c.sameSite==='Lax' && c.path===path));
  assert.ok(cookies.every(c=>c.expires<=Date.now()/1000+900 && c.expires>Date.now()/1000+840));
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth')).length,0);
  await page.goto(`${base}/admin`); assert.equal(new URL(page.url()).pathname,'/admin/login');
  await page.goto(`${base}${path}`); await page.getByLabel('Nova senha',{exact:true}).waitFor();
  await page.reload(); await page.getByLabel('Nova senha',{exact:true}).waitFor();
  results.checks.push('Valid recovery, clean URL, HttpOnly Secure scoped cookies','Recovery cookie does not grant /admin','Refresh retains validated recovery session');
  const strong='Qa-Password!2026-OnlyLocal';
  await page.getByLabel('Nova senha',{exact:true}).fill(strong); await page.getByLabel('Confirmar nova senha',{exact:true}).fill(strong+'x'); await page.getByRole('button',{name:'Alterar senha',exact:true}).click();
  await page.getByText('As senhas não coincidem. Confira os dois campos.',{exact:true}).waitFor();
  assert.equal(fixture.passwordUpdates,0);
  await page.getByLabel('Nova senha',{exact:true}).fill('weak'); await page.getByLabel('Confirmar nova senha',{exact:true}).fill('weak'); await page.getByRole('button',{name:'Alterar senha',exact:true}).click();
  assert.equal(fixture.passwordUpdates,0);
  assert.equal((await bodyPost('password',{password:'weak',confirmation:'weak'})).status(),400);
  assert.equal((await bodyPost('password',{password:strong,confirmation:strong+'x'})).status(),400);
  assert.equal((await bodyPost('password',{password:strong,confirmation:strong},'https://cross-origin.fixture.invalid')).status(),400);
  assert.equal(fixture.passwordUpdates,0); results.checks.push('Mismatched and weak passwords denied in UI and server','Cross-origin password/token requests rejected');
  await page.getByLabel('Nova senha',{exact:true}).fill(strong); await page.getByLabel('Confirmar nova senha',{exact:true}).fill(strong); await page.getByRole('button',{name:'Alterar senha',exact:true}).click();
  await page.waitForURL(`${base}/admin/login?senha=alterada`); await page.getByText('Senha alterada com sucesso. Entre novamente.',{exact:true}).waitFor();
  assert.equal(fixture.passwordUpdates,1);
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-recovery-auth')).length,0);
  assert.ok(!log.includes(strong)); results.checks.push('Password update sent only to Auth; recovery session ended; clean success redirect');
  await invalid(hash(valid)); results.checks.push('Already-used implicit session rejected after recovery logout');
  await page.goto(`${base}/admin/login`); await page.getByLabel('E-mail',{exact:true}).fill(admin.email); await page.getByLabel('Senha',{exact:true}).fill(strong); await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(`${base}/admin`); await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor(); await page.reload(); await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sair',exact:true}).click(); await page.waitForURL(`${base}/admin/login`); results.checks.push('New-password login, /admin, page refresh and logout');
  await invalid(); await page.getByLabel('E-mail',{exact:true}).fill(admin.email); await page.getByRole('button',{name:'Enviar novo link',exact:true}).click(); await page.getByText(/Se esta conta estiver autorizada/).waitFor();
  const pkce=fixture.recoveries.at(-1); assert.ok(pkce); assert.equal(pkce.method,'s256'); assert.equal(pkce.redirectTo,'https://zayafest.com.br/admin/reset-password');
  const verifiers=(await context.cookies()).filter(c=>c.name.includes('code-verifier'));
  assert.ok(verifiers.length); assert.ok(verifiers.every(c=>c.httpOnly && c.path===path));
  await page.goto(`${base}${path}?code=${pkce.code}`); await page.getByLabel('Nova senha',{exact:true}).waitFor(); assert.equal(new URL(page.url()).search,''); assert.equal(pkce.used,true);
  results.checks.push('Official resetPasswordForEmail PKCE S256 + explicit allowed redirect + HttpOnly verifier','PKCE callback consumed once and stripped before HTML render');
  await context.clearCookies(); await page.goto(`${base}${path}?code=${pkce.code}`); await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor(); results.checks.push('Used PKCE callback rejected');
  await invalid(); await page.getByLabel('E-mail',{exact:true}).fill(admin.email); await page.getByRole('button',{name:'Enviar novo link',exact:true}).click(); await page.getByText(/Se esta conta estiver autorizada/).waitFor();
  const expiredCode=fixture.recoveries.at(-1); expiredCode.expired=true;
  await page.goto(`${base}${path}?code=${expiredCode.code}`); await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor(); results.checks.push('Expired PKCE callback rejected');
  for(const width of [320,375,390,430,768,1440]) {await page.setViewportSize({width,height:900}); assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  assert.deepEqual((await fixture.db.query('select * from zaya_private.admin_memberships order by id')).rows,membershipBefore);
  assert.equal(pageErrors,0); assert.ok(tokens.every(token=>!log.includes(token)));
  assert.ok(tokens.every(token=>!log.includes(encodeURIComponent(token))));
  results.checks.push('Six responsive widths, no page exceptions','Membership unchanged; no RLS/schema changes','No passwords/session tokens in captured server output');
  results.status='passed'; await report(); console.log(`Recovery QA passed: ${results.checks.length} groups. Real user/password/tokens untouched. Remote Auth delivery remains a separate manual check.`);
} catch(error) {
  results.failureType=error.name;
  if(page) {const location=new URL(page.url()); results.finalLocation={origin:location.origin,path:location.pathname,hasQuery:!!location.search,hasFragment:!!location.hash}; results.cookieNames=(await page.context().cookies()).map(cookie=>cookie.name);}
  results.providerRequests=fixture.hits.slice(-15);
  results.status='failed'; results.failedStage=stage; await report(); process.exitCode=1;
  const sourceLine=error.stack?.match(/check-admin-recovery\.mjs:(\d+):\d+/)?.[1];
  if(sourceLine) console.error(`Local QA assertion at script line ${sourceLine}.`);
  console.error(`Recovery QA failed at ${stage}; no raw provider error, URL, password or token printed.`);
} finally {
  if(browser) await browser.close(); if(server) server.kill(); await fixture.close();
}
