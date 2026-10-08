import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir,writeFile,readdir,readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { startProviderFixture } from '../tests/backend/provider-fixture.mjs';

// NEXT_PUBLIC_ values are frozen during build. Never send synthetic credentials
// to a real provider when this test is run against a production-configured build.
async function containsRealProvider(dir) {
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    const path=`${dir}/${entry.name}`;
    if (entry.isDirectory() && await containsRealProvider(path)) return true;
    if (entry.isFile() && entry.name.endsWith('.js') && /[a-z]{20}\.supabase\.co/.test(await readFile(path,'utf8'))) return true;
  }
  return false;
}
if (await containsRealProvider('.next/server')) {
  console.error('check:admin usa apenas fixtures e não pode usar um build configurado para Supabase real. Use check:admin-anon-real e a homologação com contas reais; nenhuma credencial sintética será enviada.');
  process.exit(1);
}
const fixture=await startProviderFixture();
// Synthetic values are scoped to this child process. .env.local is untouched.
const port=process.env.ADMIN_TEST_PORT || '3100';
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',port],{
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:fixture.base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_fixture_only'},
  stdio:['ignore','pipe','pipe'],
  windowsHide:true,
});
let log=''; server.stdout.on('data',chunk=>{log+=chunk;}); server.stderr.on('data',chunk=>{log+=chunk;});
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
const context=await browser.newContext(); const page=await context.newPage();
const errors=[]; page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error') errors.push(message.text());});
const sections=['reservas','calendario','clientes','catalogo','estoque','pagamentos','reembolsos','mensagens','configuracoes','auditoria'];
try {
  for(let attempt=0;attempt<60;attempt++) {
    if(server.exitCode!==null) throw new Error(`Next server exited with ${server.exitCode}`);
    if(await fetch(`${base}/admin/login`).then(r=>r.ok).catch(()=>false)) break;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  await mkdir('test-results',{recursive:true});
  for(const path of ['/admin',...sections.map(s=>`/admin/${s}`)]) {
    const response=await page.goto(`${base}${path}`);
    assert.equal(new URL(page.url()).pathname,'/admin/login');
    assert.match(response.headers()['cache-control'],/no-store/);
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),0);
  }
  const customer=fixture.users.get('customer'); const admin=fixture.users.get('admin');
  const actionField=await page.locator('input[name^="$ACTION_ID_"]').getAttribute('name');
  assert.ok(actionField,'The server-rendered login form must have a Server Action');
  const csrfBody=new FormData();
  csrfBody.set(actionField,''); csrfBody.set('email',admin.email); csrfBody.set('password',admin.password);
  const callsBefore=fixture.hits.length;
  const csrfResponse=await fetch(`${base}/admin/login`,{method:'POST',headers:{Origin:'https://attacker.fixture.invalid'},body:csrfBody});
  assert.ok(csrfResponse.status>=400,'Cross-origin Server Action must be rejected');
  assert.equal(fixture.hits.filter(h=>h.path==='/auth/v1/token').length,0);
  assert.ok(fixture.hits.length>=callsBefore); // Proxy may perform an anonymous session check.
  await page.getByLabel('E-mail',{exact:true}).fill(customer.email);
  await page.getByLabel('Senha',{exact:true}).fill(customer.password);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.getByRole('alert').waitFor();
  assert.equal(new URL(page.url()).pathname,'/admin/login');
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth')).length,0);
  await page.getByLabel('E-mail',{exact:true}).fill(admin.email);
  await page.getByLabel('Senha',{exact:true}).fill(admin.password);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(`${base}/admin`);
  await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  const cookies=(await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth'));
  assert.ok(cookies.length); assert.ok(cookies.every(c=>c.httpOnly && c.secure && c.sameSite==='Lax' && c.path==='/admin'));
  const snapshot=[];
  for(const width of [320,375,390,430,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    await page.goto(`${base}/admin/configuracoes`);
    await page.getByRole('heading',{name:'Configurações',exact:true}).waitFor();
    assert.equal(await page.locator('dd').first().textContent(),'50%');
    assert.equal(await page.getByRole('button',{name:/salvar/i}).count(),0);
    const html=await page.content();
    assert.ok(!/sb_secret_|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+/.test(html),'No privileged key or session JWT in HTML');
    assert.ok(!html.includes(admin.password));
    const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,smallTargets:[...document.querySelectorAll('nav a,header a,header button')].filter(e=>e.getBoundingClientRect().height<44).length}));
    assert.ok(dimensions.scroll<=width,`Admin overflow at ${width}: ${dimensions.scroll}`); assert.equal(dimensions.smallTargets,0);
    if(width===390 || width===1440) await page.screenshot({path:`test-results/admin-settings-${width}.png`,fullPage:true});
    snapshot.push(dimensions);
  }
  await page.setViewportSize({width:390,height:844});
  for(const section of sections) {
    await page.getByRole('navigation',{name:'Painel administrativo'}).getByRole('link',{name:section==='configuracoes'?'Configurações':section==='catalogo'?'Catálogo':section==='calendario'?'Calendário':section==='auditoria'?'Auditoria':new RegExp(`^${section}$`,'i')}).click();
    await page.waitForURL(`${base}/admin/${section}`);
    assert.equal(await page.locator('nav a[aria-current="page"]').count(),1);
    if(!['configuracoes','catalogo'].includes(section)) await page.getByText('Será implementado em fase posterior',{exact:true}).waitFor();
  }
  // Existing signed session loses admin immediately when membership is revoked.
  await fixture.db.query('update zaya_private.admin_memberships set is_active=false where user_id=$1',[admin.id]);
  await page.goto(`${base}/admin/configuracoes`); assert.equal(new URL(page.url()).pathname,'/admin/acesso-negado');
  assert.equal(await page.locator('dd').count(),0);
  await fixture.db.query('update zaya_private.admin_memberships set is_active=true where user_id=$1',[admin.id]);
  await page.goto(`${base}/admin`);
  await page.getByRole('button',{name:'Sair',exact:true}).click();
  await page.waitForURL(`${base}/admin/login`);
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth')).length,0);
  await context.addCookies([{name:'role',value:'admin',url:base},{name:'zaya-admin-auth',value:'base64-forged-admin-cookie',domain:'127.0.0.1',path:'/admin'}]);
  await page.goto(`${base}/admin`); assert.equal(new URL(page.url()).pathname,'/admin/login');
  assert.deepEqual(errors,[]);
  assert.ok(fixture.hits.some(h=>h.path==='/auth/v1/user'));
  assert.ok(fixture.hits.some(h=>h.path==='/rest/v1/rpc/current_admin_access'));
  assert.ok(fixture.hits.some(h=>h.path==='/rest/v1/booking_settings'));
  const containsFixtureToken= /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+/.test(log);
  assert.equal(containsFixtureToken,false); assert.ok(!log.includes(admin.password));
  await writeFile('test-results/admin-server.log',log);
  await writeFile('test-results/admin-security.json',JSON.stringify({status:'passed',environment:'Next production + test-only Auth/Data API simulator + real local PostgreSQL RLS',widths:snapshot,protectedRoutes:11,providerRequests:fixture.hits.length,checks:['unauthenticated redirects','cross-origin action denied before login','non-admin login denied and cookie cleared','authorized server login','HttpOnly Secure SameSite cookies','commercial settings from database','navigation placeholders','immediate role revocation','logout','forged cookies denied','no client errors','no credentials in HTML or server log'],remoteSupabaseVerified:false},null,2));
  console.log('Admin security/UI passed at 7 widths; 11 protected routes. Provider is a local TEST simulator, not remote Supabase.');
} finally {
  await browser.close(); server.kill(); await fixture.close();
}
