import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {installReadOnlyFinancialSmoke} from '../tests/backend/financial-smoke-guard.mjs';

// Inspection only. Commercial mutations and provider traffic are blocked before
// browser/API transport; mutating scenarios belong in local isolated fixtures.
const origin = 'https://www.zayafest.com.br';
const report = {status: 'running', routes: [], commercialWrites: 0, providerCalls: 0};
let browser;
try {
  browser = await chromium.launch({headless: true});
  const context = await browser.newContext({serviceWorkers: 'block'});
  report.guard = await installReadOnlyFinancialSmoke(context, {origin});
  const page = await context.newPage();
  let errors = 0;
  page.on('pageerror', () => errors++);
  for (const path of ['/', '/#decoracoes', '/admin/login', '/admin/reset-password', '/admin', '/decoracoes/homem-aranha', '/decoracoes/homem-aranha/montar']) {
    const response = await page.goto(origin + path, {waitUntil: 'networkidle'});
    report.routes.push({path, http: response?.status() ?? null, finalPath: new URL(page.url()).pathname});
    if (path === '/#decoracoes') assert.equal(await page.locator('#decoracoes').count(), 1);
    else if (path === '/admin') assert.equal(new URL(page.url()).pathname, '/admin/login');
    else assert.equal(response.status(), path.startsWith('/decoracoes/') ? 404 : 200);
  }
  assert.equal(errors, 0);
  assert.equal(report.guard.blockedPageRequests, 0);
  assert.equal(report.guard.blockedApiRequests, 0);
  report.browserErrors = errors;
  report.status = 'passed';
  console.log('PASS protected financial production inspection; no commercial writes or provider requests');
} catch (error) {
  report.status = 'failed';
  report.errorType = error.name;
  console.error('Readonly production inspection failed; raw errors, payloads and credentials suppressed');
  process.exitCode = 1;
} finally {
  await browser?.close();
  await mkdir('test-results', {recursive: true});
  await writeFile('test-results/financial-production-readonly.json', JSON.stringify(report, null, 2));
}
