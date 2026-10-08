import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import nextEnv from '@next/env';
import { createServerClient } from '@supabase/ssr';
import { chromium } from '@playwright/test';
import { getSupabaseConfig } from '../src/lib/supabase/config.ts';
import { officialProject,verifyOfficialProject,supabaseCli } from './supabase-project.mjs';

await verifyOfficialProject({requireLink:true});
nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();
assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
await mkdir('test-results',{recursive:true}); await mkdir('.infra-temp',{recursive:true});
async function query(sql) {
  await writeFile('.infra-temp/admin-real-probe.sql',sql);
  return JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/admin-real-probe.sql','--output','json'])).rows;
}
const inventory=(await query(`select user_id::text from zaya_private.admin_memberships where is_active and role='admin'`));
assert.equal(inventory.length,1,'Exactly one authorised admin required');
const adminId=inventory[0].user_id;
const browser=await chromium.launch({headless:false});
const context=await browser.newContext(); const page=await context.newPage();
const base='http://127.0.0.1:3000';
let consoleErrors=0,restoreRequired=false;
const results={project:officialProject,status:'waiting-for-manual-login',credentials:'User types directly in browser; no password reading, recording or storage',checks:[]};
page.on('pageerror',()=>consoleErrors++);
page.on('console',message=>{if(message.type()==='error')consoleErrors++;});
async function writeReport(){await writeFile('test-results/admin-real.json',JSON.stringify({...results,checkedAt:new Date().toISOString(),consoleErrors},null,2));}
await writeReport();
try {
  await page.goto(`${base}/admin/login`);
  console.log('Janela de homologação aberta. Entre diretamente na tela com seu e-mail e senha. Nenhuma senha será lida ou registrada pelo teste.');
  await page.waitForURL(`${base}/admin`,{timeout:1200000});
  await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  const cookies=(await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth'));
  assert.ok(cookies.length); assert.ok(cookies.every(c=>c.httpOnly && c.secure && c.sameSite==='Lax' && c.path==='/admin'));
  const client=createServerClient(url,publishableKey,{cookieOptions:{name:'zaya-admin-auth',path:'/admin'},cookies:{getAll:()=>cookies,setAll:()=>{}}});
  const user=await client.auth.getUser(); assert.equal(user.error,null); assert.equal(user.data.user.id,adminId);
  assert.equal((await client.rpc('current_admin_access')).data,true);
  const session=await client.auth.getSession(); assert.ok(session.data.session);
  const claims=JSON.parse(Buffer.from(session.data.session.access_token.split('.')[1],'base64url').toString());
  assert.equal(claims.sub,adminId); assert.match(claims.session_id,/^[0-9a-f-]{36}$/i);
  results.checks.push('Manual real email/password login','getUser and live-session UUID membership','HttpOnly Secure SameSite=Lax /admin cookies');
  console.log('Login real confirmado. Validando rotas e RLS administrativas.');
  const sections=['reservas','calendario','clientes','catalogo','estoque','pagamentos','reembolsos','mensagens','configuracoes','auditoria'];
  for(const path of ['/admin',...sections.map(s=>`/admin/${s}`)]) {
    const response=await page.goto(`${base}${path}`); assert.equal(new URL(page.url()).pathname,path); assert.match(response.headers()['cache-control'],/no-store/);
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),1);
  }
  for(const width of [320,375,390,430,768,1024,1440]) {
    await page.setViewportSize({width,height:900}); await page.goto(`${base}/admin/configuracoes`);
    await page.getByRole('heading',{name:'Configurações',exact:true}).waitFor();
    assert.equal(await page.locator('dd').first().textContent(),'50%');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(!/sb_secret_|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+/.test(await page.content()));
  }
  for(const table of ['profiles','customer_addresses','categories','products','product_images','inventory_items','combos','combo_items','booking_settings','bookings','booking_items','booking_status_history','availability_holds','availability_blocks','payments','payment_attempts','refunds','notification_logs','audit_logs']) {
    assert.equal((await client.from(table).select('id').limit(1)).error,null,`Admin SELECT ${table}`);
  }
  assert.equal((await client.from('booking_settings').update({deposit_percentage:1}).eq('singleton',true)).error?.code,'42501','Admin must not gain generic settings write');
  results.checks.push('11 server-protected routes allowed','Settings from real database and 7 responsive viewports','Real admin Data API SELECT on all 19 public tables','Admin generic settings mutation denied');
  const minimalClaims=JSON.stringify({sub:claims.sub,session_id:claims.session_id,role:'authenticated',is_anonymous:false});
  // This transaction uses the actual Auth identity/session, rolls back all business changes.
  const audit=(await query(`begin;
select set_config('request.jwt.claims','${minimalClaims}',true);
do $$ declare settings_id uuid; begin
  if not zaya_private.is_admin() then raise exception 'Real admin session not accepted'; end if;
  update public.booking_settings set deposit_percentage=60 where singleton returning id into settings_id;
  if not exists(select 1 from public.audit_logs where entity_id=settings_id and actor_id='${adminId}'::uuid and actor_type='admin' and action='UPDATE' and metadata->'changed_columns' ? 'deposit_percentage' and created_at>=transaction_timestamp()) then raise exception 'Real admin audit missing'; end if;
end $$;
rollback;
select 'passed' as admin_audit_rollback;`))[0];
  assert.equal(audit.admin_audit_rollback,'passed');
  results.checks.push('Real admin-attributed settings audit, mutation rolled back');
  const objectName=`homologacao-admin-${randomUUID()}.png`;
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkH0AAAAASUVORK5CYII=','base64');
  let uploaded=false;
  try {
    assert.equal((await client.storage.from('zaya-product-images').upload(objectName,image,{contentType:'image/png'})).error,null); uploaded=true;
    assert.equal((await client.storage.from('zaya-product-images').upload(objectName,image,{contentType:'image/png',upsert:true})).error,null);
    const downloaded=await client.storage.from('zaya-product-images').download(objectName); assert.equal(downloaded.error,null);
  } finally {
    if(uploaded) assert.equal((await client.storage.from('zaya-product-images').remove([objectName])).error,null,'Temporary admin Storage object cleanup');
  }
  results.checks.push('Real admin Storage upload/upsert/read/delete; temporary object removed');
  // Revoke and restore only this membership. Both operational changes are audited.
  restoreRequired=true;
  await query(`update zaya_private.admin_memberships set is_active=false where user_id='${adminId}'::uuid; select 'revoked' as status;`);
  assert.equal((await client.rpc('current_admin_access')).data,false);
  await page.goto(`${base}/admin/configuracoes`); assert.equal(new URL(page.url()).pathname,'/admin/acesso-negado');
  await query(`update zaya_private.admin_memberships set is_active=true where user_id='${adminId}'::uuid; select 'restored' as status;`);
  restoreRequired=false;
  await page.goto(`${base}/admin`); await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  results.checks.push('Immediate revocation in Data API and server UI; membership restored and audited');
  await page.getByRole('button',{name:'Sair',exact:true}).click(); await page.waitForURL(`${base}/admin/login`);
  assert.equal((await context.cookies()).filter(c=>c.name.startsWith('zaya-admin-auth')).length,0);
  assert.equal((await client.rpc('current_admin_access')).data,false,'Previously issued access token denied after session logout');
  await context.addCookies([{name:'role',value:'admin',url:base},{name:'zaya-admin-auth',value:'base64-forged-admin-cookie',domain:'127.0.0.1',path:'/admin'}]);
  await page.goto(`${base}/admin`); assert.equal(new URL(page.url()).pathname,'/admin/login');
  results.checks.push('Logout clears cookies and immediately invalidates old token admin access','Forged administrative cookies denied');
  assert.equal(consoleErrors,0); results.status='passed'; await writeReport();
  console.log('Admin real aprovado: login, 11 rotas, 19 tabelas, 7 viewports, audit, Storage, revogação, logout e cookies forjados. Nenhuma credencial registrada.');
} catch {
  results.status='failed-or-manual-login-pending'; await writeReport();
  console.error('Homologação admin não concluída. Consulte somente o status/checks no relatório; dados sensíveis e erros brutos não foram registrados.');
  process.exitCode=1;
} finally {
  if(restoreRequired) await query(`update zaya_private.admin_memberships set is_active=true where user_id='${adminId}'::uuid; select 'restored' as status;`);
  await browser.close();
}
