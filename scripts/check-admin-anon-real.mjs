import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { verifyOfficialProject } from './supabase-project.mjs';

const project=await verifyOfficialProject({requireLink:true});
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();
const base=process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
let consoleErrors=0;
page.on('pageerror',()=>consoleErrors++);
page.on('console',message=>{if(message.type()==='error')consoleErrors++;});
try {
  const paths=['/admin',...['reservas','calendario','clientes','catalogo','estoque','pagamentos','reembolsos','mensagens','configuracoes','auditoria'].map(s=>`/admin/${s}`)];
  for(const path of paths) {
    const response=await page.goto(`${base}${path}`);
    assert.equal(new URL(page.url()).pathname,'/admin/login');
    assert.match(response.headers()['cache-control'],/no-store/);
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Entrar',exact:true}).count(),1,'Real configuration must render login');
  }
  for(const width of [375,390,430,768,1440]) {
    await page.setViewportSize({width,height:900});
    await page.goto(`${base}/admin/login`);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(!/sb_secret_|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+/.test(await page.content()));
  }
  await page.getByRole('link',{name:'Esqueci minha senha',exact:true}).click();
  await page.waitForURL(`${base}/admin/reset-password`);
  await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Nova senha',{exact:true}).count(),0);
  const session=await page.request.get(`${base}/admin/reset-password/session`);
  assert.equal(session.status(),200);
  assert.deepEqual(await session.json(),{status:'invalid'});
  await page.goto(`${base}/admin/reset-password?error_code=otp_expired`);
  await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor();
  await page.waitForFunction(()=>!location.search && !location.hash);
  assert.ok(!/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(await page.content()));
  assert.equal(consoleErrors,0);
  await mkdir('test-results',{recursive:true});
  await writeFile('test-results/admin-anon-real.json',JSON.stringify({project,configuration:'Real Supabase / official publishable key',protectedRoutes:paths.length,viewports:[375,390,430,768,1440],serverRedirect:'passed',anonymousRecovery:'Dedicated form accessible; no session denied; error query removed; no email/password mutation',consoleErrors,authenticatedAdmin:'Pending real authorised login; not proven by this anonymous test'},null,2));
  console.log('Real configuration: 11 admin routes deny anonymous access server-side; login passes 5 viewports with no console errors. Authorised real login remains a separate test.');
} finally {await browser.close();}
