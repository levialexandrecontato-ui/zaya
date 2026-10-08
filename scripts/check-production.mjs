import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';

// Real production smoke: never reads form values, cookies or Auth tokens.
// Authenticated mode waits for the owner to enter credentials in the browser.
const requestedOrigin=process.env.PRODUCTION_ORIGIN || 'https://zayafest.com.br';
const allowedOrigins=['https://zayafest.com.br','https://www.zayafest.com.br'];
assert.ok(allowedOrigins.includes(requestedOrigin));
// Vercel redirects the apex to www. Keep login waits and PKCE on that origin.
const canonicalResponse=await fetch(`${requestedOrigin}/admin/login`,{signal:AbortSignal.timeout(15000)});
const base=new URL(canonicalResponse.url).origin;
assert.ok(allowedOrigins.includes(base));
assert.equal(canonicalResponse.status,200);
const authenticated=process.argv.includes('--authenticated');
const browser=await chromium.launch({headless:!authenticated});
const page=await browser.newPage();
let stage='routes',pageErrors=0;
page.on('pageerror',()=>pageErrors++);
const results={requestedOrigin,origin:base,mode:authenticated?'Owner enters credentials directly; no password/token/cookie reading':'Anonymous production smoke',status:'running',checks:[]};
async function report(){await mkdir('test-results',{recursive:true});await writeFile(`test-results/production-${authenticated?'auth':'anon'}.json`,JSON.stringify({...results,pageErrors,checkedAt:new Date().toISOString()},null,2));}
try {
  if(!authenticated) {
    assert.equal((await page.goto(base)).status(),200);
    results.checks.push('Home HTTP 200');
    for(const path of ['/admin',...['reservas','calendario','clientes','catalogo','estoque','pagamentos','reembolsos','mensagens','configuracoes','auditoria'].map(s=>`/admin/${s}`)]) {
      const response=await page.goto(`${base}${path}`);
      assert.equal(new URL(page.url()).pathname,'/admin/login');
      assert.match(response.headers()['cache-control'],/no-store/);
      assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),0);
    }
    results.checks.push('Eleven protected routes deny anonymous access server-side');
    await page.getByRole('link',{name:'Esqueci minha senha',exact:true}).click();
    await page.waitForURL(`${base}/admin/reset-password`);
    await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Nova senha',{exact:true}).count(),0);
    const session=await page.request.get(`${base}/admin/reset-password/session`);
    assert.equal(session.status(),200);assert.deepEqual(await session.json(),{status:'invalid'});
    assert.match(session.headers()['cache-control'],/no-store/);
    await page.goto(`${base}/admin/reset-password?error_code=otp_expired`);
    await page.getByRole('button',{name:'Enviar novo link',exact:true}).waitFor();
    await page.waitForFunction(()=>!location.search && !location.hash);
    results.checks.push('Login and reset routes render; missing recovery session denied; error URL cleaned');
    for(const width of [320,375,390,430,768,1440]) {await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    results.checks.push('Reset responsive at six widths');
  } else {
    stage='waiting-for-owner-login';await page.goto(`${base}/admin/login`);await report();
    console.log('Janela de produção aberta. Entre diretamente no formulário; nenhuma senha, cookie ou token será lido ou registrado pelo teste.');
    await page.waitForURL(`${base}/admin`,{timeout:20*60*1000});
    stage='authenticated-routes';
    await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),1);
    results.checks.push('Real production login recognises active UUID membership');
    await page.reload();await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
    await page.goto(`${base}/admin/configuracoes`);assert.equal(new URL(page.url()).pathname,'/admin/configuracoes');
    await page.goto(`${base}/admin`);await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
    results.checks.push('Refresh persists the session; direct protected navigation revalidates authorization');
    stage='logout';await page.getByRole('button',{name:'Sair',exact:true}).click();await page.waitForURL(`${base}/admin/login`);
    await page.goto(`${base}/admin`);assert.equal(new URL(page.url()).pathname,'/admin/login');
    assert.equal(await page.getByRole('navigation',{name:'Painel administrativo'}).count(),0);
    results.checks.push('Logout and subsequent direct /admin protection');
  }
  assert.equal(pageErrors,0);results.status='passed';await report();
  console.log(`Production ${authenticated?'authenticated':'anonymous'} smoke passed: ${results.checks.length} groups; no raw credentials or URLs with tokens recorded.`);
}catch {
  results.status='failed';results.failedStage=stage;await report();process.exitCode=1;
  console.error(`Production smoke failed at ${stage}; no raw error, token, password or cookie printed.`);
}finally{await browser.close();}
